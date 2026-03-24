use anchor_lang::prelude::*;
use anchor_lang::system_program;
use pyth_solana_receiver_sdk::price_update::{PriceUpdateV2, VerificationLevel};
use crate::state::{Config, LpPool, Position, PositionSide, AssetConfig, AssetReservation};
use crate::events::PositionLiquidated;
use crate::errors::FlatlineError;

#[derive(Accounts)]
#[instruction(user: Pubkey, nonce: u8)]
pub struct LiquidatePosition<'info> {
    /// The liquidator (keeper) who triggers the liquidation
    #[account(mut)]
    pub liquidator: Signer<'info>,

    #[account(
        seeds = [Config::SEED],
        bump = config.bump
    )]
    pub config: Account<'info, Config>,

    #[account(
        mut,
        seeds = [LpPool::SEED],
        bump = lp_pool.bump
    )]
    pub lp_pool: Account<'info, LpPool>,

    /// CHECK: LP vault PDA that holds SOL
    #[account(
        mut,
        seeds = [b"lp_vault"],
        bump
    )]
    pub lp_vault: AccountInfo<'info>,

    #[account(
        mut,
        seeds = [Position::SEED, user.as_ref(), &[nonce]],
        bump = position.bump,
        constraint = position.owner == user @ FlatlineError::InvalidAuthority,
        constraint = position.is_active @ FlatlineError::NoOpenPosition,
        close = position_owner
    )]
    pub position: Account<'info, Position>,

    /// CHECK: The owner of the position (receives remaining rent)
    #[account(mut, address = user)]
    pub position_owner: AccountInfo<'info>,

    /// Pyth price update account (pull oracle)
    pub price_update: Account<'info, PriceUpdateV2>,

    /// Asset configuration PDA (derived from position's asset_id)
    #[account(
        seeds = [AssetConfig::SEED, &position.asset_id.to_le_bytes()],
        bump = asset_config.bump,
    )]
    pub asset_config: Account<'info, AssetConfig>,

    /// Per-asset reservation tracking PDA
    #[account(
        mut,
        seeds = [AssetReservation::SEED, &position.asset_id.to_le_bytes()],
        bump = asset_reservation.bump
    )]
    pub asset_reservation: Account<'info, AssetReservation>,

    pub system_program: Program<'info, System>,
}

pub fn liquidate_position(
    ctx: Context<LiquidatePosition>,
    user: Pubkey,
    nonce: u8,
) -> Result<()> {
    let config = &ctx.accounts.config;
    let lp_pool = &mut ctx.accounts.lp_pool;
    let position = &ctx.accounts.position;
    let asset_config = &ctx.accounts.asset_config;
    let asset_reservation = &mut ctx.accounts.asset_reservation;

    // Get feed ID from asset config
    let feed_id = &asset_config.feed_id;

    // Get price from Pyth pull oracle
    let clock = Clock::get()?;
    let price_update = &ctx.accounts.price_update;

    // Use Partial verification (5 guardian signatures) to match atomic price updates
    let price_data = price_update
        .get_price_no_older_than_with_custom_verification_level(
            &clock,
            config.max_price_staleness_secs as u64,
            feed_id,
            VerificationLevel::Partial { num_signatures: 5 },
        )
        .map_err(|_| FlatlineError::StalePriceFeed)?;

    let current_price = price_data.price;

    // Verify position is liquidatable
    require!(
        position.is_liquidatable(current_price),
        FlatlineError::PositionNotLiquidatable
    );

    // Calculate liquidator reward
    let liquidator_reward = (position.collateral as u128)
        .checked_mul(config.liquidator_reward_bps as u128)
        .ok_or(FlatlineError::MathOverflow)?
        .checked_div(10000)
        .ok_or(FlatlineError::MathOverflow)? as u64;

    // Remaining collateral goes to LP pool (position was fully liquidated at -100%)
    let collateral_to_pool = position.collateral
        .checked_sub(liquidator_reward)
        .ok_or(FlatlineError::MathUnderflow)?;

    // Transfer liquidator reward from vault using CPI with PDA signer
    let vault_bump = ctx.bumps.lp_vault;
    let vault_seeds: &[&[u8]] = &[b"lp_vault", &[vault_bump]];
    let signer_seeds = &[vault_seeds];

    system_program::transfer(
        CpiContext::new_with_signer(
            ctx.accounts.system_program.to_account_info(),
            system_program::Transfer {
                from: ctx.accounts.lp_vault.to_account_info(),
                to: ctx.accounts.liquidator.to_account_info(),
            },
            signer_seeds,
        ),
        liquidator_reward,
    )?;

    // Release reserved liquidity globally and per-asset
    lp_pool.release_liquidity(position.max_potential_payout)?;
    asset_reservation.release(position.max_potential_payout)?;

    // Phase 3: Update exposure tracking (Decision A2: skip if pre-Phase-3 position)
    if position.entry_funding_index != 0 {
        match position.side {
            PositionSide::Long => {
                asset_reservation.long_exposure = asset_reservation.long_exposure
                    .saturating_sub(position.collateral);
            }
            PositionSide::Short => {
                asset_reservation.short_exposure = asset_reservation.short_exposure
                    .saturating_sub(position.collateral);
            }
        }
    }

    // Update LP pool - collateral goes to LPs as profit
    lp_pool.total_liquidity = lp_pool.total_liquidity
        .checked_add(collateral_to_pool)
        .ok_or(FlatlineError::MathOverflow)?;

    lp_pool.open_positions = lp_pool.open_positions
        .checked_sub(1)
        .ok_or(FlatlineError::MathUnderflow)?;

    emit!(PositionLiquidated {
        user,
        nonce,
        asset_id: position.asset_id,
        liquidator: ctx.accounts.liquidator.key(),
        side: position.side.to_u8(),
        size_usd: position.size_usd,
        leverage: position.leverage,
        entry_price: position.entry_price,
        liquidation_price: position.liquidation_price,
        collateral_seized: position.collateral,
        liquidator_reward,
        timestamp: clock.unix_timestamp,
    });

    msg!(
        "Position liquidated: user={}, collateral={}, reward={}",
        user,
        position.collateral,
        liquidator_reward
    );

    Ok(())
}
