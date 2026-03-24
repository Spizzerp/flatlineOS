// PDA seed constants
// SYNC WITH: programs/flatline/src/state/*.rs and services/backend/src/lib/constants.ts
pub const CONFIG_SEED: &[u8] = b"config";
pub const LP_POOL_SEED: &[u8] = b"lp_pool";
pub const LP_VAULT_SEED: &[u8] = b"lp_vault";
pub const POSITION_SEED: &[u8] = b"position";
pub const ASSET_CONFIG_SEED: &[u8] = b"asset_config";
pub const ASSET_RESERVATION_SEED: &[u8] = b"asset_reservation";

/// Compute Anchor instruction discriminator: sha256("global:<name>")[0..8]
pub fn compute_discriminator(instruction_name: &str) -> [u8; 8] {
    use sha2::{Digest, Sha256};
    let mut hasher = Sha256::new();
    hasher.update(format!("global:{}", instruction_name).as_bytes());
    let result = hasher.finalize();
    result[0..8].try_into().unwrap()
}

/// Position account data size (discriminator + fields)
/// disc(8) + owner(32) + nonce(1) + side(1) + size_usd(8) + leverage(2)
/// + entry_price(8) + price_expo(4) + liq_price(8) + collateral(8)
/// + max_potential_payout(8) + open_timestamp(8) + is_active(1) + bump(1)
/// + asset_id(2) + _reserved(22) = 122
pub const POSITION_ACCOUNT_SIZE: u64 = 122;

/// Byte offset of `is_active` from start of account data (including 8-byte discriminator)
/// disc(8) + owner(32) + nonce(1) + side(1) + size_usd(8) + leverage(2)
/// + entry_price(8) + price_expo(4) + liq_price(8) + collateral(8)
/// + max_potential_payout(8) + open_timestamp(8) = 96
pub const IS_ACTIVE_OFFSET: usize = 96;

/// Byte offset of `is_enabled` in AssetConfig account data (including 8-byte discriminator)
/// disc(8) + asset_id(2) + feed_id(32) + symbol(8) + name(32) + category(1) = 83
pub const IS_ENABLED_OFFSET: usize = 83;

/// AssetConfig account size (discriminator + fields)
/// disc(8) + asset_id(2) + feed_id(32) + symbol(8) + name(32) + category(1) + is_enabled(1)
/// + max_exposure_bps(2) + trading_fee_bps_override(2) + max_leverage(2) + max_confidence_bps(2)
/// + market_hours(4) + created_at(8) + updated_at(8) + bump(1) + _reserved(32) = 145
pub const ASSET_CONFIG_ACCOUNT_SIZE: u64 = 145;

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_liquidate_position_discriminator() {
        let disc = compute_discriminator("liquidate_position");
        // Verify it's deterministic and not the old placeholder
        assert_ne!(disc, [123, 134, 81, 0, 49, 68, 98, 99]);
        // Verify recomputation yields same result
        assert_eq!(disc, compute_discriminator("liquidate_position"));
    }

    #[test]
    fn test_known_discriminators() {
        // These should be stable since they're derived from sha256
        let open = compute_discriminator("open_position");
        let close = compute_discriminator("close_position");
        let liq = compute_discriminator("liquidate_position");
        // All should be different
        assert_ne!(open, close);
        assert_ne!(open, liq);
        assert_ne!(close, liq);
    }

    #[test]
    fn test_is_active_offset() {
        // Verify the offset calculation manually
        // disc(8) + owner(32) + nonce(1) + side(1) + size_usd(8) + leverage(2)
        // + entry_price(8) + price_expo(4) + liq_price(8) + collateral(8)
        // + max_potential_payout(8) + open_timestamp(8) = 96
        let expected = 8 + 32 + 1 + 1 + 8 + 2 + 8 + 4 + 8 + 8 + 8 + 8;
        assert_eq!(expected, IS_ACTIVE_OFFSET);
        assert_eq!(IS_ACTIVE_OFFSET, 96);
    }

    #[test]
    fn test_asset_config_account_size() {
        // disc(8) + asset_id(2) + feed_id(32) + symbol(8) + name(32) + category(1) + is_enabled(1)
        // + max_exposure_bps(2) + trading_fee_bps_override(2) + max_leverage(2) + max_confidence_bps(2)
        // + market_hours(4) + created_at(8) + updated_at(8) + bump(1) + _reserved(32) = 145
        let expected: u64 = 8 + 2 + 32 + 8 + 32 + 1 + 1 + 2 + 2 + 2 + 2 + 4 + 8 + 8 + 1 + 32;
        assert_eq!(expected, ASSET_CONFIG_ACCOUNT_SIZE);
        assert_eq!(ASSET_CONFIG_ACCOUNT_SIZE, 145);
    }
}
