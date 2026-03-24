use anchor_lang::prelude::*;
use crate::errors::FlatlineError;

/// Global protocol configuration account
/// Seeds: ["config"]
#[account]
#[derive(InitSpace)]
pub struct Config {
    /// Protocol admin who can update settings
    pub admin: Pubkey,

    /// Treasury address for fee collection (25% of fees)
    pub treasury: Pubkey,

    /// Insurance fund address (5% of fees)
    pub insurance_fund: Pubkey,

    /// Pyth SOL/USD price feed account
    pub pyth_sol_usd_feed: Pubkey,

    /// Maximum allowed price staleness in seconds (default: 2)
    pub max_price_staleness_secs: u8,

    /// Maximum position size in USD (scaled by 1e6, default: 5_000_000 = $5)
    pub max_position_size_usd: u64,

    /// LP fee share in basis points (default: 7000 = 70%)
    pub lp_fee_bps: u16,

    /// Treasury fee share in basis points (default: 2500 = 25%)
    pub treasury_fee_bps: u16,

    /// Insurance fee share in basis points (default: 500 = 5%)
    pub insurance_fee_bps: u16,

    /// Trading fee in basis points (default: 50 = 0.5%)
    pub trading_fee_bps: u16,

    /// Liquidator reward in basis points of collateral (default: 500 = 5%)
    pub liquidator_reward_bps: u16,

    /// Whether protocol is paused
    pub is_paused: bool,

    /// Bump seed for PDA derivation
    pub bump: u8,

    // ── Phase 1: Spread ──────────────────────────────────────────────────
    /// Spread markup in basis points applied to oracle price (default 10 = 0.1%)
    pub spread_bps: u16,

    // ── Phase 2: Dynamic Fees ────────────────────────────────────────────
    /// Whether dynamic utilization-based fees are enabled
    pub dynamic_fee_enabled: bool,
    /// Minimum dynamic fee in basis points (default 25 = 0.25%)
    pub min_dynamic_fee_bps: u16,
    /// Maximum dynamic fee in basis points (default 200 = 2.0%)
    pub max_dynamic_fee_bps: u16,
    /// Low utilization threshold in basis points (default 3000 = 30%)
    pub low_util_threshold_bps: u16,
    /// High utilization threshold in basis points (default 8000 = 80%)
    pub high_util_threshold_bps: u16,

    // ── Phase 3: Funding Rates ───────────────────────────────────────────
    /// Whether funding rates are enabled
    pub funding_rate_enabled: bool,
    /// Maximum funding rate in basis points per interval (default 10 = 0.1%)
    pub max_funding_rate_bps: u16,
    /// Funding interval in seconds (default 3600 = 1 hour)
    pub funding_interval_secs: u32,

    // ── Phase 4: Fee Adjustor ────────────────────────────────────────────
    /// Authorized key that can adjust per-asset fees within bounds (ML backend)
    pub fee_adjustor: Pubkey,

    /// Reserved for future use
    /// Original 64 bytes - 2 (spread) - 9 (dynamic fee) - 7 (funding) - 32 (adjustor) = 14
    pub _reserved: [u8; 14],
}

/// Apply spread to oracle price based on position side and action.
/// Direction matrix (protocol always benefits):
///   Long  open  = buying  → price goes UP   (worse entry for trader)
///   Long  close = selling → price goes DOWN  (worse exit for trader)
///   Short open  = selling → price goes DOWN  (worse entry for trader)
///   Short close = buying  → price goes UP    (worse exit for trader)
pub fn apply_spread(
    price: i64,
    spread_bps: u16,
    side: crate::state::PositionSide,
    is_opening: bool,
) -> Result<i64> {
    if spread_bps == 0 {
        return Ok(price);
    }

    let spread_amount = (price.unsigned_abs() as u128)
        .checked_mul(spread_bps as u128)
        .ok_or(FlatlineError::MathOverflow)?
        .checked_div(10000)
        .ok_or(FlatlineError::MathOverflow)? as i64;

    let price_up = price.checked_add(spread_amount)
        .ok_or(FlatlineError::MathOverflow)?;
    let price_down = price.checked_sub(spread_amount)
        .ok_or(FlatlineError::MathUnderflow)?;

    match (side, is_opening) {
        (crate::state::PositionSide::Long, true)   => Ok(price_up),    // worse entry for long
        (crate::state::PositionSide::Long, false)   => Ok(price_down),  // worse exit for long
        (crate::state::PositionSide::Short, true)  => Ok(price_down),  // worse entry for short
        (crate::state::PositionSide::Short, false)  => Ok(price_up),    // worse exit for short
    }
}

impl Config {
    pub const SEED: &'static [u8] = b"config";

    /// Calculate the dynamic fee based on pool utilization.
    /// Linear interpolation between min and max fee based on utilization thresholds.
    pub fn calculate_dynamic_fee(
        &self,
        total_liquidity: u64,
        reserved_liquidity: u64,
        asset_fee_override: u16,
    ) -> Result<u16> {
        if !self.dynamic_fee_enabled {
            // Fall back to static fee (asset override or global)
            return Ok(if asset_fee_override > 0 {
                asset_fee_override
            } else {
                self.trading_fee_bps
            });
        }

        if total_liquidity == 0 {
            return Ok(self.max_dynamic_fee_bps);
        }

        // utilization_bps = reserved / total * 10000
        let utilization_bps = (reserved_liquidity as u128)
            .checked_mul(10000)
            .ok_or(FlatlineError::MathOverflow)?
            .checked_div(total_liquidity as u128)
            .ok_or(FlatlineError::MathOverflow)? as u16;

        let dynamic_fee = if utilization_bps <= self.low_util_threshold_bps {
            self.min_dynamic_fee_bps
        } else if utilization_bps >= self.high_util_threshold_bps {
            self.max_dynamic_fee_bps
        } else {
            // Linear interpolation
            let range_util = self.high_util_threshold_bps
                .checked_sub(self.low_util_threshold_bps)
                .ok_or(FlatlineError::MathUnderflow)? as u32;
            let range_fee = self.max_dynamic_fee_bps
                .checked_sub(self.min_dynamic_fee_bps)
                .ok_or(FlatlineError::MathUnderflow)? as u32;
            let util_above_low = utilization_bps
                .checked_sub(self.low_util_threshold_bps)
                .ok_or(FlatlineError::MathUnderflow)? as u32;

            let interpolated = self.min_dynamic_fee_bps as u32
                + (util_above_low * range_fee / range_util);
            interpolated as u16
        };

        // Per-asset override acts as floor
        let floor = if asset_fee_override > 0 { asset_fee_override } else { 0 };
        Ok(dynamic_fee.max(floor))
    }

    /// Calculate fee split for a given total fee amount
    /// Returns (lp_share, treasury_share, insurance_share)
    pub fn calculate_fee_split(&self, total_fee: u64) -> Result<(u64, u64, u64)> {
        let total_bps = self.lp_fee_bps as u64 + self.treasury_fee_bps as u64 + self.insurance_fee_bps as u64;

        // Prevent division by zero if all fee bps are set to 0
        if total_bps == 0 {
            return Err(FlatlineError::FeeCalculationError.into());
        }

        let lp_share = (total_fee as u128)
            .checked_mul(self.lp_fee_bps as u128)
            .ok_or(FlatlineError::FeeCalculationError)?
            .checked_div(total_bps as u128)
            .ok_or(FlatlineError::FeeCalculationError)? as u64;

        let treasury_share = (total_fee as u128)
            .checked_mul(self.treasury_fee_bps as u128)
            .ok_or(FlatlineError::FeeCalculationError)?
            .checked_div(total_bps as u128)
            .ok_or(FlatlineError::FeeCalculationError)? as u64;

        // Insurance gets remainder to avoid rounding errors
        let insurance_share = total_fee
            .checked_sub(lp_share)
            .ok_or(FlatlineError::FeeCalculationError)?
            .checked_sub(treasury_share)
            .ok_or(FlatlineError::FeeCalculationError)?;

        Ok((lp_share, treasury_share, insurance_share))
    }

    /// Validate leverage tier (100x, 500x, 1000x)
    pub fn is_valid_leverage(leverage: u16) -> bool {
        matches!(leverage, 100 | 500 | 1000)
    }

    /// Validate position size ($1, $5, $10, $15, $20, $25, $50)
    pub fn is_valid_position_size(size_usd: u64) -> bool {
        // Scaled by 1e6: 1_000_000 = $1, 5_000_000 = $5, etc.
        matches!(size_usd, 1_000_000 | 5_000_000 | 10_000_000 | 15_000_000 | 20_000_000 | 25_000_000 | 50_000_000)
    }
}
