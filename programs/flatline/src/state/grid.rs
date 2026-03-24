use anchor_lang::prelude::*;

/// Grid bet status
pub const GRID_BET_ACTIVE: u8 = 0;
pub const GRID_BET_WON: u8 = 1;
pub const GRID_BET_EXPIRED: u8 = 2;
pub const GRID_BET_CANCELLED: u8 = 3;

/// Default grid parameters
pub const DEFAULT_ROW_BAND_BPS: u16 = 5;
pub const DEFAULT_NUM_ROWS: u8 = 7;

/// v3 grid constants
pub const GRID_COLUMN_INTERVAL_SECS: i64 = 6;
pub const GRID_DWELL_SECS: u16 = 3;
pub const GRID_FINALIZATION_GRACE_SECS: i64 = 10;
pub const GRID_MAX_FINALIZATION_FUTURE_SECS: i64 = 120;

/// Grid resolver config PDA
/// Seeds: ["grid_resolver_config"]
#[account]
#[derive(InitSpace)]
pub struct GridResolverConfig {
    /// Authorized resolver key (backend relayer)
    pub resolver: Pubkey,
    /// Admin who can update resolver
    pub admin: Pubkey,
    /// Bump seed
    pub bump: u8,
}

impl GridResolverConfig {
    pub const SEED: &'static [u8] = b"grid_resolver_config";
}

/// Grid bet: standalone, position-tied
/// Seeds: ["grid_bet", user.key(), &finalization_ts.to_le_bytes(), &[target_row]]
#[account]
#[derive(InitSpace)]
pub struct GridBet {
    /// Bet owner
    pub owner: Pubkey,
    /// Asset ID
    pub asset_id: u16,
    /// Center price from Pyth at placement (raw)
    pub center_price: i64,
    /// Pyth price exponent
    pub price_expo: i32,
    /// Basis points per row band (default 5 = 0.05%)
    pub row_band_bps: u16,
    /// Number of rows (default 7)
    pub num_rows: u8,
    /// Which row user bet on (0-6)
    pub target_row: u8,
    /// Wager amount in lamports
    pub wager: u64,
    /// Row payout multiplier in basis points
    pub row_multiplier_bps: u16,
    /// Column payout multiplier in basis points
    pub column_multiplier_bps: u16,
    /// Combined multiplier in basis points (row * col / 100, capped at 2000)
    pub combined_multiplier_bps: u16,
    /// Maximum payout in lamports
    pub max_payout: u64,
    /// Bet status: 0=Active, 1=Won, 2=Expired, 3=Cancelled
    pub status: u8,
    /// Timestamp when bet was placed
    pub placed_at: i64,
    /// When column hits finalization line
    pub finalization_ts: i64,
    /// Min time price must stay in band (3 seconds)
    pub min_dwell_secs: u16,
    /// Bump seed
    pub bump: u8,
    /// Reserved
    pub _reserved: [u8; 8],
}

impl GridBet {
    pub const SEED: &'static [u8] = b"grid_bet";
}

/// Grid session: escrow for zero-popup grid bets
/// Seeds: ["grid_session", owner.key()]
#[account]
#[derive(InitSpace)]
pub struct GridSession {
    /// Session owner
    pub owner: Pubkey,
    /// Authorized relayer (from GridResolverConfig at creation time)
    pub relayer: Pubkey,
    /// Max per-bet wager cap (microUSD)
    pub max_wager_usd: u64,
    /// Total SOL deposited (lamports)
    pub total_deposited: u64,
    /// Total SOL wagered so far (lamports)
    pub total_wagered: u64,
    /// Number of bets placed
    pub bets_placed: u32,
    /// Whether session is active
    pub is_active: bool,
    /// Auto-expire timestamp
    pub expires_at: i64,
    /// Bump seed
    pub bump: u8,
    /// Reserved
    pub _reserved: [u8; 16],
}

impl GridSession {
    pub const SEED: &'static [u8] = b"grid_session";
    pub const DEFAULT_MAX_WAGER_USD: u64 = 10_000_000; // $10
    pub const DEFAULT_EXPIRY_SECS: i64 = 86400; // 24 hours
}

/// Determine which row (if any) a price falls into given center_price and band params.
/// Returns Some(row_index) or None if outside all rows.
pub fn price_to_row(center_price: i64, row_band_bps: u16, num_rows: u8, price: i64) -> Option<u8> {
    let center_abs = center_price.unsigned_abs() as i128;
    let band_size = (center_abs * row_band_bps as i128) / 10000;

    if band_size == 0 {
        return None;
    }

    let center_row = num_rows / 2; // 3 for 7 rows

    // Price offset from center in terms of band units
    // Row 0 = highest price, row 6 = lowest price
    let price_diff = price as i128 - center_price as i128;
    let row_offset = -price_diff / band_size;

    let row_index = center_row as i128 + row_offset;

    if row_index >= 0 && row_index < num_rows as i128 {
        // Check that price is actually within this row's band
        let row_center_offset = row_index - center_row as i128;
        let row_upper = center_price - (row_center_offset * band_size) as i64 + (band_size / 2) as i64;
        let row_lower = center_price - (row_center_offset * band_size) as i64 - (band_size / 2) as i64;

        if price >= row_lower && price <= row_upper {
            Some(row_index as u8)
        } else {
            None
        }
    } else {
        None
    }
}

/// Calculate row payout multiplier for a given row index.
/// Center row (3) = 1.5x, each row further away adds 1.2x.
/// Returns multiplier in basis points (150 = 1.5x).
/// Cap at 1000 (10x).
pub fn calculate_row_multiplier_bps(row_index: u8, num_rows: u8) -> u16 {
    let center = num_rows / 2;
    let distance = if row_index > center {
        row_index - center
    } else {
        center - row_index
    } as u16;

    // base = 150 bps (1.5x), step = 120 bps (1.2x) per row distance
    let multiplier = 150u16.saturating_add(distance.saturating_mul(120));

    // Cap at 10x = 1000 bps
    multiplier.min(1000)
}

/// Calculate column multiplier based on column index and total columns.
/// Linear from 100 bps (1x nearest) to 200 bps (2x furthest).
pub fn calculate_column_multiplier_bps(column_index: u8, num_columns: u8) -> u16 {
    if num_columns <= 1 {
        return 100;
    }
    // Linear interpolation: 100 + (column_index * 100) / (num_columns - 1)
    let step = (column_index as u32 * 100) / (num_columns as u32 - 1);
    100u16.saturating_add(step as u16)
}

/// Calculate combined multiplier: row_mult * col_mult / 100, capped at 2000 bps (20x).
pub fn calculate_combined_multiplier_bps(row_mult: u16, col_mult: u16) -> u16 {
    let combined = (row_mult as u32 * col_mult as u32) / 100;
    combined.min(2000) as u16
}

/// Validate grid wager amount. Reuse same valid sizes as positions.
pub fn is_valid_grid_wager(wager_usd: u64) -> bool {
    matches!(wager_usd, 1_000_000 | 5_000_000 | 10_000_000)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_row_multiplier_center_row() {
        assert_eq!(calculate_row_multiplier_bps(3, 7), 150);
    }

    #[test]
    fn test_row_multiplier_one_away() {
        assert_eq!(calculate_row_multiplier_bps(2, 7), 270);
        assert_eq!(calculate_row_multiplier_bps(4, 7), 270);
    }

    #[test]
    fn test_row_multiplier_edge_rows() {
        assert_eq!(calculate_row_multiplier_bps(0, 7), 510);
        assert_eq!(calculate_row_multiplier_bps(6, 7), 510);
    }

    #[test]
    fn test_row_multiplier_cap() {
        assert_eq!(calculate_row_multiplier_bps(0, 21), 1000);
    }

    #[test]
    fn test_column_multiplier() {
        assert_eq!(calculate_column_multiplier_bps(0, 10), 100);
        assert_eq!(calculate_column_multiplier_bps(9, 10), 200);
        assert_eq!(calculate_column_multiplier_bps(4, 10), 144); // ~1.44x
    }

    #[test]
    fn test_combined_multiplier() {
        // Center row (1.5x) * nearest col (1x) = 1.5x = 150 bps
        assert_eq!(calculate_combined_multiplier_bps(150, 100), 150);
        // Edge row (5.1x) * furthest col (2x) = 10.2x → capped at 20x = 2000 bps
        assert_eq!(calculate_combined_multiplier_bps(510, 200), 1020);
        // Max row (10x) * max col (2x) = 20x = 2000 bps
        assert_eq!(calculate_combined_multiplier_bps(1000, 200), 2000);
    }

    #[test]
    fn test_price_to_row() {
        let center = 20000000000i64; // $200 with expo -8

        // Center price should be center row (3)
        assert_eq!(price_to_row(center, 5, 7, 20000000000), Some(3));

        // Price above center should be lower row index
        assert_eq!(price_to_row(center, 5, 7, 20010000000), Some(2));

        // Price below center should be higher row index
        assert_eq!(price_to_row(center, 5, 7, 19990000000), Some(4));
    }
}
