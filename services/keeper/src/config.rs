use anyhow::Result;
use solana_sdk::{pubkey::Pubkey, signature::Keypair};
use std::{env, fs, str::FromStr};

pub struct KeeperConfig {
    /// RPC endpoints (primary + fallbacks)
    pub rpc_urls: Vec<String>,

    /// Geyser gRPC endpoint
    pub geyser_endpoint: String,

    /// Pyth WebSocket URL
    pub pyth_ws_url: String,

    /// Program ID
    pub program_id: Pubkey,

    /// Keeper keypair for signing liquidation transactions
    pub keypair: Keypair,

    /// Redis URL for pub/sub
    pub redis_url: String,

    /// Backend URL for Pyth transaction building
    pub backend_url: String,

    /// Priority fee in micro-lamports per compute unit
    pub priority_fee_micro_lamports: u64,

    /// Maximum positions to liquidate per batch
    pub max_batch_size: usize,

    /// Check interval in milliseconds
    pub check_interval_ms: u64,

    /// Maximum price staleness in seconds
    pub max_price_staleness_secs: u64,
}

impl KeeperConfig {
    pub fn load() -> Result<Self> {
        dotenvy::dotenv().ok();

        // Load RPC URLs (comma-separated)
        let rpc_urls: Vec<String> = env::var("RPC_URLS")
            .unwrap_or_else(|_| "https://api.devnet.solana.com".to_string())
            .split(',')
            .map(|s| s.trim().to_string())
            .collect();

        let geyser_endpoint = env::var("GEYSER_ENDPOINT")
            .unwrap_or_else(|_| "https://grpc.devnet.helius.xyz:443".to_string());

        let pyth_ws_url = env::var("PYTH_WS_URL")
            .unwrap_or_else(|_| "wss://hermes.pyth.network/ws".to_string());

        let program_id = Pubkey::from_str(
            &env::var("PROGRAM_ID")
                .unwrap_or_else(|_| "FLatXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXX".to_string()),
        )?;

        // Load keypair: KEEPER_KEYPAIR as JSON array string (cloud), or KEEPER_KEYPAIR_PATH as file path (local)
        let keypair = if let Ok(json_str) = env::var("KEEPER_KEYPAIR") {
            let keypair_bytes: Vec<u8> = serde_json::from_str(&json_str)?;
            Keypair::from_bytes(&keypair_bytes)?
        } else {
            let keypair_path = env::var("KEEPER_KEYPAIR_PATH")
                .unwrap_or_else(|_| "~/.config/solana/id.json".to_string());
            let keypair_path = shellexpand::tilde(&keypair_path).to_string();
            let keypair_bytes: Vec<u8> = serde_json::from_str(&fs::read_to_string(&keypair_path)?)?;
            Keypair::from_bytes(&keypair_bytes)?
        };

        let redis_url = env::var("REDIS_URL")
            .unwrap_or_else(|_| "redis://localhost:6379".to_string());

        let backend_url = env::var("BACKEND_URL")
            .unwrap_or_else(|_| "http://localhost:3002".to_string());

        let priority_fee_micro_lamports = env::var("PRIORITY_FEE_MICRO_LAMPORTS")
            .unwrap_or_else(|_| "1000".to_string())
            .parse()?;

        let max_batch_size = env::var("MAX_BATCH_SIZE")
            .unwrap_or_else(|_| "5".to_string())
            .parse()?;

        let check_interval_ms = env::var("CHECK_INTERVAL_MS")
            .unwrap_or_else(|_| "100".to_string())
            .parse()?;

        let max_price_staleness_secs = env::var("MAX_PRICE_STALENESS_SECS")
            .unwrap_or_else(|_| "2".to_string())
            .parse()?;

        Ok(Self {
            rpc_urls,
            geyser_endpoint,
            pyth_ws_url,
            program_id,
            keypair,
            redis_url,
            backend_url,
            priority_fee_micro_lamports,
            max_batch_size,
            check_interval_ms,
            max_price_staleness_secs,
        })
    }
}
