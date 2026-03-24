use anchor_lang::prelude::*;

#[error_code]
pub enum FlatlineError {
    #[msg("Invalid leverage tier. Must be 100, 500, or 1000")]
    InvalidLeverageTier,

    #[msg("Invalid position size. Must be 1, 5, or 10 USD")]
    InvalidPositionSize,

    #[msg("Position size exceeds maximum of $5")]
    PositionSizeExceedsMax,

    #[msg("User already has an open position")]
    PositionAlreadyOpen,

    #[msg("No open position found")]
    NoOpenPosition,

    #[msg("Position cannot be liquidated yet")]
    PositionNotLiquidatable,

    #[msg("Price feed is stale (older than max_price_staleness_secs)")]
    StalePriceFeed,

    #[msg("Invalid price feed account")]
    InvalidPriceFeed,

    #[msg("Insufficient LP pool liquidity")]
    InsufficientLiquidity,

    #[msg("Insufficient user balance")]
    InsufficientBalance,

    #[msg("LP shares cannot be zero")]
    ZeroLpShares,

    #[msg("Withdrawal would leave pool insolvent")]
    WithdrawalWouldCauseInsolvency,

    #[msg("Math overflow occurred")]
    MathOverflow,

    #[msg("Math underflow occurred")]
    MathUnderflow,

    #[msg("Invalid authority")]
    InvalidAuthority,

    #[msg("Protocol is paused")]
    ProtocolPaused,

    #[msg("Invalid nonce provided")]
    InvalidNonce,

    #[msg("Position has expired")]
    PositionExpired,

    #[msg("Fee calculation error")]
    FeeCalculationError,

    #[msg("Invalid oracle confidence interval")]
    InvalidOracleConfidence,

    #[msg("Invalid side. Must be 0 (long) or 1 (short)")]
    InvalidSide,

    #[msg("Invalid config value - exceeds allowed bounds")]
    InvalidConfigValue,

    #[msg("Migration blocked: close all open positions first")]
    MigrationBlockedByOpenPositions,

    #[msg("Invalid asset ID")]
    InvalidAsset,

    #[msg("Asset exposure limit exceeded")]
    AssetExposureLimitExceeded,

    #[msg("Asset is disabled for trading")]
    AssetDisabled,

    #[msg("Market is closed for this asset")]
    MarketClosed,

    #[msg("Fee adjustment rate-of-change limit exceeded (max ±50 bps per call)")]
    FeeAdjustmentTooLarge,

    #[msg("Fee adjustment cooldown not elapsed (3600s minimum between adjustments)")]
    FeeAdjustmentCooldown,

    #[msg("Invalid fee adjustor authority")]
    InvalidFeeAdjustor,

    #[msg("Withdrawal amount exceeds pending fees")]
    WithdrawalExceedsPendingFees,

    #[msg("Insurance withdrawal cooldown not elapsed (24 hours)")]
    InsuranceWithdrawalCooldown,

    // Grid mode errors
    #[msg("Must have an active position to place a grid bet")]
    GridNoActivePosition,

    #[msg("Grid bet asset must match position asset")]
    GridAssetMismatch,

    #[msg("Invalid grid row index")]
    GridInvalidRow,

    #[msg("Grid bet has already been claimed or closed")]
    GridBetAlreadyClaimed,

    #[msg("Column has not reached finalization line yet")]
    GridBetNotFinalized,

    #[msg("Resolution window has passed (finalization + grace period)")]
    GridFinalizationExpired,

    #[msg("Finalization timestamp is in the past or too far in the future")]
    GridInvalidFinalization,

    #[msg("Signer is not the authorized grid resolver")]
    InvalidGridResolver,

    #[msg("Grid session is inactive or expired")]
    GridSessionInactive,

    #[msg("Grid session has insufficient balance")]
    GridSessionInsufficientBalance,
}
