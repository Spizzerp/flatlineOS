use anyhow::Result;
use borsh::BorshDeserialize;
use solana_account_decoder::UiAccountEncoding;
use solana_client::nonblocking::rpc_client::RpcClient;
use solana_client::rpc_config::{RpcAccountInfoConfig, RpcProgramAccountsConfig};
use solana_client::rpc_filter::{Memcmp, RpcFilterType};
use solana_sdk::pubkey::Pubkey;
use std::collections::HashSet;
use std::sync::Arc;
use std::time::Duration;
use tokio::time::interval;
use tracing::{debug, error, info, warn};

use crate::config::KeeperConfig;
use crate::constants::{IS_ACTIVE_OFFSET, POSITION_ACCOUNT_SIZE};
use crate::position_monitor::{PositionKey, PositionMonitor, PositionSide, TrackedPosition};

/// Position account data layout
/// Matches the Anchor struct in programs/flatline/src/state/position.rs
#[derive(Debug, BorshDeserialize)]
struct PositionAccountData {
    // 8-byte discriminator is skipped before deserializing
    owner: Pubkey,              // 32
    nonce: u8,                  // 1
    side: u8,                   // 1 (0 = long, 1 = short)
    size_usd: u64,              // 8
    leverage: u16,              // 2
    entry_price: i64,           // 8
    price_expo: i32,            // 4
    liquidation_price: i64,     // 8
    collateral: u64,            // 8
    max_potential_payout: u64,  // 8
    open_timestamp: i64,        // 8
    is_active: bool,            // 1
    bump: u8,                   // 1
    asset_id: u16,              // 2
    _reserved: [u8; 22],        // 22
}

pub struct GeyserSync {
    rpc_client: RpcClient,
    program_id: Pubkey,
    position_monitor: Arc<PositionMonitor>,
    sync_interval_ms: u64,
}

impl GeyserSync {
    pub fn new(config: &KeeperConfig, position_monitor: Arc<PositionMonitor>) -> Self {
        let rpc_url = config.rpc_urls.first().cloned().unwrap_or_default();

        Self {
            rpc_client: RpcClient::new(rpc_url),
            program_id: config.program_id,
            position_monitor,
            sync_interval_ms: config.check_interval_ms * 10, // Sync every 10 check intervals
        }
    }

    pub async fn run(&self) -> Result<()> {
        info!("Starting Geyser position sync");

        // Initial sync
        if let Err(e) = self.sync_all_positions().await {
            error!("Initial position sync failed: {}", e);
        }

        // Periodic sync
        let mut sync_interval = interval(Duration::from_millis(self.sync_interval_ms));

        loop {
            sync_interval.tick().await;

            if let Err(e) = self.sync_all_positions().await {
                warn!("Position sync failed: {}", e);
            }
        }
    }

    /// Sync all open positions from the program
    async fn sync_all_positions(&self) -> Result<()> {
        debug!("Syncing all positions...");

        // Use memcmp + data size filters for efficient querying
        let filters = vec![
            RpcFilterType::DataSize(POSITION_ACCOUNT_SIZE),
            RpcFilterType::Memcmp(Memcmp::new_raw_bytes(IS_ACTIVE_OFFSET, vec![1])),
        ];

        let config = RpcProgramAccountsConfig {
            filters: Some(filters),
            account_config: RpcAccountInfoConfig {
                encoding: Some(UiAccountEncoding::Base64),
                ..Default::default()
            },
            ..Default::default()
        };

        let accounts = self
            .rpc_client
            .get_program_accounts_with_config(&self.program_id, config)
            .await?;

        let mut synced_count = 0;
        let mut active_keys: HashSet<PositionKey> = HashSet::new();

        for (pubkey, account) in accounts {
            if let Some(tracked) = parse_position_account(&account.data, pubkey) {
                let key = PositionKey::new(tracked.owner, tracked.nonce);
                active_keys.insert(key);
                self.position_monitor.upsert_position(tracked);
                synced_count += 1;
            }
        }

        // Remove positions that are no longer active (O(1) lookup with HashSet)
        let all_keys = self.position_monitor.all_keys();
        for key in all_keys {
            if !active_keys.contains(&key) {
                self.position_monitor.remove_position(&key);
            }
        }

        info!(
            "Position sync complete: {} active positions",
            synced_count
        );

        Ok(())
    }

    /// Subscribe to account changes via WebSocket (for real-time updates)
    pub async fn subscribe_to_positions(&self) -> Result<()> {
        // In production, use Geyser gRPC or WebSocket subscriptions
        // for real-time position updates instead of polling
        todo!("Implement real-time Geyser subscription")
    }
}

/// Parse a Position account from raw data
pub fn parse_position_account(data: &[u8], pda: Pubkey) -> Option<TrackedPosition> {
    if data.len() < POSITION_ACCOUNT_SIZE as usize {
        return None;
    }

    let position_data = PositionAccountData::try_from_slice(&data[8..]).ok()?;

    if !position_data.is_active {
        return None;
    }

    Some(TrackedPosition {
        owner: position_data.owner,
        nonce: position_data.nonce,
        side: if position_data.side == 0 {
            PositionSide::Long
        } else {
            PositionSide::Short
        },
        size_usd: position_data.size_usd,
        leverage: position_data.leverage,
        entry_price: position_data.entry_price,
        liquidation_price: position_data.liquidation_price,
        collateral: position_data.collateral,
        open_timestamp: position_data.open_timestamp,
        pda,
        asset_id: position_data.asset_id,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_position_deserialization() {
        // Build a known-good buffer matching the on-chain Position struct layout
        let mut data = Vec::new();

        // 8-byte discriminator (skip)
        data.extend_from_slice(&[0u8; 8]);

        // owner: 32 bytes
        let owner = Pubkey::new_unique();
        data.extend_from_slice(&owner.to_bytes());

        // nonce: u8
        data.push(1);

        // side: u8 (1 = short)
        data.push(1);

        // size_usd: u64 LE
        data.extend_from_slice(&5_000_000u64.to_le_bytes());

        // leverage: u16 LE
        data.extend_from_slice(&100u16.to_le_bytes());

        // entry_price: i64 LE
        data.extend_from_slice(&200_00000000i64.to_le_bytes());

        // price_expo: i32 LE
        data.extend_from_slice(&(-8i32).to_le_bytes());

        // liquidation_price: i64 LE
        data.extend_from_slice(&202_00000000i64.to_le_bytes());

        // collateral: u64 LE
        data.extend_from_slice(&25_000_000u64.to_le_bytes());

        // max_potential_payout: u64 LE
        data.extend_from_slice(&2_500_000_000u64.to_le_bytes());

        // open_timestamp: i64 LE
        data.extend_from_slice(&1700000000i64.to_le_bytes());

        // is_active: bool
        data.push(1);

        // bump: u8
        data.push(255);

        // asset_id: u16 LE
        data.extend_from_slice(&0u16.to_le_bytes());

        // _reserved: [u8; 22]
        data.extend_from_slice(&[0u8; 22]);

        // Parse
        let pda = Pubkey::new_unique();
        let position = parse_position_account(&data, pda).unwrap();

        assert_eq!(position.owner, owner);
        assert_eq!(position.nonce, 1);
        assert_eq!(position.side, PositionSide::Short);
        assert_eq!(position.size_usd, 5_000_000);
        assert_eq!(position.leverage, 100);
        assert_eq!(position.entry_price, 200_00000000);
        assert_eq!(position.liquidation_price, 202_00000000);
        assert_eq!(position.collateral, 25_000_000);
        assert_eq!(position.open_timestamp, 1700000000);
        assert_eq!(position.asset_id, 0);
        assert_eq!(position.pda, pda);
    }

    #[test]
    fn test_inactive_position_returns_none() {
        let mut data = vec![0u8; POSITION_ACCOUNT_SIZE as usize];
        // is_active is at byte IS_ACTIVE_OFFSET (96) from start of account data.
        // Set is_active to false (0) - it should already be 0 from vec initialization,
        // but let's be explicit.
        data[IS_ACTIVE_OFFSET] = 0;
        let result = parse_position_account(&data, Pubkey::new_unique());
        assert!(result.is_none());

        // Now set is_active to true at the correct offset and verify it parses
        data[IS_ACTIVE_OFFSET] = 1;
        let result = parse_position_account(&data, Pubkey::new_unique());
        assert!(result.is_some());
    }

    #[test]
    fn test_is_active_offset_matches_struct_layout() {
        // Build buffer field by field and verify is_active lands at IS_ACTIVE_OFFSET
        let mut data = Vec::new();
        data.extend_from_slice(&[0u8; 8]);   // discriminator
        data.extend_from_slice(&[0u8; 32]);  // owner
        data.push(0);                         // nonce
        data.push(0);                         // side
        data.extend_from_slice(&[0u8; 8]);   // size_usd
        data.extend_from_slice(&[0u8; 2]);   // leverage
        data.extend_from_slice(&[0u8; 8]);   // entry_price
        data.extend_from_slice(&[0u8; 4]);   // price_expo
        data.extend_from_slice(&[0u8; 8]);   // liquidation_price
        data.extend_from_slice(&[0u8; 8]);   // collateral
        data.extend_from_slice(&[0u8; 8]);   // max_potential_payout
        data.extend_from_slice(&[0u8; 8]);   // open_timestamp
        // is_active should be at this offset
        assert_eq!(data.len(), IS_ACTIVE_OFFSET);
    }

    #[test]
    fn test_data_too_short_returns_none() {
        let data = vec![0u8; 50]; // Way too short
        let result = parse_position_account(&data, Pubkey::new_unique());
        assert!(result.is_none());
    }

    #[test]
    fn test_asset_config_account_size_matches_layout() {
        use crate::constants::ASSET_CONFIG_ACCOUNT_SIZE;

        // Verify the account size by constructing a buffer field-by-field
        // matching the on-chain AssetConfig struct layout.
        let mut data = Vec::new();

        // 8-byte discriminator
        data.extend_from_slice(&[0u8; 8]);

        // asset_id: u16
        data.extend_from_slice(&0u16.to_le_bytes());

        // feed_id: [u8; 32]
        data.extend_from_slice(&[0xefu8; 32]);

        // symbol: [u8; 8]
        let mut symbol = [0u8; 8];
        symbol[..3].copy_from_slice(b"SOL");
        data.extend_from_slice(&symbol);

        // name: [u8; 32]
        let mut name = [0u8; 32];
        name[..6].copy_from_slice(b"Solana");
        data.extend_from_slice(&name);

        // category: u8
        data.push(0); // Crypto

        // is_enabled: bool
        data.push(1);

        // max_exposure_bps: u16
        data.extend_from_slice(&2000u16.to_le_bytes());

        // trading_fee_bps_override: u16
        data.extend_from_slice(&0u16.to_le_bytes());

        // max_leverage: u16
        data.extend_from_slice(&1000u16.to_le_bytes());

        // max_confidence_bps: u16
        data.extend_from_slice(&100u16.to_le_bytes());

        // market_hours: has_market_hours(1) + open_hour(1) + close_hour(1) + trading_days(1)
        data.push(0); // has_market_hours = false
        data.push(0); // open_hour
        data.push(0); // close_hour
        data.push(0); // trading_days

        // created_at: i64
        data.extend_from_slice(&1700000000i64.to_le_bytes());

        // updated_at: i64
        data.extend_from_slice(&1700000000i64.to_le_bytes());

        // bump: u8
        data.push(255);

        // _reserved: [u8; 32]
        data.extend_from_slice(&[0u8; 32]);

        // Verify total size matches ASSET_CONFIG_ACCOUNT_SIZE constant
        assert_eq!(data.len(), ASSET_CONFIG_ACCOUNT_SIZE as usize);
        // Also verify it equals 145 explicitly
        assert_eq!(data.len(), 145);
    }
}
