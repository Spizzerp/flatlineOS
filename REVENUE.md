# Revenue Protection & LP Pool Sustainability

> Flatline is a zero-sum derivatives platform where the LP pool is counterparty to all trades. This document covers the four layers of revenue protection implemented to ensure LP pool sustainability.

**Status:** Deployed and **all mechanisms active on devnet**. Merged to `main`.
**Key constraint:** All on-chain changes fit within existing `_reserved` byte fields — zero account migrations required.

---

## Overview

| Layer | Mechanism | Revenue Source | Status |
|-------|-----------|---------------|--------|
| **Phase 1** | Spread/Markup on Oracle Price | Deterministic edge on every trade | **Active** (10 bps / 0.1%) |
| **Phase 2** | Dynamic Fees (Pool Utilization) | Higher fees under LP stress | **Active** (25-200 bps) |
| **Phase 3** | Funding Rates | Periodic charge on dominant side | **Active** (10 bps/hr) |
| **Phase 4** | Fee Adjustor (ML Hook) | Detect/charge toxic flow | On-chain hook deployed, ML service not yet built |

---

## Phase 1: Spread/Markup on Oracle Price

**Why:** Deterministic edge on every single trade, regardless of PnL outcome. Revenue is proportional to total volume.

### How It Works

On every trade, the oracle price is adjusted by a small spread before being used:

| Side | Action | Price Adjustment | Effect |
|------|--------|------------------|--------|
| Long | Open | Price UP | Worse entry for trader |
| Long | Close | Price DOWN | Worse exit for trader |
| Short | Open | Price DOWN | Worse entry for trader |
| Short | Close | Price UP | Worse exit for trader |

Protocol always benefits, regardless of direction.

### Configuration

| Field | Location | Default | Max | Description |
|-------|----------|---------|-----|-------------|
| `spread_bps` | Config | 10 (0.1%) | 200 (2%) | Global spread applied to all assets |
| `spread_bps_override` | AssetConfig | 0 (use global) | 200 (2%) | Per-asset override |

### Key Code

- **Helper:** `apply_spread(price, spread_bps, side, is_opening)` in `state/config.rs`
- **Resolution:** `AssetConfig::get_spread_bps(global)` — returns override if > 0, else global
- **Applied in:** `trading.rs` — `open_position` (after Pyth fetch, before entry_price) and `close_position` (after Pyth fetch, before PnL calc)
- **Liquidation:** No change needed — liquidation price is computed from the spread-adjusted entry price at open time

### Important: Confidence Check Uses Oracle Price

The Pyth confidence interval check (`max_confidence_bps`) is validated against the **raw oracle price**, not the spread-adjusted price. This prevents the spread from interfering with oracle quality checks.

---

## Phase 2: Dynamic Fees Based on Pool Utilization

**Why:** Protects LP pool when under stress. High utilization = higher fees = natural pressure relief.

### How It Works

```
utilization = reserved_liquidity / total_liquidity

if utilization <= 30%:  fee = 0.25% (min)
if utilization >= 80%:  fee = 2.0%  (max)
between: linear interpolation

Per-asset override acts as floor (never below asset minimum).
```

### Configuration

| Field | Location | Default | Description |
|-------|----------|---------|-------------|
| `dynamic_fee_enabled` | Config | false | Master switch |
| `min_dynamic_fee_bps` | Config | 25 (0.25%) | Fee at/below low utilization |
| `max_dynamic_fee_bps` | Config | 200 (2.0%) | Fee at/above high utilization |
| `low_util_threshold_bps` | Config | 3000 (30%) | Below this = minimum fee |
| `high_util_threshold_bps` | Config | 8000 (80%) | Above this = maximum fee |

When `dynamic_fee_enabled = false`, falls back to static fee (per-asset override or global `trading_fee_bps`).

### Key Code

- **Calculator:** `Config::calculate_dynamic_fee(total_liquidity, reserved_liquidity, asset_override)` in `state/config.rs`
- **DRY helper:** `collect_trading_fee(amount, config, lp_pool, asset_config)` in `trading.rs` — replaces duplicated fee logic in both open and close
- **Event:** `PositionOpened` now includes `effective_fee_bps` (append-only field for backward-compatible parsing)

### Backend

- **`PoolStatsCache`** (`services/pool-stats-cache.ts`) — reads LpPool on-chain every 60s, caches utilization + estimated fee
- **Route:** `GET /pyth/pool-stats` — returns `{ totalLiquidity, reservedLiquidity, utilizationBps, estimatedFeeBps, openPositions }`

---

## Phase 3: Funding Rates (Cumulative Index Model)

**Why:** Charges the dominant side (long-heavy or short-heavy) a periodic fee. Generates LP revenue from exposure imbalance regardless of trader PnL. Industry standard for perpetual derivatives.

### How It Works

1. **Exposure tracking:** Each `AssetReservation` tracks `long_exposure` and `short_exposure` (sum of collateral per side)
2. **Rate computation:** `rate = (long - short) / (long + short) * max_funding_rate_bps`
   - Positive rate = longs pay (longs dominant)
   - Negative rate = shorts pay (shorts dominant)
3. **Cumulative index:** Updated lazily on every open/close with multi-interval catch-up
4. **Funding realization at close:** `funding_owed = (current_index - entry_index) * collateral / SCALE`
5. **Deduction order:** Funding deducted from payout BEFORE closing fee is calculated

### Configuration

| Field | Location | Default | Description |
|-------|----------|---------|-------------|
| `funding_rate_enabled` | Config | false | Master switch |
| `max_funding_rate_bps` | Config | 10 (0.1%/interval) | Max rate per funding interval |
| `funding_interval_secs` | Config | 3600 (1 hour) | Funding accrual interval |

### On-Chain Fields

**Position** (8 bytes from `_reserved`):
| Field | Type | Description |
|-------|------|-------------|
| `entry_funding_index` | i64 | Cumulative index at position open (0 = pre-Phase-3) |

**AssetReservation** (32 bytes, all of `_reserved`):
| Field | Type | Description |
|-------|------|-------------|
| `long_exposure` | u64 | Sum of collateral for long positions |
| `short_exposure` | u64 | Sum of collateral for short positions |
| `cumulative_funding_index` | i64 | Running funding index (scaled by 1e6) |
| `last_funding_update` | i64 | Unix timestamp of last index advance |

### Fee Ordering (Decision T1)

Funding is deducted from the raw payout *before* the closing fee is calculated. This means the closing fee base is smaller when the trader owes funding and larger when the trader receives funding — both directions favor the LP pool.

### Backward Compatibility (Decision A2)

Pre-Phase-3 positions have `entry_funding_index == 0` (from zeroed reserved bytes). When closing these:
- **Funding:** Skipped (funding_owed = 0)
- **Exposure:** Decrement skipped (never incremented)

This means the system works correctly without migrating existing positions. New positions opened after Phase 3 activation will participate in funding.

### Key Code

- **Index update:** `update_funding_index(config, asset_reservation, now)` in `trading.rs` — multi-interval catch-up
- **Funding calc:** `calculate_funding_owed(position, current_index)` in `trading.rs`
- **Event:** `PositionClosed` now includes `funding_paid: i64` (append-only)

### Backend

- **`FundingRateCache`** (`services/funding-rate-cache.ts`) — reads AssetReservation accounts every 60s, reads `max_funding_rate_bps` from Config PDA (falls back to 10 if fetch fails), computes current rate from exposure ratio
- **Route:** `GET /pyth/funding-rate?assetId=0` — returns `{ assetId, currentRateBps, longExposure, shortExposure, cumulativeFundingIndex, openPositions }`

### Migration / Verification Script

When activating funding rates on a live system with existing positions, run `scripts/initialize-funding.ts`:
1. Scan all open Position accounts via `getProgramAccounts`
2. Sum collateral per asset per side to initialize `long_exposure` / `short_exposure`
3. Set `cumulative_funding_index = 0`, `last_funding_update = now`
4. Write to each AssetReservation via admin instruction
5. Verify: re-query positions, compare sums against stored values

---

## Phase 4: Fee Adjustor (ML-Driven Fee Adjustment)

**Why:** Detects and charges toxic flow — wallets that consistently win against the LP pool (front-running news, arbitraging oracle lag). Addresses the #1 risk to LP pool sustainability.

### Architecture

The system is split into two layers:

```
[ML Intelligence]  →  adjust_asset_fees  →  [On-Chain Safety Bounds]
  (off-chain)            (tx call)              (rate limits)
```

The on-chain instruction is deliberately simple — just validates bounds and applies changes. All intelligence lives off-chain. This means:
- Blast radius of a compromised ML key is bounded
- Admin can revoke the `fee_adjustor` key instantly via `update_config`
- Works identically whether driven by Python, Rust, or on-chain VM

### On-Chain: `adjust_asset_fees` Instruction

**Accounts:**
- `fee_adjustor` (Signer) — must match `Config.fee_adjustor`
- `config` (read-only) — validates authority
- `asset_config` (mut) — the asset being adjusted

**Parameters:**
- `spread_bps_override: Option<u16>` — new spread (None = don't change)
- `trading_fee_bps_override: Option<u16>` — new fee (None = don't change)

**Safety Rails:**
| Constraint | Value | Rationale |
|------------|-------|-----------|
| Max spread | 200 bps (2%) | Prevents protocol from becoming unusable |
| Max fee | 500 bps (5%) | Upper bound on trading costs |
| Rate-of-change | ±50 bps per call per field | Prevents sudden jumps |
| Cooldown | 3600 seconds per asset | Prevents rapid-fire adjustments |

**Error codes:**
- `FeeAdjustmentTooLarge` — change exceeds ±50 bps
- `FeeAdjustmentCooldown` — called within 3600s of last adjustment
- `InvalidFeeAdjustor` — signer doesn't match `Config.fee_adjustor`

### Config Fields

| Field | Location | Default | Description |
|-------|----------|---------|-------------|
| `fee_adjustor` | Config (32 bytes) | `Pubkey::default()` | Authorized key for fee adjustment |
| `last_fee_adjustment` | AssetConfig (8 bytes) | 0 | Timestamp of last adjustment per asset |

### Setting Up the Fee Adjustor

```bash
# Generate a dedicated keypair for the ML backend
solana-keygen new -o ml-adjustor-keypair.json

# Set it as the fee_adjustor via update_config (admin only)
# In a script or via CLI:
await program.methods
  .updateConfig({
    feeAdjustor: mlAdjustorPubkey,
    // ... other fields as None
  })
  .accounts({ admin, config })
  .rpc()
```

### Phase 4a: Backend ML Service (NOT YET BUILT)

Planned as `services/backend/src/services/ml-scorer.ts`:

1. **Training data:** Historical trades from positions DB (wallet, asset, leverage, size, outcome, pool utilization, time)
2. **Feature vector:**
   - Wallet win rate (last 50 trades)
   - Asset being traded
   - Leverage tier
   - Position size
   - Current pool utilization
   - Time-of-day / day-of-week
3. **Model:** Linear regression → toxic flow score (0-100)
4. **Output:** Recommended `spread_bps_override` and `trading_fee_bps_override` per asset
5. **Shadow mode:** Log predictions without calling `adjust_asset_fees` — validate accuracy first
6. **Activation:** Once shadow mode proves accurate, switch to live calls

### Phase 4b: On-Chain via Cauldron/Frostbite (FUTURE)

Long-term migration path:
1. Export trained model weights from backend ML
2. Deploy to Cauldron's Frostbite RISC-V VM on Solana (on-chain ML inference)
3. Linear model fits in ~10K compute instructions (within 200K CU limit)
4. Backend reads VM output account after Frostbite execution, then calls `adjust_asset_fees`
5. Removes trust dependency on off-chain backend for fee decisions

---

## Reserved Byte Budget

All changes fit within existing `_reserved` fields. No account migrations required.

| Account | Original Reserved | Phase 1 | Phase 2 | Phase 3 | Phase 4 | Remaining |
|---------|-------------------|---------|---------|---------|---------|-----------|
| **Config** | 64 bytes | 2 (spread_bps) | 9 (dynamic fee fields) | 7 (funding fields) | 32 (fee_adjustor) | **14** |
| **Position** | 22 bytes | — | — | 8 (entry_funding_index) | — | **14** |
| **LpPool** | 40 bytes | — | — | — | — | **40** |
| **AssetConfig** | 32 bytes | 2 (spread_bps_override) | — | — | 8 (last_fee_adjustment) | **22** |
| **AssetReservation** | 32 bytes | — | — | 32 (exposure + funding index) | — | **0** |

---

## Event Format Changes (Backward-Compatible)

Events use append-only format with length detection in the backend parser.

### PositionOpened
```
[existing fields...] + effective_fee_bps: u16
```
Parser checks `buf.length` — old format gets `effectiveFeeBps: 0` default.

### PositionClosed
```
[existing fields...] + funding_paid: i64
```
Parser checks `buf.length` — old format gets `fundingPaid: 0n` default.

---

## Backend Caches (Decision P1)

Three caches prevent per-request RPC calls, all with 60-second refresh:

| Cache | File | Data Source | Serves |
|-------|------|-------------|--------|
| `AssetCache` | `asset-cache.ts` | AssetConfig PDAs | Asset list, feed IDs, spread overrides |
| `PoolStatsCache` | `pool-stats-cache.ts` | LpPool PDA | Utilization, estimated dynamic fee |
| `FundingRateCache` | `funding-rate-cache.ts` | AssetReservation PDAs | Current funding rate per asset |

All initialized on startup, stopped on graceful shutdown.

---

## API Routes

| Route | Method | Description |
|-------|--------|-------------|
| `/pyth/pool-stats` | GET | LP pool utilization + estimated dynamic fee |
| `/pyth/funding-rate?assetId=0` | GET | Current funding rate for an asset |

---

## Validation

`update_config` enforces that `low_util_threshold_bps < high_util_threshold_bps` when `dynamic_fee_enabled` is true. All funding rate math uses `checked_div` (H-03 audit pattern).

32 Anchor tests cover all four phases + integration (see `tests/revenue-protection.ts` and `tests/fee-adjustor.ts`).

---

## Activation Sequence

All mechanisms are **active on devnet**. They are disabled by default on fresh `initialize_config` and can be activated independently:

### 1. Spread (Active by Default)
Default `spread_bps = 10` (0.1%) is set on `initialize_config`. To adjust:
```bash
# Via update_config admin instruction
spread_bps: Some(20)  # Set to 0.2%
```

### 2. Dynamic Fees
```bash
# Enable dynamic fees
dynamic_fee_enabled: Some(true)
# Optionally tune thresholds
min_dynamic_fee_bps: Some(25)
max_dynamic_fee_bps: Some(200)
```

### 3. Funding Rates
```bash
# 1. Run migration script to initialize exposure counters (if positions exist)
npx ts-node scripts/initialize-funding.ts

# 2. Enable funding
funding_rate_enabled: Some(true)
max_funding_rate_bps: Some(10)
funding_interval_secs: Some(3600)
```

### 4. Fee Adjustor
```bash
# 1. Generate ML backend keypair
solana-keygen new -o ml-adjustor-keypair.json

# 2. Set as fee_adjustor
fee_adjustor: Some(ml_adjustor_pubkey)

# 3. Deploy ml-scorer.ts service (not yet built)
```
