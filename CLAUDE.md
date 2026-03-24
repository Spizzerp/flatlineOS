# FLAT LINE - Micro-Leverage Trading Platform

## Project Overview

FLAT LINE is a micro-leverage trading platform on Solana featuring extreme leverage (100x-1000x) on small position sizes ($1-$10). The UI has an EKG/heartbeat monitor aesthetic with real-time price visualization.

**Current Status:** Core trading, dynamic asset registry, leaderboard, position history, and LP pool are all complete and deployed. Security audit fixes implemented. Revenue protection system (spread, dynamic fees, funding rates, fee adjustor) deployed and **all mechanisms active on devnet** — spread 0.1%, dynamic fees 0.25-2.0%, funding rates 0.1%/hr. **Production live at [flatline.fun](https://flatline.fun)** — positions can be opened/closed via frontend. 11 assets registered (SOL, ETH, BTC, XAU, XAG, USOIL, AAPL, TSLA, AMZN, GOOG, NVDA). Solana Seeker / MWA support implemented (PWA + TWA approach).

**Completed Features:**
- On-chain trading (open/close positions with Pyth oracle)
- Dynamic asset registry (11 assets: crypto, equities, commodities via on-chain AssetConfig PDAs)
- Leaderboard system (PostgreSQL + Prisma, cached with TTL per period)
- Position history + transaction recording (event parsing from on-chain logs)
- LP pool with reserved liquidity tracking
- Security audit fixes (C-01, C-02, H-01 through H-04)
- Solana Seeker / MWA v2 mobile support (PWA + TWA)
- Revenue protection: spread markup, dynamic utilization fees, funding rates, ML fee adjustor hook — all deployed and active (see [REVENUE.md](REVENUE.md))

**Deployed Services:**
- WebSocket server (`services/websocket/`) - Redis pub/sub → WebSocket broadcast for real-time trade events (Railway)
- Liquidation keeper (`services/keeper/`) - Rust service monitoring positions + auto-liquidating via Pyth prices (Railway)

**Not Yet Integrated:**
- TWA build + dApp Store submission (see [MOBILE.md](MOBILE.md))
- ML toxic flow scorer (`services/backend/src/services/ml-scorer.ts`) - Phase 4a of revenue protection, on-chain hook ready (see [REVENUE.md](REVENUE.md))

## Quick Start

```bash
# Backend (port 3002) - handles Pyth transaction building + relayer
cd services/backend && npm install && npm run dev

# Frontend (port 3000)
cd flatline-frontend && npm install && npm run dev

# Build smart contract
anchor build

# Deploy to devnet
anchor deploy --provider.cluster devnet

# Initialize or migrate protocol
ANCHOR_PROVIDER_URL=https://api.devnet.solana.com ANCHOR_WALLET=~/.config/solana/id.json npm run init

# Initialize asset registry + add SOL
ANCHOR_PROVIDER_URL=https://api.devnet.solana.com ANCHOR_WALLET=~/.config/solana/id.json npx ts-node scripts/initialize-asset-registry.ts
ANCHOR_PROVIDER_URL=https://api.devnet.solana.com ANCHOR_WALLET=~/.config/solana/id.json npx ts-node scripts/add-asset.ts

# Deposit LP liquidity (5 SOL)
ANCHOR_PROVIDER_URL=https://api.devnet.solana.com ANCHOR_WALLET=~/.config/solana/id.json npm run deposit-lp -- 5
```

## Repository Structure

```
flatline/
├── CLAUDE.md                   # This file
├── REVENUE.md                  # Revenue protection & LP sustainability docs
├── MOBILE.md                   # Solana Seeker / MWA / PWA / dApp Store docs
├── flatline-frontend/          # Next.js frontend (WORKING)
│   ├── components/
│   │   ├── ClientApp.tsx       # **PRODUCTION entry point** (page.tsx → ClientApp → TradingInterface)
│   │   ├── TradingApp.tsx      # Alternate trading UI (NOT used in production — ClientApp.tsx is the real entry)
│   │   ├── Controls/AssetSelector.tsx  # Dynamic multi-asset selector
│   │   ├── Modals/             # Leaderboard, Wallet, PnL, Confirm modals
│   │   └── ...
│   ├── hooks/
│   │   ├── useOnChainPosition.ts   # On-chain position fetching + parsing
│   │   ├── usePythPrice.ts         # Pyth SSE price streaming
│   │   ├── useTransaction.ts       # Transaction building + signing
│   │   └── useWalletSync.ts        # Wallet state sync
│   ├── lib/
│   │   ├── assets.ts               # Dynamic asset registry client
│   │   ├── constants.ts            # Program IDs, PDA seeds, trading params
│   │   ├── store.ts                # Zustand state management
│   │   ├── pyth-pull.ts            # Pyth pull oracle backend client
│   │   ├── pyth.ts                 # Pyth SSE price streaming
│   │   ├── program.ts              # PDA derivation helpers
│   │   └── __tests__/              # Vitest tests
│   ├── public/
│   │   ├── manifest.json           # PWA manifest
│   │   ├── sw.js                   # Service worker
│   │   └── .well-known/assetlinks.json  # TWA Digital Asset Links
│   ├── types/index.ts              # TypeScript types
│   ├── vitest.config.mts           # Vitest configuration
│   └── vercel.json                 # Vercel deployment config
├── programs/flatline/              # Anchor Solana program (DEPLOYED TO DEVNET)
│   └── src/
│       ├── lib.rs                  # Program entry, 14 instructions
│       ├── state/
│       │   ├── config.rs           # Protocol settings (fees, oracle, admin, spread, dynamic fees, funding, fee adjustor)
│       │   ├── lp_pool.rs          # LP liquidity pool + reserved liquidity
│       │   ├── position.rs         # User position accounts (+ entry_funding_index)
│       │   ├── asset_config.rs     # Per-asset configuration (+ spread override, last_fee_adjustment)
│       │   ├── asset_registry.rs   # Global asset registry counter
│       │   └── asset_reservation.rs # Per-asset liquidity + funding exposure tracking
│       ├── instructions/
│       │   ├── initialize.rs       # Initialize + update config
│       │   ├── lp.rs               # LP deposit/withdraw
│       │   ├── trading.rs          # Open/close positions (spread, dynamic fees, funding rates)
│       │   ├── liquidation.rs      # Keeper liquidation (+ exposure tracking)
│       │   ├── asset_registry.rs   # Asset CRUD (add, update, disable, adjust_asset_fees)
│       │   └── migration.rs        # Close accounts for struct migrations
│       ├── errors.rs               # Custom error codes
│       └── events.rs               # Position/LP/Asset events
├── services/
│   ├── backend/                    # Fastify REST API (WORKING)
│   │   ├── src/
│   │   │   ├── index.ts            # Server entry point (conditional DB routes)
│   │   │   ├── config.ts           # Environment + relayer keypair loading
│   │   │   ├── routes/
│   │   │   │   ├── pyth.ts         # Pyth transaction builder + price + assets + pool stats + funding rate
│   │   │   │   ├── leaderboard.ts  # Leaderboard API (requires DATABASE_URL)
│   │   │   │   ├── positions.ts    # Position history + recording (requires DATABASE_URL)
│   │   │   │   └── users.ts        # User stats API (requires DATABASE_URL)
│   │   │   ├── services/
│   │   │   │   ├── pyth-builder.ts      # Pyth SDK wrapper (atomic price updates)
│   │   │   │   ├── asset-cache.ts       # On-chain asset registry cache (60s refresh)
│   │   │   │   ├── pool-stats-cache.ts  # LP pool utilization + dynamic fee cache (60s)
│   │   │   │   ├── funding-rate-cache.ts # Funding rate per asset cache (60s)
│   │   │   │   ├── event-parser.ts      # Anchor event deserialization (length-detected format)
│   │   │   │   ├── transaction-recorder.ts  # On-chain event → DB recording
│   │   │   │   └── leaderboard.ts       # Leaderboard caching service
│   │   │   ├── workers/
│   │   │   │   └── position-sync.ts     # Real-time log subscription + backfill
│   │   │   └── lib/
│   │   │       ├── constants.ts         # Program IDs, PDA seeds + derivation
│   │   │       └── instructions.ts      # Flatline instruction builders
│   │   ├── prisma/schema.prisma         # Database schema
│   │   ├── relayer-keypair.json         # Relayer wallet (pays for price updates)
│   │   ├── Procfile                     # Railway deployment
│   │   └── railway.toml                 # Railway config
│   ├── websocket/              # WebSocket server (DEPLOYED TO RAILWAY)
│   │   └── src/server.ts       # Redis pub/sub → WebSocket broadcast
│   └── keeper/                 # Rust liquidation keeper (DEPLOYED TO RAILWAY)
│       └── src/
│           ├── main.rs             # Entry point
│           ├── config.rs           # Environment loading
│           ├── geyser_sync.rs      # RPC polling position sync
│           ├── position_monitor.rs # B-tree indexed liquidation checks
│           ├── price_stream.rs     # Pyth WebSocket price streaming
│           └── tx_executor.rs      # Liquidation transaction builder
├── scripts/
│   ├── initialize.ts               # Protocol initialization
│   ├── initialize-asset-registry.ts # Asset registry initialization
│   ├── add-asset.ts                # Add new asset to registry
│   ├── migrate.ts                  # Migration for struct layout changes
│   ├── initialize-funding.ts       # Funding rate exposure verification tool
│   └── deposit-lp.ts              # LP liquidity deposit
├── target/
│   ├── deploy/flatline.so         # Compiled program binary
│   └── idl/flatline.json          # Program IDL
├── tests/
│   ├── revenue-protection.ts      # Revenue protection tests (22 tests: spread, dynamic fees, funding, integration)
│   ├── fee-adjustor.ts            # Fee adjustor tests (7 tests: authority, bounds, cooldown)
│   ├── helpers.ts                 # Test utilities (protocol init, price updates, PDA helpers)
│   └── fixtures/                  # Pyth program .so files for local validator
├── Anchor.toml                    # Anchor configuration
├── Cargo.toml                     # Rust workspace
├── package.json                   # Root scripts
└── tsconfig.json                  # TypeScript config for scripts
```

---

## Current Deployment Status

### Production URLs
| Service | URL |
|---------|-----|
| **Frontend** | https://flatline.fun (Vercel) |
| **Backend** | https://flatline-production.up.railway.app (Railway) |
| **WebSocket** | https://websocket-production-cdc3.up.railway.app (Railway) |
| **Keeper** | Railway (internal, auto-deployed from `services/keeper/`) |
| **Redis** | Railway (internal, used by backend + WebSocket + keeper) |

### On-Chain (Devnet)
| Component | Status | Details |
|-----------|--------|---------|
| **Program** | Deployed | `AZTe4xxdjbLMntRUXnq1joQKELFnfNeGXvtqdhL2Uj7J` (devnet) |
| **Config PDA** | Initialized | `7xt7MQYRpvxoHJG9qPxFY6o86TDLmdt2WkK7SvegbCyu` |
| **LP Pool PDA** | Funded | `J3qe1ZSACC8khzHvh9Q9nXswr8Wxh5zBcLUFifus3DB6` |
| **LP Vault PDA** | ~20 SOL | `CpDNBH9y9LKMmPbLRNbqRdsSkSGb1nYUY2ub9nAtLrjo` |
| **Asset Registry** | Initialized | 11 assets (6 crypto, 5 equity, 3 commodity) |
| **Admin** | Active | `8ZFozhni5F3RkPXMRCvQevVcHYRXYr7VwYmwRDjrfZG3` |
| **Relayer** | Funded | `4UvB6FbyRoTEZr5SG8JtLGFPWnf9akqoggRzxZgaYUL4` (~2 SOL) |
| **Trading** | **WORKING** | Open/close positions functional |

---

## Dynamic Asset Registry

The platform supports multiple asset types beyond SOL/USD through an on-chain asset registry system.

### Architecture
- **AssetRegistry PDA** (`seeds = [b"asset_registry"]`) - Global counter tracking total/enabled assets
- **AssetConfig PDAs** (`seeds = [b"asset_config", &asset_id.to_le_bytes()]`) - Per-asset configuration
- **AssetReservation PDAs** (`seeds = [b"asset_reservation", &asset_id.to_le_bytes()]`) - Per-asset liquidity reservation tracking

### AssetConfig Fields
| Field | Type | Description |
|-------|------|-------------|
| `asset_id` | u16 | Unique ID (0 = SOL, auto-incremented) |
| `feed_id` | [u8; 32] | Pyth price feed ID |
| `symbol` | [u8; 8] | Ticker symbol (e.g., "SOL", "BTC") |
| `name` | [u8; 32] | Human-readable name |
| `category` | u8 | 0=Crypto, 1=Equity, 2=Commodity, 3=Forex, 4=Index |
| `is_enabled` | bool | Whether trading is active |
| `max_exposure_bps` | u16 | Max LP exposure for this asset |
| `trading_fee_bps_override` | u16 | 0 = use global default |
| `max_leverage` | u16 | Asset-specific max leverage |
| `max_confidence_bps` | u16 | Max oracle confidence (basis points) |
| `market_hours` | MarketHours | Trading window (has_market_hours, open/close hour, trading_days bitmask) |
| `spread_bps_override` | u16 | Per-asset spread override (0 = use global) |
| `last_fee_adjustment` | i64 | Timestamp of last fee_adjustor call (cooldown enforcement) |

### Adding New Assets
```bash
# Use the add-asset script (interactive)
ANCHOR_PROVIDER_URL=https://api.devnet.solana.com \
ANCHOR_WALLET=~/.config/solana/id.json \
npx ts-node scripts/add-asset.ts
```

### Backend Asset Cache
The backend (`services/backend/src/services/asset-cache.ts`) maintains an in-memory cache of all AssetConfig PDAs:
- Initialized on startup by fetching all on-chain AssetConfig accounts
- Refreshes every 60 seconds
- O(1) lookup by asset ID or symbol
- Used by Pyth builder to resolve feed IDs for price updates

---

## Security Audit Fixes (Implemented)

### Critical Fixes
| ID | Issue | Fix |
|----|-------|-----|
| **C-01** | `.unwrap()` in fee calculations causes DoS | Changed `calculate_fee_split()` to return `Result`, added `total_bps == 0` check |
| **C-02** | No aggregate position risk check | Added `reserved_liquidity` field to LpPool, tracks max potential payout per position |

### High Priority Fixes
| ID | Issue | Fix |
|----|-------|-----|
| **H-01** | Treasury/Insurance fees not stored | Added `pending_treasury_fees` and `pending_insurance_fees` fields to LpPool |
| **H-02** | No Pyth confidence validation | Added check: `price_data.conf <= price / 100` (1% max confidence) |
| **H-03** | `saturating_sub` silently caps losses | Changed to `checked_sub().ok_or(InsufficientLiquidity)`; funding math also uses `checked_div` |
| **H-04** | No bounds on config params | Added validation: `trading_fee_bps <= 1000`, `liquidator_reward_bps <= 2000`, `max_price_staleness_secs <= 30` |

---

## Pyth Integration Fix (Devnet Trading Enabled)

### Problem
Position opening failed with "StalePriceFeed" error, but the actual issue was **insufficient verification level**.

### Root Cause
- Backend uses `buildPostPriceUpdateAtomicInstructions` which posts **partially verified** price updates (5 guardian signatures, lower compute)
- Program was calling `get_price_no_older_than()` which requires **Full** verification
- Pyth SDK returned `InsufficientVerificationLevel` error, mapped to `StalePriceFeed`

### Fix Applied
Changed all price checks to use `VerificationLevel::Partial { num_signatures: 5 }`.

**For mainnet**, consider upgrading to Full verification or increasing `num_signatures` (10-13).

---

## Anchor Program (`programs/flatline/`)

### Account Structs

**Position** (with asset registry + security audit + revenue protection fields):
```rust
pub struct Position {
    pub owner: Pubkey,          // 32
    pub nonce: u8,              // 1
    pub side: PositionSide,     // 1
    pub size_usd: u64,          // 8
    pub leverage: u16,          // 2
    pub entry_price: i64,       // 8
    pub price_expo: i32,        // 4
    pub liquidation_price: i64, // 8
    pub collateral: u64,        // 8
    pub max_potential_payout: u64, // 8 (C-02)
    pub open_timestamp: i64,    // 8
    pub is_active: bool,        // 1
    pub bump: u8,               // 1
    pub asset_id: u16,          // 2 (dynamic asset registry)
    pub entry_funding_index: i64, // 8 (Phase 3: cumulative funding index at open)
    pub _reserved: [u8; 14],    // 14
}
```

**LpPool** (with security audit fields):
```rust
pub struct LpPool {
    pub total_liquidity: u64,
    pub total_shares: u64,
    pub unrealized_pnl: i64,
    pub pending_fees: u64,              // LP fees (70%)
    pub cumulative_lp_fees: u64,
    pub open_positions: u32,
    pub total_volume_usd: u128,
    pub reserved_liquidity: u64,        // C-02: Aggregate max payout exposure
    pub pending_treasury_fees: u64,     // H-01: Treasury fees (25%)
    pub pending_insurance_fees: u64,    // H-01: Insurance fees (5%)
    pub bump: u8,
    pub _reserved: [u8; 40],
}
```

### Instructions
| Instruction | Description |
|-------------|-------------|
| `initialize_config` | Set up protocol (admin) |
| `update_config` | Update settings with bounds validation + low/high threshold cross-validation (admin) |
| `initialize_asset_registry` | Create global asset registry (admin) |
| `add_asset` | Register new tradeable asset (admin) |
| `update_asset` | Modify asset config (admin) |
| `toggle_asset` | Enable/disable asset trading (admin) |
| `deposit_lp` / `withdraw_lp` | LP pool management |
| `open_position` | Open leveraged position (multi-asset, spread, dynamic fees, funding) |
| `close_position` | Close and settle PnL (funding deduction, spread, dynamic fees) |
| `liquidate_position` | Keeper liquidation (multi-asset, exposure tracking) |
| `adjust_asset_fees` | ML-driven per-asset fee/spread adjustment (fee_adjustor key, bounded) |
| `migrate_close_accounts` | Close old accounts for struct migrations (admin) |

### Error Codes
```rust
pub enum FlatlineError {
    InvalidLeverageTier,
    InvalidPositionSize,
    PositionSizeExceedsMax,
    PositionAlreadyOpen,
    NoOpenPosition,
    PositionNotLiquidatable,
    StalePriceFeed,
    InvalidPriceFeed,
    InsufficientLiquidity,
    InsufficientBalance,
    ZeroLpShares,
    WithdrawalWouldCauseInsolvency,
    MathOverflow,
    MathUnderflow,
    InvalidAuthority,
    ProtocolPaused,
    InvalidNonce,
    PositionExpired,
    FeeCalculationError,              // C-01
    InvalidOracleConfidence,          // H-02
    InvalidSide,
    InvalidConfigValue,               // H-04
    MigrationBlockedByOpenPositions,
    AssetNotEnabled,                  // Asset registry
    AssetRegistryFull,
    InvalidAssetCategory,
    ExposureLimitExceeded,
    MarketClosed,
    FeeAdjustmentTooLarge,            // Phase 4: change exceeds ±50 bps
    FeeAdjustmentCooldown,            // Phase 4: called within 3600s cooldown
    InvalidFeeAdjustor,               // Phase 4: signer != Config.fee_adjustor
}
```

---

## Backend API (`services/backend/`)

### Architecture
The backend conditionally loads database-dependent routes based on `DATABASE_URL`:
- **Always available:** `/pyth/*` (transaction building, price, asset list, pool stats, funding rates), `/health`
- **Requires DATABASE_URL:** `/api/leaderboard`, `/api/positions`, `/api/users`
- **Active in production:** `REDIS_URL` for WebSocket event publishing (auto-connects when set)

### On-Chain Data Caches
Three caches prevent per-request RPC calls, all with 60-second refresh:

| Cache | File | Data Source | Serves |
|-------|------|-------------|--------|
| `AssetCache` | `asset-cache.ts` | AssetConfig PDAs | Asset list, feed IDs, spread overrides |
| `PoolStatsCache` | `pool-stats-cache.ts` | LpPool PDA | Utilization, estimated dynamic fee |
| `FundingRateCache` | `funding-rate-cache.ts` | AssetReservation PDAs + Config PDA | Current funding rate per asset (reads `max_funding_rate_bps` from Config) |

All initialized on startup, stopped on graceful shutdown (both DB and non-DB paths).

### Relayer Configuration
The backend includes a relayer wallet that pays for Pyth price update transactions, enabling single-signature UX for users.

| Property | Value |
|----------|-------|
| **Relayer Pubkey** | `4UvB6FbyRoTEZr5SG8JtLGFPWnf9akqoggRzxZgaYUL4` |
| **Keypair Path** | `services/backend/relayer-keypair.json` |
| **Balance** | ~2 SOL (devnet) |

### API Routes

**Pyth Routes (always available):**
- `POST /pyth/build-transaction` - Build open/close position tx with Pyth price update
- `POST /pyth/build-liquidation` - Build liquidation tx with Pyth price update
- `GET /pyth/price?assetId=0` - Get current price for asset
- `GET /pyth/assets` - List all registered assets from cache
- `GET /pyth/pool-stats` - LP pool utilization + estimated dynamic fee
- `GET /pyth/funding-rate?assetId=0` - Current funding rate for an asset

**Database Routes (require DATABASE_URL):**
- `GET /api/leaderboard?period=daily|weekly|alltime` - Ranked traders by PnL
- `GET /api/leaderboard/user/:address?period=daily` - User's rank
- `POST /api/positions/record` - Record transaction events to DB
- `GET /api/positions/:address/history` - User position history
- `GET /api/positions/recent-liquidations` - Recent liquidation events
- `GET /api/users/:address/stats` - User trading stats

### Event Recording Pipeline
1. **PositionSyncWorker** subscribes to program logs via `onLogs`
2. On new transaction, calls `TransactionRecorder.recordTransaction(signature)`
3. **EventParser** decodes binary Anchor events from `"Program data:"` log lines
4. **TransactionRecorder** writes events to Prisma (Position, LiquidationEvent, UserStats)
5. **LeaderboardService** cache invalidated on close/liquidation events

### Environment Variables (`services/backend/.env`)
```bash
PORT=3002
HOST=0.0.0.0
LOG_LEVEL=info
CORS_ORIGIN=*
RPC_ENDPOINT=https://devnet.helius-rpc.com/?api-key=YOUR_KEY
PROGRAM_ID=AZTe4xxdjbLMntRUXnq1joQKELFnfNeGXvtqdhL2Uj7J
HERMES_ENDPOINT=https://hermes.pyth.network
RELAYER_KEYPAIR_PATH=./relayer-keypair.json   # Local dev
# RELAYER_KEYPAIR=[1,2,3,...]                  # Cloud deploy (JSON array)
# DATABASE_URL=postgresql://postgres:postgres@localhost:5432/flatline
REDIS_URL=redis://localhost:6379               # For WebSocket event publishing (set in Railway)
```

---

## Frontend (`flatline-frontend/`)

> **Mobile / Seeker support:** See [MOBILE.md](MOBILE.md) for MWA adapter setup, PWA config, TWA build, and dApp Store publishing.

### Key Hooks
| Hook | Description |
|------|-------------|
| `usePythPrice` | SSE streaming from Pyth Hermes for selected asset |
| `useOnChainPosition` | Fetches + subscribes to position account changes |
| `useTransaction` | Builds + signs transactions via backend Pyth builder |
| `useWalletSync` | Syncs wallet adapter state to Zustand store |

### State Management (Zustand)
The store (`lib/store.ts`) manages:
- Price state (current, previous, history per asset)
- Dynamic asset registry (loaded from chain/backend)
- Position state (with on-chain sync via `setPositionFromOnChain`)
- Transaction lifecycle (building → signing → confirming)
- PnL result popups
- Leaderboard refresh triggers

### Environment Variables
```bash
NEXT_PUBLIC_RPC_ENDPOINT=https://devnet.helius-rpc.com/?api-key=YOUR_KEY
NEXT_PUBLIC_SOLANA_NETWORK=devnet
NEXT_PUBLIC_BACKEND_URL=http://localhost:3002  # No trailing slash!
NEXT_PUBLIC_WS_URL=ws://localhost:3003         # WebSocket server (prod: wss://websocket-production-cdc3.up.railway.app)
```

---

## Trading Parameters

| Parameter | Value |
|-----------|-------|
| Leverage Tiers | 100x, 500x, 1000x |
| Position Sizes | $1, $5, $10 |
| Max Position | $5 |
| Liquidation | -100% PnL |
| Trading Fee | Dynamic: 0.25-2.0% based on utilization (static 0.5% when disabled) |
| LP Fee Share | 70% |
| Treasury Fee | 25% |
| Insurance Fee | 5% |
| Liquidator Reward | 5% |
| Max Price Staleness | 10 seconds (program), 2 seconds (frontend) |
| Max Price Confidence | 1% of price (overridable per asset) |

### Revenue Protection Parameters (see [REVENUE.md](REVENUE.md))

All mechanisms are **active on devnet**. `update_config` enforces `low_util_threshold_bps < high_util_threshold_bps` when dynamic fees are enabled.

| Parameter | Default | Live (Devnet) | Max | Description |
|-----------|---------|---------------|-----|-------------|
| `spread_bps` | 10 (0.1%) | **10 (0.1%)** | 200 (2%) | Global oracle price spread |
| `spread_bps_override` | 0 (use global) | 0 | 200 (2%) | Per-asset spread override |
| `dynamic_fee_enabled` | false | **true** | — | Master switch for utilization-based fees |
| `min_dynamic_fee_bps` | 25 (0.25%) | **25 (0.25%)** | — | Fee at/below low utilization threshold |
| `max_dynamic_fee_bps` | 200 (2.0%) | **200 (2.0%)** | — | Fee at/above high utilization threshold |
| `low_util_threshold_bps` | 3000 (30%) | **3000 (30%)** | — | Below this = minimum fee |
| `high_util_threshold_bps` | 8000 (80%) | **8000 (80%)** | — | Above this = maximum fee |
| `funding_rate_enabled` | false | **true** | — | Master switch for funding rates |
| `max_funding_rate_bps` | 10 (0.1%/interval) | **10 (0.1%)** | — | Max rate per funding interval |
| `funding_interval_secs` | 3600 (1 hour) | **3600 (1h)** | — | Funding accrual interval |
| `fee_adjustor` | `Pubkey::default()` | unset | — | Authorized key for ML fee adjustment |

---

## Scripts

| Script | Command | Description |
|--------|---------|-------------|
| Initialize | `npm run init` | Create Config + LP Pool accounts |
| Init Registry | `npx ts-node scripts/initialize-asset-registry.ts` | Create AssetRegistry PDA |
| Add Asset | `npx ts-node scripts/add-asset.ts` | Register new tradeable asset |
| Migrate | `npm run migrate` | Close old accounts, reinitialize (for struct changes) |
| Init Funding | `npx ts-node scripts/initialize-funding.ts` | Verify/initialize funding rate exposure counters |
| Deposit LP | `npm run deposit-lp -- <SOL>` | Add liquidity to LP pool |

**Running scripts requires environment variables:**
```bash
ANCHOR_PROVIDER_URL=https://api.devnet.solana.com \
ANCHOR_WALLET=~/.config/solana/id.json \
npm run <script>
```

---

## Deployment (Production)

### Frontend to Vercel
```bash
cd flatline-frontend
vercel --prod
# Production URL: https://flatline.fun
```

### Backend to Railway
```bash
cd services/backend
railway up
# Production URL: https://flatline-production.up.railway.app
```

**Important:** The root `Dockerfile` must use `node:20-bullseye-slim` for Prisma compatibility.

### DNS Configuration
| Record | Type | Value |
|--------|------|-------|
| `@` or `flatline.fun` | CNAME | `cname.vercel-dns.com` |

---

## Common Tasks

### Test Full Flow
```bash
# Terminal 1: Backend
cd services/backend && npm run dev

# Terminal 2: Frontend
cd flatline-frontend && npm run dev

# Open http://localhost:3000, connect wallet, trade
```

### Run Anchor Tests
```bash
# Against local validator (recommended, avoids devnet faucet rate limits)
COPYFILE_DISABLE=1 anchor test --provider.cluster localnet

# Against devnet (requires faucet SOL)
anchor test
```

32 tests cover:
- Phase 1: Spread (7 tests) — directional spread, per-asset override, 0/max spread
- Phase 2: Dynamic Fees (6 tests) — static fallback, min/max/interpolated, per-asset floor
- Phase 3: Funding Rates (9 tests) — exposure tracking, backward compat, multi-position, fee ordering
- Phase 4: Fee Adjustor (7 tests) — authority, bounds, rate-of-change, cooldown
- Integration (3 tests) — full lifecycle, LP pool + reservation accounting integrity

### Debug Transaction Failures
1. Check Solana Explorer for tx details
2. Verify PDA derivations match program
3. Check Pyth price freshness (max 10 seconds stale)
4. Check Pyth confidence (must be < 1% of price)
5. Ensure wallet has sufficient SOL for fees
6. Verify LP Pool has available liquidity (total - reserved)
7. **StalePriceFeed error** - May be verification level mismatch (see Pyth Integration Fix)
8. **404 errors on API calls** - Check for trailing slashes in `NEXT_PUBLIC_BACKEND_URL`
9. **AssetNotEnabled** - Check asset is enabled in on-chain AssetConfig

### Migrate After Struct Changes
```bash
anchor build && anchor deploy --provider.cluster devnet
ANCHOR_PROVIDER_URL=https://api.devnet.solana.com \
ANCHOR_WALLET=~/.config/solana/id.json \
npm run migrate
```

---

## Solana Explorer Links (Devnet)

- [Program](https://explorer.solana.com/address/AZTe4xxdjbLMntRUXnq1joQKELFnfNeGXvtqdhL2Uj7J?cluster=devnet)
- [Config PDA](https://explorer.solana.com/address/7xt7MQYRpvxoHJG9qPxFY6o86TDLmdt2WkK7SvegbCyu?cluster=devnet)
- [LP Pool PDA](https://explorer.solana.com/address/J3qe1ZSACC8khzHvh9Q9nXswr8Wxh5zBcLUFifus3DB6?cluster=devnet)
- [LP Vault PDA](https://explorer.solana.com/address/CpDNBH9y9LKMmPbLRNbqRdsSkSGb1nYUY2ub9nAtLrjo?cluster=devnet)
- [Relayer Wallet](https://explorer.solana.com/address/4UvB6FbyRoTEZr5SG8JtLGFPWnf9akqoggRzxZgaYUL4?cluster=devnet)

---

## Tech Stack

| Component | Technology |
|-----------|------------|
| Smart Contract | Anchor 0.29.0, Solana 1.18.26 |
| Price Oracle | pyth-solana-receiver-sdk 0.3.2 |
| Backend | Fastify, TypeScript, Prisma, ioredis |
| Frontend | Next.js 14, Tailwind, Zustand |
| Wallet | Solana Wallet Adapter |
| Mobile | MWA v2 (`@solana-mobile/wallet-adapter-mobile`), PWA, TWA |
| WebSocket | ws, ioredis (Redis pub/sub) |
| Keeper | Rust, tokio, dashmap, Pyth WebSocket |
| Testing | Vitest (frontend + backend), Anchor/Mocha (on-chain, 32 tests) |
