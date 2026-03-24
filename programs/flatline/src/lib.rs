use anchor_lang::prelude::*;

pub mod errors;
pub mod events;
pub mod instructions;
pub mod state;

use instructions::*;

declare_id!("AZTe4xxdjbLMntRUXnq1joQKELFnfNeGXvtqdhL2Uj7J");

#[program]
pub mod flatline {
    use super::*;

    /// Initialize the FLAT LINE protocol
    /// Creates Config and LpPool accounts
    pub fn initialize_config(ctx: Context<InitializeConfig>) -> Result<()> {
        instructions::initialize::initialize_config(ctx)
    }

    /// Update protocol configuration (admin only)
    pub fn update_config(ctx: Context<UpdateConfig>, params: UpdateConfigParams) -> Result<()> {
        instructions::initialize::update_config(ctx, params)
    }

    /// Initialize the asset registry (admin only)
    pub fn initialize_asset_registry(ctx: Context<InitializeAssetRegistry>) -> Result<()> {
        instructions::asset_registry::initialize_asset_registry(ctx)
    }

    /// Add a new asset to the registry (admin only)
    pub fn add_asset(ctx: Context<AddAsset>, params: AddAssetParams) -> Result<()> {
        instructions::asset_registry::add_asset(ctx, params)
    }

    /// Update an existing asset's configuration (admin only)
    pub fn update_asset(ctx: Context<UpdateAsset>, asset_id: u16, params: UpdateAssetParams) -> Result<()> {
        instructions::asset_registry::update_asset(ctx, asset_id, params)
    }

    /// Disable an asset (admin only)
    /// Existing positions can still be closed, but no new opens
    pub fn disable_asset(ctx: Context<DisableAsset>, asset_id: u16) -> Result<()> {
        instructions::asset_registry::disable_asset(ctx, asset_id)
    }

    /// Deposit SOL into the LP pool
    /// Returns LP shares proportional to pool value
    pub fn deposit_lp(ctx: Context<DepositLp>, amount: u64) -> Result<()> {
        instructions::lp::deposit_lp(ctx, amount)
    }

    /// Withdraw SOL from the LP pool by burning shares
    pub fn withdraw_lp(ctx: Context<WithdrawLp>, shares_to_burn: u64) -> Result<()> {
        instructions::lp::withdraw_lp(ctx, shares_to_burn)
    }

    /// Open a leveraged position
    /// side: 0 = long, 1 = short
    /// size_usd: Position size in microUSD (1_000_000 = $1)
    /// leverage: Per-asset max leverage validated via AssetConfig
    /// nonce: Unique identifier for this position (allows multiple positions)
    /// asset_id: Dynamic asset ID from AssetRegistry
    pub fn open_position(
        ctx: Context<OpenPosition>,
        side: u8,
        size_usd: u64,
        leverage: u16,
        nonce: u8,
        asset_id: u16,
    ) -> Result<()> {
        instructions::trading::open_position(ctx, side, size_usd, leverage, nonce, asset_id)
    }

    /// Close an open position and settle PnL
    pub fn close_position(ctx: Context<ClosePosition>, nonce: u8) -> Result<()> {
        instructions::trading::close_position(ctx, nonce)
    }

    /// Liquidate a position that has reached -100% PnL
    /// Can be called by anyone (keeper incentivized with reward)
    pub fn liquidate_position(
        ctx: Context<LiquidatePosition>,
        user: Pubkey,
        nonce: u8,
    ) -> Result<()> {
        instructions::liquidation::liquidate_position(ctx, user, nonce)
    }

    /// Adjust per-asset fees (Phase 4: ML fee adjustor)
    /// Can only be called by the authorized fee_adjustor key
    /// Safety: max ±50 bps change per call, 3600s cooldown
    pub fn adjust_asset_fees(
        ctx: Context<AdjustAssetFees>,
        asset_id: u16,
        params: AdjustAssetFeesParams,
    ) -> Result<()> {
        instructions::asset_registry::adjust_asset_fees(ctx, asset_id, params)
    }

    /// Initialize the insurance fund (admin only)
    pub fn initialize_insurance_fund(ctx: Context<InitializeInsuranceFund>) -> Result<()> {
        instructions::insurance::initialize_insurance_fund(ctx)
    }

    /// Deposit SOL into the insurance fund
    pub fn deposit_insurance(ctx: Context<DepositInsurance>, amount: u64) -> Result<()> {
        instructions::insurance::deposit_insurance(ctx, amount)
    }

    /// Withdraw SOL from the insurance fund (24hr cooldown)
    pub fn withdraw_insurance(ctx: Context<WithdrawInsurance>, shares_to_burn: u64) -> Result<()> {
        instructions::insurance::withdraw_insurance(ctx, shares_to_burn)
    }

    /// Route pending insurance fees from LP vault to insurance vault (admin only)
    pub fn route_insurance_fees(ctx: Context<RouteInsuranceFees>) -> Result<()> {
        instructions::insurance::route_insurance_fees(ctx)
    }

    // ── Grid Mode v3 (scrolling grid with resolver) ────────────────────────

    /// Initialize the grid resolver config (admin only)
    pub fn initialize_grid_resolver(
        ctx: Context<InitializeGridResolver>,
        resolver: Pubkey,
    ) -> Result<()> {
        instructions::grid::initialize_grid_resolver(ctx, resolver)
    }

    /// Update the grid resolver key (admin only)
    pub fn update_grid_resolver(
        ctx: Context<UpdateGridResolver>,
        new_resolver: Pubkey,
    ) -> Result<()> {
        instructions::grid::update_grid_resolver(ctx, new_resolver)
    }

    /// Place a grid bet tied to user's active position
    pub fn place_grid_bet(
        ctx: Context<PlaceGridBet>,
        target_row: u8,
        wager_usd: u64,
        asset_id: u16,
        finalization_ts: i64,
        column_index: u8,
        num_columns: u8,
    ) -> Result<()> {
        instructions::grid::place_grid_bet(ctx, target_row, wager_usd, asset_id, finalization_ts, column_index, num_columns)
    }

    /// Resolve a grid bet (authorized resolver only, no Pyth proof needed)
    pub fn resolve_grid_bet(
        ctx: Context<ResolveGridBet>,
        bet_owner: Pubkey,
        finalization_ts: i64,
        target_row: u8,
    ) -> Result<()> {
        instructions::grid::resolve_grid_bet(ctx, bet_owner, finalization_ts, target_row)
    }

    /// Expire a grid bet (resolver during grace, permissionless after)
    pub fn expire_grid_bet(
        ctx: Context<ExpireGridBet>,
        bet_owner: Pubkey,
        finalization_ts: i64,
        target_row: u8,
    ) -> Result<()> {
        instructions::grid::expire_grid_bet(ctx, bet_owner, finalization_ts, target_row)
    }

    /// Cancel an un-finalized grid bet (resolver only, refunds wager)
    pub fn cancel_grid_bet(
        ctx: Context<CancelGridBet>,
        bet_owner: Pubkey,
        finalization_ts: i64,
        target_row: u8,
    ) -> Result<()> {
        instructions::grid::cancel_grid_bet(ctx, bet_owner, finalization_ts, target_row)
    }

    // ── Grid Session Keys (zero-popup grid bets) ─────────────────────────

    /// Initialize a grid session escrow (user signs, deposits SOL budget)
    pub fn initialize_grid_session(
        ctx: Context<InitializeGridSession>,
        deposit_lamports: u64,
    ) -> Result<()> {
        instructions::grid::initialize_grid_session(ctx, deposit_lamports)
    }

    /// Place a grid bet from session escrow (relayer signs, no user popup)
    pub fn place_grid_bet_session(
        ctx: Context<PlaceGridBetSession>,
        bet_owner: Pubkey,
        target_row: u8,
        wager_usd: u64,
        asset_id: u16,
        finalization_ts: i64,
        column_index: u8,
        num_columns: u8,
    ) -> Result<()> {
        instructions::grid::place_grid_bet_session(ctx, bet_owner, target_row, wager_usd, asset_id, finalization_ts, column_index, num_columns)
    }

    /// Close a grid session, return remaining funds to owner
    pub fn close_grid_session(
        ctx: Context<CloseGridSession>,
        session_owner: Pubkey,
    ) -> Result<()> {
        instructions::grid::close_grid_session(ctx, session_owner)
    }

    /// Top up an existing grid session with more SOL
    pub fn top_up_grid_session(
        ctx: Context<TopUpGridSession>,
        amount: u64,
    ) -> Result<()> {
        instructions::grid::top_up_grid_session(ctx, amount)
    }

    /// Migration: Close old accounts to handle struct layout changes
    /// Admin only - transfers vault SOL back to admin
    /// Run this before reinitializing with new struct layout
    pub fn migrate_close_accounts(ctx: Context<MigrateCloseAccounts>) -> Result<()> {
        instructions::migration::migrate_close_accounts(ctx)
    }

    /// Withdraw accumulated treasury fees from the LP vault (admin only)
    /// amount=0 drains all pending treasury fees
    pub fn withdraw_treasury_fees(ctx: Context<WithdrawTreasuryFees>, amount: u64) -> Result<()> {
        instructions::fees::withdraw_treasury_fees(ctx, amount)
    }

    /// Withdraw accumulated insurance fees from the LP vault (admin only)
    /// amount=0 drains all pending insurance fees
    pub fn withdraw_insurance_fees(ctx: Context<WithdrawInsuranceFees>, amount: u64) -> Result<()> {
        instructions::fees::withdraw_insurance_fees(ctx, amount)
    }
}
