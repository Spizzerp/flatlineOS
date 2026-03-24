use anyhow::Result;
use borsh::BorshDeserialize;
use futures::{SinkExt, StreamExt};
use serde::{Deserialize, Serialize};
use solana_account_decoder::UiAccountEncoding;
use solana_client::nonblocking::rpc_client::RpcClient;
use solana_client::rpc_config::{RpcAccountInfoConfig, RpcProgramAccountsConfig};
use solana_client::rpc_filter::RpcFilterType;
use solana_sdk::pubkey::Pubkey;
use std::collections::HashMap;
use std::sync::Arc;
use tokio::sync::RwLock;
use tokio::time::{interval, Duration};
use tokio_tungstenite::{connect_async, tungstenite::Message};
use tracing::{debug, error, info, warn};

use crate::config::KeeperConfig;
use crate::constants::ASSET_CONFIG_ACCOUNT_SIZE;
use crate::position_monitor::PositionMonitor;
use crate::redis_publisher::RedisPublisher;
use crate::tx_executor::TransactionExecutor;

/// On-chain AssetConfig account layout (after 8-byte discriminator)
/// SYNC WITH: programs/flatline/src/state/asset_config.rs (lines 98-147)
/// Validated against: services/backend/src/services/asset-cache.ts (lines 9-29)
#[derive(Debug, BorshDeserialize)]
struct AssetConfigData {
    asset_id: u16,                     // 2
    feed_id: [u8; 32],                 // 32
    symbol: [u8; 8],                   // 8
    name: [u8; 32],                    // 32
    category: u8,                      // 1
    is_enabled: bool,                  // 1
    max_exposure_bps: u16,             // 2
    trading_fee_bps_override: u16,     // 2
    max_leverage: u16,                 // 2
    max_confidence_bps: u16,           // 2
    has_market_hours: bool,            // 1  ─┐
    open_hour: u8,                     // 1   │ MarketHours
    close_hour: u8,                    // 1   │ (4 bytes)
    trading_days: u8,                  // 1  ─┘
    created_at: i64,                   // 8
    updated_at: i64,                   // 8
    bump: u8,                          // 1
    _reserved: [u8; 32],              // 32
}
// Data: 137 bytes. With discriminator: 145.

/// Tracked asset info
#[derive(Debug, Clone)]
pub struct AssetInfo {
    pub asset_id: u16,
    pub feed_id: String,
    pub symbol: String,
    /// Per-asset oracle confidence threshold in basis points
    pub max_confidence_bps: u16,
}

#[derive(Debug, Deserialize)]
struct PythPriceMessage {
    #[serde(rename = "type")]
    msg_type: String,
    price_feed: Option<PythPriceFeed>,
}

#[derive(Debug, Deserialize)]
struct PythPriceFeed {
    id: String,
    price: PythPrice,
}

#[derive(Debug, Deserialize)]
struct PythPrice {
    price: String,
    conf: String,
    expo: i32,
    publish_time: i64,
}

#[derive(Debug, Serialize)]
struct PythSubscribe {
    #[serde(rename = "type")]
    msg_type: String,
    ids: Vec<String>,
}

pub struct PriceStream {
    ws_url: String,
    rpc_url: String,
    program_id: Pubkey,
    position_monitor: Arc<PositionMonitor>,
    tx_executor: Arc<TransactionExecutor>,
    redis_publisher: Arc<RedisPublisher>,
    /// feed_id (hex) -> AssetInfo
    assets: Arc<RwLock<HashMap<String, AssetInfo>>>,
}

impl PriceStream {
    pub fn new(
        config: &KeeperConfig,
        position_monitor: Arc<PositionMonitor>,
        tx_executor: Arc<TransactionExecutor>,
        redis_publisher: Arc<RedisPublisher>,
    ) -> Self {
        let rpc_url = config.rpc_urls.first().cloned().unwrap_or_default();
        Self {
            ws_url: config.pyth_ws_url.clone(),
            rpc_url,
            program_id: config.program_id,
            position_monitor,
            tx_executor,
            redis_publisher,
            assets: Arc::new(RwLock::new(HashMap::new())),
        }
    }

    pub async fn run(&self) -> Result<()> {
        // Load initial asset configs from on-chain
        if let Err(e) = self.refresh_asset_configs().await {
            warn!("Initial asset config load failed: {}", e);
        }

        // Spawn periodic asset config refresh (every 5 minutes)
        let assets_clone = self.assets.clone();
        let rpc_url = self.rpc_url.clone();
        let program_id = self.program_id;
        tokio::spawn(async move {
            let mut refresh_interval = interval(Duration::from_secs(300));
            loop {
                refresh_interval.tick().await;
                if let Err(e) = refresh_asset_configs_inner(&rpc_url, program_id, &assets_clone).await {
                    warn!("Asset config refresh failed: {}", e);
                }
            }
        });

        loop {
            match self.connect_and_stream().await {
                Ok(_) => {
                    warn!("Price stream disconnected, reconnecting...");
                }
                Err(e) => {
                    error!("Price stream error: {}, reconnecting in 3s...", e);
                    tokio::time::sleep(Duration::from_secs(3)).await;
                }
            }
        }
    }

    async fn refresh_asset_configs(&self) -> Result<()> {
        refresh_asset_configs_inner(&self.rpc_url, self.program_id, &self.assets).await
    }

    async fn connect_and_stream(&self) -> Result<()> {
        info!("Connecting to Pyth price stream: {}", self.ws_url);

        let (ws_stream, _) = connect_async(&self.ws_url).await?;
        let (mut write, mut read) = ws_stream.split();

        // Subscribe to all active asset feed IDs
        let feed_ids: Vec<String> = {
            let assets = self.assets.read().await;
            assets.keys().cloned().collect()
        };

        if feed_ids.is_empty() {
            warn!("No asset configs loaded, waiting for refresh...");
            tokio::time::sleep(Duration::from_secs(10)).await;
            return Ok(());
        }

        let subscribe_msg = PythSubscribe {
            msg_type: "subscribe".to_string(),
            ids: feed_ids.clone(),
        };

        write
            .send(Message::Text(serde_json::to_string(&subscribe_msg)?))
            .await?;

        info!("Subscribed to {} price feeds", feed_ids.len());

        // Set up ping interval
        let mut ping_interval = interval(Duration::from_secs(30));

        loop {
            tokio::select! {
                msg = read.next() => {
                    match msg {
                        Some(Ok(Message::Text(text))) => {
                            if let Err(e) = self.handle_message(&text).await {
                                error!("Error handling message: {}", e);
                            }
                        }
                        Some(Ok(Message::Ping(data))) => {
                            if let Err(e) = write.send(Message::Pong(data)).await {
                                error!("Error sending pong: {}", e);
                            }
                        }
                        Some(Ok(Message::Close(_))) => {
                            warn!("WebSocket closed by server");
                            return Ok(());
                        }
                        Some(Err(e)) => {
                            error!("WebSocket error: {}", e);
                            return Err(e.into());
                        }
                        None => {
                            warn!("WebSocket stream ended");
                            return Ok(());
                        }
                        _ => {}
                    }
                }
                _ = ping_interval.tick() => {
                    if let Err(e) = write.send(Message::Ping(vec![])).await {
                        error!("Error sending ping: {}", e);
                        return Err(e.into());
                    }
                }
            }
        }
    }

    async fn handle_message(&self, text: &str) -> Result<()> {
        let msg: PythPriceMessage = serde_json::from_str(text)?;

        if msg.msg_type == "price_update" {
            if let Some(feed) = msg.price_feed {
                let assets = self.assets.read().await;
                if let Some(asset_info) = assets.get(&feed.id) {
                    let price: i64 = feed.price.price.parse()?;
                    let conf: u64 = feed.price.conf.parse()?;

                    debug!(
                        "{} price: {} (conf: {}, asset_id: {})",
                        asset_info.symbol, price, conf, asset_info.asset_id
                    );

                    // Validate oracle confidence before acting on this price
                    let price_abs = price.unsigned_abs();
                    if price_abs > 0 {
                        let max_conf = price_abs * asset_info.max_confidence_bps as u64 / 10000;
                        if conf > max_conf {
                            debug!(
                                "{} confidence too wide ({} > {}), skipping",
                                asset_info.symbol, conf, max_conf
                            );
                            return Ok(());
                        }
                    }

                    // Check for liquidatable positions for this specific asset
                    let liquidatable = self
                        .position_monitor
                        .check_liquidatable_for_asset(price, asset_info.asset_id);

                    if !liquidatable.is_empty() {
                        info!(
                            "Found {} liquidatable {} positions at price {}",
                            liquidatable.len(),
                            asset_info.symbol,
                            price
                        );

                        for position_key in liquidatable {
                            if let Some(position) =
                                self.position_monitor.get_position(&position_key)
                            {
                                match self
                                    .tx_executor
                                    .liquidate(&position)
                                    .await
                                {
                                    Ok(sig) => {
                                        info!(
                                            "Liquidated position {} for user {}: {}",
                                            position.nonce, position.owner, sig
                                        );
                                        // Publish liquidation event to Redis for WebSocket broadcast
                                        self.redis_publisher
                                            .publish_liquidation(&position, &sig)
                                            .await;
                                        self.position_monitor.remove_position(&position_key);
                                    }
                                    Err(e) => {
                                        error!(
                                            "Failed to liquidate position {} for user {}: {}",
                                            position.nonce, position.owner, e
                                        );
                                    }
                                }
                            }
                        }
                    }
                }
            }
        }

        Ok(())
    }
}

/// Load AssetConfig accounts from on-chain and populate the assets map
async fn refresh_asset_configs_inner(
    rpc_url: &str,
    program_id: Pubkey,
    assets: &RwLock<HashMap<String, AssetInfo>>,
) -> Result<()> {
    let rpc_client = RpcClient::new(rpc_url.to_string());

    let filters = vec![
        RpcFilterType::DataSize(ASSET_CONFIG_ACCOUNT_SIZE),
    ];

    let config = RpcProgramAccountsConfig {
        filters: Some(filters),
        account_config: RpcAccountInfoConfig {
            encoding: Some(UiAccountEncoding::Base64),
            ..Default::default()
        },
        ..Default::default()
    };

    let accounts = rpc_client
        .get_program_accounts_with_config(&program_id, config)
        .await?;

    let mut new_assets = HashMap::new();

    for (_pubkey, account) in accounts {
        if account.data.len() < ASSET_CONFIG_ACCOUNT_SIZE as usize {
            continue;
        }

        if let Ok(asset_data) = AssetConfigData::try_from_slice(&account.data[8..]) {
            if !asset_data.is_enabled {
                continue;
            }

            let feed_id = hex::encode(asset_data.feed_id);
            let symbol = String::from_utf8_lossy(&asset_data.symbol)
                .trim_end_matches('\0')
                .to_string();

            new_assets.insert(
                feed_id.clone(),
                AssetInfo {
                    asset_id: asset_data.asset_id,
                    feed_id,
                    symbol: symbol.clone(),
                    max_confidence_bps: asset_data.max_confidence_bps,
                },
            );

            debug!("Loaded asset config: {} (id: {})", symbol, asset_data.asset_id);
        }
    }

    info!("Loaded {} asset configs from on-chain", new_assets.len());

    let mut assets_guard = assets.write().await;
    *assets_guard = new_assets;

    Ok(())
}
