use anchor_lang::prelude::*;
use crate::state::{Config, AssetRegistry, AssetConfig, AssetReservation, AssetCategory, MarketHours};
use crate::events::{AssetAdded, AssetUpdated, AssetDisabledEvent};
use crate::errors::FlatlineError;

// ─── Initialize Asset Registry ───────────────────────────────────────────────

#[derive(Accounts)]
pub struct InitializeAssetRegistry<'info> {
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
        space = 8 + AssetRegistry::INIT_SPACE,
        seeds = [AssetRegistry::SEED],
        bump
    )]
    pub asset_registry: Account<'info, AssetRegistry>,

    pub system_program: Program<'info, System>,
}

pub fn initialize_asset_registry(ctx: Context<InitializeAssetRegistry>) -> Result<()> {
    let registry = &mut ctx.accounts.asset_registry;

    registry.total_assets = 0;
    registry.next_asset_id = 0;
    registry.enabled_assets = 0;
    registry.bump = ctx.bumps.asset_registry;
    registry._reserved = [0; 64];

    msg!("Asset registry initialized");
    Ok(())
}

// ─── Add Asset ───────────────────────────────────────────────────────────────

#[derive(AnchorSerialize, AnchorDeserialize)]
pub struct AddAssetParams {
    pub feed_id: [u8; 32],
    pub symbol: [u8; 8],
    pub name: [u8; 32],
    pub category: u8,
    pub max_exposure_bps: u16,
    pub max_leverage: u16,
    pub max_confidence_bps: u16,
    pub trading_fee_bps_override: u16,
    pub market_hours: MarketHoursParam,
}

#[derive(AnchorSerialize, AnchorDeserialize)]
pub struct MarketHoursParam {
    pub has_market_hours: bool,
    pub open_hour: u8,
    pub close_hour: u8,
    pub trading_days: u8,
}

#[derive(Accounts)]
pub struct AddAsset<'info> {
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
        seeds = [AssetRegistry::SEED],
        bump = asset_registry.bump
    )]
    pub asset_registry: Account<'info, AssetRegistry>,

    #[account(
        init,
        payer = admin,
        space = 8 + AssetConfig::INIT_SPACE,
        seeds = [AssetConfig::SEED, &asset_registry.next_asset_id.to_le_bytes()],
        bump
    )]
    pub asset_config: Account<'info, AssetConfig>,

    #[account(
        init,
        payer = admin,
        space = 8 + AssetReservation::INIT_SPACE,
        seeds = [AssetReservation::SEED, &asset_registry.next_asset_id.to_le_bytes()],
        bump
    )]
    pub asset_reservation: Account<'info, AssetReservation>,

    pub system_program: Program<'info, System>,
}

pub fn add_asset(ctx: Context<AddAsset>, params: AddAssetParams) -> Result<()> {
    // Validate params
    require!(params.max_exposure_bps <= 10000, FlatlineError::InvalidConfigValue);
    require!(params.max_leverage > 0, FlatlineError::InvalidConfigValue);
    require!(params.max_confidence_bps > 0 && params.max_confidence_bps <= 1000, FlatlineError::InvalidConfigValue);
    require!(params.trading_fee_bps_override <= 1000, FlatlineError::InvalidConfigValue);

    let category = AssetCategory::from_u8(params.category)
        .ok_or(FlatlineError::InvalidConfigValue)?;

    // Validate market hours
    if params.market_hours.has_market_hours {
        require!(params.market_hours.open_hour < 24, FlatlineError::InvalidConfigValue);
        require!(params.market_hours.close_hour < 24, FlatlineError::InvalidConfigValue);
    }

    let registry = &mut ctx.accounts.asset_registry;
    let asset_id = registry.next_asset_id;

    // Initialize AssetConfig
    let asset_config = &mut ctx.accounts.asset_config;
    let clock = Clock::get()?;

    asset_config.asset_id = asset_id;
    asset_config.feed_id = params.feed_id;
    asset_config.symbol = params.symbol;
    asset_config.name = params.name;
    asset_config.category = category;
    asset_config.is_enabled = true;
    asset_config.max_exposure_bps = params.max_exposure_bps;
    asset_config.trading_fee_bps_override = params.trading_fee_bps_override;
    asset_config.max_leverage = params.max_leverage;
    asset_config.max_confidence_bps = params.max_confidence_bps;
    asset_config.market_hours = MarketHours {
        has_market_hours: params.market_hours.has_market_hours,
        open_hour: params.market_hours.open_hour,
        close_hour: params.market_hours.close_hour,
        trading_days: params.market_hours.trading_days,
    };
    asset_config.created_at = clock.unix_timestamp;
    asset_config.updated_at = clock.unix_timestamp;
    asset_config.bump = ctx.bumps.asset_config;
    asset_config.spread_bps_override = 0;
    asset_config.last_fee_adjustment = 0;
    asset_config._reserved = [0; 22];

    // Initialize AssetReservation
    let reservation = &mut ctx.accounts.asset_reservation;
    reservation.asset_id = asset_id;
    reservation.reserved_liquidity = 0;
    reservation.open_positions = 0;
    reservation.total_volume_usd = 0;
    reservation.bump = ctx.bumps.asset_reservation;
    reservation.long_exposure = 0;
    reservation.short_exposure = 0;
    reservation.cumulative_funding_index = 0;
    reservation.last_funding_update = 0;

    // Update registry
    registry.next_asset_id = registry.next_asset_id
        .checked_add(1)
        .ok_or(FlatlineError::MathOverflow)?;
    registry.total_assets = registry.total_assets
        .checked_add(1)
        .ok_or(FlatlineError::MathOverflow)?;
    registry.enabled_assets = registry.enabled_assets
        .checked_add(1)
        .ok_or(FlatlineError::MathOverflow)?;

    emit!(AssetAdded {
        asset_id,
        symbol: params.symbol,
        category: params.category,
    });

    msg!("Asset added: id={}, category={}", asset_id, params.category);
    Ok(())
}

// ─── Update Asset ────────────────────────────────────────────────────────────

#[derive(AnchorSerialize, AnchorDeserialize)]
pub struct UpdateAssetParams {
    pub is_enabled: Option<bool>,
    pub max_exposure_bps: Option<u16>,
    pub max_leverage: Option<u16>,
    pub max_confidence_bps: Option<u16>,
    pub trading_fee_bps_override: Option<u16>,
    pub market_hours: Option<MarketHoursParam>,
    /// Phase 1: Per-asset spread override (0 = use global)
    pub spread_bps_override: Option<u16>,
}

#[derive(Accounts)]
#[instruction(asset_id: u16)]
pub struct UpdateAsset<'info> {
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
        seeds = [AssetRegistry::SEED],
        bump = asset_registry.bump
    )]
    pub asset_registry: Account<'info, AssetRegistry>,

    #[account(
        mut,
        seeds = [AssetConfig::SEED, &asset_id.to_le_bytes()],
        bump = asset_config.bump,
    )]
    pub asset_config: Account<'info, AssetConfig>,
}

pub fn update_asset(
    ctx: Context<UpdateAsset>,
    _asset_id: u16,
    params: UpdateAssetParams,
) -> Result<()> {
    let asset_config = &mut ctx.accounts.asset_config;
    let registry = &mut ctx.accounts.asset_registry;
    let clock = Clock::get()?;
    let was_enabled = asset_config.is_enabled;

    if let Some(v) = params.is_enabled {
        asset_config.is_enabled = v;
        // Update enabled count
        if was_enabled && !v {
            registry.enabled_assets = registry.enabled_assets.saturating_sub(1);
        } else if !was_enabled && v {
            registry.enabled_assets = registry.enabled_assets
                .checked_add(1)
                .ok_or(FlatlineError::MathOverflow)?;
        }
    }

    if let Some(v) = params.max_exposure_bps {
        require!(v <= 10000, FlatlineError::InvalidConfigValue);
        asset_config.max_exposure_bps = v;
    }

    if let Some(v) = params.max_leverage {
        require!(v > 0, FlatlineError::InvalidConfigValue);
        asset_config.max_leverage = v;
    }

    if let Some(v) = params.max_confidence_bps {
        require!(v > 0 && v <= 1000, FlatlineError::InvalidConfigValue);
        asset_config.max_confidence_bps = v;
    }

    if let Some(v) = params.trading_fee_bps_override {
        require!(v <= 1000, FlatlineError::InvalidConfigValue);
        asset_config.trading_fee_bps_override = v;
    }

    if let Some(mh) = params.market_hours {
        if mh.has_market_hours {
            require!(mh.open_hour < 24, FlatlineError::InvalidConfigValue);
            require!(mh.close_hour < 24, FlatlineError::InvalidConfigValue);
        }
        asset_config.market_hours = MarketHours {
            has_market_hours: mh.has_market_hours,
            open_hour: mh.open_hour,
            close_hour: mh.close_hour,
            trading_days: mh.trading_days,
        };
    }

    // Phase 1: Spread override
    if let Some(v) = params.spread_bps_override {
        require!(v <= 200, FlatlineError::InvalidConfigValue);
        asset_config.spread_bps_override = v;
    }

    asset_config.updated_at = clock.unix_timestamp;

    emit!(AssetUpdated {
        asset_id: asset_config.asset_id,
        is_enabled: asset_config.is_enabled,
    });

    Ok(())
}

// ─── Disable Asset ───────────────────────────────────────────────────────────

#[derive(Accounts)]
#[instruction(asset_id: u16)]
pub struct DisableAsset<'info> {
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
        seeds = [AssetRegistry::SEED],
        bump = asset_registry.bump
    )]
    pub asset_registry: Account<'info, AssetRegistry>,

    #[account(
        mut,
        seeds = [AssetConfig::SEED, &asset_id.to_le_bytes()],
        bump = asset_config.bump,
    )]
    pub asset_config: Account<'info, AssetConfig>,
}

pub fn disable_asset(ctx: Context<DisableAsset>, _asset_id: u16) -> Result<()> {
    let asset_config = &mut ctx.accounts.asset_config;
    let registry = &mut ctx.accounts.asset_registry;

    if asset_config.is_enabled {
        asset_config.is_enabled = false;
        registry.enabled_assets = registry.enabled_assets.saturating_sub(1);

        let clock = Clock::get()?;
        asset_config.updated_at = clock.unix_timestamp;

        emit!(AssetDisabledEvent {
            asset_id: asset_config.asset_id,
        });

        msg!("Asset {} disabled", asset_config.asset_id);
    }

    Ok(())
}

// ─── Adjust Asset Fees (Phase 4: Fee Adjustor / ML) ────────────────────────

#[derive(AnchorSerialize, AnchorDeserialize)]
pub struct AdjustAssetFeesParams {
    /// New spread override (None = don't change)
    pub spread_bps_override: Option<u16>,
    /// New trading fee override (None = don't change)
    pub trading_fee_bps_override: Option<u16>,
}

#[derive(Accounts)]
#[instruction(asset_id: u16)]
pub struct AdjustAssetFees<'info> {
    /// The fee_adjustor authority (ML backend key)
    pub fee_adjustor: Signer<'info>,

    #[account(
        seeds = [Config::SEED],
        bump = config.bump,
        constraint = config.fee_adjustor == fee_adjustor.key() @ FlatlineError::InvalidFeeAdjustor
    )]
    pub config: Account<'info, Config>,

    #[account(
        mut,
        seeds = [AssetConfig::SEED, &asset_id.to_le_bytes()],
        bump = asset_config.bump,
    )]
    pub asset_config: Account<'info, AssetConfig>,
}

/// Adjusts per-asset fees within safety bounds. Rate-of-change limit: ±50 bps per call.
/// Cooldown: 3600 seconds between adjustments per asset.
pub fn adjust_asset_fees(
    ctx: Context<AdjustAssetFees>,
    _asset_id: u16,
    params: AdjustAssetFeesParams,
) -> Result<()> {
    let asset_config = &mut ctx.accounts.asset_config;
    let clock = Clock::get()?;

    // Enforce cooldown (Decision A4: 3600 seconds)
    let elapsed = clock.unix_timestamp
        .checked_sub(asset_config.last_fee_adjustment)
        .ok_or(FlatlineError::MathUnderflow)?;
    require!(elapsed >= 3600, FlatlineError::FeeAdjustmentCooldown);

    const MAX_CHANGE_BPS: u16 = 50;

    // Adjust spread if requested
    if let Some(new_spread) = params.spread_bps_override {
        // Absolute bounds
        require!(new_spread <= 200, FlatlineError::InvalidConfigValue);
        // Rate-of-change limit
        let diff = if new_spread > asset_config.spread_bps_override {
            new_spread - asset_config.spread_bps_override
        } else {
            asset_config.spread_bps_override - new_spread
        };
        require!(diff <= MAX_CHANGE_BPS, FlatlineError::FeeAdjustmentTooLarge);
        asset_config.spread_bps_override = new_spread;
    }

    // Adjust trading fee if requested
    if let Some(new_fee) = params.trading_fee_bps_override {
        // Absolute bounds
        require!(new_fee <= 500, FlatlineError::InvalidConfigValue);
        // Rate-of-change limit
        let diff = if new_fee > asset_config.trading_fee_bps_override {
            new_fee - asset_config.trading_fee_bps_override
        } else {
            asset_config.trading_fee_bps_override - new_fee
        };
        require!(diff <= MAX_CHANGE_BPS, FlatlineError::FeeAdjustmentTooLarge);
        asset_config.trading_fee_bps_override = new_fee;
    }

    asset_config.last_fee_adjustment = clock.unix_timestamp;
    asset_config.updated_at = clock.unix_timestamp;

    emit!(AssetUpdated {
        asset_id: asset_config.asset_id,
        is_enabled: asset_config.is_enabled,
    });

    msg!("Asset {} fees adjusted by fee_adjustor", asset_config.asset_id);
    Ok(())
}
