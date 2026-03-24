use anchor_lang::prelude::*;

#[event]
pub struct PositionOpened {
    pub user: Pubkey,
    pub nonce: u8,
    pub asset_id: u16,
    pub side: u8,           // 0 = long, 1 = short
    pub size_usd: u64,      // Position size in USD (scaled by 1e6)
    pub leverage: u16,      // Leverage multiplier (100, 500, 1000)
    pub entry_price: i64,   // Entry price from Pyth (scaled by price expo) — includes spread
    pub liquidation_price: i64,
    pub collateral: u64,    // SOL collateral locked (lamports)
    pub timestamp: i64,
    // Phase 2: Append-only (Decision A3)
    pub effective_fee_bps: u16,
}

#[event]
pub struct PositionClosed {
    pub user: Pubkey,
    pub nonce: u8,
    pub asset_id: u16,
    pub side: u8,
    pub size_usd: u64,
    pub leverage: u16,
    pub entry_price: i64,
    pub exit_price: i64,
    pub pnl: i64,           // Profit/loss in lamports (can be negative)
    pub pnl_percent: i32,   // PnL percentage (scaled by 100, e.g., -10000 = -100%)
    pub fee_paid: u64,      // Fee in lamports
    pub timestamp: i64,
    // Phase 3: Append-only (Decision A3)
    pub funding_paid: i64,  // Funding paid/received (positive = trader paid LP)
}

#[event]
pub struct PositionLiquidated {
    pub user: Pubkey,
    pub nonce: u8,
    pub asset_id: u16,
    pub liquidator: Pubkey,
    pub side: u8,
    pub size_usd: u64,
    pub leverage: u16,
    pub entry_price: i64,
    pub liquidation_price: i64,
    pub collateral_seized: u64,
    pub liquidator_reward: u64,
    pub timestamp: i64,
}

#[event]
pub struct AssetAdded {
    pub asset_id: u16,
    pub symbol: [u8; 8],
    pub category: u8,
}

#[event]
pub struct AssetUpdated {
    pub asset_id: u16,
    pub is_enabled: bool,
}

#[event]
pub struct AssetDisabledEvent {
    pub asset_id: u16,
}

#[event]
pub struct LpDeposit {
    pub user: Pubkey,
    pub amount: u64,        // SOL deposited (lamports)
    pub shares_minted: u64, // LP shares received
    pub total_shares: u64,  // Total LP shares after deposit
    pub total_liquidity: u64,
    pub timestamp: i64,
}

#[event]
pub struct LpWithdraw {
    pub user: Pubkey,
    pub shares_burned: u64,
    pub amount: u64,        // SOL withdrawn (lamports)
    pub total_shares: u64,
    pub total_liquidity: u64,
    pub timestamp: i64,
}

#[event]
pub struct ConfigUpdated {
    pub admin: Pubkey,
    pub field: String,
    pub timestamp: i64,
}

#[event]
pub struct TreasuryFeesWithdrawn {
    pub admin: Pubkey,
    pub destination: Pubkey,
    pub amount: u64,
    pub remaining: u64,
    pub timestamp: i64,
}

#[event]
pub struct InsuranceFeesWithdrawn {
    pub admin: Pubkey,
    pub destination: Pubkey,
    pub amount: u64,
    pub remaining: u64,
    pub timestamp: i64,
}

#[event]
pub struct InsuranceFundDeposit {
    pub user: Pubkey,
    pub amount: u64,
    pub shares_minted: u64,
    pub total_shares: u64,
    pub total_deposits: u64,
    pub timestamp: i64,
}

#[event]
pub struct InsuranceFundWithdraw {
    pub user: Pubkey,
    pub shares_burned: u64,
    pub amount: u64,
    pub total_shares: u64,
    pub total_deposits: u64,
    pub timestamp: i64,
}

#[event]
pub struct InsuranceFeesRouted {
    pub admin: Pubkey,
    pub amount: u64,
    pub total_deposits: u64,
    pub cumulative_fees: u64,
    pub timestamp: i64,
}

// ── Grid Mode v3 Events ──────────────────────────────────────────────────────

#[event]
pub struct GridBetPlaced {
    pub user: Pubkey,
    pub asset_id: u16,
    pub target_row: u8,
    pub center_price: i64,
    pub wager: u64,
    pub row_multiplier_bps: u16,
    pub column_multiplier_bps: u16,
    pub combined_multiplier_bps: u16,
    pub max_payout: u64,
    pub fee: u64,
    pub finalization_ts: i64,
    pub timestamp: i64,
}

#[event]
pub struct GridBetResolved {
    pub user: Pubkey,
    pub asset_id: u16,
    pub target_row: u8,
    pub wager: u64,
    pub payout: u64,
    pub finalization_ts: i64,
    pub timestamp: i64,
}

#[event]
pub struct GridBetExpired {
    pub owner: Pubkey,
    pub asset_id: u16,
    pub wager: u64,
    pub finalization_ts: i64,
    pub timestamp: i64,
}

#[event]
pub struct GridBetCancelled {
    pub owner: Pubkey,
    pub asset_id: u16,
    pub wager: u64,
    pub finalization_ts: i64,
    pub timestamp: i64,
}

// ── Grid Session Events ─────────────────────────────────────────────────────

#[event]
pub struct GridSessionCreated {
    pub owner: Pubkey,
    pub deposit: u64,
    pub expires_at: i64,
    pub timestamp: i64,
}

#[event]
pub struct GridSessionClosed {
    pub owner: Pubkey,
    pub remaining_balance: u64,
    pub timestamp: i64,
}

#[event]
pub struct GridBetPlacedSession {
    pub user: Pubkey,
    pub asset_id: u16,
    pub target_row: u8,
    pub wager: u64,
    pub max_payout: u64,
    pub fee: u64,
    pub finalization_ts: i64,
    pub timestamp: i64,
}
