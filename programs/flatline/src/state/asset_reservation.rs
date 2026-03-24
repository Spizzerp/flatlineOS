use anchor_lang::prelude::*;
use crate::errors::FlatlineError;

/// Per-asset reserved liquidity tracking PDA
/// Seeds: ["asset_reservation", &asset_id.to_le_bytes()]
///
/// This replaces the hardcoded reserved_sol/eth/btc fields in LpPool,
/// allowing unlimited dynamic assets.
#[account]
#[derive(InitSpace)]
pub struct AssetReservation {
    /// Asset ID this reservation tracks
    pub asset_id: u16,

    /// Total reserved liquidity for this asset's open positions
    pub reserved_liquidity: u64,

    /// Count of open positions for this asset
    pub open_positions: u32,

    /// Per-asset cumulative volume in USD (scaled by 1e6)
    pub total_volume_usd: u128,

    /// Bump seed for PDA derivation
    pub bump: u8,

    // ── Phase 3: Funding rate tracking ───────────────────────────────────
    /// Total long exposure (sum of collateral for long positions)
    pub long_exposure: u64,
    /// Total short exposure (sum of collateral for short positions)
    pub short_exposure: u64,
    /// Cumulative funding index (scaled by 1e6, positive = longs pay)
    pub cumulative_funding_index: i64,
    /// Timestamp of last funding index update
    pub last_funding_update: i64,
    // All 32 reserved bytes used: 8 + 8 + 8 + 8 = 32
}

impl AssetReservation {
    pub const SEED: &'static [u8] = b"asset_reservation";

    /// Check if reserving `amount` would exceed the per-asset exposure cap
    pub fn can_reserve(
        &self,
        amount: u64,
        total_pool_liquidity: u64,
        max_exposure_bps: u16,
    ) -> Result<bool> {
        let new_reserved = self.reserved_liquidity
            .checked_add(amount)
            .ok_or(FlatlineError::MathOverflow)?;

        let max_per_asset = (total_pool_liquidity as u128)
            .checked_mul(max_exposure_bps as u128)
            .ok_or(FlatlineError::MathOverflow)?
            .checked_div(10000)
            .ok_or(FlatlineError::MathOverflow)? as u64;

        Ok(new_reserved <= max_per_asset)
    }

    /// Reserve liquidity for a new position
    pub fn reserve(&mut self, amount: u64) -> Result<()> {
        self.reserved_liquidity = self.reserved_liquidity
            .checked_add(amount)
            .ok_or(FlatlineError::MathOverflow)?;
        self.open_positions = self.open_positions
            .checked_add(1)
            .ok_or(FlatlineError::MathOverflow)?;
        Ok(())
    }

    /// Release reserved liquidity when a position closes
    pub fn release(&mut self, amount: u64) -> Result<()> {
        self.reserved_liquidity = self.reserved_liquidity
            .checked_sub(amount)
            .ok_or(FlatlineError::MathUnderflow)?;
        self.open_positions = self.open_positions
            .checked_sub(1)
            .ok_or(FlatlineError::MathUnderflow)?;
        Ok(())
    }

    /// Add to volume tracking
    pub fn add_volume(&mut self, volume_usd: u128) -> Result<()> {
        self.total_volume_usd = self.total_volume_usd
            .checked_add(volume_usd)
            .ok_or(FlatlineError::MathOverflow)?;
        Ok(())
    }
}
