use anchor_lang::prelude::*;

/// Asset category classification
#[derive(AnchorSerialize, AnchorDeserialize, Clone, Copy, PartialEq, Eq, InitSpace)]
#[repr(u8)]
pub enum AssetCategory {
    Crypto = 0,
    Equity = 1,
    Commodity = 2,
    Forex = 3,
    Index = 4,
}

impl AssetCategory {
    pub fn from_u8(value: u8) -> Option<Self> {
        match value {
            0 => Some(AssetCategory::Crypto),
            1 => Some(AssetCategory::Equity),
            2 => Some(AssetCategory::Commodity),
            3 => Some(AssetCategory::Forex),
            4 => Some(AssetCategory::Index),
            _ => None,
        }
    }
}

/// Market hours configuration for time-restricted assets
#[derive(AnchorSerialize, AnchorDeserialize, Clone, Copy, PartialEq, Eq, InitSpace)]
pub struct MarketHours {
    /// Whether this asset has restricted market hours
    pub has_market_hours: bool,

    /// Market open hour in UTC (0-23)
    pub open_hour: u8,

    /// Market close hour in UTC (0-23)
    pub close_hour: u8,

    /// Trading days bitfield: Mon=1, Tue=2, Wed=4, Thu=8, Fri=16, Sat=32, Sun=64
    pub trading_days: u8,
}

impl MarketHours {
    /// 24/7 trading (crypto, some commodities)
    pub fn always_open() -> Self {
        MarketHours {
            has_market_hours: false,
            open_hour: 0,
            close_hour: 0,
            trading_days: 0,
        }
    }

    /// Check if market is currently open based on unix timestamp
    pub fn is_market_open(&self, unix_timestamp: i64) -> bool {
        if !self.has_market_hours {
            return true; // 24/7 trading
        }

        // Convert timestamp to UTC hour and day of week
        let secs_in_day = 86400i64;
        let days_since_epoch = unix_timestamp / secs_in_day;
        let secs_into_day = (unix_timestamp % secs_in_day) as u32;
        let hour = secs_into_day / 3600;

        // Unix epoch (Jan 1, 1970) was a Thursday (day 4)
        // 0=Sun, 1=Mon, ..., 6=Sat
        let day_of_week = ((days_since_epoch % 7 + 4) % 7) as u8;

        // Check trading day (convert from 0=Sun format to bitfield format)
        let day_bit = match day_of_week {
            1 => 1u8,   // Monday
            2 => 2u8,   // Tuesday
            3 => 4u8,   // Wednesday
            4 => 8u8,   // Thursday
            5 => 16u8,  // Friday
            6 => 32u8,  // Saturday
            0 => 64u8,  // Sunday
            _ => 0u8,
        };

        if self.trading_days & day_bit == 0 {
            return false; // Not a trading day
        }

        // Check trading hours
        let hour_u8 = hour as u8;
        if self.open_hour <= self.close_hour {
            // Normal hours (e.g., 14-21)
            hour_u8 >= self.open_hour && hour_u8 < self.close_hour
        } else {
            // Overnight hours (e.g., 22-06) - wraps around midnight
            hour_u8 >= self.open_hour || hour_u8 < self.close_hour
        }
    }
}

/// Per-asset configuration PDA
/// Seeds: ["asset_config", &asset_id.to_le_bytes()]
#[account]
#[derive(InitSpace)]
pub struct AssetConfig {
    /// Unique asset ID from registry counter
    pub asset_id: u16,

    /// Pyth price feed ID (32 bytes)
    pub feed_id: [u8; 32],

    /// Short symbol (e.g., "AAPL", "GOLD", "SOL")
    pub symbol: [u8; 8],

    /// Full name (e.g., "Apple Inc.", "Gold Spot")
    pub name: [u8; 32],

    /// Asset category
    pub category: AssetCategory,

    /// Whether trading is enabled for this asset
    pub is_enabled: bool,

    /// Per-asset LP exposure cap in basis points (e.g., 2000 = 20%)
    pub max_exposure_bps: u16,

    /// Override trading fee (0 = use global default from Config)
    pub trading_fee_bps_override: u16,

    /// Maximum leverage allowed for this asset
    pub max_leverage: u16,

    /// Oracle confidence threshold in basis points (e.g., 50 = 0.5%)
    pub max_confidence_bps: u16,

    /// Market hours configuration
    pub market_hours: MarketHours,

    /// Timestamp when asset was registered
    pub created_at: i64,

    /// Timestamp of last update
    pub updated_at: i64,

    /// Bump seed for PDA derivation
    pub bump: u8,

    // ── Phase 1: Spread override ─────────────────────────────────────────
    /// Per-asset spread override (0 = use global default from Config)
    pub spread_bps_override: u16,

    // ── Phase 4: Fee adjustor tracking ───────────────────────────────────
    /// Timestamp of last fee_adjustor call on this asset (cooldown enforcement)
    pub last_fee_adjustment: i64,

    /// Reserved for future use
    /// Original 32 bytes - 2 (spread) - 8 (last_fee_adjustment) = 22
    pub _reserved: [u8; 22],
}

impl AssetConfig {
    pub const SEED: &'static [u8] = b"asset_config";

    /// Check if market is currently open
    pub fn is_market_open(&self, unix_timestamp: i64) -> bool {
        self.market_hours.is_market_open(unix_timestamp)
    }

    /// Get effective trading fee (asset override or global default)
    pub fn get_trading_fee_bps(&self, global_trading_fee_bps: u16) -> u16 {
        if self.trading_fee_bps_override > 0 {
            self.trading_fee_bps_override
        } else {
            global_trading_fee_bps
        }
    }

    /// Get effective spread (asset override or global default)
    pub fn get_spread_bps(&self, global_spread_bps: u16) -> u16 {
        if self.spread_bps_override > 0 {
            self.spread_bps_override
        } else {
            global_spread_bps
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_market_hours_always_open() {
        let hours = MarketHours::always_open();
        // Should be open at any time
        assert!(hours.is_market_open(0));
        assert!(hours.is_market_open(1_700_000_000));
        assert!(hours.is_market_open(1_700_100_000));
    }

    #[test]
    fn test_market_hours_us_stocks() {
        let hours = MarketHours {
            has_market_hours: true,
            open_hour: 14,   // 14:00 UTC = 9:00 AM ET
            close_hour: 21,  // 21:00 UTC = 4:00 PM ET
            trading_days: 31, // Mon-Fri (1+2+4+8+16)
        };

        // Monday 2024-01-15 at 15:00 UTC (market open)
        // 2024-01-15 = 19738 days since epoch, Mon
        let monday_15_utc = 1705327200i64; // 2024-01-15 15:00:00 UTC
        assert!(hours.is_market_open(monday_15_utc));

        // Saturday - market closed
        let saturday = 1705586400i64; // 2024-01-18 15:00:00 UTC is Thu actually
        // Let's use a known Saturday: 2024-01-20 15:00:00 UTC
        let saturday_ts = 1705759200i64;
        assert!(!hours.is_market_open(saturday_ts));
    }

    #[test]
    fn test_market_hours_closed_outside_hours() {
        let hours = MarketHours {
            has_market_hours: true,
            open_hour: 14,
            close_hour: 21,
            trading_days: 31, // Mon-Fri
        };

        // Monday 2024-01-15 at 10:00 UTC (before market open)
        let monday_10_utc = 1705309200i64;
        assert!(!hours.is_market_open(monday_10_utc));
    }
}
