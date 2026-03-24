use anyhow::{anyhow, Result};
use serde::{Deserialize, Serialize};
use solana_client::nonblocking::rpc_client::RpcClient;
use solana_sdk::{
    message::VersionedMessage,
    signature::{Keypair, Signature},
    signer::Signer,
    transaction::VersionedTransaction,
};
use std::sync::atomic::{AtomicUsize, Ordering};
use std::sync::Arc;
use std::time::Duration;
use tracing::{debug, info, warn};

use crate::config::KeeperConfig;
use crate::position_monitor::TrackedPosition;

/// Backend API response for build-liquidation
#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct BuildLiquidationResponse {
    transactions: Vec<TransactionData>,
    current_price: Option<f64>,
    message: String,
}

#[derive(Debug, Deserialize)]
struct TransactionData {
    /// base64 encoded versioned message bytes
    message: String,
    /// base64 encoded secret keys for ephemeral signers
    signers: Vec<String>,
}

/// Backend API request for build-liquidation
#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
struct BuildLiquidationRequest {
    liquidator_public_key: String,
    position_owner: String,
    nonce: u8,
    asset_id: u16,
}

pub struct TransactionExecutor {
    clients: Vec<RpcClient>,
    current_client: AtomicUsize,
    keypair: Arc<Keypair>,
    backend_url: String,
    http_client: reqwest::Client,
}

impl TransactionExecutor {
    pub fn new(config: &KeeperConfig) -> Result<Self> {
        let clients: Vec<RpcClient> = config
            .rpc_urls
            .iter()
            .map(|url| RpcClient::new(url.clone()))
            .collect();

        if clients.is_empty() {
            return Err(anyhow!("No RPC URLs configured"));
        }

        let http_client = reqwest::Client::builder()
            .timeout(Duration::from_secs(30))
            .build()?;

        Ok(Self {
            clients,
            current_client: AtomicUsize::new(0),
            keypair: Arc::new(Keypair::from_bytes(&config.keypair.to_bytes())?),
            backend_url: config.backend_url.clone(),
            http_client,
        })
    }

    /// Get the current RPC client with round-robin rotation
    fn get_client(&self) -> &RpcClient {
        let idx = self.current_client.fetch_add(1, Ordering::Relaxed) % self.clients.len();
        &self.clients[idx]
    }

    /// Execute a liquidation transaction with retry logic
    pub async fn liquidate(
        &self,
        position: &TrackedPosition,
    ) -> Result<Signature> {
        for attempt in 0..3u32 {
            match self.try_liquidate(position).await {
                Ok(sig) => return Ok(sig),
                Err(e) => {
                    if attempt < 2 && is_transient_error(&e) {
                        let delay = Duration::from_millis(500 * 2u64.pow(attempt));
                        warn!(
                            "Liquidation attempt {} failed (transient): {}, retrying in {:?}",
                            attempt + 1,
                            e,
                            delay
                        );
                        tokio::time::sleep(delay).await;
                    } else {
                        return Err(e);
                    }
                }
            }
        }
        Err(anyhow!("Liquidation failed after 3 attempts"))
    }

    /// Single liquidation attempt via backend API
    async fn try_liquidate(
        &self,
        position: &TrackedPosition,
    ) -> Result<Signature> {
        let client = self.get_client();

        info!(
            "Liquidating position: owner={}, nonce={}, asset_id={}, liq_price={}",
            position.owner, position.nonce, position.asset_id, position.liquidation_price
        );

        // 1. Call backend to build liquidation transaction with Pyth price update
        let url = format!("{}/pyth/build-liquidation", self.backend_url);
        let request = BuildLiquidationRequest {
            liquidator_public_key: self.keypair.pubkey().to_string(),
            position_owner: position.owner.to_string(),
            nonce: position.nonce,
            asset_id: position.asset_id,
        };

        let resp = self.http_client
            .post(&url)
            .json(&request)
            .send()
            .await?;

        if !resp.status().is_success() {
            let status = resp.status();
            let body = resp.text().await.unwrap_or_default();
            return Err(anyhow!("Backend returned {}: {}", status, body));
        }

        let build_result: BuildLiquidationResponse = resp.json().await?;
        debug!("Backend: {}", build_result.message);

        // 2. Sign and submit each transaction
        let mut last_signature = None;

        for tx_data in &build_result.transactions {
            // Decode the versioned message
            let message_bytes = base64::Engine::decode(
                &base64::engine::general_purpose::STANDARD,
                &tx_data.message,
            )?;
            let message: VersionedMessage = bincode::deserialize(&message_bytes)?;

            // Decode ephemeral signer keypairs
            let mut signers: Vec<Keypair> = Vec::new();
            for signer_b64 in &tx_data.signers {
                let secret_bytes = base64::Engine::decode(
                    &base64::engine::general_purpose::STANDARD,
                    signer_b64,
                )?;
                signers.push(Keypair::from_bytes(&secret_bytes)?);
            }

            // Build the signer list: keeper keypair + ephemeral signers
            let mut all_signers: Vec<&Keypair> = vec![self.keypair.as_ref()];
            for s in &signers {
                all_signers.push(s);
            }

            // Create and sign the versioned transaction
            let tx = VersionedTransaction::try_new(message, &all_signers)?;

            debug!("Sending liquidation transaction...");

            let signature = client
                .send_and_confirm_transaction(&tx)
                .await?;

            info!("Transaction confirmed: {}", signature);
            last_signature = Some(signature);
        }

        last_signature.ok_or_else(|| anyhow!("No transactions returned from backend"))
    }

    /// Execute batch liquidations (up to max_batch positions)
    pub async fn liquidate_batch(
        &self,
        positions: &[TrackedPosition],
        max_batch: usize,
    ) -> Vec<Result<Signature>> {
        let batch = &positions[..std::cmp::min(positions.len(), max_batch)];

        let mut results = Vec::with_capacity(batch.len());

        for position in batch {
            let result = self.liquidate(position).await;
            results.push(result);
        }

        results
    }

    /// Get keeper's SOL balance
    pub async fn get_balance(&self) -> Result<u64> {
        let client = self.get_client();
        let balance = client.get_balance(&self.keypair.pubkey()).await?;
        Ok(balance)
    }

    /// Check if keeper has sufficient balance
    pub async fn has_sufficient_balance(&self, min_balance: u64) -> Result<bool> {
        let balance = self.get_balance().await?;
        Ok(balance >= min_balance)
    }

    /// Get the keeper's public key as a string
    pub fn keeper_pubkey(&self) -> String {
        self.keypair.pubkey().to_string()
    }
}

/// Check if an error is transient (network-related) and worth retrying
fn is_transient_error(err: &anyhow::Error) -> bool {
    let msg = err.to_string().to_lowercase();
    msg.contains("timeout")
        || msg.contains("connection")
        || msg.contains("temporarily unavailable")
        || msg.contains("429")
        || msg.contains("503")
        || msg.contains("502")
}
