# FLAT LINE
## Solana Micro-Leverage Betting Platform

### TECHNICAL SCOPE DOCUMENT
**Architecture & Phased Development Plan**

Version 1.0 | January 2026

---

## Table of Contents

1. [Executive Summary](#1-executive-summary)
2. [System Architecture](#2-system-architecture)
3. [Phase 1: UI/UX Frontend Validation](#3-phase-1-uiux-frontend-validation)
4. [Phase 2: Devnet Development](#4-phase-2-devnet-development)
5. [Phase 3: Mainnet Production](#5-phase-3-mainnet-production)
6. [Complete Project Timeline](#6-complete-project-timeline)
7. [Risk Assessment](#7-risk-assessment)
8. [Budget Estimates](#8-budget-estimates)
9. [Appendix: Technical References](#appendix-a-technical-references)

---

## 1. Executive Summary

Flat Line is a Solana-based micro-leverage betting platform designed for the degen trading audience. The platform enables users to take leveraged positions (50x-1000x) on SOL price movements with a maximum position size of $5, creating a high-frequency, high-tension trading experience visualized through a real-time EKG-style heartbeat chart.

The platform operates on an LP-as-counterparty model where liquidated funds flow back to the liquidity pool, with a portion captured as platform revenue. The thin margins at extreme leverage create rapid resolution of positions, making it functionally similar to gambling while maintaining the mechanics of perpetual trading.

### 1.1 Core Product Parameters

| Parameter | Specification |
|-----------|---------------|
| Maximum Position Size | $5 USD equivalent |
| Leverage Tiers | 50x, 100x, 500x, 1000x |
| Supported Asset | SOL/USD (expandable) |
| Liquidation Trigger | Position goes negative (0% margin) |
| Minimum Hold Time | None |
| Price Feed | Pyth Network (400ms updates) |
| Target Audience | Degen traders seeking high-risk micro-bets |

### 1.2 Revenue Model

The platform generates revenue through a percentage take on liquidated positions:

- **70%** of liquidated funds return to LP pool (incentivizes liquidity providers)
- **25%** captured as platform revenue
- **5%** allocated to insurance fund (oracle manipulation buffer)

---

## 2. System Architecture

The Flat Line platform consists of four primary components that work together to deliver real-time leveraged betting with sub-second price updates and instant settlement.

### 2.1 Architecture Overview

| Layer | Technology | Purpose |
|-------|------------|---------|
| Frontend | React/Next.js + TradingView Lightweight Charts | EKG visualization, position management UI |
| Backend API | Node.js/Rust + WebSocket Server | Price streaming, leaderboard, liquidation events |
| On-Chain | Solana Program (Anchor) | Position management, LP pool, settlements |
| Oracle | Pyth Network + Hermes | Real-time SOL/USD price feeds |
| Keeper | Rust Liquidation Bot | Monitor positions, execute liquidations |

### 2.2 On-Chain Program Architecture

The Solana program manages all financial operations with the following account structure:

#### 2.2.1 Position Account (PDA)

| Field | Type | Description |
|-------|------|-------------|
| owner | Pubkey | User wallet address |
| side | u8 | 0 = Long, 1 = Short |
| size_usd | u32 | Position size in cents (max 500 = $5) |
| entry_price | u64 | Entry price with 8 decimal precision |
| leverage_tier | u8 | 0=50x, 1=100x, 2=500x, 3=1000x |
| liquidation_price | u64 | Pre-calculated liquidation threshold |
| open_slot | u64 | Slot when position was opened |
| bump | u8 | PDA canonical bump |

#### 2.2.2 LP Pool Account

| Field | Type | Description |
|-------|------|-------------|
| total_liquidity | u64 | Total SOL in pool (lamports) |
| total_shares | u64 | Total LP shares issued |
| open_interest_long | u64 | Total long exposure (USD) |
| open_interest_short | u64 | Total short exposure (USD) |
| cumulative_fees | u64 | Accumulated trading fees |
| insurance_fund | u64 | Insurance reserve balance |

#### 2.2.3 Program Instructions

| Instruction | Description |
|-------------|-------------|
| initialize_pool | Create LP pool with initial parameters |
| deposit_liquidity | Add SOL to pool, receive LP shares |
| withdraw_liquidity | Burn LP shares, receive SOL |
| open_position | Create leveraged long/short with collateral |
| close_position | User-initiated position closure, settle PnL |
| liquidate_position | Keeper-triggered liquidation when threshold crossed |
| update_price | Pull latest Pyth price into program state |

### 2.3 Oracle Integration

Pyth Network provides the price infrastructure with specific considerations for extreme leverage:

- **Price Feed ID:** SOL/USD (Pyth feed address on Solana)
- **Update Frequency:** 400ms on Pythnet, pulled on-demand via Hermes
- **Confidence Interval:** Used to add spread protection against manipulation
- **Staleness Check:** Reject prices older than 2 seconds for liquidation operations

The confidence interval is critical at 1000x leverage. A 0.1% price confidence band translates to potential 100% position value uncertainty, so liquidations use the conservative edge of the confidence interval.

### 2.4 Liquidation Engine

The liquidation keeper operates as an off-chain service monitoring all open positions:

- Maintains sorted index of positions by liquidation price
- Subscribes to Pyth Hermes WebSocket for real-time prices
- Batches liquidations when price crosses multiple thresholds
- Uses priority fees during high-activity periods
- Runs redundant instances for uptime guarantee

---

## 3. Phase 1: UI/UX Frontend Validation

**Duration:** 4-6 weeks

**Objective:** Build a fully functional frontend prototype with mock data to validate the user experience, gather feedback, and refine the EKG visualization before committing to on-chain development.

### 3.1 Deliverables

1. **EKG Chart Component:** Real-time heartbeat visualization with TradingView Lightweight Charts, showing sub-second price movements with smooth animation

2. **Position Interface:** Long/short selection, leverage tier picker (50x/100x/500x/1000x), position size input with $5 max

3. **Visual Indicators:** Liquidation price (red dashed line), take-profit targets (green dashed), entry price (solid), real-time PnL display

4. **Sound Design:** Heartbeat audio that accelerates as position approaches liquidation, liquidation sound effect, profit celebration sound

5. **Leaderboard Modal:** Daily/weekly rankings with PnL, win rate, and streak displays

6. **PnL Share Cards:** One-click generation of branded position result images for social sharing

7. **Mock Wallet Integration:** Simulated wallet connection flow (Phantom/Solflare UI)

8. **Live Liquidation Feed:** Scrolling feed of mock liquidation events with sound effects

### 3.2 Technical Stack

| Component | Technology |
|-----------|------------|
| Framework | Next.js 14 with App Router |
| Styling | Tailwind CSS with custom dark theme |
| Charts | TradingView Lightweight Charts (~45KB) |
| State Management | Zustand for global state |
| WebSocket | Native WebSocket to Pyth Hermes (real prices, mock positions) |
| Audio | Howler.js for sound effects |
| Animation | Framer Motion for UI transitions |

### 3.3 Mock Data Layer

The frontend will connect to real Pyth price feeds but simulate all trading operations:

- Real SOL/USD prices from Pyth Hermes WebSocket
- Simulated position opening/closing with local state
- Mock liquidation events triggered by price movements
- Fake leaderboard data populated with realistic patterns
- Local storage for session persistence (optional)

### 3.4 Validation Criteria

Phase 1 is complete when the following are validated:

- EKG visualization creates genuine tension during active positions
- Position interface is intuitive (< 3 clicks to open position)
- Sound design enhances rather than annoys (user testing feedback)
- Mobile responsiveness works on common devices
- Performance maintains 60fps during rapid price updates

### 3.5 Timeline

| Week | Focus Area | Deliverable |
|------|------------|-------------|
| 1 | Project setup, component architecture, Pyth WebSocket integration | Dev environment |
| 2 | EKG chart implementation with real price data | Chart component |
| 3 | Position interface, leverage selector, visual indicators | Trading UI |
| 4 | Sound design, animations, leaderboard modal | Engagement layer |
| 5 | PnL sharing, liquidation feed, mobile optimization | Social features |
| 6 | User testing, feedback integration, polish | Validated prototype |

---

## 4. Phase 2: Devnet Development

**Duration:** 8-10 weeks

**Objective:** Build and deploy the complete on-chain program to Solana devnet, integrate with the validated frontend, and conduct thorough testing of all trading mechanics.

### 4.1 Deliverables

1. **Solana Program:** Complete Anchor program with position management, LP pool, and settlement logic

2. **Pyth Integration:** On-chain oracle price consumption with staleness and confidence checks

3. **Liquidation Keeper:** Rust-based off-chain service monitoring positions and executing liquidations

4. **Frontend Integration:** Connect validated UI to real devnet transactions

5. **Backend Services:** WebSocket server for real-time events, leaderboard API, position indexer

6. **Testing Suite:** Comprehensive unit tests, integration tests, and simulation framework

7. **Documentation:** Technical docs, API reference, integration guides

### 4.2 On-Chain Development

#### 4.2.1 Program Modules

| Module | Functionality |
|--------|---------------|
| state.rs | Account structures for Position, LPPool, Config |
| instructions/ | All program instructions with validation logic |
| errors.rs | Custom error types for all failure modes |
| math.rs | Fixed-point arithmetic for PnL, leverage, liquidation calculations |
| oracle.rs | Pyth price feed parsing and validation |
| events.rs | Anchor events for position opens, closes, liquidations |

#### 4.2.2 Critical Implementation Details

- **Fixed-Point Math:** All calculations use u64 with explicit decimal places to avoid floating-point issues
- **Overflow Protection:** Checked arithmetic throughout with explicit error handling
- **Reentrancy Guards:** State updates before external calls (CPI to token program)
- **PDA Seeds:** Position PDAs derived from [user_pubkey, position_nonce] for multiple positions per user
- **Compute Budget:** Target < 200k CU for standard operations, request increase for batch liquidations

### 4.3 Liquidation Keeper Architecture

The keeper service is critical infrastructure requiring high reliability:

| Component | Implementation |
|-----------|----------------|
| Language | Rust with Tokio async runtime |
| Price Feed | WebSocket subscription to Pyth Hermes |
| Position Index | In-memory B-tree sorted by liquidation price |
| RPC | Dedicated Helius/QuickNode endpoint with priority queue |
| Redundancy | Multiple instances with leader election |
| Monitoring | Prometheus metrics, PagerDuty alerts |

### 4.4 Backend Services

#### 4.4.1 WebSocket Event Server

- Broadcasts real-time position updates to connected clients
- Subscribes to on-chain events via Geyser plugin
- Filters and routes events by user subscription
- Handles reconnection and message replay

#### 4.4.2 Leaderboard Service

- Indexes all position close events from on-chain
- Calculates daily/weekly rankings by PnL, ROI, streak
- Caches results with 1-minute TTL for API performance
- Stores historical snapshots for past period queries

#### 4.4.3 Position Indexer

- Maintains real-time state of all open positions
- Calculates unrealized PnL for UI display
- Provides position history and analytics per user

### 4.5 Testing Strategy

| Test Type | Scope | Tools |
|-----------|-------|-------|
| Unit Tests | Math functions, state transitions | Anchor test framework |
| Integration Tests | Full instruction flows end-to-end | Bankrun, local validator |
| Simulation Tests | Stress testing with thousands of positions | Custom simulation harness |
| Oracle Tests | Price staleness, confidence band scenarios | Mock Pyth feeds |
| Liquidation Tests | Race conditions, batch liquidations | Concurrent test runners |
| Frontend E2E | Complete user flows on devnet | Playwright |

### 4.6 Timeline

| Week | Focus Area | Milestone |
|------|------------|-----------|
| 1-2 | Anchor program scaffold, account structures, basic instructions | Program compiles |
| 3-4 | Position logic (open/close), LP pool mechanics | Core trading works |
| 5 | Pyth oracle integration, liquidation calculations | Price feeds live |
| 6 | Liquidation keeper development | Keeper operational |
| 7 | Backend services (WebSocket, leaderboard, indexer) | Backend deployed |
| 8 | Frontend integration with real transactions | Full integration |
| 9-10 | Testing, bug fixes, optimization, documentation | Devnet stable |

---

## 5. Phase 3: Mainnet Production

**Duration:** 6-8 weeks

**Objective:** Security audit, regulatory compliance implementation, production infrastructure deployment, and controlled mainnet launch.

### 5.1 Deliverables

1. **Security Audit:** Professional smart contract audit from qualified firm

2. **Bug Bounty Program:** Public program for community security testing

3. **Geo-Blocking:** IP-based restrictions for prohibited jurisdictions

4. **KYC Integration:** Withdrawal threshold triggers (optional based on jurisdiction)

5. **Production Infrastructure:** Multi-region deployment with redundancy

6. **Monitoring & Alerting:** Comprehensive observability stack

7. **Legal Documentation:** Terms of Service, Privacy Policy, Risk Disclosures

8. **Launch Marketing:** Social presence, community building, influencer outreach

### 5.2 Security Audit

A professional security audit is mandatory before mainnet deployment:

| Audit Firm | Specialization | Estimated Cost |
|------------|----------------|----------------|
| Halborn | Solana specialist, fast turnaround | $25,000 - $40,000 |
| OtterSec | Solana-native, DeFi focus | $30,000 - $50,000 |
| Neodyme | Deep Solana expertise | $40,000 - $60,000 |

Audit scope includes: all program instructions, math libraries, oracle integration, liquidation logic, and admin functions.

### 5.3 Compliance Implementation

#### 5.3.1 Geographic Restrictions

The following jurisdictions must be blocked:

- United States (all states and territories)
- United Kingdom
- European Union member states
- Australia, Canada (Ontario), Singapore
- OFAC-sanctioned countries (Iran, North Korea, Cuba, Syria, etc.)

#### 5.3.2 Geo-Blocking Implementation

| Layer | Method |
|-------|--------|
| CDN Level | Cloudflare/Vercel edge geo-detection |
| Application Level | MaxMind GeoIP database validation |
| VPN Detection | IPQualityScore or similar service |
| WebRTC Leak Check | Client-side IP verification |

### 5.4 Production Infrastructure

| Component | Provider | Configuration |
|-----------|----------|---------------|
| Frontend Hosting | Vercel / Cloudflare Pages | Multi-region CDN, edge functions |
| Backend API | AWS ECS / Railway | Auto-scaling, multi-AZ |
| Database | PostgreSQL (Supabase/Neon) | Read replicas, point-in-time recovery |
| RPC Provider | Helius (Primary) + QuickNode (Backup) | Dedicated endpoints, Geyser access |
| Liquidation Keeper | Dedicated EC2 / Bare metal | Co-located near validators |
| Monitoring | Datadog / Grafana Cloud | Full APM, custom dashboards |

### 5.5 Launch Strategy

Phased launch to manage risk and gather feedback:

#### 5.5.1 Soft Launch (Week 1-2)

- Invite-only access via Discord whitelist
- $1 maximum position size
- Limited LP pool size ($10,000)
- Daily monitoring and rapid iteration

#### 5.5.2 Public Beta (Week 3-4)

- Open access with geo-restrictions
- $3 maximum position size
- LP pool cap raised to $50,000
- Bug bounty program live

#### 5.5.3 Full Launch (Week 5+)

- Full $5 position size enabled
- LP pool cap removed or raised significantly
- Marketing push begins
- Referral program activated

### 5.6 Timeline

| Week | Focus Area | Milestone |
|------|------------|-----------|
| 1-2 | Audit preparation, code freeze, documentation | Audit ready |
| 3-4 | Security audit in progress | Audit complete |
| 5 | Audit remediation, geo-blocking implementation | Compliance ready |
| 6 | Production infrastructure deployment, legal docs | Infra deployed |
| 7-8 | Soft launch, monitoring, iteration | Mainnet live |

---

## 6. Complete Project Timeline

| Phase | Duration | Weeks | Key Milestone |
|-------|----------|-------|---------------|
| **Phase 1** | 4-6 weeks | 1-6 | Validated UI prototype |
| **Phase 2** | 8-10 weeks | 7-16 | Devnet stable |
| **Phase 3** | 6-8 weeks | 17-24 | Mainnet launch |
| **Total** | **18-24 weeks** | **~6 months** | **Production platform** |

---

## 7. Risk Assessment

| Risk | Severity | Mitigation |
|------|----------|------------|
| Oracle manipulation | High | Confidence interval checks, TWAP for liquidations, circuit breakers |
| Smart contract exploit | Critical | Professional audit, bug bounty, insurance fund, gradual cap increases |
| Regulatory action | High | Offshore entity, aggressive geo-blocking, no US/UK/EU users |
| LP drain from one-sided trading | Medium | Open interest caps, dynamic fees on imbalanced side |
| Keeper downtime | Medium | Redundant instances, fallback liquidation mechanism |
| RPC provider failure | Medium | Multi-provider setup with automatic failover |

---

## 8. Budget Estimates

| Category | Low Estimate | High Estimate |
|----------|--------------|---------------|
| Development (6 months) | $80,000 | $150,000 |
| Security Audit | $25,000 | $60,000 |
| Infrastructure (first year) | $12,000 | $36,000 |
| Legal/Compliance | $10,000 | $30,000 |
| Initial LP Seed | $10,000 | $50,000 |
| Marketing/Community | $5,000 | $25,000 |
| **Total** | **$142,000** | **$351,000** |

---

## Appendix A: Technical References

- **Pyth Network Documentation:** https://docs.pyth.network
- **Anchor Framework:** https://www.anchor-lang.com
- **TradingView Lightweight Charts:** https://tradingview.github.io/lightweight-charts
- **Jupiter Perps Architecture:** https://station.jup.ag/guides/perpetual-exchange
- **Solana Program Library:** https://spl.solana.com

---

*Confidential - Flat Line Technical Scope Document v1.0*
