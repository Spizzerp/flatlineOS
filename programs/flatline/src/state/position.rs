use anchor_lang::prelude::*;
use crate::errors::FlatlineError;

/// Side of a position
#[derive(AnchorSerialize, AnchorDeserialize, Clone, Copy, PartialEq, Eq, InitSpace)]
pub enum PositionSide {
    Long = 0,
    Short = 1,
}

impl PositionSide {
    pub fn from_u8(value: u8) -> Option<Self> {
        match value {
            0 => Some(PositionSide::Long),
            1 => Some(PositionSide::Short),
            _ => None,
        }
    }

    pub fn to_u8(&self) -> u8 {
        match self {
            PositionSide::Long => 0,
            PositionSide::Short => 1,
        }
    }
}

/// Individual trading position account
/// Seeds: ["position", user, nonce]
#[account]
#[derive(InitSpace)]
pub struct Position {
    /// Owner of this position
    pub owner: Pubkey,

    /// Nonce to allow multiple positions (currently only 1 allowed)
    pub nonce: u8,

    /// Position side (long = 0, short = 1)
    pub side: PositionSide,

    /// Position size in USD (scaled by 1e6)
    pub size_usd: u64,

    /// Leverage multiplier (100, 500, or 1000)
    pub leverage: u16,

    /// Entry price from Pyth (raw price with exponent)
    pub entry_price: i64,

    /// Pyth price exponent at entry
    pub price_expo: i32,

    /// Liquidation price (calculated at position open)
    pub liquidation_price: i64,

    /// SOL collateral locked (lamports)
    pub collateral: u64,

    /// Maximum potential payout (collateral * leverage)
    /// Used to track reserved liquidity in LP pool
    pub max_potential_payout: u64,

    /// Timestamp when position was opened
    pub open_timestamp: i64,

    /// Is this position currently active
    pub is_active: bool,

    /// Bump seed for PDA derivation
    pub bump: u8,

    /// Asset being traded (dynamic asset ID from AssetRegistry)
    pub asset_id: u16,

    // ── Phase 3: Funding rate ────────────────────────────────────────────
    /// Cumulative funding index at position open time (scaled by 1e6)
    /// 0 = pre-Phase-3 position (skip funding on close)
    pub entry_funding_index: i64,

    /// Reserved for future use
    /// Original 22 bytes - 8 (entry_funding_index) = 14
    pub _reserved: [u8; 14],
}

impl Position {
    pub const SEED: &'static [u8] = b"position";

    /// Calculate current PnL based on current price
    /// Returns (pnl_lamports, pnl_percent_scaled_by_100)
    pub fn calculate_pnl(&self, current_price: i64) -> (i64, i32) {
        if !self.is_active {
            return (0, 0);
        }

        // Calculate price change percentage
        let price_change_bps = match self.side {
            PositionSide::Long => {
                // Long profits when price goes up
                ((current_price as i128 - self.entry_price as i128) * 10000)
                    / self.entry_price as i128
            }
            PositionSide::Short => {
                // Short profits when price goes down
                ((self.entry_price as i128 - current_price as i128) * 10000)
                    / self.entry_price as i128
            }
        };

        // Apply leverage to get leveraged PnL percentage
        let leveraged_pnl_bps = price_change_bps * self.leverage as i128;

        // Convert to percentage scaled by 100 (-10000 = -100%)
        let pnl_percent = (leveraged_pnl_bps / 100) as i32;

        // Calculate actual PnL in lamports
        let pnl_lamports = (self.collateral as i128 * leveraged_pnl_bps / 10000) as i64;

        (pnl_lamports, pnl_percent)
    }

    /// Check if position should be liquidated
    pub fn is_liquidatable(&self, current_price: i64) -> bool {
        if !self.is_active {
            return false;
        }

        match self.side {
            PositionSide::Long => current_price <= self.liquidation_price,
            PositionSide::Short => current_price >= self.liquidation_price,
        }
    }

    /// Calculate liquidation price for a position
    /// Liquidation occurs at -100% PnL
    pub fn calculate_liquidation_price(
        entry_price: i64,
        leverage: u16,
        side: PositionSide,
    ) -> i64 {
        // Price change for -100% PnL = 1/leverage
        // For 100x: 1% price move = 100% PnL move
        // For 500x: 0.2% price move = 100% PnL move
        // For 1000x: 0.1% price move = 100% PnL move

        let price_delta = entry_price / leverage as i64;

        match side {
            PositionSide::Long => entry_price - price_delta,
            PositionSide::Short => entry_price + price_delta,
        }
    }

    /// Calculate required collateral in SOL for a position
    /// Collateral = size_usd / sol_price (converted to lamports)
    pub fn calculate_collateral(size_usd: u64, sol_price: i64, price_expo: i32) -> Result<u64> {
        // size_usd is scaled by 1e6 (microUSD)
        // sol_price is raw Pyth price with exponent
        // We need to calculate: size_usd / sol_price in lamports

        // Normalize price to standard form (price * 10^expo)
        // Then calculate: (size_usd * 10^9) / (price * 10^expo)
        // = (size_usd * 10^9) / (price * 10^expo)
        // = (size_usd * 10^(9-expo)) / price (when expo is negative like -8)

        let price_abs = sol_price.unsigned_abs();

        // size_usd is in microUSD (1e6 scale)
        // We want lamports (1e9 scale)
        // sol_price with expo=-8 means: price * 10^-8 USD per SOL
        // So: lamports = (size_usd * 10^-6) / (sol_price * 10^expo) * 10^9
        //             = size_usd * 10^3 / (sol_price * 10^expo)
        //             = size_usd * 10^(3-expo) / sol_price

        let exponent_adjustment = 3i32 - price_expo; // For expo=-8: 3-(-8) = 11

        let numerator = if exponent_adjustment >= 0 {
            (size_usd as u128) * 10u128.pow(exponent_adjustment as u32)
        } else {
            (size_usd as u128) / 10u128.pow((-exponent_adjustment) as u32)
        };

        let collateral = numerator
            .checked_div(price_abs as u128)
            .ok_or(FlatlineError::MathOverflow)? as u64;

        Ok(collateral)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_liquidation_price_calculation() {
        // $200 SOL, 100x leverage, long
        let entry = 20000000000i64; // $200 with expo -8
        let liq_long = Position::calculate_liquidation_price(entry, 100, PositionSide::Long);
        assert_eq!(liq_long, 19800000000); // $198 (1% down)

        // $200 SOL, 100x leverage, short
        let liq_short = Position::calculate_liquidation_price(entry, 100, PositionSide::Short);
        assert_eq!(liq_short, 20200000000); // $202 (1% up)

        // $200 SOL, 1000x leverage, long
        let liq_1000x = Position::calculate_liquidation_price(entry, 1000, PositionSide::Long);
        assert_eq!(liq_1000x, 19980000000); // $199.80 (0.1% down)
    }

    #[test]
    fn test_pnl_calculation() {
        let position = Position {
            owner: Pubkey::default(),
            nonce: 0,
            side: PositionSide::Long,
            size_usd: 5_000_000, // $5
            leverage: 100,
            entry_price: 20000000000, // $200
            price_expo: -8,
            liquidation_price: 19800000000,
            collateral: 25_000_000, // 0.025 SOL at $200
            max_potential_payout: 2_500_000_000, // collateral * leverage
            open_timestamp: 0,
            is_active: true,
            bump: 0,
            asset_id: 0, // SOL
            entry_funding_index: 0,
            _reserved: [0; 14],
        };

        // Price goes up 0.5% to $201
        let (pnl, pnl_pct) = position.calculate_pnl(20100000000);
        assert_eq!(pnl_pct, 50); // 50% profit (0.5% * 100x)

        // Price goes down 0.5% to $199
        let (pnl_loss, pnl_pct_loss) = position.calculate_pnl(19900000000);
        assert_eq!(pnl_pct_loss, -50); // 50% loss
    }
}
