use anchor_lang::prelude::*;
use crate::state::{Config, LpPool};
use crate::events::ConfigUpdated;

#[derive(Accounts)]
pub struct InitializeConfig<'info> {
    #[account(mut)]
    pub admin: Signer<'info>,

    #[account(
        init,
        payer = admin,
        space = 8 + Config::INIT_SPACE,
        seeds = [Config::SEED],
        bump
    )]
    pub config: Account<'info, Config>,

    #[account(
        init,
        payer = admin,
        space = 8 + LpPool::INIT_SPACE,
        seeds = [LpPool::SEED],
        bump
    )]
    pub lp_pool: Account<'info, LpPool>,

    /// CHECK: This is the LP vault PDA that will hold SOL
    #[account(
        seeds = [b"lp_vault"],
        bump
    )]
    pub lp_vault: AccountInfo<'info>,

    /// CHECK: Treasury account for fee collection
    pub treasury: AccountInfo<'info>,

    /// CHECK: Insurance fund account
    pub insurance_fund: AccountInfo<'info>,

    /// CHECK: Pyth SOL/USD price feed account
    pub pyth_sol_usd_feed: AccountInfo<'info>,

    pub system_program: Program<'info, System>,
}

pub fn initialize_config(ctx: Context<InitializeConfig>) -> Result<()> {
    let config = &mut ctx.accounts.config;
    let lp_pool = &mut ctx.accounts.lp_pool;

    // Initialize config with defaults
    config.admin = ctx.accounts.admin.key();
    config.treasury = ctx.accounts.treasury.key();
    config.insurance_fund = ctx.accounts.insurance_fund.key();
    config.pyth_sol_usd_feed = ctx.accounts.pyth_sol_usd_feed.key();

    // Default settings
    config.max_price_staleness_secs = 10;
    config.max_position_size_usd = 50_000_000; // $50 in microUSD (streak-gated)
    config.lp_fee_bps = 7000;       // 70%
    config.treasury_fee_bps = 2500; // 25%
    config.insurance_fee_bps = 500; // 5%
    config.trading_fee_bps = 50;    // 0.5%
    config.liquidator_reward_bps = 500; // 5%
    config.is_paused = false;
    config.bump = ctx.bumps.config;

    // Phase 1: Spread
    config.spread_bps = 10; // 0.1% default

    // Phase 2: Dynamic fees (disabled by default)
    config.dynamic_fee_enabled = false;
    config.min_dynamic_fee_bps = 25;   // 0.25%
    config.max_dynamic_fee_bps = 200;  // 2.0%
    config.low_util_threshold_bps = 3000;  // 30%
    config.high_util_threshold_bps = 8000; // 80%

    // Phase 3: Funding rates (disabled by default)
    config.funding_rate_enabled = false;
    config.max_funding_rate_bps = 10;  // 0.1% per interval
    config.funding_interval_secs = 3600; // 1 hour

    // Phase 4: Fee adjustor (unset = default Pubkey)
    config.fee_adjustor = Pubkey::default();

    config._reserved = [0; 14];

    // Initialize LP pool
    lp_pool.total_liquidity = 0;
    lp_pool.total_shares = 0;
    lp_pool.unrealized_pnl = 0;
    lp_pool.pending_fees = 0;
    lp_pool.cumulative_lp_fees = 0;
    lp_pool.open_positions = 0;
    lp_pool.total_volume_usd = 0;
    lp_pool.reserved_liquidity = 0;
    lp_pool.pending_treasury_fees = 0;
    lp_pool.pending_insurance_fees = 0;
    lp_pool.bump = ctx.bumps.lp_pool;
    lp_pool._reserved = [0; 40];

    emit!(ConfigUpdated {
        admin: config.admin,
        field: "initialized".to_string(),
        timestamp: Clock::get()?.unix_timestamp,
    });

    msg!("FLAT LINE protocol initialized");
    msg!("Config PDA: {}", ctx.accounts.config.key());
    msg!("LP Pool PDA: {}", ctx.accounts.lp_pool.key());
    msg!("LP Vault PDA: {}", ctx.accounts.lp_vault.key());

    Ok(())
}

#[derive(Accounts)]
pub struct UpdateConfig<'info> {
    #[account(mut)]
    pub admin: Signer<'info>,

    #[account(
        mut,
        seeds = [Config::SEED],
        bump = config.bump,
        constraint = config.admin == admin.key() @ crate::errors::FlatlineError::InvalidAuthority
    )]
    pub config: Account<'info, Config>,
}

#[derive(AnchorSerialize, AnchorDeserialize)]
pub struct UpdateConfigParams {
    pub max_price_staleness_secs: Option<u8>,
    pub max_position_size_usd: Option<u64>,
    pub trading_fee_bps: Option<u16>,
    pub liquidator_reward_bps: Option<u16>,
    pub is_paused: Option<bool>,
    pub new_admin: Option<Pubkey>,
    pub new_treasury: Option<Pubkey>,
    // Phase 1: Spread
    pub spread_bps: Option<u16>,
    // Phase 2: Dynamic fees
    pub dynamic_fee_enabled: Option<bool>,
    pub min_dynamic_fee_bps: Option<u16>,
    pub max_dynamic_fee_bps: Option<u16>,
    pub low_util_threshold_bps: Option<u16>,
    pub high_util_threshold_bps: Option<u16>,
    // Phase 3: Funding rates
    pub funding_rate_enabled: Option<bool>,
    pub max_funding_rate_bps: Option<u16>,
    pub funding_interval_secs: Option<u32>,
    // Phase 4: Fee adjustor
    pub fee_adjustor: Option<Pubkey>,
}

pub fn update_config(ctx: Context<UpdateConfig>, params: UpdateConfigParams) -> Result<()> {
    let config = &mut ctx.accounts.config;

    // H-04: Add bounds validation on config parameters
    if let Some(v) = params.max_price_staleness_secs {
        // Max staleness: 120 seconds for devnet (wallet signing delays), tighten for mainnet
        require!(v >= 1 && v <= 120, crate::errors::FlatlineError::InvalidConfigValue);
        config.max_price_staleness_secs = v;
    }
    if let Some(v) = params.max_position_size_usd {
        config.max_position_size_usd = v;
    }
    if let Some(v) = params.trading_fee_bps {
        // Max trading fee 10% (1000 bps)
        require!(v <= 1000, crate::errors::FlatlineError::InvalidConfigValue);
        config.trading_fee_bps = v;
    }
    if let Some(v) = params.liquidator_reward_bps {
        // Max liquidator reward 20% (2000 bps)
        require!(v <= 2000, crate::errors::FlatlineError::InvalidConfigValue);
        config.liquidator_reward_bps = v;
    }
    if let Some(v) = params.is_paused {
        config.is_paused = v;
    }
    if let Some(v) = params.new_admin {
        config.admin = v;
    }
    if let Some(v) = params.new_treasury {
        config.treasury = v;
    }

    // Phase 1: Spread
    if let Some(v) = params.spread_bps {
        require!(v <= 200, crate::errors::FlatlineError::InvalidConfigValue);
        config.spread_bps = v;
    }

    // Phase 2: Dynamic fees
    if let Some(v) = params.dynamic_fee_enabled {
        config.dynamic_fee_enabled = v;
    }
    if let Some(v) = params.min_dynamic_fee_bps {
        require!(v <= 1000, crate::errors::FlatlineError::InvalidConfigValue);
        config.min_dynamic_fee_bps = v;
    }
    if let Some(v) = params.max_dynamic_fee_bps {
        require!(v <= 2000, crate::errors::FlatlineError::InvalidConfigValue);
        config.max_dynamic_fee_bps = v;
    }
    if let Some(v) = params.low_util_threshold_bps {
        require!(v <= 10000, crate::errors::FlatlineError::InvalidConfigValue);
        config.low_util_threshold_bps = v;
    }
    if let Some(v) = params.high_util_threshold_bps {
        require!(v <= 10000, crate::errors::FlatlineError::InvalidConfigValue);
        config.high_util_threshold_bps = v;
    }

    // Cross-validate: low must be strictly less than high when dynamic fees are enabled
    if config.low_util_threshold_bps >= config.high_util_threshold_bps
        && config.dynamic_fee_enabled
    {
        return Err(crate::errors::FlatlineError::InvalidConfigValue.into());
    }

    // Phase 3: Funding rates
    if let Some(v) = params.funding_rate_enabled {
        config.funding_rate_enabled = v;
    }
    if let Some(v) = params.max_funding_rate_bps {
        require!(v <= 500, crate::errors::FlatlineError::InvalidConfigValue);
        config.max_funding_rate_bps = v;
    }
    if let Some(v) = params.funding_interval_secs {
        require!(v >= 60 && v <= 86400, crate::errors::FlatlineError::InvalidConfigValue);
        config.funding_interval_secs = v;
    }

    // Phase 4: Fee adjustor
    if let Some(v) = params.fee_adjustor {
        config.fee_adjustor = v;
    }

    emit!(ConfigUpdated {
        admin: ctx.accounts.admin.key(),
        field: "updated".to_string(),
        timestamp: Clock::get()?.unix_timestamp,
    });

    Ok(())
}
