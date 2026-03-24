use anchor_lang::prelude::*;
use anchor_lang::system_program;
use pyth_solana_receiver_sdk::price_update::{PriceUpdateV2, VerificationLevel};
use crate::state::{Config, LpPool, AssetConfig, Position, GridBet, GridResolverConfig, GridSession};
use crate::state::grid::*;
use crate::events::{GridBetPlaced, GridBetResolved, GridBetExpired, GridBetCancelled, GridSessionCreated, GridSessionClosed, GridBetPlacedSession};
use crate::errors::FlatlineError;

// ── initialize_grid_resolver ────────────────────────────────────────────────

#[derive(Accounts)]
pub struct InitializeGridResolver<'info> {
    #[account(mut)]
    pub admin: Signer<'info>,

    #[account(
        seeds = [Config::SEED],
        bump = config.bump,
        constraint = config.admin == admin.key() @ FlatlineError::InvalidAuthority
    )]
    pub config: Account<'info, Config>,

    #[account(
        init,
        payer = admin,
        space = 8 + GridResolverConfig::INIT_SPACE,
        seeds = [GridResolverConfig::SEED],
        bump
    )]
    pub grid_resolver_config: Account<'info, GridResolverConfig>,

    pub system_program: Program<'info, System>,
}

pub fn initialize_grid_resolver(
    ctx: Context<InitializeGridResolver>,
    resolver: Pubkey,
) -> Result<()> {
    let config = &mut ctx.accounts.grid_resolver_config;
    config.resolver = resolver;
    config.admin = ctx.accounts.admin.key();
    config.bump = ctx.bumps.grid_resolver_config;
    Ok(())
}

// ── update_grid_resolver ────────────────────────────────────────────────────

#[derive(Accounts)]
pub struct UpdateGridResolver<'info> {
    #[account(mut)]
    pub admin: Signer<'info>,

    #[account(
        mut,
        seeds = [GridResolverConfig::SEED],
        bump = grid_resolver_config.bump,
        constraint = grid_resolver_config.admin == admin.key() @ FlatlineError::InvalidAuthority
    )]
    pub grid_resolver_config: Account<'info, GridResolverConfig>,
}

pub fn update_grid_resolver(
    ctx: Context<UpdateGridResolver>,
    new_resolver: Pubkey,
) -> Result<()> {
    ctx.accounts.grid_resolver_config.resolver = new_resolver;
    Ok(())
}

// ── place_grid_bet ──────────────────────────────────────────────────────────

#[derive(Accounts)]
#[instruction(target_row: u8, wager_usd: u64, asset_id: u16, finalization_ts: i64, column_index: u8, num_columns: u8)]
pub struct PlaceGridBet<'info> {
    #[account(mut)]
    pub user: Signer<'info>,

    #[account(
        seeds = [Config::SEED],
        bump = config.bump,
        constraint = !config.is_paused @ FlatlineError::ProtocolPaused
    )]
    pub config: Account<'info, Config>,

    #[account(
        mut,
        seeds = [LpPool::SEED],
        bump = lp_pool.bump
    )]
    pub lp_pool: Account<'info, LpPool>,

    /// CHECK: LP vault PDA that holds SOL
    #[account(
        mut,
        seeds = [b"lp_vault"],
        bump
    )]
    pub lp_vault: AccountInfo<'info>,

    #[account(
        seeds = [AssetConfig::SEED, &asset_id.to_le_bytes()],
        bump = asset_config.bump,
        constraint = asset_config.is_enabled @ FlatlineError::AssetDisabled
    )]
    pub asset_config: Account<'info, AssetConfig>,

    /// User's active position on the same asset (read-only verification)
    #[account(
        seeds = [Position::SEED, user.key().as_ref(), &[0u8]],
        bump = position.bump,
        constraint = position.is_active @ FlatlineError::GridNoActivePosition,
        constraint = position.asset_id == asset_id @ FlatlineError::GridAssetMismatch,
    )]
    pub position: Account<'info, Position>,

    #[account(
        init,
        payer = user,
        space = 8 + GridBet::INIT_SPACE,
        seeds = [GridBet::SEED, user.key().as_ref(), &finalization_ts.to_le_bytes(), &[target_row]],
        bump
    )]
    pub grid_bet: Account<'info, GridBet>,

    /// Pyth price update for center price + collateral calculation
    pub price_update: Account<'info, PriceUpdateV2>,

    pub system_program: Program<'info, System>,
}

pub fn place_grid_bet(
    ctx: Context<PlaceGridBet>,
    target_row: u8,
    wager_usd: u64,
    asset_id: u16,
    finalization_ts: i64,
    column_index: u8,
    num_columns: u8,
) -> Result<()> {
    let config = &ctx.accounts.config;
    let lp_pool = &mut ctx.accounts.lp_pool;
    let grid_bet = &mut ctx.accounts.grid_bet;
    let asset_config = &ctx.accounts.asset_config;
    let clock = Clock::get()?;
    let now = clock.unix_timestamp;

    // Validate finalization_ts: must be in the future but within 120s
    require!(
        finalization_ts > now,
        FlatlineError::GridInvalidFinalization
    );
    require!(
        finalization_ts <= now + GRID_MAX_FINALIZATION_FUTURE_SECS,
        FlatlineError::GridInvalidFinalization
    );

    // Validate row index
    require!(
        target_row < DEFAULT_NUM_ROWS,
        FlatlineError::GridInvalidRow
    );

    // Validate wager amount
    require!(
        is_valid_grid_wager(wager_usd),
        FlatlineError::InvalidPositionSize
    );

    // Get current price from Pyth
    let feed_id = &asset_config.feed_id;
    let price_data = ctx.accounts.price_update
        .get_price_no_older_than_with_custom_verification_level(
            &clock,
            config.max_price_staleness_secs as u64,
            feed_id,
            VerificationLevel::Partial { num_signatures: 5 },
        )
        .map_err(|_| FlatlineError::StalePriceFeed)?;

    require!(price_data.price > 0, FlatlineError::InvalidPriceFeed);

    // Calculate wager in lamports
    let wager_lamports = crate::state::Position::calculate_collateral(
        wager_usd,
        price_data.price,
        price_data.exponent,
    )?;

    // Calculate multipliers
    let row_mult = calculate_row_multiplier_bps(target_row, DEFAULT_NUM_ROWS);
    let col_mult = calculate_column_multiplier_bps(column_index, num_columns);
    let combined_mult = calculate_combined_multiplier_bps(row_mult, col_mult);

    let max_payout = (wager_lamports as u128)
        .checked_mul(combined_mult as u128)
        .ok_or(FlatlineError::MathOverflow)?
        .checked_div(100)
        .ok_or(FlatlineError::MathOverflow)? as u64;

    // Check LP pool has sufficient liquidity for max payout
    require!(
        lp_pool.has_sufficient_liquidity(max_payout),
        FlatlineError::InsufficientLiquidity
    );

    // Collect fee (2% of wager, split like trading fees)
    let fee_bps: u16 = 200; // 2%
    let fee = (wager_lamports as u128)
        .checked_mul(fee_bps as u128)
        .ok_or(FlatlineError::MathOverflow)?
        .checked_div(10000)
        .ok_or(FlatlineError::MathOverflow)? as u64;

    let (lp_fee, treasury_fee, insurance_fee) = config.calculate_fee_split(fee)?;
    lp_pool.pending_fees = lp_pool.pending_fees
        .checked_add(lp_fee)
        .ok_or(FlatlineError::MathOverflow)?;
    lp_pool.pending_treasury_fees = lp_pool.pending_treasury_fees
        .checked_add(treasury_fee)
        .ok_or(FlatlineError::MathOverflow)?;
    lp_pool.pending_insurance_fees = lp_pool.pending_insurance_fees
        .checked_add(insurance_fee)
        .ok_or(FlatlineError::MathOverflow)?;

    let total_deposit = wager_lamports
        .checked_add(fee)
        .ok_or(FlatlineError::MathOverflow)?;

    // Transfer wager + fee from user to LP vault
    system_program::transfer(
        CpiContext::new(
            ctx.accounts.system_program.to_account_info(),
            system_program::Transfer {
                from: ctx.accounts.user.to_account_info(),
                to: ctx.accounts.lp_vault.to_account_info(),
            },
        ),
        total_deposit,
    )?;

    // Reserve max payout in LP pool
    lp_pool.reserve_liquidity(max_payout)?;

    // Track volume
    lp_pool.total_volume_usd = lp_pool.total_volume_usd
        .checked_add(wager_usd as u128)
        .ok_or(FlatlineError::MathOverflow)?;

    // Initialize bet
    grid_bet.owner = ctx.accounts.user.key();
    grid_bet.asset_id = asset_id;
    grid_bet.center_price = price_data.price;
    grid_bet.price_expo = price_data.exponent;
    grid_bet.row_band_bps = DEFAULT_ROW_BAND_BPS;
    grid_bet.num_rows = DEFAULT_NUM_ROWS;
    grid_bet.target_row = target_row;
    grid_bet.wager = wager_lamports;
    grid_bet.row_multiplier_bps = row_mult;
    grid_bet.column_multiplier_bps = col_mult;
    grid_bet.combined_multiplier_bps = combined_mult;
    grid_bet.max_payout = max_payout;
    grid_bet.status = GRID_BET_ACTIVE;
    grid_bet.placed_at = now;
    grid_bet.finalization_ts = finalization_ts;
    grid_bet.min_dwell_secs = GRID_DWELL_SECS;
    grid_bet.bump = ctx.bumps.grid_bet;
    grid_bet._reserved = [0; 8];

    emit!(GridBetPlaced {
        user: ctx.accounts.user.key(),
        asset_id,
        target_row,
        center_price: price_data.price,
        wager: wager_lamports,
        row_multiplier_bps: row_mult,
        column_multiplier_bps: col_mult,
        combined_multiplier_bps: combined_mult,
        max_payout,
        fee,
        finalization_ts,
        timestamp: now,
    });

    Ok(())
}

// ── resolve_grid_bet ────────────────────────────────────────────────────────

#[derive(Accounts)]
#[instruction(bet_owner: Pubkey, finalization_ts: i64, target_row: u8)]
pub struct ResolveGridBet<'info> {
    /// Authorized resolver (backend relayer)
    #[account(mut)]
    pub resolver: Signer<'info>,

    #[account(
        seeds = [GridResolverConfig::SEED],
        bump = grid_resolver_config.bump,
        constraint = grid_resolver_config.resolver == resolver.key() @ FlatlineError::InvalidGridResolver
    )]
    pub grid_resolver_config: Account<'info, GridResolverConfig>,

    #[account(
        mut,
        seeds = [LpPool::SEED],
        bump = lp_pool.bump
    )]
    pub lp_pool: Account<'info, LpPool>,

    /// CHECK: LP vault PDA that holds SOL
    #[account(
        mut,
        seeds = [b"lp_vault"],
        bump
    )]
    pub lp_vault: AccountInfo<'info>,

    /// CHECK: The original bet owner who receives payout
    #[account(mut, constraint = bet_owner_account.key() == bet_owner @ FlatlineError::InvalidAuthority)]
    pub bet_owner_account: AccountInfo<'info>,

    #[account(
        mut,
        seeds = [GridBet::SEED, bet_owner.as_ref(), &finalization_ts.to_le_bytes(), &[target_row]],
        bump = grid_bet.bump,
        constraint = grid_bet.owner == bet_owner @ FlatlineError::InvalidAuthority,
        constraint = grid_bet.status == GRID_BET_ACTIVE @ FlatlineError::GridBetAlreadyClaimed,
        close = bet_owner_account
    )]
    pub grid_bet: Account<'info, GridBet>,

    pub system_program: Program<'info, System>,
}

pub fn resolve_grid_bet(
    ctx: Context<ResolveGridBet>,
    _bet_owner: Pubkey,
    _finalization_ts: i64,
    _target_row: u8,
) -> Result<()> {
    let lp_pool = &mut ctx.accounts.lp_pool;
    let grid_bet = &mut ctx.accounts.grid_bet;
    let clock = Clock::get()?;
    let now = clock.unix_timestamp;

    // Must be within resolution window: [finalization_ts, finalization_ts + grace]
    require!(
        now >= grid_bet.finalization_ts,
        FlatlineError::GridBetNotFinalized
    );
    require!(
        now <= grid_bet.finalization_ts + GRID_FINALIZATION_GRACE_SECS,
        FlatlineError::GridFinalizationExpired
    );

    let payout = grid_bet.max_payout;

    // Transfer payout from LP vault to bet owner
    let vault_bump = ctx.bumps.lp_vault;
    let vault_seeds: &[&[u8]] = &[b"lp_vault", &[vault_bump]];
    let signer_seeds = &[vault_seeds];

    system_program::transfer(
        CpiContext::new_with_signer(
            ctx.accounts.system_program.to_account_info(),
            system_program::Transfer {
                from: ctx.accounts.lp_vault.to_account_info(),
                to: ctx.accounts.bet_owner_account.to_account_info(),
            },
            signer_seeds,
        ),
        payout,
    )?;

    // Release reserved liquidity
    lp_pool.release_liquidity(grid_bet.max_payout)?;

    // LP pool loses the net payout (payout - wager, since wager was already deposited)
    let net_loss = payout
        .checked_sub(grid_bet.wager)
        .ok_or(FlatlineError::MathUnderflow)?;
    lp_pool.total_liquidity = lp_pool.total_liquidity
        .checked_sub(net_loss)
        .ok_or(FlatlineError::InsufficientLiquidity)?;

    // Mark bet as won (account will be closed by constraint)
    grid_bet.status = GRID_BET_WON;

    emit!(GridBetResolved {
        user: grid_bet.owner,
        asset_id: grid_bet.asset_id,
        target_row: grid_bet.target_row,
        wager: grid_bet.wager,
        payout,
        finalization_ts: grid_bet.finalization_ts,
        timestamp: now,
    });

    Ok(())
}

// ── expire_grid_bet ─────────────────────────────────────────────────────────

#[derive(Accounts)]
#[instruction(bet_owner: Pubkey, finalization_ts: i64, target_row: u8)]
pub struct ExpireGridBet<'info> {
    /// Resolver during grace period, anyone after grace period
    #[account(mut)]
    pub payer: Signer<'info>,

    #[account(
        mut,
        seeds = [LpPool::SEED],
        bump = lp_pool.bump
    )]
    pub lp_pool: Account<'info, LpPool>,

    /// CHECK: The original bet owner who receives rent refund
    #[account(mut, constraint = bet_owner_account.key() == bet_owner @ FlatlineError::InvalidAuthority)]
    pub bet_owner_account: AccountInfo<'info>,

    #[account(
        mut,
        seeds = [GridBet::SEED, bet_owner.as_ref(), &finalization_ts.to_le_bytes(), &[target_row]],
        bump = grid_bet.bump,
        constraint = grid_bet.owner == bet_owner @ FlatlineError::InvalidAuthority,
        constraint = grid_bet.status == GRID_BET_ACTIVE @ FlatlineError::GridBetAlreadyClaimed,
        close = bet_owner_account
    )]
    pub grid_bet: Account<'info, GridBet>,

    /// Optional: grid resolver config (needed if expiring during grace period)
    /// CHECK: Validated in instruction logic if needed
    pub grid_resolver_config: Option<Account<'info, GridResolverConfig>>,

    pub system_program: Program<'info, System>,
}

pub fn expire_grid_bet(
    ctx: Context<ExpireGridBet>,
    _bet_owner: Pubkey,
    _finalization_ts: i64,
    _target_row: u8,
) -> Result<()> {
    let lp_pool = &mut ctx.accounts.lp_pool;
    let grid_bet = &mut ctx.accounts.grid_bet;
    let clock = Clock::get()?;
    let now = clock.unix_timestamp;

    // After grace period: permissionless (anyone can expire)
    // During grace period: only resolver can expire
    let after_grace = now > grid_bet.finalization_ts + GRID_FINALIZATION_GRACE_SECS;
    let after_finalization = now >= grid_bet.finalization_ts;

    if !after_grace {
        if after_finalization {
            // During grace period: check resolver authorization
            if let Some(ref resolver_config) = ctx.accounts.grid_resolver_config {
                require!(
                    resolver_config.resolver == ctx.accounts.payer.key(),
                    FlatlineError::InvalidGridResolver
                );
            } else {
                return Err(FlatlineError::GridBetNotFinalized.into());
            }
        } else {
            // Before finalization: cannot expire
            return Err(FlatlineError::GridBetNotFinalized.into());
        }
    }

    // Release reserved liquidity (no payout needed)
    lp_pool.release_liquidity(grid_bet.max_payout)?;

    // Wager stays in LP vault as profit for LPs
    lp_pool.total_liquidity = lp_pool.total_liquidity
        .checked_add(grid_bet.wager)
        .ok_or(FlatlineError::MathOverflow)?;

    // Mark as expired (account will be closed by constraint)
    grid_bet.status = GRID_BET_EXPIRED;

    emit!(GridBetExpired {
        owner: grid_bet.owner,
        asset_id: grid_bet.asset_id,
        wager: grid_bet.wager,
        finalization_ts: grid_bet.finalization_ts,
        timestamp: now,
    });

    Ok(())
}

// ── cancel_grid_bet ─────────────────────────────────────────────────────────

#[derive(Accounts)]
#[instruction(bet_owner: Pubkey, finalization_ts: i64, target_row: u8)]
pub struct CancelGridBet<'info> {
    /// Authorized resolver
    #[account(mut)]
    pub resolver: Signer<'info>,

    #[account(
        seeds = [GridResolverConfig::SEED],
        bump = grid_resolver_config.bump,
        constraint = grid_resolver_config.resolver == resolver.key() @ FlatlineError::InvalidGridResolver
    )]
    pub grid_resolver_config: Account<'info, GridResolverConfig>,

    #[account(
        mut,
        seeds = [LpPool::SEED],
        bump = lp_pool.bump
    )]
    pub lp_pool: Account<'info, LpPool>,

    /// CHECK: LP vault PDA that holds SOL
    #[account(
        mut,
        seeds = [b"lp_vault"],
        bump
    )]
    pub lp_vault: AccountInfo<'info>,

    /// CHECK: The original bet owner who receives wager refund
    #[account(mut, constraint = bet_owner_account.key() == bet_owner @ FlatlineError::InvalidAuthority)]
    pub bet_owner_account: AccountInfo<'info>,

    #[account(
        mut,
        seeds = [GridBet::SEED, bet_owner.as_ref(), &finalization_ts.to_le_bytes(), &[target_row]],
        bump = grid_bet.bump,
        constraint = grid_bet.owner == bet_owner @ FlatlineError::InvalidAuthority,
        constraint = grid_bet.status == GRID_BET_ACTIVE @ FlatlineError::GridBetAlreadyClaimed,
        close = bet_owner_account
    )]
    pub grid_bet: Account<'info, GridBet>,

    pub system_program: Program<'info, System>,
}

pub fn cancel_grid_bet(
    ctx: Context<CancelGridBet>,
    _bet_owner: Pubkey,
    _finalization_ts: i64,
    _target_row: u8,
) -> Result<()> {
    let lp_pool = &mut ctx.accounts.lp_pool;
    let grid_bet = &mut ctx.accounts.grid_bet;
    let clock = Clock::get()?;
    let now = clock.unix_timestamp;

    // Can only cancel bets that haven't finalized yet
    require!(
        grid_bet.finalization_ts > now,
        FlatlineError::GridBetNotFinalized
    );

    // Refund wager from LP vault to bet owner
    let vault_bump = ctx.bumps.lp_vault;
    let vault_seeds: &[&[u8]] = &[b"lp_vault", &[vault_bump]];
    let signer_seeds = &[vault_seeds];

    system_program::transfer(
        CpiContext::new_with_signer(
            ctx.accounts.system_program.to_account_info(),
            system_program::Transfer {
                from: ctx.accounts.lp_vault.to_account_info(),
                to: ctx.accounts.bet_owner_account.to_account_info(),
            },
            signer_seeds,
        ),
        grid_bet.wager,
    )?;

    // Release reserved liquidity
    lp_pool.release_liquidity(grid_bet.max_payout)?;

    // Mark as cancelled (account will be closed by constraint)
    grid_bet.status = GRID_BET_CANCELLED;

    emit!(GridBetCancelled {
        owner: grid_bet.owner,
        asset_id: grid_bet.asset_id,
        wager: grid_bet.wager,
        finalization_ts: grid_bet.finalization_ts,
        timestamp: now,
    });

    Ok(())
}

// ── initialize_grid_session ─────────────────────────────────────────────────

#[derive(Accounts)]
pub struct InitializeGridSession<'info> {
    #[account(mut)]
    pub user: Signer<'info>,

    #[account(
        seeds = [Config::SEED],
        bump = config.bump,
        constraint = !config.is_paused @ FlatlineError::ProtocolPaused
    )]
    pub config: Account<'info, Config>,

    #[account(
        seeds = [GridResolverConfig::SEED],
        bump = grid_resolver_config.bump
    )]
    pub grid_resolver_config: Account<'info, GridResolverConfig>,

    #[account(
        init,
        payer = user,
        space = 8 + GridSession::INIT_SPACE,
        seeds = [GridSession::SEED, user.key().as_ref()],
        bump
    )]
    pub grid_session: Account<'info, GridSession>,

    pub system_program: Program<'info, System>,
}

pub fn initialize_grid_session(
    ctx: Context<InitializeGridSession>,
    deposit_lamports: u64,
) -> Result<()> {
    let clock = Clock::get()?;
    let owner = ctx.accounts.user.key();
    let relayer = ctx.accounts.grid_resolver_config.resolver;
    let expires_at = clock.unix_timestamp + GridSession::DEFAULT_EXPIRY_SECS;
    let bump = ctx.bumps.grid_session;

    // Transfer deposit from user to grid session PDA (before mutable borrow)
    system_program::transfer(
        CpiContext::new(
            ctx.accounts.system_program.to_account_info(),
            system_program::Transfer {
                from: ctx.accounts.user.to_account_info(),
                to: ctx.accounts.grid_session.to_account_info(),
            },
        ),
        deposit_lamports,
    )?;

    let session = &mut ctx.accounts.grid_session;
    session.owner = owner;
    session.relayer = relayer;
    session.max_wager_usd = GridSession::DEFAULT_MAX_WAGER_USD;
    session.total_deposited = deposit_lamports;
    session.total_wagered = 0;
    session.bets_placed = 0;
    session.is_active = true;
    session.expires_at = expires_at;
    session.bump = bump;
    session._reserved = [0; 16];

    emit!(GridSessionCreated {
        owner,
        deposit: deposit_lamports,
        expires_at,
        timestamp: clock.unix_timestamp,
    });

    Ok(())
}

// ── place_grid_bet_session ──────────────────────────────────────────────────

#[derive(Accounts)]
#[instruction(bet_owner: Pubkey, target_row: u8, wager_usd: u64, asset_id: u16, finalization_ts: i64, column_index: u8, num_columns: u8)]
pub struct PlaceGridBetSession<'info> {
    /// Authorized relayer (signs tx, pays rent for grid_bet PDA)
    #[account(mut)]
    pub relayer: Signer<'info>,

    #[account(
        seeds = [Config::SEED],
        bump = config.bump,
        constraint = !config.is_paused @ FlatlineError::ProtocolPaused
    )]
    pub config: Account<'info, Config>,

    #[account(
        mut,
        seeds = [LpPool::SEED],
        bump = lp_pool.bump
    )]
    pub lp_pool: Account<'info, LpPool>,

    /// CHECK: LP vault PDA that holds SOL
    #[account(
        mut,
        seeds = [b"lp_vault"],
        bump
    )]
    pub lp_vault: AccountInfo<'info>,

    #[account(
        seeds = [AssetConfig::SEED, &asset_id.to_le_bytes()],
        bump = asset_config.bump,
        constraint = asset_config.is_enabled @ FlatlineError::AssetDisabled
    )]
    pub asset_config: Account<'info, AssetConfig>,

    /// User's active position on the same asset (read-only verification)
    #[account(
        seeds = [Position::SEED, bet_owner.as_ref(), &[0u8]],
        bump = position.bump,
        constraint = position.is_active @ FlatlineError::GridNoActivePosition,
        constraint = position.asset_id == asset_id @ FlatlineError::GridAssetMismatch,
    )]
    pub position: Account<'info, Position>,

    #[account(
        mut,
        seeds = [GridSession::SEED, bet_owner.as_ref()],
        bump = grid_session.bump,
        constraint = grid_session.relayer == relayer.key() @ FlatlineError::InvalidGridResolver,
        constraint = grid_session.is_active @ FlatlineError::GridSessionInactive,
        constraint = grid_session.owner == bet_owner @ FlatlineError::InvalidAuthority,
    )]
    pub grid_session: Account<'info, GridSession>,

    #[account(
        init,
        payer = relayer,
        space = 8 + GridBet::INIT_SPACE,
        seeds = [GridBet::SEED, bet_owner.as_ref(), &finalization_ts.to_le_bytes(), &[target_row]],
        bump
    )]
    pub grid_bet: Account<'info, GridBet>,

    /// Pyth price update for center price + collateral calculation
    pub price_update: Account<'info, PriceUpdateV2>,

    pub system_program: Program<'info, System>,
}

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
    let clock = Clock::get()?;
    let now = clock.unix_timestamp;

    // Read session fields before mutable borrow
    let session_expires_at = ctx.accounts.grid_session.expires_at;
    let session_max_wager = ctx.accounts.grid_session.max_wager_usd;

    // Validate session not expired
    require!(
        session_expires_at > now,
        FlatlineError::GridSessionInactive
    );

    // Validate finalization_ts
    require!(
        finalization_ts > now,
        FlatlineError::GridInvalidFinalization
    );
    require!(
        finalization_ts <= now + GRID_MAX_FINALIZATION_FUTURE_SECS,
        FlatlineError::GridInvalidFinalization
    );

    // Validate row index
    require!(
        target_row < DEFAULT_NUM_ROWS,
        FlatlineError::GridInvalidRow
    );

    // Validate wager amount
    require!(
        is_valid_grid_wager(wager_usd),
        FlatlineError::InvalidPositionSize
    );

    // Validate wager doesn't exceed session cap
    require!(
        wager_usd <= session_max_wager,
        FlatlineError::InvalidPositionSize
    );

    // Get current price from Pyth
    let config = &ctx.accounts.config;
    let feed_id = &ctx.accounts.asset_config.feed_id;
    let price_data = ctx.accounts.price_update
        .get_price_no_older_than_with_custom_verification_level(
            &clock,
            config.max_price_staleness_secs as u64,
            feed_id,
            VerificationLevel::Partial { num_signatures: 5 },
        )
        .map_err(|_| FlatlineError::StalePriceFeed)?;

    require!(price_data.price > 0, FlatlineError::InvalidPriceFeed);

    // Calculate wager in lamports
    let wager_lamports = crate::state::Position::calculate_collateral(
        wager_usd,
        price_data.price,
        price_data.exponent,
    )?;

    // Calculate multipliers
    let row_mult = calculate_row_multiplier_bps(target_row, DEFAULT_NUM_ROWS);
    let col_mult = calculate_column_multiplier_bps(column_index, num_columns);
    let combined_mult = calculate_combined_multiplier_bps(row_mult, col_mult);

    let max_payout = (wager_lamports as u128)
        .checked_mul(combined_mult as u128)
        .ok_or(FlatlineError::MathOverflow)?
        .checked_div(100)
        .ok_or(FlatlineError::MathOverflow)? as u64;

    // Collect fee (2% of wager)
    let fee_bps: u16 = 200;
    let fee = (wager_lamports as u128)
        .checked_mul(fee_bps as u128)
        .ok_or(FlatlineError::MathOverflow)?
        .checked_div(10000)
        .ok_or(FlatlineError::MathOverflow)? as u64;

    let total_deposit = wager_lamports
        .checked_add(fee)
        .ok_or(FlatlineError::MathOverflow)?;

    // Check session has sufficient balance (account lamports - rent exempt minimum)
    let session_info = ctx.accounts.grid_session.to_account_info();
    let rent = Rent::get()?;
    let rent_exempt = rent.minimum_balance(session_info.data_len());
    let available = session_info.lamports()
        .checked_sub(rent_exempt)
        .ok_or(FlatlineError::GridSessionInsufficientBalance)?;
    require!(
        available >= total_deposit,
        FlatlineError::GridSessionInsufficientBalance
    );

    // Transfer from escrow PDA to LP vault via lamport manipulation
    **session_info.try_borrow_mut_lamports()? -= total_deposit;
    **ctx.accounts.lp_vault.try_borrow_mut_lamports()? += total_deposit;

    // Now take mutable borrows for updates
    let (lp_fee, treasury_fee, insurance_fee) = config.calculate_fee_split(fee)?;

    let lp_pool = &mut ctx.accounts.lp_pool;

    // Check LP pool has sufficient liquidity
    require!(
        lp_pool.has_sufficient_liquidity(max_payout),
        FlatlineError::InsufficientLiquidity
    );

    lp_pool.pending_fees = lp_pool.pending_fees
        .checked_add(lp_fee)
        .ok_or(FlatlineError::MathOverflow)?;
    lp_pool.pending_treasury_fees = lp_pool.pending_treasury_fees
        .checked_add(treasury_fee)
        .ok_or(FlatlineError::MathOverflow)?;
    lp_pool.pending_insurance_fees = lp_pool.pending_insurance_fees
        .checked_add(insurance_fee)
        .ok_or(FlatlineError::MathOverflow)?;

    // Reserve max payout in LP pool
    lp_pool.reserve_liquidity(max_payout)?;

    // Track volume
    lp_pool.total_volume_usd = lp_pool.total_volume_usd
        .checked_add(wager_usd as u128)
        .ok_or(FlatlineError::MathOverflow)?;

    // Update session tracking
    let grid_session = &mut ctx.accounts.grid_session;
    grid_session.total_wagered = grid_session.total_wagered
        .checked_add(total_deposit)
        .ok_or(FlatlineError::MathOverflow)?;
    grid_session.bets_placed = grid_session.bets_placed
        .checked_add(1)
        .ok_or(FlatlineError::MathOverflow)?;

    // Initialize bet (owner = bet_owner, NOT relayer)
    let grid_bet = &mut ctx.accounts.grid_bet;
    grid_bet.owner = bet_owner;
    grid_bet.asset_id = asset_id;
    grid_bet.center_price = price_data.price;
    grid_bet.price_expo = price_data.exponent;
    grid_bet.row_band_bps = DEFAULT_ROW_BAND_BPS;
    grid_bet.num_rows = DEFAULT_NUM_ROWS;
    grid_bet.target_row = target_row;
    grid_bet.wager = wager_lamports;
    grid_bet.row_multiplier_bps = row_mult;
    grid_bet.column_multiplier_bps = col_mult;
    grid_bet.combined_multiplier_bps = combined_mult;
    grid_bet.max_payout = max_payout;
    grid_bet.status = GRID_BET_ACTIVE;
    grid_bet.placed_at = now;
    grid_bet.finalization_ts = finalization_ts;
    grid_bet.min_dwell_secs = GRID_DWELL_SECS;
    grid_bet.bump = ctx.bumps.grid_bet;
    grid_bet._reserved = [0; 8];

    emit!(GridBetPlacedSession {
        user: bet_owner,
        asset_id,
        target_row,
        wager: wager_lamports,
        max_payout,
        fee,
        finalization_ts,
        timestamp: now,
    });

    Ok(())
}

// ── close_grid_session ──────────────────────────────────────────────────────

#[derive(Accounts)]
#[instruction(session_owner: Pubkey)]
pub struct CloseGridSession<'info> {
    /// Must be owner OR relayer
    #[account(mut)]
    pub signer: Signer<'info>,

    /// CHECK: Receives remaining lamports when session closes
    #[account(
        mut,
        constraint = owner_account.key() == session_owner @ FlatlineError::InvalidAuthority
    )]
    pub owner_account: AccountInfo<'info>,

    #[account(
        mut,
        seeds = [GridSession::SEED, session_owner.as_ref()],
        bump = grid_session.bump,
        constraint = (
            grid_session.owner == signer.key() || grid_session.relayer == signer.key()
        ) @ FlatlineError::InvalidAuthority,
        close = owner_account
    )]
    pub grid_session: Account<'info, GridSession>,
}

pub fn close_grid_session(
    ctx: Context<CloseGridSession>,
    _session_owner: Pubkey,
) -> Result<()> {
    let clock = Clock::get()?;
    let remaining = ctx.accounts.grid_session.to_account_info().lamports();

    emit!(GridSessionClosed {
        owner: ctx.accounts.grid_session.owner,
        remaining_balance: remaining,
        timestamp: clock.unix_timestamp,
    });

    Ok(())
}

// ── top_up_grid_session ─────────────────────────────────────────────────────

#[derive(Accounts)]
pub struct TopUpGridSession<'info> {
    #[account(mut)]
    pub user: Signer<'info>,

    #[account(
        mut,
        seeds = [GridSession::SEED, user.key().as_ref()],
        bump = grid_session.bump,
        constraint = grid_session.owner == user.key() @ FlatlineError::InvalidAuthority,
        constraint = grid_session.is_active @ FlatlineError::GridSessionInactive,
    )]
    pub grid_session: Account<'info, GridSession>,

    pub system_program: Program<'info, System>,
}

pub fn top_up_grid_session(
    ctx: Context<TopUpGridSession>,
    amount: u64,
) -> Result<()> {
    // Transfer from user to grid session PDA
    system_program::transfer(
        CpiContext::new(
            ctx.accounts.system_program.to_account_info(),
            system_program::Transfer {
                from: ctx.accounts.user.to_account_info(),
                to: ctx.accounts.grid_session.to_account_info(),
            },
        ),
        amount,
    )?;

    ctx.accounts.grid_session.total_deposited = ctx.accounts.grid_session.total_deposited
        .checked_add(amount)
        .ok_or(FlatlineError::MathOverflow)?;

    Ok(())
}
