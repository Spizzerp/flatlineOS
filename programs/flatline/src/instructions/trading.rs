use anchor_lang::prelude::*;
use anchor_lang::system_program;
use pyth_solana_receiver_sdk::price_update::{PriceUpdateV2, VerificationLevel};
use crate::state::{Config, LpPool, Position, PositionSide, AssetConfig, AssetReservation};
use crate::state::config::apply_spread;
use crate::events::{PositionOpened, PositionClosed};
use crate::errors::FlatlineError;

#[derive(Accounts)]
#[instruction(side: u8, size_usd: u64, leverage: u16, nonce: u8, asset_id: u16)]
pub struct OpenPosition<'info> {
    #[account(mut)]
    pub user: Signer<'info>,

    #[account(
        seeds = [Config::SEED],
        bump = config.bump,
        constraint = !config.is_paused @ FlatlineError::ProtocolPaused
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
        init,
        payer = user,
        space = 8 + Position::INIT_SPACE,
        seeds = [Position::SEED, user.key().as_ref(), &[nonce]],
        bump
    )]
    pub position: Account<'info, Position>,

    /// Pyth price update account (pull oracle)
    pub price_update: Account<'info, PriceUpdateV2>,

    /// Asset configuration PDA
    #[account(
        seeds = [AssetConfig::SEED, &asset_id.to_le_bytes()],
        bump = asset_config.bump,
        constraint = asset_config.is_enabled @ FlatlineError::AssetDisabled,
        constraint = leverage <= asset_config.max_leverage @ FlatlineError::InvalidLeverageTier
    )]
    pub asset_config: Account<'info, AssetConfig>,

    /// Per-asset reservation tracking PDA
    #[account(
        mut,
        seeds = [AssetReservation::SEED, &asset_id.to_le_bytes()],
        bump = asset_reservation.bump
    )]
    pub asset_reservation: Account<'info, AssetReservation>,

    pub system_program: Program<'info, System>,
}

/// Funding index scale factor (1e6)
const FUNDING_SCALE: i128 = 1_000_000;

/// Lazy-update the cumulative funding index on an AssetReservation.
/// Advances the index by `intervals_elapsed * current_rate` (Decision C3: multi-interval catch-up).
fn update_funding_index(
    config: &Config,
    asset_reservation: &mut AssetReservation,
    now: i64,
) -> Result<()> {
    if !config.funding_rate_enabled || config.funding_interval_secs == 0 {
        return Ok(());
    }

    // If never updated, initialize
    if asset_reservation.last_funding_update == 0 {
        asset_reservation.last_funding_update = now;
        return Ok(());
    }

    let elapsed = now.checked_sub(asset_reservation.last_funding_update)
        .ok_or(FlatlineError::MathUnderflow)?;
    let interval = config.funding_interval_secs as i64;
    let intervals_elapsed = elapsed / interval;

    if intervals_elapsed <= 0 {
        return Ok(());
    }

    let long_exp = asset_reservation.long_exposure as i128;
    let short_exp = asset_reservation.short_exposure as i128;
    let total_exp = long_exp + short_exp;

    if total_exp == 0 {
        // No positions, just advance the timestamp
        asset_reservation.last_funding_update += intervals_elapsed * interval;
        return Ok(());
    }

    // rate = (long - short) / (long + short) * max_rate_bps
    // Positive rate = longs pay, negative = shorts pay
    let imbalance = long_exp - short_exp;
    let rate_per_interval = imbalance
        .checked_mul(config.max_funding_rate_bps as i128)
        .ok_or(FlatlineError::MathOverflow)?
        .checked_div(total_exp)
        .ok_or(FlatlineError::MathOverflow)?;

    // Advance cumulative index (Decision C3: multi-interval)
    let index_delta = rate_per_interval
        .checked_mul(intervals_elapsed as i128)
        .ok_or(FlatlineError::MathOverflow)?;

    asset_reservation.cumulative_funding_index = asset_reservation
        .cumulative_funding_index
        .checked_add(index_delta as i64)
        .ok_or(FlatlineError::MathOverflow)?;

    asset_reservation.last_funding_update += intervals_elapsed * interval;

    Ok(())
}

/// Calculate funding owed by a position.
/// Returns the signed funding amount in lamports (positive = trader pays LP).
fn calculate_funding_owed(
    position: &Position,
    current_index: i64,
) -> Result<i64> {
    // Decision A2: skip funding for pre-Phase-3 positions
    if position.entry_funding_index == 0 {
        return Ok(0);
    }

    let index_delta = (current_index as i128)
        .checked_sub(position.entry_funding_index as i128)
        .ok_or(FlatlineError::MathUnderflow)?;

    // For longs: funding_owed = index_delta * collateral / SCALE
    // For shorts: funding_owed = -index_delta * collateral / SCALE
    let signed_delta = match position.side {
        PositionSide::Long => index_delta,
        PositionSide::Short => -index_delta,
    };

    let funding = signed_delta
        .checked_mul(position.collateral as i128)
        .ok_or(FlatlineError::MathOverflow)?
        .checked_div(FUNDING_SCALE)
        .ok_or(FlatlineError::MathOverflow)?;

    Ok(funding as i64)
}

/// Collect trading fee: resolves effective fee (dynamic or static), computes amount,
/// splits between LP/treasury/insurance. Returns (fee_amount, effective_fee_bps).
fn collect_trading_fee(
    amount: u64,
    config: &Config,
    lp_pool: &mut LpPool,
    asset_config: &AssetConfig,
) -> Result<(u64, u16)> {
    // Resolve effective fee (dynamic or static)
    let effective_fee_bps = config.calculate_dynamic_fee(
        lp_pool.total_liquidity,
        lp_pool.reserved_liquidity,
        asset_config.trading_fee_bps_override,
    )?;

    let fee = (amount as u128)
        .checked_mul(effective_fee_bps as u128)
        .ok_or(FlatlineError::MathOverflow)?
        .checked_div(10000)
        .ok_or(FlatlineError::MathOverflow)? as u64;

    // Distribute fees (H-01: store all fee portions)
    let (lp_fee, treasury_fee, insurance_fee) = config.calculate_fee_split(fee)?;
    lp_pool.pending_fees = lp_pool.pending_fees
        .checked_add(lp_fee)
        .ok_or(FlatlineError::MathOverflow)?;
    lp_pool.pending_treasury_fees = lp_pool.pending_treasury_fees
        .checked_add(treasury_fee)
        .ok_or(FlatlineError::MathOverflow)?;
    lp_pool.pending_insurance_fees = lp_pool.pending_insurance_fees
        .checked_add(insurance_fee)
        .ok_or(FlatlineError::MathOverflow)?;

    Ok((fee, effective_fee_bps))
}

pub fn open_position(
    ctx: Context<OpenPosition>,
    side: u8,
    size_usd: u64,
    leverage: u16,
    nonce: u8,
    asset_id: u16,
) -> Result<()> {
    let config = &ctx.accounts.config;
    let lp_pool = &mut ctx.accounts.lp_pool;
    let position = &mut ctx.accounts.position;
    let asset_config = &ctx.accounts.asset_config;
    let asset_reservation = &mut ctx.accounts.asset_reservation;

    // Check market hours
    let clock = Clock::get()?;
    require!(
        asset_config.is_market_open(clock.unix_timestamp),
        FlatlineError::MarketClosed
    );

    // Get the feed ID from the asset config
    let feed_id = &asset_config.feed_id;

    // Validate inputs
    let position_side = PositionSide::from_u8(side)
        .ok_or(FlatlineError::InvalidSide)?;

    // Use flexible leverage validation (per-asset max checked by constraint)
    require!(leverage > 0, FlatlineError::InvalidLeverageTier);

    require!(
        Config::is_valid_position_size(size_usd),
        FlatlineError::InvalidPositionSize
    );

    require!(
        size_usd <= config.max_position_size_usd,
        FlatlineError::PositionSizeExceedsMax
    );

    // Get price from Pyth pull oracle
    let price_update = &ctx.accounts.price_update;

    // Get price no older than max_staleness seconds
    // Use Partial verification (5 guardian signatures) to match atomic price updates
    let price_data = price_update
        .get_price_no_older_than_with_custom_verification_level(
            &clock,
            config.max_price_staleness_secs as u64,
            feed_id,
            VerificationLevel::Partial { num_signatures: 5 },
        )
        .map_err(|_| FlatlineError::StalePriceFeed)?;

    let oracle_price = price_data.price;
    let price_expo = price_data.exponent;

    require!(oracle_price > 0, FlatlineError::InvalidPriceFeed);

    // Apply spread markup (Phase 1)
    let resolved_spread_bps = asset_config.get_spread_bps(config.spread_bps);
    let entry_price = apply_spread(oracle_price, resolved_spread_bps, position_side, true)?;

    // Validate price confidence interval using per-asset threshold (use oracle price, not spread-adjusted)
    let max_confidence = (oracle_price.unsigned_abs() as u128)
        .checked_mul(asset_config.max_confidence_bps as u128)
        .ok_or(FlatlineError::MathOverflow)?
        .checked_div(10000)
        .ok_or(FlatlineError::MathOverflow)? as u64;
    require!(
        price_data.conf <= max_confidence,
        FlatlineError::InvalidOracleConfidence
    );

    // Calculate required collateral
    let collateral = Position::calculate_collateral(size_usd, entry_price, price_expo)?;

    // Check LP pool has sufficient liquidity (need at least collateral * leverage for max loss)
    let max_potential_payout = collateral
        .checked_mul(leverage as u64)
        .ok_or(FlatlineError::MathOverflow)?;

    require!(
        lp_pool.has_sufficient_liquidity(max_potential_payout),
        FlatlineError::InsufficientLiquidity
    );

    // Check per-asset exposure cap
    require!(
        asset_reservation.can_reserve(
            max_potential_payout,
            lp_pool.total_liquidity,
            asset_config.max_exposure_bps,
        )?,
        FlatlineError::AssetExposureLimitExceeded
    );

    // Calculate liquidation price
    let liquidation_price = Position::calculate_liquidation_price(
        entry_price,
        leverage,
        position_side,
    );

    // Collect trading fee (dynamic or static, Decision C1: DRY helper)
    let (fee, effective_fee_bps) = collect_trading_fee(
        collateral, config, lp_pool, asset_config,
    )?;

    let total_deposit = collateral
        .checked_add(fee)
        .ok_or(FlatlineError::MathOverflow)?;

    // Transfer collateral + fee from user to vault
    system_program::transfer(
        CpiContext::new(
            ctx.accounts.system_program.to_account_info(),
            system_program::Transfer {
                from: ctx.accounts.user.to_account_info(),
                to: ctx.accounts.lp_vault.to_account_info(),
            },
        ),
        total_deposit,
    )?;

    // Reserve liquidity globally and per-asset
    lp_pool.reserve_liquidity(max_potential_payout)?;
    asset_reservation.reserve(max_potential_payout)?;
    asset_reservation.add_volume(size_usd as u128)?;

    // Phase 3: Lazy-update cumulative funding index before recording entry
    update_funding_index(config, asset_reservation, clock.unix_timestamp)?;

    // Phase 3: Update exposure tracking
    match position_side {
        PositionSide::Long => {
            asset_reservation.long_exposure = asset_reservation.long_exposure
                .checked_add(collateral)
                .ok_or(FlatlineError::MathOverflow)?;
        }
        PositionSide::Short => {
            asset_reservation.short_exposure = asset_reservation.short_exposure
                .checked_add(collateral)
                .ok_or(FlatlineError::MathOverflow)?;
        }
    }

    // Initialize position
    position.owner = ctx.accounts.user.key();
    position.nonce = nonce;
    position.side = position_side;
    position.size_usd = size_usd;
    position.leverage = leverage;
    position.entry_price = entry_price;
    position.price_expo = price_expo;
    position.liquidation_price = liquidation_price;
    position.collateral = collateral;
    position.max_potential_payout = max_potential_payout;
    position.open_timestamp = clock.unix_timestamp;
    position.is_active = true;
    position.bump = ctx.bumps.position;
    position.asset_id = asset_id;
    // Phase 3: Record current cumulative index as entry point
    position.entry_funding_index = if config.funding_rate_enabled {
        asset_reservation.cumulative_funding_index
    } else {
        0
    };
    position._reserved = [0; 14];

    // Update LP pool
    lp_pool.open_positions = lp_pool.open_positions
        .checked_add(1)
        .ok_or(FlatlineError::MathOverflow)?;
    lp_pool.total_volume_usd = lp_pool.total_volume_usd
        .checked_add(size_usd as u128)
        .ok_or(FlatlineError::MathOverflow)?;

    emit!(PositionOpened {
        user: ctx.accounts.user.key(),
        nonce,
        asset_id,
        side,
        size_usd,
        leverage,
        entry_price,
        liquidation_price,
        collateral,
        timestamp: clock.unix_timestamp,
        effective_fee_bps,
    });

    msg!(
        "Position opened: {} {} asset={} @ {} with {}x leverage",
        if side == 0 { "LONG" } else { "SHORT" },
        size_usd as f64 / 1_000_000.0,
        asset_id,
        entry_price,
        leverage
    );

    Ok(())
}

#[derive(Accounts)]
#[instruction(nonce: u8)]
pub struct ClosePosition<'info> {
    #[account(mut)]
    pub user: Signer<'info>,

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
        seeds = [Position::SEED, user.key().as_ref(), &[nonce]],
        bump = position.bump,
        constraint = position.owner == user.key() @ FlatlineError::InvalidAuthority,
        constraint = position.is_active @ FlatlineError::NoOpenPosition,
        close = user
    )]
    pub position: Account<'info, Position>,

    /// Pyth price update account (pull oracle)
    pub price_update: Account<'info, PriceUpdateV2>,

    /// Asset configuration PDA (read-only, derived from position's asset_id)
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

pub fn close_position(ctx: Context<ClosePosition>, nonce: u8) -> Result<()> {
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

    let oracle_exit_price = price_data.price;

    // Apply spread markup (Phase 1)
    let resolved_spread_bps = asset_config.get_spread_bps(config.spread_bps);
    let exit_price = apply_spread(oracle_exit_price, resolved_spread_bps, position.side, false)?;

    // Calculate PnL using spread-adjusted exit price
    let (pnl_lamports, pnl_percent) = position.calculate_pnl(exit_price);

    // Calculate payout
    let _vault_bump = ctx.bumps.lp_vault;

    // Payout = collateral + pnl (capped at 0 for losses beyond collateral)
    let raw_payout = if pnl_lamports >= 0 {
        position.collateral
            .checked_add(pnl_lamports as u64)
            .ok_or(FlatlineError::MathOverflow)?
    } else {
        let loss = (-pnl_lamports) as u64;
        if loss >= position.collateral {
            0 // Fully liquidated scenario (shouldn't happen if liquidation works)
        } else {
            position.collateral.checked_sub(loss).unwrap_or(0)
        }
    };

    // Phase 3: Lazy-update cumulative funding index
    update_funding_index(config, asset_reservation, clock.unix_timestamp)?;

    // Phase 3: Calculate funding owed and deduct from payout (before closing fee)
    let funding_owed = calculate_funding_owed(
        position,
        asset_reservation.cumulative_funding_index,
    )?;

    let payout = if funding_owed > 0 {
        // Trader pays LP pool — deduct from payout
        let funding_amount = funding_owed as u64;
        let adjusted = raw_payout.saturating_sub(funding_amount);
        // Credit funding to LP pool
        let actual_funding = raw_payout.saturating_sub(adjusted);
        if actual_funding > 0 {
            lp_pool.total_liquidity = lp_pool.total_liquidity
                .checked_add(actual_funding)
                .ok_or(FlatlineError::MathOverflow)?;
        }
        adjusted
    } else if funding_owed < 0 {
        // LP pool pays trader (minority side, rare)
        let funding_amount = (-funding_owed) as u64;
        let adjusted = raw_payout.checked_add(funding_amount)
            .ok_or(FlatlineError::MathOverflow)?;
        // Debit from LP pool
        lp_pool.total_liquidity = lp_pool.total_liquidity
            .checked_sub(funding_amount)
            .ok_or(FlatlineError::InsufficientLiquidity)?;
        adjusted
    } else {
        raw_payout
    };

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

    // Transfer payout from vault to user using CPI with PDA signer
    if payout > 0 {
        let vault_bump = ctx.bumps.lp_vault;
        let vault_seeds: &[&[u8]] = &[b"lp_vault", &[vault_bump]];
        let signer_seeds = &[vault_seeds];

        system_program::transfer(
            CpiContext::new_with_signer(
                ctx.accounts.system_program.to_account_info(),
                system_program::Transfer {
                    from: ctx.accounts.lp_vault.to_account_info(),
                    to: ctx.accounts.user.to_account_info(),
                },
                signer_seeds,
            ),
            payout,
        )?;
    }

    // Release reserved liquidity globally and per-asset
    lp_pool.release_liquidity(position.max_potential_payout)?;
    asset_reservation.release(position.max_potential_payout)?;

    // Update LP pool
    if pnl_lamports < 0 {
        // Trader lost, LP gains
        let profit = (-pnl_lamports) as u64;
        lp_pool.total_liquidity = lp_pool.total_liquidity
            .checked_add(profit)
            .ok_or(FlatlineError::MathOverflow)?;
    } else if pnl_lamports > 0 {
        // Trader won, LP loses (H-03: use checked_sub instead of saturating_sub)
        let loss = pnl_lamports as u64;
        lp_pool.total_liquidity = lp_pool.total_liquidity
            .checked_sub(loss)
            .ok_or(FlatlineError::InsufficientLiquidity)?;
    }

    lp_pool.open_positions = lp_pool.open_positions
        .checked_sub(1)
        .ok_or(FlatlineError::MathUnderflow)?;

    // Collect closing fee on post-funding payout (Decision T1: funding before fee)
    let (closing_fee, _effective_close_fee_bps) = collect_trading_fee(
        payout, config, lp_pool, asset_config,
    )?;

    emit!(PositionClosed {
        user: ctx.accounts.user.key(),
        nonce,
        asset_id: position.asset_id,
        side: position.side.to_u8(),
        size_usd: position.size_usd,
        leverage: position.leverage,
        entry_price: position.entry_price,
        exit_price,
        pnl: pnl_lamports,
        pnl_percent,
        fee_paid: closing_fee,
        timestamp: clock.unix_timestamp,
        funding_paid: funding_owed,
    });

    msg!(
        "Position closed: PnL {} lamports ({}%)",
        pnl_lamports,
        pnl_percent as f64 / 100.0
    );

    Ok(())
}
