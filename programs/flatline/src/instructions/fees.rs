use anchor_lang::prelude::*;
use anchor_lang::system_program;
use crate::state::{Config, LpPool};
use crate::events::{TreasuryFeesWithdrawn, InsuranceFeesWithdrawn};
use crate::errors::FlatlineError;

// ─── Withdraw Treasury Fees ─────────────────────────────────────────────────

#[derive(Accounts)]
pub struct WithdrawTreasuryFees<'info> {
    #[account(mut)]
    pub admin: Signer<'info>,

    #[account(
        seeds = [Config::SEED],
        bump = config.bump,
        constraint = config.admin == admin.key() @ FlatlineError::InvalidAuthority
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

    /// CHECK: Treasury destination, validated against config.treasury
    #[account(
        mut,
        constraint = destination.key() == config.treasury @ FlatlineError::InvalidAuthority
    )]
    pub destination: AccountInfo<'info>,

    pub system_program: Program<'info, System>,
}

pub fn withdraw_treasury_fees(ctx: Context<WithdrawTreasuryFees>, amount: u64) -> Result<()> {
    let lp_pool = &mut ctx.accounts.lp_pool;

    // Determine withdrawal amount: 0 means drain all
    let withdraw_amount = if amount == 0 {
        lp_pool.pending_treasury_fees
    } else {
        amount
    };

    // Validate sufficient pending fees
    require!(
        withdraw_amount <= lp_pool.pending_treasury_fees,
        FlatlineError::WithdrawalExceedsPendingFees
    );

    // Nothing to withdraw
    if withdraw_amount == 0 {
        return Ok(());
    }

    // Decrement pending fees BEFORE CPI transfer (CEI pattern)
    lp_pool.pending_treasury_fees = lp_pool.pending_treasury_fees
        .checked_sub(withdraw_amount)
        .ok_or(FlatlineError::MathUnderflow)?;

    // PDA-signed SOL transfer from LP vault to treasury destination
    let vault_bump = ctx.bumps.lp_vault;
    let vault_seeds: &[&[u8]] = &[b"lp_vault", &[vault_bump]];
    let signer_seeds = &[vault_seeds];

    system_program::transfer(
        CpiContext::new_with_signer(
            ctx.accounts.system_program.to_account_info(),
            system_program::Transfer {
                from: ctx.accounts.lp_vault.to_account_info(),
                to: ctx.accounts.destination.to_account_info(),
            },
            signer_seeds,
        ),
        withdraw_amount,
    )?;

    emit!(TreasuryFeesWithdrawn {
        admin: ctx.accounts.admin.key(),
        destination: ctx.accounts.destination.key(),
        amount: withdraw_amount,
        remaining: lp_pool.pending_treasury_fees,
        timestamp: Clock::get()?.unix_timestamp,
    });

    msg!("Treasury fees withdrawn: {} lamports", withdraw_amount);

    Ok(())
}

// ─── Withdraw Insurance Fees ────────────────────────────────────────────────

#[derive(Accounts)]
pub struct WithdrawInsuranceFees<'info> {
    #[account(mut)]
    pub admin: Signer<'info>,

    #[account(
        seeds = [Config::SEED],
        bump = config.bump,
        constraint = config.admin == admin.key() @ FlatlineError::InvalidAuthority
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

    /// CHECK: Insurance fund destination, validated against config.insurance_fund
    #[account(
        mut,
        constraint = destination.key() == config.insurance_fund @ FlatlineError::InvalidAuthority
    )]
    pub destination: AccountInfo<'info>,

    pub system_program: Program<'info, System>,
}

pub fn withdraw_insurance_fees(ctx: Context<WithdrawInsuranceFees>, amount: u64) -> Result<()> {
    let lp_pool = &mut ctx.accounts.lp_pool;

    // Determine withdrawal amount: 0 means drain all
    let withdraw_amount = if amount == 0 {
        lp_pool.pending_insurance_fees
    } else {
        amount
    };

    // Validate sufficient pending fees
    require!(
        withdraw_amount <= lp_pool.pending_insurance_fees,
        FlatlineError::WithdrawalExceedsPendingFees
    );

    // Nothing to withdraw
    if withdraw_amount == 0 {
        return Ok(());
    }

    // Decrement pending fees BEFORE CPI transfer (CEI pattern)
    lp_pool.pending_insurance_fees = lp_pool.pending_insurance_fees
        .checked_sub(withdraw_amount)
        .ok_or(FlatlineError::MathUnderflow)?;

    // PDA-signed SOL transfer from LP vault to insurance destination
    let vault_bump = ctx.bumps.lp_vault;
    let vault_seeds: &[&[u8]] = &[b"lp_vault", &[vault_bump]];
    let signer_seeds = &[vault_seeds];

    system_program::transfer(
        CpiContext::new_with_signer(
            ctx.accounts.system_program.to_account_info(),
            system_program::Transfer {
                from: ctx.accounts.lp_vault.to_account_info(),
                to: ctx.accounts.destination.to_account_info(),
            },
            signer_seeds,
        ),
        withdraw_amount,
    )?;

    emit!(InsuranceFeesWithdrawn {
        admin: ctx.accounts.admin.key(),
        destination: ctx.accounts.destination.key(),
        amount: withdraw_amount,
        remaining: lp_pool.pending_insurance_fees,
        timestamp: Clock::get()?.unix_timestamp,
    });

    msg!("Insurance fees withdrawn: {} lamports", withdraw_amount);

    Ok(())
}
