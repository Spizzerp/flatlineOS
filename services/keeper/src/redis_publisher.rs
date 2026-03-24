use redis::aio::ConnectionManager;
use redis::AsyncCommands;
use serde::Serialize;
use solana_sdk::signature::Signature;
use tracing::{error, info, warn};

use crate::position_monitor::{PositionSide, TrackedPosition};

/// Redis channel for liquidation events
/// SYNC WITH: services/websocket/src/server.ts (subscribes to "liquidations")
const LIQUIDATION_CHANNEL: &str = "liquidations";

/// Liquidation event published to Redis
/// SYNC WITH: LiquidationMessage.data in services/websocket/src/server.ts
#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
struct LiquidationEvent {
    user: String,
    nonce: u8,
    liquidator: String,
    side: &'static str,
    size_usd: String,
    leverage: u16,
    entry_price: String,
    liquidation_price: String,
    collateral_seized: String,
    liquidator_reward: String,
    timestamp: i64,
    signature: String,
}

pub struct RedisPublisher {
    conn: Option<ConnectionManager>,
    liquidator_pubkey: String,
}

impl RedisPublisher {
    pub async fn new(redis_url: &str, liquidator_pubkey: String) -> Self {
        match redis::Client::open(redis_url) {
            Ok(client) => match ConnectionManager::new(client).await {
                Ok(conn) => {
                    info!("Connected to Redis at {}", redis_url);
                    Self {
                        conn: Some(conn),
                        liquidator_pubkey,
                    }
                }
                Err(e) => {
                    warn!("Redis connection failed (events will not be published): {}", e);
                    Self {
                        conn: None,
                        liquidator_pubkey,
                    }
                }
            },
            Err(e) => {
                warn!("Invalid Redis URL (events will not be published): {}", e);
                Self {
                    conn: None,
                    liquidator_pubkey,
                }
            }
        }
    }

    /// Publish a liquidation event to Redis for the WebSocket server to broadcast
    pub async fn publish_liquidation(
        &self,
        position: &TrackedPosition,
        signature: &Signature,
    ) {
        let conn = match &self.conn {
            Some(c) => c,
            None => return, // Redis not available, skip silently
        };

        let event = LiquidationEvent {
            user: position.owner.to_string(),
            nonce: position.nonce,
            liquidator: self.liquidator_pubkey.clone(),
            side: match position.side {
                PositionSide::Long => "long",
                PositionSide::Short => "short",
            },
            size_usd: position.size_usd.to_string(),
            leverage: position.leverage,
            entry_price: position.entry_price.to_string(),
            liquidation_price: position.liquidation_price.to_string(),
            collateral_seized: position.collateral.to_string(),
            // Estimated: actual reward computed on-chain via config.liquidator_reward_bps
            // Default is 500 bps (5%). The WebSocket consumer can recompute if needed.
            liquidator_reward: (position.collateral * 500 / 10000).to_string(),
            timestamp: chrono::Utc::now().timestamp(),
            signature: signature.to_string(),
        };

        let payload = match serde_json::to_string(&event) {
            Ok(p) => p,
            Err(e) => {
                error!("Failed to serialize liquidation event: {}", e);
                return;
            }
        };

        let mut conn = conn.clone();
        if let Err(e) = conn
            .publish::<_, _, i64>(LIQUIDATION_CHANNEL, &payload)
            .await
        {
            error!("Failed to publish liquidation to Redis: {}", e);
        } else {
            info!(
                "Published liquidation event for user {} (sig: {})",
                position.owner, signature
            );
        }
    }
}
