use anchor_lang::prelude::*;
use crate::errors::FlatlineError;

/// Insurance fund state account
/// Seeds: ["insurance_fund"]
#[account]
#[derive(InitSpace)]
pub struct InsuranceFund {
    /// Total SOL deposits in the insurance fund (lamports)
    pub total_deposits: u64,

    /// Total shares outstanding
    pub total_shares: u64,

    /// Cumulative fees received from trading
    pub cumulative_fees_received: u64,

    /// Bump seed for PDA derivation
    pub bump: u8,

    /// Reserved for future use
    pub _reserved: [u8; 48],
}

impl InsuranceFund {
    pub const SEED: &'static [u8] = b"insurance_fund";

    /// Calculate shares to mint for a given deposit
    pub fn calculate_shares_to_mint(&self, deposit_amount: u64) -> Result<u64> {
        if self.total_shares == 0 || self.total_deposits == 0 {
            Ok(deposit_amount)
        } else {
            let shares = (deposit_amount as u128)
                .checked_mul(self.total_shares as u128)
                .ok_or(FlatlineError::MathOverflow)?
                .checked_div(self.total_deposits as u128)
                .ok_or(FlatlineError::MathOverflow)? as u64;
            Ok(shares)
        }
    }

    /// Calculate SOL to return for a given share burn
    pub fn calculate_withdrawal_amount(&self, shares_to_burn: u64) -> Result<u64> {
        if self.total_shares == 0 {
            return Ok(0);
        }

        let amount = (shares_to_burn as u128)
            .checked_mul(self.total_deposits as u128)
            .ok_or(FlatlineError::MathOverflow)?
            .checked_div(self.total_shares as u128)
            .ok_or(FlatlineError::MathOverflow)? as u64;
        Ok(amount)
    }
}

/// Individual insurance share balance account
/// Seeds: ["insurance_share", user]
#[account]
#[derive(InitSpace)]
pub struct InsuranceShare {
    /// Owner of these shares
    pub owner: Pubkey,

    /// Number of shares owned
    pub shares: u64,

    /// Timestamp of last deposit (for cooldown enforcement)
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

impl InsuranceShare {
    pub const SEED: &'static [u8] = b"insurance_share";
    pub const WITHDRAWAL_COOLDOWN_SECS: i64 = 86400; // 24 hours
}
