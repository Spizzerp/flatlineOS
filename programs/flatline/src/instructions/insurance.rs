use anchor_lang::prelude::*;
use anchor_lang::system_program;
use crate::state::{Config, InsuranceFund, InsuranceShare, LpPool};
use crate::errors::FlatlineError;
use crate::events::{InsuranceFundDeposit, InsuranceFundWithdraw, InsuranceFeesRouted};

// ---- Initialize Insurance Fund -------------------------------------------------

#[derive(Accounts)]
pub struct InitializeInsuranceFund<'info> {
    #[account(mut)]
    pub admin: Signer<'info>,

    #[account(
        seeds = [Config::SEED],
        bump = config.bump,
        constraint = config.admin == admin.key() @ FlatlineError::InvalidAuthority
    )]
    pub config: Account<'info, Config>,

    #[account(
        init,
        payer = admin,
        space = 8 + InsuranceFund::INIT_SPACE,
        seeds = [InsuranceFund::SEED],
        bump
    )]
    pub insurance_fund: Account<'info, InsuranceFund>,

    /// CHECK: Insurance vault PDA that holds SOL
    #[account(
        mut,
        seeds = [b"insurance_vault"],
        bump
    )]
    pub insurance_vault: AccountInfo<'info>,

    pub system_program: Program<'info, System>,
}

pub fn initialize_insurance_fund(ctx: Context<InitializeInsuranceFund>) -> Result<()> {
    let fund = &mut ctx.accounts.insurance_fund;
    fund.total_deposits = 0;
    fund.total_shares = 0;
    fund.cumulative_fees_received = 0;
    fund.bump = ctx.bumps.insurance_fund;
    fund._reserved = [0; 48];

    msg!("Insurance fund initialized");
    Ok(())
}

// ---- Deposit Insurance ---------------------------------------------------------

#[derive(Accounts)]
pub struct DepositInsurance<'info> {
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
        seeds = [InsuranceFund::SEED],
        bump = insurance_fund.bump
    )]
    pub insurance_fund: Account<'info, InsuranceFund>,

    /// CHECK: Insurance vault PDA that holds SOL
    #[account(
        mut,
        seeds = [b"insurance_vault"],
        bump
    )]
    pub insurance_vault: AccountInfo<'info>,

    #[account(
        init_if_needed,
        payer = user,
        space = 8 + InsuranceShare::INIT_SPACE,
        seeds = [InsuranceShare::SEED, user.key().as_ref()],
        bump
    )]
    pub insurance_share: Account<'info, InsuranceShare>,

    pub system_program: Program<'info, System>,
}

pub fn deposit_insurance(ctx: Context<DepositInsurance>, amount: u64) -> Result<()> {
    require!(amount > 0, FlatlineError::ZeroLpShares);

    let fund = &mut ctx.accounts.insurance_fund;
    let share = &mut ctx.accounts.insurance_share;

    let shares_to_mint = fund.calculate_shares_to_mint(amount)?;
    require!(shares_to_mint > 0, FlatlineError::ZeroLpShares);

    // Transfer SOL from user to vault
    system_program::transfer(
        CpiContext::new(
            ctx.accounts.system_program.to_account_info(),
            system_program::Transfer {
                from: ctx.accounts.user.to_account_info(),
                to: ctx.accounts.insurance_vault.to_account_info(),
            },
        ),
        amount,
    )?;

    // Update fund state
    fund.total_deposits = fund.total_deposits
        .checked_add(amount)
        .ok_or(FlatlineError::MathOverflow)?;
    fund.total_shares = fund.total_shares
        .checked_add(shares_to_mint)
        .ok_or(FlatlineError::MathOverflow)?;

    // Update user share
    if share.owner == Pubkey::default() {
        share.owner = ctx.accounts.user.key();
        share.bump = ctx.bumps.insurance_share;
        share._reserved = [0; 32];
    }
    share.shares = share.shares
        .checked_add(shares_to_mint)
        .ok_or(FlatlineError::MathOverflow)?;
    share.last_deposit = Clock::get()?.unix_timestamp;
    share.cumulative_deposits = share.cumulative_deposits
        .checked_add(amount)
        .ok_or(FlatlineError::MathOverflow)?;

    emit!(InsuranceFundDeposit {
        user: ctx.accounts.user.key(),
        amount,
        shares_minted: shares_to_mint,
        total_shares: fund.total_shares,
        total_deposits: fund.total_deposits,
        timestamp: Clock::get()?.unix_timestamp,
    });

    msg!("Insurance deposit: {} lamports, {} shares minted", amount, shares_to_mint);
    Ok(())
}

// ---- Withdraw Insurance --------------------------------------------------------

#[derive(Accounts)]
pub struct WithdrawInsurance<'info> {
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
        seeds = [InsuranceFund::SEED],
        bump = insurance_fund.bump
    )]
    pub insurance_fund: Account<'info, InsuranceFund>,

    /// CHECK: Insurance vault PDA that holds SOL
    #[account(
        mut,
        seeds = [b"insurance_vault"],
        bump
    )]
    pub insurance_vault: AccountInfo<'info>,

    #[account(
        mut,
        seeds = [InsuranceShare::SEED, user.key().as_ref()],
        bump = insurance_share.bump,
        constraint = insurance_share.owner == user.key() @ FlatlineError::InvalidAuthority
    )]
    pub insurance_share: Account<'info, InsuranceShare>,

    pub system_program: Program<'info, System>,
}

pub fn withdraw_insurance(ctx: Context<WithdrawInsurance>, shares_to_burn: u64) -> Result<()> {
    require!(shares_to_burn > 0, FlatlineError::ZeroLpShares);

    let fund = &mut ctx.accounts.insurance_fund;
    let share = &mut ctx.accounts.insurance_share;

    require!(share.shares >= shares_to_burn, FlatlineError::InsufficientBalance);

    // Enforce 24-hour cooldown from last deposit
    let now = Clock::get()?.unix_timestamp;
    let cooldown_elapsed = now.checked_sub(share.last_deposit)
        .ok_or(FlatlineError::MathUnderflow)?;
    require!(
        cooldown_elapsed >= InsuranceShare::WITHDRAWAL_COOLDOWN_SECS,
        FlatlineError::InsuranceWithdrawalCooldown
    );

    let withdrawal_amount = fund.calculate_withdrawal_amount(shares_to_burn)?;
    require!(withdrawal_amount > 0, FlatlineError::ZeroLpShares);

    // Transfer SOL from vault to user using PDA signer
    let vault_bump = ctx.bumps.insurance_vault;
    let vault_seeds: &[&[u8]] = &[b"insurance_vault", &[vault_bump]];
    let signer_seeds = &[vault_seeds];

    system_program::transfer(
        CpiContext::new_with_signer(
            ctx.accounts.system_program.to_account_info(),
            system_program::Transfer {
                from: ctx.accounts.insurance_vault.to_account_info(),
                to: ctx.accounts.user.to_account_info(),
            },
            signer_seeds,
        ),
        withdrawal_amount,
    )?;

    // Update fund state
    fund.total_deposits = fund.total_deposits
        .checked_sub(withdrawal_amount)
        .ok_or(FlatlineError::MathUnderflow)?;
    fund.total_shares = fund.total_shares
        .checked_sub(shares_to_burn)
        .ok_or(FlatlineError::MathUnderflow)?;

    // Update user share
    share.shares = share.shares
        .checked_sub(shares_to_burn)
        .ok_or(FlatlineError::MathUnderflow)?;
    share.cumulative_withdrawals = share.cumulative_withdrawals
        .checked_add(withdrawal_amount)
        .ok_or(FlatlineError::MathOverflow)?;

    emit!(InsuranceFundWithdraw {
        user: ctx.accounts.user.key(),
        shares_burned: shares_to_burn,
        amount: withdrawal_amount,
        total_shares: fund.total_shares,
        total_deposits: fund.total_deposits,
        timestamp: now,
    });

    msg!("Insurance withdrawal: {} shares burned, {} lamports returned", shares_to_burn, withdrawal_amount);
    Ok(())
}

// ---- Route Insurance Fees ------------------------------------------------------

#[derive(Accounts)]
pub struct RouteInsuranceFees<'info> {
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

    /// CHECK: LP vault PDA
    #[account(
        mut,
        seeds = [b"lp_vault"],
        bump
    )]
    pub lp_vault: AccountInfo<'info>,

    #[account(
        mut,
        seeds = [InsuranceFund::SEED],
        bump = insurance_fund.bump
    )]
    pub insurance_fund: Account<'info, InsuranceFund>,

    /// CHECK: Insurance vault PDA
    #[account(
        mut,
        seeds = [b"insurance_vault"],
        bump
    )]
    pub insurance_vault: AccountInfo<'info>,

    pub system_program: Program<'info, System>,
}

pub fn route_insurance_fees(ctx: Context<RouteInsuranceFees>) -> Result<()> {
    let lp_pool = &mut ctx.accounts.lp_pool;
    let fund = &mut ctx.accounts.insurance_fund;

    let amount = lp_pool.pending_insurance_fees;
    if amount == 0 {
        return Ok(());
    }

    // Zero out pending fees BEFORE transfer (CEI pattern)
    lp_pool.pending_insurance_fees = 0;

    // PDA-signed transfer from LP vault to insurance vault
    let vault_bump = ctx.bumps.lp_vault;
    let vault_seeds: &[&[u8]] = &[b"lp_vault", &[vault_bump]];
    let signer_seeds = &[vault_seeds];

    system_program::transfer(
        CpiContext::new_with_signer(
            ctx.accounts.system_program.to_account_info(),
            system_program::Transfer {
                from: ctx.accounts.lp_vault.to_account_info(),
                to: ctx.accounts.insurance_vault.to_account_info(),
            },
            signer_seeds,
        ),
        amount,
    )?;

    // Increase insurance fund total_deposits (this makes each share worth more)
    fund.total_deposits = fund.total_deposits
        .checked_add(amount)
        .ok_or(FlatlineError::MathOverflow)?;
    fund.cumulative_fees_received = fund.cumulative_fees_received
        .checked_add(amount)
        .ok_or(FlatlineError::MathOverflow)?;

    emit!(InsuranceFeesRouted {
        admin: ctx.accounts.admin.key(),
        amount,
        total_deposits: fund.total_deposits,
        cumulative_fees: fund.cumulative_fees_received,
        timestamp: Clock::get()?.unix_timestamp,
    });

    msg!("Insurance fees routed: {} lamports", amount);
    Ok(())
}
