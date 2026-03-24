use dashmap::DashMap;
use solana_sdk::pubkey::Pubkey;
use std::collections::BTreeMap;
use std::sync::RwLock;
use tracing::{debug, info};

/// Position side
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum PositionSide {
    Long,
    Short,
}

/// Tracked position
#[derive(Debug, Clone)]
pub struct TrackedPosition {
    pub owner: Pubkey,
    pub nonce: u8,
    pub side: PositionSide,
    pub size_usd: u64,
    pub leverage: u16,
    pub entry_price: i64,
    pub liquidation_price: i64,
    pub collateral: u64,
    pub open_timestamp: i64,
    pub pda: Pubkey,
    pub asset_id: u16,
}

impl TrackedPosition {
    /// Check if position should be liquidated at given price
    pub fn is_liquidatable(&self, current_price: i64) -> bool {
        match self.side {
            PositionSide::Long => current_price <= self.liquidation_price,
            PositionSide::Short => current_price >= self.liquidation_price,
        }
    }
}

/// Position key for indexing
#[derive(Debug, Clone, PartialEq, Eq, Hash)]
pub struct PositionKey {
    pub owner: Pubkey,
    pub nonce: u8,
}

impl PositionKey {
    pub fn new(owner: Pubkey, nonce: u8) -> Self {
        Self { owner, nonce }
    }
}

/// Position monitor with B-tree index for efficient liquidation checks
pub struct PositionMonitor {
    /// All tracked positions by key
    positions: DashMap<PositionKey, TrackedPosition>,

    /// B-tree index for long positions (sorted by liquidation price descending)
    /// Key: liquidation_price, Value: position keys
    long_index: RwLock<BTreeMap<i64, Vec<PositionKey>>>,

    /// B-tree index for short positions (sorted by liquidation price ascending)
    short_index: RwLock<BTreeMap<i64, Vec<PositionKey>>>,
}

impl PositionMonitor {
    pub fn new() -> Self {
        Self {
            positions: DashMap::new(),
            long_index: RwLock::new(BTreeMap::new()),
            short_index: RwLock::new(BTreeMap::new()),
        }
    }

    /// Add or update a position
    pub fn upsert_position(&self, position: TrackedPosition) {
        let key = PositionKey::new(position.owner, position.nonce);

        // Remove from old index if updating
        if let Some(old) = self.positions.get(&key) {
            self.remove_from_index(&old, &key);
        }

        // Add to new index
        self.add_to_index(&position, &key);

        // Store position
        self.positions.insert(key, position);

        debug!(
            "Position tracked: {} positions total",
            self.positions.len()
        );
    }

    /// Remove a position
    pub fn remove_position(&self, key: &PositionKey) {
        if let Some((_, position)) = self.positions.remove(key) {
            self.remove_from_index(&position, key);
            info!(
                "Position removed: owner={}, nonce={}",
                position.owner, position.nonce
            );
        }
    }

    /// Get a position by key
    pub fn get_position(&self, key: &PositionKey) -> Option<TrackedPosition> {
        self.positions.get(key).map(|r| r.clone())
    }

    /// Check for liquidatable positions at current price
    /// Returns keys of positions that should be liquidated
    pub fn check_liquidatable(&self, current_price: i64) -> Vec<PositionKey> {
        let mut liquidatable = Vec::new();

        // Check long positions (liquidate when price <= liquidation_price)
        {
            let long_index = self.long_index.read().unwrap();
            // Iterate from highest liquidation price down
            for (liq_price, keys) in long_index.iter().rev() {
                if current_price <= *liq_price {
                    liquidatable.extend(keys.clone());
                } else {
                    // All remaining have lower liquidation prices, won't be triggered
                    break;
                }
            }
        }

        // Check short positions (liquidate when price >= liquidation_price)
        {
            let short_index = self.short_index.read().unwrap();
            // Iterate from lowest liquidation price up
            for (liq_price, keys) in short_index.iter() {
                if current_price >= *liq_price {
                    liquidatable.extend(keys.clone());
                } else {
                    // All remaining have higher liquidation prices, won't be triggered
                    break;
                }
            }
        }

        liquidatable
    }

    /// Check for liquidatable positions at current price for a specific asset
    /// Returns keys of positions that should be liquidated
    pub fn check_liquidatable_for_asset(&self, current_price: i64, asset_id: u16) -> Vec<PositionKey> {
        let mut liquidatable = Vec::new();

        // Check long positions (liquidate when price <= liquidation_price)
        {
            let long_index = self.long_index.read().unwrap();
            for (liq_price, keys) in long_index.iter().rev() {
                if current_price <= *liq_price {
                    for key in keys {
                        if let Some(pos) = self.positions.get(key) {
                            if pos.asset_id == asset_id {
                                liquidatable.push(key.clone());
                            }
                        }
                    }
                } else {
                    break;
                }
            }
        }

        // Check short positions (liquidate when price >= liquidation_price)
        {
            let short_index = self.short_index.read().unwrap();
            for (liq_price, keys) in short_index.iter() {
                if current_price >= *liq_price {
                    for key in keys {
                        if let Some(pos) = self.positions.get(key) {
                            if pos.asset_id == asset_id {
                                liquidatable.push(key.clone());
                            }
                        }
                    }
                } else {
                    break;
                }
            }
        }

        liquidatable
    }

    /// Get total position count
    pub fn position_count(&self) -> usize {
        self.positions.len()
    }

    /// Get all position keys (for debugging)
    pub fn all_keys(&self) -> Vec<PositionKey> {
        self.positions.iter().map(|r| r.key().clone()).collect()
    }

    fn add_to_index(&self, position: &TrackedPosition, key: &PositionKey) {
        match position.side {
            PositionSide::Long => {
                let mut index = self.long_index.write().unwrap();
                index
                    .entry(position.liquidation_price)
                    .or_insert_with(Vec::new)
                    .push(key.clone());
            }
            PositionSide::Short => {
                let mut index = self.short_index.write().unwrap();
                index
                    .entry(position.liquidation_price)
                    .or_insert_with(Vec::new)
                    .push(key.clone());
            }
        }
    }

    fn remove_from_index(&self, position: &TrackedPosition, key: &PositionKey) {
        match position.side {
            PositionSide::Long => {
                let mut index = self.long_index.write().unwrap();
                if let Some(keys) = index.get_mut(&position.liquidation_price) {
                    keys.retain(|k| k != key);
                    if keys.is_empty() {
                        index.remove(&position.liquidation_price);
                    }
                }
            }
            PositionSide::Short => {
                let mut index = self.short_index.write().unwrap();
                if let Some(keys) = index.get_mut(&position.liquidation_price) {
                    keys.retain(|k| k != key);
                    if keys.is_empty() {
                        index.remove(&position.liquidation_price);
                    }
                }
            }
        }
    }
}

impl Default for PositionMonitor {
    fn default() -> Self {
        Self::new()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn test_pubkey() -> Pubkey {
        Pubkey::new_unique()
    }

    #[test]
    fn test_long_liquidation() {
        let monitor = PositionMonitor::new();

        let position = TrackedPosition {
            owner: test_pubkey(),
            nonce: 0,
            side: PositionSide::Long,
            size_usd: 5_000_000,
            leverage: 100,
            entry_price: 200_00000000,
            liquidation_price: 198_00000000,
            collateral: 25_000_000,
            open_timestamp: 0,
            pda: test_pubkey(),
            asset_id: 0,
        };

        monitor.upsert_position(position.clone());

        // Price above liquidation - not liquidatable
        let liquidatable = monitor.check_liquidatable(199_00000000);
        assert!(liquidatable.is_empty());

        // Price at liquidation - liquidatable
        let liquidatable = monitor.check_liquidatable(198_00000000);
        assert_eq!(liquidatable.len(), 1);

        // Price below liquidation - liquidatable
        let liquidatable = monitor.check_liquidatable(197_00000000);
        assert_eq!(liquidatable.len(), 1);
    }

    #[test]
    fn test_short_liquidation() {
        let monitor = PositionMonitor::new();

        let position = TrackedPosition {
            owner: test_pubkey(),
            nonce: 0,
            side: PositionSide::Short,
            size_usd: 5_000_000,
            leverage: 100,
            entry_price: 200_00000000,
            liquidation_price: 202_00000000,
            collateral: 25_000_000,
            open_timestamp: 0,
            pda: test_pubkey(),
            asset_id: 0,
        };

        monitor.upsert_position(position.clone());

        // Price below liquidation - not liquidatable
        let liquidatable = monitor.check_liquidatable(201_00000000);
        assert!(liquidatable.is_empty());

        // Price at liquidation - liquidatable
        let liquidatable = monitor.check_liquidatable(202_00000000);
        assert_eq!(liquidatable.len(), 1);

        // Price above liquidation - liquidatable
        let liquidatable = monitor.check_liquidatable(203_00000000);
        assert_eq!(liquidatable.len(), 1);
    }

    #[test]
    fn test_multi_asset_liquidation() {
        let monitor = PositionMonitor::new();

        let sol_position = TrackedPosition {
            owner: test_pubkey(),
            nonce: 0,
            side: PositionSide::Long,
            size_usd: 5_000_000,
            leverage: 100,
            entry_price: 200_00000000,
            liquidation_price: 198_00000000,
            collateral: 25_000_000,
            open_timestamp: 0,
            pda: test_pubkey(),
            asset_id: 0,
        };

        let btc_position = TrackedPosition {
            owner: test_pubkey(),
            nonce: 0,
            side: PositionSide::Short,
            size_usd: 5_000_000,
            leverage: 100,
            entry_price: 60000_00000000,
            liquidation_price: 60600_00000000,
            collateral: 25_000_000,
            open_timestamp: 0,
            pda: test_pubkey(),
            asset_id: 1,
        };

        monitor.upsert_position(sol_position);
        monitor.upsert_position(btc_position);

        // SOL price at $197 - should liquidate SOL position only
        let liquidatable = monitor.check_liquidatable_for_asset(197_00000000, 0);
        assert_eq!(liquidatable.len(), 1);

        // Same price should not liquidate BTC positions
        let liquidatable = monitor.check_liquidatable_for_asset(197_00000000, 1);
        assert!(liquidatable.is_empty());
    }

    #[test]
    fn test_position_update_at_boundary() {
        let monitor = PositionMonitor::new();
        let owner = test_pubkey();

        let position = TrackedPosition {
            owner,
            nonce: 0,
            side: PositionSide::Long,
            size_usd: 5_000_000,
            leverage: 100,
            entry_price: 200_00000000,
            liquidation_price: 198_00000000,
            collateral: 25_000_000,
            open_timestamp: 0,
            pda: test_pubkey(),
            asset_id: 0,
        };

        monitor.upsert_position(position.clone());

        // Update same position with new liquidation price
        let updated = TrackedPosition {
            liquidation_price: 195_00000000,
            ..position
        };
        monitor.upsert_position(updated);

        // Old liquidation price should NOT trigger
        let liquidatable = monitor.check_liquidatable(197_00000000);
        assert!(liquidatable.is_empty());

        // New liquidation price should trigger
        let liquidatable = monitor.check_liquidatable(194_00000000);
        assert_eq!(liquidatable.len(), 1);
    }

    #[test]
    fn test_index_integrity_after_removal() {
        let monitor = PositionMonitor::new();
        let owner1 = test_pubkey();
        let owner2 = test_pubkey();

        let pos1 = TrackedPosition {
            owner: owner1,
            nonce: 0,
            side: PositionSide::Long,
            size_usd: 5_000_000,
            leverage: 100,
            entry_price: 200_00000000,
            liquidation_price: 198_00000000,
            collateral: 25_000_000,
            open_timestamp: 0,
            pda: test_pubkey(),
            asset_id: 0,
        };

        let pos2 = TrackedPosition {
            owner: owner2,
            nonce: 0,
            side: PositionSide::Long,
            size_usd: 5_000_000,
            leverage: 100,
            entry_price: 200_00000000,
            liquidation_price: 198_00000000,
            collateral: 25_000_000,
            open_timestamp: 0,
            pda: test_pubkey(),
            asset_id: 0,
        };

        monitor.upsert_position(pos1);
        monitor.upsert_position(pos2);

        // Remove first position
        let key1 = PositionKey::new(owner1, 0);
        monitor.remove_position(&key1);

        // Second position should still be liquidatable
        let liquidatable = monitor.check_liquidatable(197_00000000);
        assert_eq!(liquidatable.len(), 1);

        assert_eq!(monitor.position_count(), 1);
    }
}
