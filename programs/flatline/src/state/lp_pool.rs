use anchor_lang::prelude::*;
use crate::errors::FlatlineError;

/// Liquidity pool state account
/// Seeds: ["lp_pool"]
#[account]
#[derive(InitSpace)]
pub struct LpPool {
    /// Total SOL liquidity in the pool (lamports)
    pub total_liquidity: u64,

    /// Total LP shares outstanding
    pub total_shares: u64,

    /// Total unrealized PnL exposure (can be positive or negative)
    /// Positive = pool owes traders, Negative = traders owe pool
    pub unrealized_pnl: i64,

    /// Total fees collected but not yet distributed (LP portion)
    pub pending_fees: u64,

    /// Cumulative fees earned by LPs
    pub cumulative_lp_fees: u64,

    /// Total number of positions currently open
    pub open_positions: u32,

    /// Total historical volume in USD (scaled by 1e6)
    pub total_volume_usd: u128,

    /// Reserved liquidity for open positions (max potential payout)
    /// This tracks the aggregate exposure to prevent pool insolvency
    pub reserved_liquidity: u64,

    /// Pending treasury fees (25% of trading fees)
    pub pending_treasury_fees: u64,

    /// Pending insurance fees (5% of trading fees)
    pub pending_insurance_fees: u64,

    /// Bump seed for PDA derivation
    pub bump: u8,

    /// Reserved for future use
    /// Expanded to fill space freed by removing reserved_sol/eth/btc (3 * u64 = 24 bytes)
    pub _reserved: [u8; 40],
}

impl LpPool {
    pub const SEED: &'static [u8] = b"lp_pool";

    /// Calculate LP shares to mint for a given deposit
    /// First depositor gets 1:1 shares, subsequent depositors get proportional shares
    pub fn calculate_shares_to_mint(&self, deposit_amount: u64) -> Result<u64> {
        if self.total_shares == 0 || self.total_liquidity == 0 {
            // First deposit: 1:1 ratio
            Ok(deposit_amount)
        } else {
            // Proportional shares based on current pool value
            let pool_value = self.get_pool_value()?;
            let shares = (deposit_amount as u128)
                .checked_mul(self.total_shares as u128)
                .ok_or(FlatlineError::MathOverflow)?
                .checked_div(pool_value as u128)
                .ok_or(FlatlineError::MathOverflow)? as u64;
            Ok(shares)
        }
    }

    /// Calculate SOL to return for a given share burn
    pub fn calculate_withdrawal_amount(&self, shares_to_burn: u64) -> Result<u64> {
        if self.total_shares == 0 {
            return Ok(0);
        }

        let pool_value = self.get_pool_value()?;
        let amount = (shares_to_burn as u128)
            .checked_mul(pool_value as u128)
            .ok_or(FlatlineError::MathOverflow)?
            .checked_div(self.total_shares as u128)
            .ok_or(FlatlineError::MathOverflow)? as u64;
        Ok(amount)
    }

    /// Get current pool value (liquidity + pending fees - unrealized PnL exposure)
    pub fn get_pool_value(&self) -> Result<u64> {
        // Pool value = liquidity + fees - unrealized losses to traders
        let base_value = self.total_liquidity
            .checked_add(self.pending_fees)
            .ok_or(FlatlineError::MathOverflow)?;

        // Adjust for unrealized PnL (positive unrealized_pnl means pool owes traders)
        if self.unrealized_pnl >= 0 {
            base_value
                .checked_sub(self.unrealized_pnl as u64)
                .ok_or(FlatlineError::MathOverflow.into())
        } else {
            base_value
                .checked_add((-self.unrealized_pnl) as u64)
                .ok_or(FlatlineError::MathOverflow.into())
        }
    }

    /// Check if pool has sufficient available liquidity for a new position
    /// Available = total_liquidity - reserved_liquidity
    pub fn has_sufficient_liquidity(&self, required: u64) -> bool {
        let available = self.total_liquidity.saturating_sub(self.reserved_liquidity);
        available >= required
    }

    /// Reserve liquidity for a new position (max potential payout)
    pub fn reserve_liquidity(&mut self, amount: u64) -> Result<()> {
        self.reserved_liquidity = self.reserved_liquidity
            .checked_add(amount)
            .ok_or(FlatlineError::MathOverflow)?;
        Ok(())
    }

    /// Release reserved liquidity when position closes
    pub fn release_liquidity(&mut self, amount: u64) -> Result<()> {
        self.reserved_liquidity = self.reserved_liquidity
            .checked_sub(amount)
            .ok_or(FlatlineError::MathUnderflow)?;
        Ok(())
    }

    /// Update unrealized PnL when position is opened or price changes
    pub fn update_unrealized_pnl(&mut self, delta: i64) -> Result<()> {
        self.unrealized_pnl = self.unrealized_pnl
            .checked_add(delta)
            .ok_or(FlatlineError::MathOverflow)?;
        Ok(())
    }
}

/// LP Vault PDA that holds the actual SOL liquidity
/// Seeds: ["lp_vault"]
/// This is a system account owned by the program that holds SOL
#[account]
pub struct LpVault {
    pub bump: u8,
}

impl LpVault {
    pub const SEED: &'static [u8] = b"lp_vault";
}

/// Individual LP share balance account
/// Seeds: ["lp_share", user]
#[account]
#[derive(InitSpace)]
pub struct LpShare {
    /// Owner of these LP shares
    pub owner: Pubkey,

    /// Number of LP shares owned
    pub shares: u64,

    /// Timestamp of last deposit
    pub last_deposit: i64,

    /// Cumulative deposits in lamports
    pub cumulative_deposits: u64,

    /// Cumulative withdrawals in lamports
    pub cumulative_withdrawals: u64,

    /// Bump seed for PDA derivation
    pub bump: u8,

    /// Reserved for future use
    pub _reserved: [u8; 32],
}

impl LpShare {
    pub const SEED: &'static [u8] = b"lp_share";
}
