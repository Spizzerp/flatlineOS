use anyhow::Result;
use std::sync::Arc;
use tokio::signal;
use tracing::{info, Level};
use tracing_subscriber::FmtSubscriber;

mod config;
mod constants;
mod geyser_sync;
mod position_monitor;
mod price_stream;
mod redis_publisher;
mod tx_executor;

use config::KeeperConfig;
use geyser_sync::GeyserSync;
use position_monitor::PositionMonitor;
use price_stream::PriceStream;
use redis_publisher::RedisPublisher;
use tx_executor::TransactionExecutor;

#[tokio::main]
async fn main() -> Result<()> {
    // Initialize logging
    let subscriber = FmtSubscriber::builder()
        .with_max_level(Level::INFO)
        .with_target(false)
        .with_thread_ids(true)
        .with_file(true)
        .with_line_number(true)
        .finish();

    tracing::subscriber::set_global_default(subscriber)?;

    info!("Starting FLAT LINE Liquidation Keeper");

    // Load configuration
    let config = KeeperConfig::load()?;
    info!("Configuration loaded");

    // Initialize components
    let position_monitor = Arc::new(PositionMonitor::new());
    let tx_executor = Arc::new(TransactionExecutor::new(&config)?);

    // Initialize Redis publisher for liquidation events
    let redis_publisher = Arc::new(RedisPublisher::new(
        &config.redis_url,
        tx_executor.keeper_pubkey(),
    ).await);

    // Start price stream (now takes full config for RPC access)
    let price_stream = PriceStream::new(
        &config,
        position_monitor.clone(),
        tx_executor.clone(),
        redis_publisher,
    );

    // Start Geyser sync for position updates
    let geyser_sync = GeyserSync::new(
        &config,
        position_monitor.clone(),
    );

    // Spawn tasks
    let price_handle = tokio::spawn(async move {
        if let Err(e) = price_stream.run().await {
            tracing::error!("Price stream error: {}", e);
        }
    });

    let geyser_handle = tokio::spawn(async move {
        if let Err(e) = geyser_sync.run().await {
            tracing::error!("Geyser sync error: {}", e);
        }
    });

    // Wait for shutdown signal
    info!("Keeper running. Press Ctrl+C to stop.");
    signal::ctrl_c().await?;

    info!("Shutting down...");

    // Clean up
    price_handle.abort();
    geyser_handle.abort();

    info!("Keeper stopped");
    Ok(())
}
