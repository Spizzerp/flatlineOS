use anchor_lang::prelude::*;
use anchor_lang::system_program;
use crate::state::{Config, LpPool, LpShare};
use crate::events::{LpDeposit, LpWithdraw};
use crate::errors::FlatlineError;

#[derive(Accounts)]
pub struct DepositLp<'info> {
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
        init_if_needed,
        payer = user,
        space = 8 + LpShare::INIT_SPACE,
        seeds = [LpShare::SEED, user.key().as_ref()],
        bump
    )]
    pub lp_share: Account<'info, LpShare>,

    pub system_program: Program<'info, System>,
}

pub fn deposit_lp(ctx: Context<DepositLp>, amount: u64) -> Result<()> {
    require!(amount > 0, FlatlineError::ZeroLpShares);

    let lp_pool = &mut ctx.accounts.lp_pool;
    let lp_share = &mut ctx.accounts.lp_share;

    // Calculate shares to mint
    let shares_to_mint = lp_pool.calculate_shares_to_mint(amount)?;
    require!(shares_to_mint > 0, FlatlineError::ZeroLpShares);

    // Transfer SOL from user to vault
    system_program::transfer(
        CpiContext::new(
            ctx.accounts.system_program.to_account_info(),
            system_program::Transfer {
                from: ctx.accounts.user.to_account_info(),
                to: ctx.accounts.lp_vault.to_account_info(),
            },
        ),
        amount,
    )?;

    // Update LP pool state
    lp_pool.total_liquidity = lp_pool.total_liquidity
        .checked_add(amount)
        .ok_or(FlatlineError::MathOverflow)?;
    lp_pool.total_shares = lp_pool.total_shares
        .checked_add(shares_to_mint)
        .ok_or(FlatlineError::MathOverflow)?;

    // Update user's LP share
    if lp_share.owner == Pubkey::default() {
        // First time depositor
        lp_share.owner = ctx.accounts.user.key();
        lp_share.bump = ctx.bumps.lp_share;
        lp_share._reserved = [0; 32];
    }
    lp_share.shares = lp_share.shares
        .checked_add(shares_to_mint)
        .ok_or(FlatlineError::MathOverflow)?;
    lp_share.last_deposit = Clock::get()?.unix_timestamp;
    lp_share.cumulative_deposits = lp_share.cumulative_deposits
        .checked_add(amount)
        .ok_or(FlatlineError::MathOverflow)?;

    emit!(LpDeposit {
        user: ctx.accounts.user.key(),
        amount,
        shares_minted: shares_to_mint,
        total_shares: lp_pool.total_shares,
        total_liquidity: lp_pool.total_liquidity,
        timestamp: Clock::get()?.unix_timestamp,
    });

    msg!("LP deposit: {} lamports, {} shares minted", amount, shares_to_mint);

    Ok(())
}

#[derive(Accounts)]
pub struct WithdrawLp<'info> {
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
        mut,
        seeds = [LpShare::SEED, user.key().as_ref()],
        bump = lp_share.bump,
        constraint = lp_share.owner == user.key() @ FlatlineError::InvalidAuthority
    )]
    pub lp_share: Account<'info, LpShare>,

    pub system_program: Program<'info, System>,
}

pub fn withdraw_lp(ctx: Context<WithdrawLp>, shares_to_burn: u64) -> Result<()> {
    require!(shares_to_burn > 0, FlatlineError::ZeroLpShares);

    let lp_pool = &mut ctx.accounts.lp_pool;
    let lp_share = &mut ctx.accounts.lp_share;

    require!(lp_share.shares >= shares_to_burn, FlatlineError::InsufficientBalance);

    // Calculate withdrawal amount
    let withdrawal_amount = lp_pool.calculate_withdrawal_amount(shares_to_burn)?;
    require!(withdrawal_amount > 0, FlatlineError::ZeroLpShares);

    // Ensure pool stays solvent (can cover unrealized PnL)
    let remaining_liquidity = lp_pool.total_liquidity
        .checked_sub(withdrawal_amount)
        .ok_or(FlatlineError::InsufficientLiquidity)?;

    // If there are open positions, ensure we keep enough liquidity
    if lp_pool.open_positions > 0 && lp_pool.unrealized_pnl > 0 {
        require!(
            remaining_liquidity >= lp_pool.unrealized_pnl as u64,
            FlatlineError::WithdrawalWouldCauseInsolvency
        );
    }

    // Transfer SOL from vault to user using CPI with PDA signer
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
        withdrawal_amount,
    )?;

    // Update LP pool state
    lp_pool.total_liquidity = remaining_liquidity;
    lp_pool.total_shares = lp_pool.total_shares
        .checked_sub(shares_to_burn)
        .ok_or(FlatlineError::MathUnderflow)?;

    // Update user's LP share
    lp_share.shares = lp_share.shares
        .checked_sub(shares_to_burn)
        .ok_or(FlatlineError::MathUnderflow)?;
    lp_share.cumulative_withdrawals = lp_share.cumulative_withdrawals
        .checked_add(withdrawal_amount)
        .ok_or(FlatlineError::MathOverflow)?;

    emit!(LpWithdraw {
        user: ctx.accounts.user.key(),
        shares_burned: shares_to_burn,
        amount: withdrawal_amount,
        total_shares: lp_pool.total_shares,
        total_liquidity: lp_pool.total_liquidity,
        timestamp: Clock::get()?.unix_timestamp,
    });

    msg!("LP withdrawal: {} shares burned, {} lamports returned", shares_to_burn, withdrawal_amount);

    Ok(())
}
