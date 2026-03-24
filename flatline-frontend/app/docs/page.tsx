import type { Metadata } from 'next'
import { DocsNav } from './DocsNav'

export const metadata: Metadata = {
  title: 'Documentation - FLAT-LINE',
  description: 'FLAT-LINE protocol documentation — micro-leverage trading on Solana',
}

/* ─── Reusable styled primitives ─── */

function SectionHeading({ id, children }: { id: string; children: React.ReactNode }) {
  return (
    <h2
      id={id}
      className="text-2xl font-bold text-text-primary border-b border-border pb-3 mb-6 scroll-mt-20"
    >
      {children}
    </h2>
  )
}

function P({ children }: { children: React.ReactNode }) {
  return <p className="text-text-secondary leading-relaxed mb-4">{children}</p>
}

function Code({ children }: { children: React.ReactNode }) {
  return (
    <pre className="bg-surface border border-border rounded-lg p-4 font-mono text-sm text-text-secondary overflow-x-auto mb-6">
      {children}
    </pre>
  )
}

function Table({ headers, rows }: { headers: string[]; rows: string[][] }) {
  return (
    <div className="overflow-x-auto mb-6">
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b border-border">
            {headers.map((h) => (
              <th key={h} className="text-left text-text-primary font-bold py-2 px-3">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, i) => (
            <tr key={i} className="border-b border-border/50 hover:bg-surface-hover transition-colors">
              {row.map((cell, j) => (
                <td key={j} className="py-2 px-3 text-text-secondary font-mono text-xs whitespace-nowrap">
                  {cell}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

function Callout({ children }: { children: React.ReactNode }) {
  return (
    <div className="bg-positive/5 border border-positive/20 rounded-lg p-4 mb-6 text-sm text-text-secondary">
      {children}
    </div>
  )
}

function SubHeading({ children }: { children: React.ReactNode }) {
  return <h3 className="text-lg font-bold text-text-primary mb-3 mt-8">{children}</h3>
}

/* ─── Page ─── */

export default function DocsPage() {
  return (
    <div className="min-h-screen bg-bg-primary">
      {/* Top bar */}
      <header className="fixed top-0 left-0 right-0 z-50 h-16 bg-bg-primary/90 backdrop-blur-sm border-b border-border flex items-center justify-between px-6">
        <div className="flex items-center gap-3">
          <a href="/" className="text-xl font-bold tracking-wider text-text-primary hover:text-positive transition-colors">
            FLAT-LINE
          </a>
          <span className="text-text-muted">|</span>
          <span className="text-sm text-text-secondary font-medium">Documentation</span>
        </div>
        <a
          href="/"
          className="text-sm text-text-secondary hover:text-positive transition-colors flex items-center gap-1.5"
        >
          <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M10 19l-7-7m0 0l7-7m-7 7h18" />
          </svg>
          Back to App
        </a>
      </header>

      <DocsNav />

      {/* Main content — offset left for fixed sidebar on desktop */}
      <main className="pt-24 pb-20 px-6 lg:pl-72 lg:pr-16 max-w-5xl">

          {/* ═══════════════════ OVERVIEW ═══════════════════ */}
          <section className="mb-16">
            <SectionHeading id="overview">Overview</SectionHeading>
            <P>
              FLAT-LINE is a micro-leverage trading platform built on Solana. It lets you open leveraged
              positions on crypto, equities, and commodities with extreme leverage (100x&ndash;1000x) on
              small position sizes ($1&ndash;$10).
            </P>
            <P>
              The platform features an EKG/heartbeat monitor aesthetic with real-time price visualization
              powered by Pyth Network oracles. All trades settle on-chain through a custom Anchor smart
              contract deployed to Solana devnet.
            </P>
            <Callout>
              FLAT-LINE is currently live on <strong className="text-text-primary">Solana devnet</strong>.
              All positions use devnet SOL. Visit{' '}
              <a href="https://flatline.fun" className="text-positive hover:underline">flatline.fun</a>{' '}
              to start trading.
            </Callout>

            <SubHeading>Key Features</SubHeading>
            <ul className="list-disc list-inside text-text-secondary space-y-1.5 mb-6 ml-2">
              <li>100x, 500x, and 1000x leverage on $1&ndash;$10 positions</li>
              <li>11 tradeable assets across crypto, equities, and commodities</li>
              <li>Real-time Pyth oracle price feeds with sub-second updates</li>
              <li>On-chain settlement &mdash; all positions are verifiable on Solana</li>
              <li>Degen Mode &mdash; trade up to 3 positions simultaneously</li>
              <li>LP pool for liquidity providers to earn trading fees</li>
              <li>Leaderboard and position history tracking</li>
            </ul>
          </section>

          {/* ═══════════════════ HOW IT WORKS ═══════════════════ */}
          <section className="mb-16">
            <SectionHeading id="how-it-works">How It Works</SectionHeading>

            <SubHeading>Trading Flow</SubHeading>
            <div className="space-y-4 mb-6">
              {[
                { step: '1', title: 'Connect Wallet', desc: 'Connect a Solana wallet (Phantom, Solflare, etc.). You\'ll need devnet SOL for transaction fees and collateral.' },
                { step: '2', title: 'Select Asset', desc: 'Choose from 11 available assets. Use the arrow buttons to cycle through crypto, equities, and commodities.' },
                { step: '3', title: 'Choose Leverage & Size', desc: 'Pick a leverage tier (100x, 500x, or 1000x) and position size ($1, $5, or $10).' },
                { step: '4', title: 'Go LONG or SHORT', desc: 'Click LONG if you think the price will go up, or SHORT if you think it will go down. Confirm the trade in the modal.' },
                { step: '5', title: 'Monitor & Close', desc: 'Watch your PnL update in real-time. Close your position at any time to realize profits, or get liquidated at -100% PnL.' },
              ].map((item) => (
                <div key={item.step} className="flex gap-4 items-start">
                  <div className="w-8 h-8 rounded-full bg-surface border border-border flex items-center justify-center text-sm font-bold text-positive shrink-0">
                    {item.step}
                  </div>
                  <div>
                    <div className="text-text-primary font-medium">{item.title}</div>
                    <div className="text-text-secondary text-sm">{item.desc}</div>
                  </div>
                </div>
              ))}
            </div>

            <SubHeading>Position Lifecycle</SubHeading>
            <Code>{`Open Position → Price moves → PnL updates in real-time
  ├─ Close manually → Collateral ± PnL returned to wallet
  └─ PnL hits -100% → Position liquidated by keeper`}</Code>

            <P>
              Positions are stored as on-chain accounts (PDAs) derived from your wallet address and a nonce.
              The backend relayer pays for Pyth price update transactions, so you only sign one transaction
              to open or close.
            </P>
          </section>

          {/* ═══════════════════ ASSETS & MARKETS ═══════════════════ */}
          <section className="mb-16">
            <SectionHeading id="assets">Assets &amp; Markets</SectionHeading>
            <P>
              FLAT-LINE supports 11 assets across three categories, all powered by Pyth Network price feeds.
              Assets are managed through an on-chain registry and can be added or disabled by the protocol admin.
            </P>

            <Table
              headers={['Symbol', 'Name', 'Category', 'Market Hours']}
              rows={[
                ['SOL', 'Solana', 'Crypto', '24/7'],
                ['ETH', 'Ethereum', 'Crypto', '24/7'],
                ['BTC', 'Bitcoin', 'Crypto', '24/7'],
                ['XAU', 'Gold', 'Commodity', 'Market hours'],
                ['XAG', 'Silver', 'Commodity', 'Market hours'],
                ['USOIL', 'Crude Oil', 'Commodity', 'Market hours'],
                ['AAPL', 'Apple', 'Equity', 'Market hours'],
                ['TSLA', 'Tesla', 'Equity', 'Market hours'],
                ['AMZN', 'Amazon', 'Equity', 'Market hours'],
                ['GOOG', 'Alphabet', 'Equity', 'Market hours'],
                ['NVDA', 'NVIDIA', 'Equity', 'Market hours'],
              ]}
            />

            <SubHeading>Oracle Requirements</SubHeading>
            <ul className="list-disc list-inside text-text-secondary space-y-1.5 mb-6 ml-2">
              <li>Prices must be no older than 10 seconds (on-chain validation)</li>
              <li>Price confidence must be within 1% of the price (configurable per asset)</li>
              <li>Pyth Hermes SSE streaming provides real-time frontend updates</li>
              <li>Price updates use partial verification (5 guardian signatures) on devnet</li>
            </ul>
          </section>

          {/* ═══════════════════ FEES & COSTS ═══════════════════ */}
          <section className="mb-16">
            <SectionHeading id="fees">Fees &amp; Costs</SectionHeading>
            <P>
              FLAT-LINE uses a multi-layered fee system designed to protect the LP pool while keeping
              costs reasonable for traders.
            </P>

            <SubHeading>Spread</SubHeading>
            <P>
              A 0.1% spread is applied directionally to oracle prices. When opening a LONG, you pay
              slightly above the oracle price. When opening a SHORT, you pay slightly below. This
              can be overridden per asset (0&ndash;2% range).
            </P>

            <SubHeading>Dynamic Trading Fee</SubHeading>
            <P>
              The trading fee scales with LP pool utilization:
            </P>
            <Table
              headers={['Utilization', 'Fee']}
              rows={[
                ['≤ 30%', '0.25% (minimum)'],
                ['30% – 80%', 'Linear interpolation'],
                ['≥ 80%', '2.0% (maximum)'],
              ]}
            />

            <SubHeading>Funding Rate</SubHeading>
            <P>
              When there&apos;s an imbalance between long and short exposure on an asset, the dominant
              side pays a funding rate of up to 0.1% per hour. This incentivizes balanced exposure
              and protects the LP pool.
            </P>

            <SubHeading>Fee Distribution</SubHeading>
            <Table
              headers={['Recipient', 'Share', 'Purpose']}
              rows={[
                ['LP Pool', '70%', 'Revenue for liquidity providers'],
                ['Treasury', '25%', 'Protocol development & operations'],
                ['Insurance', '5%', 'Risk buffer for extreme events'],
              ]}
            />
          </section>

          {/* ═══════════════════ DEGEN MODE ═══════════════════ */}
          <section className="mb-16">
            <SectionHeading id="degen-mode">Degen Mode</SectionHeading>
            <P>
              Degen Mode lets you open up to 3 positions simultaneously, each on a different asset
              with independent side (LONG/SHORT) selection. Toggle it on via the pill switch in the
              bottom-right corner.
            </P>

            <SubHeading>How It Differs from Regular Mode</SubHeading>
            <Table
              headers={['Feature', 'Regular Mode', 'Degen Mode']}
              rows={[
                ['Positions', '1 at a time', 'Up to 3 simultaneous'],
                ['Assets', 'Single selector', '3 independent selectors'],
                ['Chart', 'Single price line', '3 overlaid price lines'],
                ['Controls', 'Shared leverage/size', 'Shared leverage/size per slot'],
              ]}
            />
            <P>
              Each degen position uses a separate on-chain nonce (0, 1, 2), allowing three independent
              position PDAs per wallet. Asset selection and side are locked once any position is open.
            </P>
          </section>

          {/* ═══════════════════ SMART CONTRACT ═══════════════════ */}
          <section className="mb-16">
            <SectionHeading id="smart-contract">Smart Contract</SectionHeading>
            <P>
              The FLAT-LINE protocol is implemented as an Anchor smart contract deployed to Solana devnet.
            </P>

            <SubHeading>Program &amp; Key Addresses</SubHeading>
            <Table
              headers={['Account', 'Address']}
              rows={[
                ['Program ID', 'AZTe4xxdjbLMntRUXnq1joQKELFnfNeGXvtqdhL2Uj7J'],
                ['Config PDA', '7xt7MQYRpvxoHJG9qPxFY6o86TDLmdt2WkK7SvegbCyu'],
                ['LP Pool PDA', 'J3qe1ZSACC8khzHvh9Q9nXswr8Wxh5zBcLUFifus3DB6'],
                ['LP Vault PDA', 'CpDNBH9y9LKMmPbLRNbqRdsSkSGb1nYUY2ub9nAtLrjo'],
              ]}
            />

            <SubHeading>Instructions (14)</SubHeading>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-8 gap-y-1 mb-6">
              {[
                { name: 'initialize_config', desc: 'Set up protocol settings' },
                { name: 'update_config', desc: 'Modify config with validation' },
                { name: 'initialize_asset_registry', desc: 'Create global asset registry' },
                { name: 'add_asset', desc: 'Register new tradeable asset' },
                { name: 'update_asset', desc: 'Modify asset configuration' },
                { name: 'toggle_asset', desc: 'Enable/disable asset trading' },
                { name: 'adjust_asset_fees', desc: 'ML-driven fee/spread adjustment' },
                { name: 'deposit_lp', desc: 'Contribute liquidity to pool' },
                { name: 'withdraw_lp', desc: 'Redeem liquidity by burning shares' },
                { name: 'open_position', desc: 'Open leveraged position' },
                { name: 'close_position', desc: 'Close and settle PnL' },
                { name: 'liquidate_position', desc: 'Keeper liquidation' },
                { name: 'migrate_close_accounts', desc: 'Close old accounts' },
              ].map((ix) => (
                <div key={ix.name} className="flex gap-2 py-1">
                  <code className="text-positive text-xs font-mono shrink-0">{ix.name}</code>
                  <span className="text-text-muted text-xs">&mdash; {ix.desc}</span>
                </div>
              ))}
            </div>

            <SubHeading>PDA Derivation Seeds</SubHeading>
            <Code>{`Config:          ["config"]
LP Pool:         ["lp_pool"]
LP Vault:        ["lp_vault"]
Position:        ["position", owner, nonce (u8)]
Asset Config:    ["asset_config", asset_id (u16 LE)]
Asset Registry:  ["asset_registry"]
Asset Reservation: ["asset_reservation", asset_id (u16 LE)]`}</Code>
          </section>

          {/* ═══════════════════ ACCOUNT STRUCTURES ═══════════════════ */}
          <section className="mb-16">
            <SectionHeading id="accounts">Account Structures</SectionHeading>

            <SubHeading>Position</SubHeading>
            <Code>{`Position {
  owner: Pubkey          // Wallet address
  nonce: u8              // Allows multiple positions per user
  side: PositionSide     // 0 = Long, 1 = Short
  size_usd: u64          // Position size in USD (micro-units)
  leverage: u16          // 100, 500, or 1000
  entry_price: i64       // Pyth price at open
  price_expo: i32        // Pyth price exponent
  liquidation_price: i64 // Auto-liquidation threshold
  collateral: u64        // SOL collateral (lamports)
  max_potential_payout: u64  // Reserved liquidity cap
  open_timestamp: i64    // Unix timestamp
  is_active: bool        // Position status
  bump: u8               // PDA bump seed
  asset_id: u16          // Asset registry ID
  entry_funding_index: i64   // Funding index at open
}`}</Code>

            <SubHeading>LP Pool</SubHeading>
            <Code>{`LpPool {
  total_liquidity: u64        // Total SOL in pool
  total_shares: u64           // LP share tokens
  unrealized_pnl: i64         // Aggregate open PnL
  pending_fees: u64           // LP fees (70%)
  cumulative_lp_fees: u64     // Historical LP fees
  open_positions: u32         // Active position count
  total_volume_usd: u128      // Lifetime volume
  reserved_liquidity: u64     // Locked for open positions
  pending_treasury_fees: u64  // Treasury fees (25%)
  pending_insurance_fees: u64 // Insurance fees (5%)
}`}</Code>

            <SubHeading>Asset Config</SubHeading>
            <Code>{`AssetConfig {
  asset_id: u16              // Unique ID (0 = SOL)
  feed_id: [u8; 32]          // Pyth price feed ID
  symbol: [u8; 8]            // Ticker (e.g., "SOL")
  name: [u8; 32]             // Human-readable name
  category: u8               // 0=Crypto, 1=Equity, 2=Commodity
  is_enabled: bool           // Trading active
  max_exposure_bps: u16      // Max LP exposure
  max_leverage: u16          // Asset-specific max leverage
  max_confidence_bps: u16    // Max oracle confidence
  spread_bps_override: u16   // Per-asset spread (0 = global)
  trading_fee_bps_override: u16  // Per-asset fee (0 = global)
  market_hours: MarketHours  // Trading window
}`}</Code>
          </section>

          {/* ═══════════════════ API REFERENCE ═══════════════════ */}
          <section className="mb-16">
            <SectionHeading id="api">API Reference</SectionHeading>
            <P>
              The backend API is hosted at{' '}
              <code className="text-positive bg-surface px-1.5 py-0.5 rounded text-xs">
                https://flatline-production.up.railway.app
              </code>
            </P>

            <SubHeading>Trading Endpoints</SubHeading>
            <Table
              headers={['Method', 'Endpoint', 'Description']}
              rows={[
                ['POST', '/pyth/build-transaction', 'Build open/close tx with Pyth price update'],
                ['POST', '/pyth/build-liquidation', 'Build liquidation tx with price update'],
                ['GET', '/pyth/price?assetId=0', 'Current price for an asset'],
                ['GET', '/pyth/assets', 'List all registered assets'],
                ['GET', '/pyth/pool-stats', 'LP pool utilization & estimated fee'],
                ['GET', '/pyth/funding-rate?assetId=0', 'Current funding rate per asset'],
              ]}
            />

            <SubHeading>Data Endpoints</SubHeading>
            <Table
              headers={['Method', 'Endpoint', 'Description']}
              rows={[
                ['GET', '/api/leaderboard?period=daily', 'Ranked traders by PnL'],
                ['GET', '/api/leaderboard/user/:address', 'User\'s leaderboard rank'],
                ['GET', '/api/positions/:address/history', 'User position history'],
                ['GET', '/api/positions/recent-liquidations', 'Recent liquidation events'],
                ['GET', '/api/users/:address/stats', 'User trading stats'],
              ]}
            />

            <SubHeading>Example: Get Current SOL Price</SubHeading>
            <Code>{`curl https://flatline-production.up.railway.app/pyth/price?assetId=0

{
  "price": 145.234,
  "confidence": 0.082,
  "expo": -8,
  "publishTime": 1708900000
}`}</Code>
          </section>

          {/* ═══════════════════ SECURITY ═══════════════════ */}
          <section className="mb-16">
            <SectionHeading id="security">Security</SectionHeading>
            <P>
              The smart contract has undergone an internal security audit with all identified issues fixed
              and deployed.
            </P>

            <SubHeading>Critical Fixes</SubHeading>
            <Table
              headers={['ID', 'Issue', 'Fix']}
              rows={[
                ['C-01', 'Unwrap in fee calculations causes DoS', 'Changed to return Result, added zero-check'],
                ['C-02', 'No aggregate position risk check', 'Added reserved_liquidity tracking to LpPool'],
              ]}
            />

            <SubHeading>High Priority Fixes</SubHeading>
            <Table
              headers={['ID', 'Issue', 'Fix']}
              rows={[
                ['H-01', 'Treasury/Insurance fees not stored', 'Added pending fee fields to LpPool'],
                ['H-02', 'No Pyth confidence validation', 'Added max 1% confidence check'],
                ['H-03', 'saturating_sub silently caps losses', 'Changed to checked_sub with error'],
                ['H-04', 'No bounds on config params', 'Added validation on all config values'],
              ]}
            />

            <SubHeading>Oracle Security</SubHeading>
            <ul className="list-disc list-inside text-text-secondary space-y-1.5 mb-6 ml-2">
              <li>Price staleness: max 10 seconds (configurable)</li>
              <li>Confidence interval: must be within 1% of price (per-asset override)</li>
              <li>Verification level: Partial (5 guardian signatures) on devnet</li>
              <li>All math uses checked arithmetic to prevent overflow/underflow</li>
            </ul>
          </section>

          {/* ═══════════════════ REVENUE PROTECTION ═══════════════════ */}
          <section className="mb-16">
            <SectionHeading id="revenue">Revenue Protection</SectionHeading>
            <P>
              The protocol implements a 4-phase revenue protection system to ensure LP pool sustainability.
              All mechanisms are active on devnet.
            </P>

            <SubHeading>Phase 1: Spread Markup</SubHeading>
            <P>
              A 0.1% directional spread is applied to all trades. LONG positions pay above oracle price,
              SHORT positions pay below. Per-asset overrides are supported (0&ndash;2% range).
            </P>

            <SubHeading>Phase 2: Dynamic Utilization Fees</SubHeading>
            <P>
              Trading fees scale linearly with pool utilization between configurable thresholds (30%&ndash;80%).
              At low utilization the fee is 0.25%; at high utilization it reaches 2.0%.
            </P>

            <SubHeading>Phase 3: Funding Rates</SubHeading>
            <P>
              When long/short exposure is imbalanced, the dominant side pays up to 0.1% per hour to
              the minority side. This is tracked per-asset via AssetReservation accounts with a cumulative
              funding index.
            </P>

            <SubHeading>Phase 4: ML Fee Adjustor</SubHeading>
            <P>
              An authorized key can adjust per-asset fees and spreads within bounded limits (&plusmn;50 bps per
              adjustment, 1-hour cooldown). This hook is designed for an ML toxic flow scorer to
              dynamically protect against adversarial trading patterns.
            </P>

            <Table
              headers={['Parameter', 'Value', 'Description']}
              rows={[
                ['spread_bps', '10 (0.1%)', 'Global oracle spread'],
                ['min_dynamic_fee_bps', '25 (0.25%)', 'Fee at low utilization'],
                ['max_dynamic_fee_bps', '200 (2.0%)', 'Fee at high utilization'],
                ['low_util_threshold_bps', '3000 (30%)', 'Low utilization boundary'],
                ['high_util_threshold_bps', '8000 (80%)', 'High utilization boundary'],
                ['max_funding_rate_bps', '10 (0.1%)', 'Max funding rate per interval'],
                ['funding_interval_secs', '3600', 'Funding accrual interval'],
              ]}
            />
          </section>

          {/* Footer */}
          <div className="border-t border-border pt-8 mt-16 text-center text-text-muted text-sm">
            FLAT-LINE Protocol &mdash; Built on Solana
          </div>
        </main>
    </div>
  )
}
