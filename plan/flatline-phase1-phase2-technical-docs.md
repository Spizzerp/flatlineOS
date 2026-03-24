# FLAT LINE - Technical Documentation

## Phase 1: Frontend Development
## Phase 2: Devnet Development

---

# PHASE 1: FRONTEND DEVELOPMENT

## 1. Overview

Phase 1 delivers a fully functional frontend prototype with real-time price visualization, mock trading mechanics, and wallet integration. The UI prioritizes visual tension and simplicity, creating an immersive betting experience.

**Duration:** 4-6 weeks  
**Objective:** Validate UX, refine the heartbeat visualization, and prepare for on-chain integration

---

## 2. Design System

### 2.1 Color Palette

| Token | Hex | Usage |
|-------|-----|-------|
| `--bg-primary` | `#101112` | Page background |
| `--line-baseline` | `#282828` | Flatline baseline reference |
| `--positive` | `#1BE6B3` | Profit state, upward movement |
| `--negative` | `#ED6265` | Loss state, downward movement |
| `--text-primary` | `#FFFFFF` | Primary text, price display |
| `--text-secondary` | `#6B7280` | Labels, secondary info |
| `--text-muted` | `#404040` | Disabled states |
| `--surface` | `#1A1A1A` | Cards, modals, popups |
| `--surface-hover` | `#242424` | Interactive hover states |
| `--border` | `#2A2A2A` | Subtle borders |

### 2.2 Typography

```css
/* Font Stack */
font-family: 'Inter', -apple-system, BlinkMacSystemFont, sans-serif;

/* Scale */
--text-xs: 0.75rem;    /* 12px - Labels */
--text-sm: 0.875rem;   /* 14px - Secondary text */
--text-base: 1rem;     /* 16px - Body */
--text-lg: 1.125rem;   /* 18px - Buttons */
--text-xl: 1.25rem;    /* 20px - Section headers */
--text-2xl: 1.5rem;    /* 24px - Card titles */
--text-4xl: 2.25rem;   /* 36px - Price display */
--text-6xl: 3.75rem;   /* 60px - Hero price */
```

### 2.3 Spacing & Layout

```css
/* Spacing scale */
--space-1: 0.25rem;   /* 4px */
--space-2: 0.5rem;    /* 8px */
--space-3: 0.75rem;   /* 12px */
--space-4: 1rem;      /* 16px */
--space-6: 1.5rem;    /* 24px */
--space-8: 2rem;      /* 32px */
--space-12: 3rem;     /* 48px */
--space-16: 4rem;     /* 64px */
```

---

## 3. Page Layout

### 3.1 Layout Structure

```
┌─────────────────────────────────────────────────────────────┐
│  [LOGO]                              [Leaderboard] [Wallet] │  <- Header
├─────────────────────────────────────────────────────────────┤
│                                                             │
│                    SOL  $126.150  LIVE                      │  <- Price Display
│                                                             │
│  ─────────────────────────────────────────────────────────  │  <- Baseline
│                           ╱╲                                │  <- Active Line
│                          ╱  ╲    (gradient fill below)      │
│  ─────────────────────────────────────────────────────────  │
│                                                             │
│                                                             │
├─────────────────────────────────────────────────────────────┤
│                  Leverage:  [250x] [500x] [1000x]           │  <- Controls
│                  Amount:    [1 USDC] [5 USDC] [10 USDC]     │
│                         [ SUBMIT ]                          │
└─────────────────────────────────────────────────────────────┘
```

### 3.2 Component Hierarchy

```
App
├── Header
│   ├── Logo
│   └── HeaderActions
│       ├── LeaderboardButton → LeaderboardModal
│       └── WalletButton → WalletModal
├── Main
│   ├── PriceDisplay
│   │   ├── AssetLabel ("SOL")
│   │   ├── PriceCounter
│   │   └── LiveIndicator
│   ├── ChartCanvas
│   │   ├── BaselineLine
│   │   ├── ActiveLine
│   │   └── GradientFill
│   └── ControlPanel
│       ├── LeverageSelector
│       ├── AmountSelector
│       └── SubmitButton
└── Modals
    ├── LeaderboardModal
    ├── WalletModal
    └── PositionModal (future)
```

---

## 4. Component Specifications

### 4.1 Header

**Position:** Fixed top, full width  
**Height:** 64px  
**Background:** Transparent (inherits `--bg-primary`)  
**Padding:** 0 24px

#### Logo (Top Left)
- **Asset:** SVG or text-based "FLAT LINE" wordmark
- **Size:** Height 32px, auto width
- **Color:** `#FFFFFF`
- **Hover:** Subtle glow effect

#### Header Actions (Top Right)
- **Layout:** Flex row, gap 16px
- **Icons:** 24x24px, stroke width 1.5px

**Leaderboard Button:**
```jsx
<button className="header-icon-btn">
  <LeaderboardIcon /> // Trophy or ranking icon
</button>
```
- **Idle:** `#6B7280`
- **Hover:** `#FFFFFF` + scale(1.05)
- **Click:** Opens LeaderboardModal

**Wallet Button:**
```jsx
<button className="header-icon-btn">
  <WalletIcon />
  {connected && <span className="wallet-dot" />}
</button>
```
- **Disconnected:** `#6B7280`
- **Connected:** `#1BE6B3` dot indicator (8px)
- **Click:** Opens WalletModal

---

### 4.2 Price Display

**Position:** Center top, below header  
**Margin Top:** 48px from header

```jsx
<div className="price-display">
  <span className="asset-label">SOL</span>
  <span className="price-value">$126.150</span>
  <span className="live-indicator">
    <span className="live-dot" />
    LIVE
  </span>
</div>
```

#### Styling

| Element | Font Size | Font Weight | Color |
|---------|-----------|-------------|-------|
| Asset Label | 18px | 500 | `#6B7280` |
| Price Value | 60px | 700 | `#FFFFFF` |
| Live Text | 14px | 500 | `#6B7280` |
| Live Dot | 8px circle | - | `#1BE6B3` (pulsing) |

#### Price Animation
- **Update frequency:** Real-time from Pyth (~400ms)
- **Transition:** Numbers animate with `tabular-nums` for stable width
- **Flash effect:** Brief highlight on significant moves (>0.1%)

```css
.price-value {
  font-variant-numeric: tabular-nums;
  transition: color 0.15s ease;
}

.price-value.flash-up {
  color: #1BE6B3;
}

.price-value.flash-down {
  color: #ED6265;
}
```

#### Live Indicator Pulse
```css
.live-dot {
  width: 8px;
  height: 8px;
  background: #1BE6B3;
  border-radius: 50%;
  animation: pulse 2s ease-in-out infinite;
}

@keyframes pulse {
  0%, 100% { opacity: 1; transform: scale(1); }
  50% { opacity: 0.5; transform: scale(1.2); }
}
```

---

### 4.3 Chart Canvas

**Position:** Center of viewport, vertically centered  
**Width:** 100% (with padding 48px sides)  
**Height:** 200px chart area

#### Chart Architecture

The chart uses HTML Canvas for performance with 60fps rendering:

```typescript
interface ChartState {
  baseline: number;           // Y-coordinate of baseline
  currentPrice: number;       // Latest price from Pyth
  entryPrice: number | null;  // Price when position opened
  priceHistory: PricePoint[]; // Rolling window of prices
  positionState: 'neutral' | 'long' | 'short';
}

interface PricePoint {
  timestamp: number;
  price: number;
  y: number;  // Calculated Y position
}
```

#### Visual States

**State 1: Neutral (No Position)**
- Single horizontal line at `#282828`
- Line thickness: 2px
- No gradient fill
- Price updates but line stays flat

**State 2: Position Open - Profit**
- Baseline remains at `#282828`
- Active line animates upward
- Active line color: `#1BE6B3`
- Gradient fill between baseline and active line
- Fill: `#1BE6B3` at 15% opacity with dithered/noise texture

**State 3: Position Open - Loss**
- Baseline remains at `#282828`
- Active line animates downward
- Active line color: `#ED6265`
- Gradient fill between baseline and active line
- Fill: `#ED6265` at 15% opacity with dithered/noise texture

#### Gradient Fill Implementation

```typescript
function drawGradientFill(
  ctx: CanvasRenderingContext2D,
  baseline: number,
  activeLine: Path2D,
  isProfit: boolean
) {
  const color = isProfit ? '#1BE6B3' : '#ED6265';
  
  // Create gradient from baseline to active line
  const gradient = ctx.createLinearGradient(0, baseline, 0, currentY);
  
  if (isProfit) {
    // Profit: gradient fades toward baseline
    gradient.addColorStop(0, `${color}00`);  // Transparent at baseline
    gradient.addColorStop(1, `${color}26`);  // 15% opacity at line
  } else {
    // Loss: gradient fades toward baseline
    gradient.addColorStop(0, `${color}26`);  // 15% opacity at line
    gradient.addColorStop(1, `${color}00`);  // Transparent at baseline
  }
  
  ctx.fillStyle = gradient;
  
  // Apply dither/noise pattern overlay
  ctx.globalCompositeOperation = 'source-over';
  applyDitherPattern(ctx);
  
  ctx.fill(activeLine);
}
```

#### Dither Pattern

```typescript
function createDitherPattern(ctx: CanvasRenderingContext2D): CanvasPattern {
  const patternCanvas = document.createElement('canvas');
  patternCanvas.width = 4;
  patternCanvas.height = 4;
  const pCtx = patternCanvas.getContext('2d')!;
  
  // Create 4x4 dither pattern
  const imageData = pCtx.createImageData(4, 4);
  const data = imageData.data;
  
  // Bayer dithering pattern
  const pattern = [
    0, 8, 2, 10,
    12, 4, 14, 6,
    3, 11, 1, 9,
    15, 7, 13, 5
  ];
  
  for (let i = 0; i < 16; i++) {
    const alpha = pattern[i] > 8 ? 255 : 0;
    data[i * 4 + 3] = alpha;
  }
  
  pCtx.putImageData(imageData, 0, 0);
  return ctx.createPattern(patternCanvas, 'repeat')!;
}
```

#### Line Animation

```typescript
const ANIMATION_CONFIG = {
  lineWidth: 2,
  smoothingFactor: 0.15,      // EMA smoothing for line
  maxDataPoints: 300,         // ~5 minutes at 1 update/sec
  yScaleFactor: 50,           // Pixels per 1% price move
};

function animateLine(timestamp: number) {
  // Clear canvas
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  
  // Draw baseline
  ctx.strokeStyle = '#282828';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(0, baselineY);
  ctx.lineTo(canvas.width, baselineY);
  ctx.stroke();
  
  // If position is open, draw active line
  if (positionState !== 'neutral') {
    drawActiveLine();
    drawGradientFill();
  }
  
  requestAnimationFrame(animateLine);
}
```

---

### 4.4 Control Panel

**Position:** Bottom center  
**Margin Bottom:** 48px from viewport bottom  
**Layout:** Flex column, centered, gap 24px

#### Leverage Selector

```jsx
<div className="selector-group">
  <span className="selector-label">Leverage:</span>
  <div className="selector-options">
    <button 
      className={`selector-btn ${leverage === 250 ? 'active' : ''}`}
      onClick={() => setLeverage(250)}
    >
      250x
    </button>
    <button 
      className={`selector-btn ${leverage === 500 ? 'active' : ''}`}
      onClick={() => setLeverage(500)}
    >
      500x
    </button>
    <button 
      className={`selector-btn ${leverage === 1000 ? 'active' : ''}`}
      onClick={() => setLeverage(1000)}
    >
      1000x
    </button>
  </div>
</div>
```

#### Amount Selector

```jsx
<div className="selector-group">
  <span className="selector-label">Amount:</span>
  <div className="selector-options">
    <button 
      className={`selector-btn ${amount === 1 ? 'active' : ''}`}
      onClick={() => setAmount(1)}
    >
      1 USDC
    </button>
    <button 
      className={`selector-btn ${amount === 5 ? 'active' : ''}`}
      onClick={() => setAmount(5)}
    >
      5 USDC
    </button>
    <button 
      className={`selector-btn ${amount === 10 ? 'active' : ''}`}
      onClick={() => setAmount(10)}
    >
      10 USDC
    </button>
  </div>
</div>
```

#### Selector Styling

```css
.selector-group {
  display: flex;
  align-items: center;
  gap: 16px;
}

.selector-label {
  font-size: 16px;
  font-weight: 500;
  color: #6B7280;
  min-width: 80px;
}

.selector-options {
  display: flex;
  gap: 12px;
}

.selector-btn {
  padding: 12px 24px;
  font-size: 16px;
  font-weight: 600;
  color: #6B7280;
  background: transparent;
  border: 1px solid #2A2A2A;
  border-radius: 8px;
  cursor: pointer;
  transition: all 0.15s ease;
}

.selector-btn:hover {
  color: #FFFFFF;
  border-color: #404040;
  background: #1A1A1A;
}

.selector-btn.active {
  color: #FFFFFF;
  border-color: #1BE6B3;
  background: rgba(27, 230, 179, 0.1);
}
```

#### Submit Button

```jsx
<button 
  className={`submit-btn ${isReady ? 'active' : 'disabled'}`}
  disabled={!isReady}
  onClick={handleSubmit}
>
  {!walletConnected 
    ? 'Connect Wallet' 
    : !leverage || !amount 
      ? 'Select Options'
      : 'SUBMIT'
  }
</button>
```

**Ready State Logic:**
```typescript
const isReady = walletConnected && leverage !== null && amount !== null;
```

**Submit Button Styling:**
```css
.submit-btn {
  padding: 16px 48px;
  font-size: 18px;
  font-weight: 700;
  letter-spacing: 0.05em;
  border-radius: 12px;
  transition: all 0.2s ease;
  margin-top: 16px;
}

.submit-btn.disabled {
  color: #404040;
  background: #1A1A1A;
  border: 1px solid #2A2A2A;
  cursor: not-allowed;
  opacity: 0.5;
}

.submit-btn.active {
  color: #101112;
  background: #1BE6B3;
  border: none;
  cursor: pointer;
  opacity: 1;
}

.submit-btn.active:hover {
  background: #15CC9E;
  transform: translateY(-2px);
  box-shadow: 0 4px 24px rgba(27, 230, 179, 0.3);
}
```

---

### 4.5 Leaderboard Modal

**Trigger:** Click leaderboard icon (top right)  
**Position:** Centered overlay  
**Size:** 480px width, auto height (max 80vh)

```jsx
<Modal isOpen={showLeaderboard} onClose={() => setShowLeaderboard(false)}>
  <div className="leaderboard-modal">
    <h2>Leaderboard</h2>
    <div className="leaderboard-tabs">
      <button className={period === 'daily' ? 'active' : ''}>Daily</button>
      <button className={period === 'weekly' ? 'active' : ''}>Weekly</button>
      <button className={period === 'alltime' ? 'active' : ''}>All Time</button>
    </div>
    <div className="leaderboard-list">
      {rankings.map((entry, index) => (
        <div className="leaderboard-row" key={entry.wallet}>
          <span className="rank">{index + 1}</span>
          <span className="wallet">{shortenAddress(entry.wallet)}</span>
          <span className={`pnl ${entry.pnl >= 0 ? 'positive' : 'negative'}`}>
            {entry.pnl >= 0 ? '+' : ''}{entry.pnl.toFixed(2)} USDC
          </span>
        </div>
      ))}
    </div>
  </div>
</Modal>
```

**Modal Styling:**
```css
.modal-overlay {
  position: fixed;
  inset: 0;
  background: rgba(0, 0, 0, 0.8);
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 100;
}

.modal-content {
  background: #1A1A1A;
  border: 1px solid #2A2A2A;
  border-radius: 16px;
  padding: 24px;
  max-height: 80vh;
  overflow-y: auto;
}

.leaderboard-row {
  display: flex;
  align-items: center;
  padding: 12px 0;
  border-bottom: 1px solid #2A2A2A;
}

.leaderboard-row .rank {
  width: 40px;
  font-weight: 700;
  color: #6B7280;
}

.leaderboard-row .wallet {
  flex: 1;
  font-family: monospace;
  color: #FFFFFF;
}

.leaderboard-row .pnl.positive {
  color: #1BE6B3;
}

.leaderboard-row .pnl.negative {
  color: #ED6265;
}
```

---

### 4.6 Wallet Modal

**Trigger:** Click wallet icon (top right)  
**Position:** Centered overlay  
**Size:** 400px width

**Disconnected State:**
```jsx
<Modal isOpen={showWallet} onClose={() => setShowWallet(false)}>
  <div className="wallet-modal">
    <h2>Connect Wallet</h2>
    <div className="wallet-options">
      <button onClick={() => connect('phantom')} className="wallet-option">
        <PhantomLogo />
        <span>Phantom</span>
      </button>
      <button onClick={() => connect('solflare')} className="wallet-option">
        <SolflareLogo />
        <span>Solflare</span>
      </button>
      <button onClick={() => connect('backpack')} className="wallet-option">
        <BackpackLogo />
        <span>Backpack</span>
      </button>
    </div>
  </div>
</Modal>
```

**Connected State:**
```jsx
<Modal isOpen={showWallet} onClose={() => setShowWallet(false)}>
  <div className="wallet-modal">
    <h2>Wallet</h2>
    <div className="wallet-info">
      <div className="wallet-address">
        {shortenAddress(wallet.publicKey)}
        <CopyButton onClick={() => copyAddress()} />
      </div>
      <div className="wallet-balance">
        <span>{balance.toFixed(4)} SOL</span>
        <span className="usd-value">≈ ${(balance * solPrice).toFixed(2)}</span>
      </div>
    </div>
    <button onClick={disconnect} className="disconnect-btn">
      Disconnect
    </button>
  </div>
</Modal>
```

---

## 5. State Management

### 5.1 Global Store (Zustand)

```typescript
interface FlatLineStore {
  // Wallet State
  wallet: WalletState | null;
  walletConnected: boolean;
  balance: number;
  
  // Price State
  currentPrice: number;
  priceHistory: PricePoint[];
  
  // Selection State
  leverage: 250 | 500 | 1000 | null;
  amount: 1 | 5 | 10 | null;
  
  // Position State (mock for Phase 1)
  position: Position | null;
  positionState: 'neutral' | 'profit' | 'loss';
  
  // UI State
  showLeaderboard: boolean;
  showWallet: boolean;
  
  // Actions
  setLeverage: (leverage: 250 | 500 | 1000) => void;
  setAmount: (amount: 1 | 5 | 10) => void;
  connectWallet: (provider: string) => Promise<void>;
  disconnectWallet: () => void;
  openPosition: (side: 'long' | 'short') => void;
  closePosition: () => void;
  updatePrice: (price: number) => void;
}
```

### 5.2 Position State Machine

```typescript
type PositionEvent = 
  | { type: 'OPEN'; side: 'long' | 'short'; entry: number }
  | { type: 'PRICE_UPDATE'; price: number }
  | { type: 'CLOSE' }
  | { type: 'LIQUIDATE' };

function positionReducer(state: Position | null, event: PositionEvent) {
  switch (event.type) {
    case 'OPEN':
      return {
        side: event.side,
        entryPrice: event.entry,
        size: store.amount,
        leverage: store.leverage,
        openTime: Date.now(),
      };
    
    case 'PRICE_UPDATE':
      if (!state) return null;
      const pnl = calculatePnL(state, event.price);
      if (pnl <= -100) {
        // Liquidated
        return null;
      }
      return state;
    
    case 'CLOSE':
    case 'LIQUIDATE':
      return null;
    
    default:
      return state;
  }
}
```

---

## 6. WebSocket Integration

### 6.1 Pyth Hermes Connection

```typescript
const PYTH_HERMES_URL = 'wss://hermes.pyth.network/ws';
const SOL_USD_FEED_ID = '0xef0d8b6fda2ceba41da15d4095d1da392a0d2f8ed0c6c7bc0f4cfac8c280b56d';

class PythPriceStream {
  private ws: WebSocket | null = null;
  private reconnectAttempts = 0;
  private maxReconnectAttempts = 5;
  
  connect() {
    this.ws = new WebSocket(PYTH_HERMES_URL);
    
    this.ws.onopen = () => {
      this.reconnectAttempts = 0;
      this.subscribe();
    };
    
    this.ws.onmessage = (event) => {
      const data = JSON.parse(event.data);
      if (data.type === 'price_update') {
        this.handlePriceUpdate(data);
      }
    };
    
    this.ws.onclose = () => {
      this.attemptReconnect();
    };
  }
  
  private subscribe() {
    this.ws?.send(JSON.stringify({
      type: 'subscribe',
      ids: [SOL_USD_FEED_ID],
    }));
  }
  
  private handlePriceUpdate(data: PythPriceData) {
    const price = parseFloat(data.price.price) * Math.pow(10, data.price.expo);
    store.updatePrice(price);
  }
  
  private attemptReconnect() {
    if (this.reconnectAttempts < this.maxReconnectAttempts) {
      this.reconnectAttempts++;
      setTimeout(() => this.connect(), 1000 * this.reconnectAttempts);
    }
  }
}
```

---

## 7. File Structure

```
flatline-frontend/
├── app/
│   ├── layout.tsx
│   ├── page.tsx
│   └── globals.css
├── components/
│   ├── Header/
│   │   ├── Header.tsx
│   │   ├── Logo.tsx
│   │   └── HeaderActions.tsx
│   ├── PriceDisplay/
│   │   ├── PriceDisplay.tsx
│   │   └── LiveIndicator.tsx
│   ├── Chart/
│   │   ├── ChartCanvas.tsx
│   │   ├── useChartAnimation.ts
│   │   └── chartUtils.ts
│   ├── Controls/
│   │   ├── ControlPanel.tsx
│   │   ├── LeverageSelector.tsx
│   │   ├── AmountSelector.tsx
│   │   └── SubmitButton.tsx
│   ├── Modals/
│   │   ├── Modal.tsx
│   │   ├── LeaderboardModal.tsx
│   │   └── WalletModal.tsx
│   └── ui/
│       ├── Button.tsx
│       └── Icons.tsx
├── hooks/
│   ├── usePythPrice.ts
│   ├── useWallet.ts
│   └── usePosition.ts
├── lib/
│   ├── store.ts
│   ├── pyth.ts
│   └── utils.ts
├── styles/
│   └── tokens.css
├── public/
│   └── logo.svg
├── package.json
├── tailwind.config.js
└── tsconfig.json
```

---

## 8. Technical Stack

| Category | Technology | Version |
|----------|------------|---------|
| Framework | Next.js | 14.x |
| Language | TypeScript | 5.x |
| Styling | Tailwind CSS | 3.x |
| State | Zustand | 4.x |
| Wallet | @solana/wallet-adapter | 0.19.x |
| Charts | Canvas API (custom) | - |
| WebSocket | Native WebSocket | - |
| Animation | requestAnimationFrame | - |

---

## 9. Phase 1 Deliverables Checklist

- [ ] Project scaffolding (Next.js + TypeScript + Tailwind)
- [ ] Design token system implementation
- [ ] Header component with logo placeholder
- [ ] Leaderboard icon + modal (mock data)
- [ ] Wallet icon + modal (Phantom/Solflare integration)
- [ ] Price display with real Pyth WebSocket
- [ ] Chart canvas with baseline rendering
- [ ] Chart active line with gradient fill
- [ ] Dither pattern overlay
- [ ] Leverage selector (250x/500x/1000x)
- [ ] Amount selector (1/5/10 USDC)
- [ ] Submit button with conditional states
- [ ] Mock position opening/closing
- [ ] Mock liquidation triggered by price
- [ ] Mobile responsive layout
- [ ] 60fps animation performance

---

# PHASE 2: DEVNET DEVELOPMENT

## 1. Overview

Phase 2 delivers the complete on-chain program to Solana devnet, liquidation keeper infrastructure, and backend services. The validated frontend integrates with real transactions.

**Duration:** 8-10 weeks  
**Objective:** Fully functional trading on devnet with real SOL

---

## 2. Solana Program Architecture

### 2.1 Program Overview

**Framework:** Anchor 0.30.x  
**Cluster:** Devnet (migrates to Mainnet in Phase 3)  
**Program ID:** Generated on deployment

### 2.2 Account Structures

#### Config Account (Singleton)

```rust
#[account]
pub struct Config {
    pub authority: Pubkey,           // Admin authority
    pub treasury: Pubkey,            // Platform revenue destination
    pub pyth_feed: Pubkey,           // SOL/USD Pyth feed address
    pub min_position_usd: u32,       // Minimum position (100 = $1)
    pub max_position_usd: u32,       // Maximum position (1000 = $10)
    pub leverage_tiers: [u16; 4],    // [250, 500, 1000, 0] (0 = unused)
    pub lp_share_bps: u16,           // LP share of liquidations (7000 = 70%)
    pub treasury_share_bps: u16,     // Treasury share (2500 = 25%)
    pub insurance_share_bps: u16,    // Insurance share (500 = 5%)
    pub max_price_staleness_sec: u32,// Max oracle staleness (2 seconds)
    pub paused: bool,                // Emergency pause
    pub bump: u8,
}
```

#### LP Pool Account

```rust
#[account]
pub struct LpPool {
    pub total_liquidity: u64,        // Total SOL in pool (lamports)
    pub total_shares: u64,           // Total LP shares issued
    pub open_interest_long: u64,     // Aggregate long exposure (lamports)
    pub open_interest_short: u64,    // Aggregate short exposure (lamports)
    pub cumulative_fees: u64,        // Total fees collected
    pub insurance_fund: u64,         // Insurance reserve
    pub last_update_slot: u64,       // Last state update
    pub bump: u8,
}
```

#### Position Account (PDA per user per nonce)

```rust
#[account]
pub struct Position {
    pub owner: Pubkey,               // User wallet
    pub nonce: u8,                   // Position nonce (allows multiple)
    pub side: PositionSide,          // Long or Short
    pub size_lamports: u64,          // Collateral amount
    pub size_usd: u32,               // Position size in cents
    pub leverage: u16,               // Leverage multiplier
    pub entry_price: u64,            // Entry price (8 decimals)
    pub liquidation_price: u64,      // Pre-calculated liq price
    pub open_slot: u64,              // Slot when opened
    pub bump: u8,
}

#[derive(AnchorSerialize, AnchorDeserialize, Clone, Copy, PartialEq)]
pub enum PositionSide {
    Long,
    Short,
}
```

#### LP Share Account (PDA per depositor)

```rust
#[account]
pub struct LpShare {
    pub owner: Pubkey,
    pub shares: u64,                 // LP share balance
    pub deposited_at: i64,           // Timestamp of last deposit
    pub bump: u8,
}
```

### 2.3 PDA Seeds

| Account | Seeds | Description |
|---------|-------|-------------|
| Config | `["config"]` | Singleton config |
| LpPool | `["lp_pool"]` | Singleton pool |
| Position | `["position", user, nonce]` | Per-user positions |
| LpShare | `["lp_share", user]` | Per-user LP shares |

---

## 3. Program Instructions

### 3.1 Admin Instructions

#### initialize
```rust
pub fn initialize(
    ctx: Context<Initialize>,
    params: InitializeParams,
) -> Result<()>
```
- Creates Config and LpPool accounts
- Sets initial parameters
- Only callable once

#### update_config
```rust
pub fn update_config(
    ctx: Context<UpdateConfig>,
    params: UpdateConfigParams,
) -> Result<()>
```
- Requires authority signature
- Updates configurable parameters
- Cannot change authority without timelock

#### pause / unpause
```rust
pub fn pause(ctx: Context<Pause>) -> Result<()>
pub fn unpause(ctx: Context<Unpause>) -> Result<()>
```
- Emergency circuit breaker
- Blocks all position operations when paused

### 3.2 LP Instructions

#### deposit_liquidity
```rust
pub fn deposit_liquidity(
    ctx: Context<DepositLiquidity>,
    amount: u64,
) -> Result<()>
```

**Logic:**
1. Transfer SOL from user to pool vault
2. Calculate shares: `shares = amount * total_shares / total_liquidity`
3. If first deposit: `shares = amount`
4. Mint shares to user's LpShare account
5. Update pool state

#### withdraw_liquidity
```rust
pub fn withdraw_liquidity(
    ctx: Context<WithdrawLiquidity>,
    shares: u64,
) -> Result<()>
```

**Logic:**
1. Validate user has sufficient shares
2. Calculate SOL: `amount = shares * total_liquidity / total_shares`
3. Check pool has sufficient available liquidity
4. Burn shares from user's LpShare account
5. Transfer SOL to user
6. Update pool state

### 3.3 Trading Instructions

#### open_position
```rust
pub fn open_position(
    ctx: Context<OpenPosition>,
    side: PositionSide,
    size_usd: u32,
    leverage: u16,
) -> Result<()>
```

**Validation:**
1. Program not paused
2. `size_usd` within [min, max] bounds
3. `leverage` is valid tier (250, 500, 1000)
4. User has sufficient SOL balance

**Logic:**
1. Fetch current price from Pyth
2. Validate price staleness
3. Calculate collateral required: `collateral = size_usd / price`
4. Calculate liquidation price based on leverage
5. Transfer collateral from user to pool vault
6. Create Position PDA
7. Update pool open interest
8. Emit PositionOpened event

**Liquidation Price Calculation:**
```rust
fn calculate_liquidation_price(
    entry_price: u64,
    leverage: u16,
    side: PositionSide,
) -> u64 {
    // At 1000x, 0.1% adverse move = 100% loss
    // liquidation_delta = entry_price / leverage
    let delta = entry_price / leverage as u64;
    
    match side {
        PositionSide::Long => entry_price - delta,  // Liq if price drops
        PositionSide::Short => entry_price + delta, // Liq if price rises
    }
}
```

#### close_position
```rust
pub fn close_position(
    ctx: Context<ClosePosition>,
    nonce: u8,
) -> Result<()>
```

**Logic:**
1. Fetch current price from Pyth
2. Calculate PnL
3. If profit: pay user from pool
4. If loss: user forfeits collateral proportionally
5. Close Position account (return rent to user)
6. Update pool open interest
7. Emit PositionClosed event

**PnL Calculation:**
```rust
fn calculate_pnl(
    position: &Position,
    current_price: u64,
) -> i64 {
    let price_delta = match position.side {
        PositionSide::Long => current_price as i64 - position.entry_price as i64,
        PositionSide::Short => position.entry_price as i64 - current_price as i64,
    };
    
    // PnL = (price_delta / entry_price) * size * leverage
    let pnl_bps = (price_delta * 10000) / position.entry_price as i64;
    let pnl = (pnl_bps * position.size_lamports as i64 * position.leverage as i64) / 10000;
    
    pnl
}
```

#### liquidate_position
```rust
pub fn liquidate_position(
    ctx: Context<LiquidatePosition>,
    user: Pubkey,
    nonce: u8,
) -> Result<()>
```

**Validation:**
1. Current price has crossed liquidation threshold
2. Price is not stale

**Logic:**
1. Verify liquidation condition
2. Close position at zero value to user
3. Distribute collateral:
   - 70% to LP pool (increases share value)
   - 25% to treasury
   - 5% to insurance fund
4. Close Position account
5. Update pool state
6. Emit PositionLiquidated event

---

## 4. Pyth Oracle Integration

### 4.1 On-Chain Price Consumption

```rust
use pyth_solana_receiver_sdk::price_update::PriceUpdateV2;

fn get_validated_price(
    price_update: &AccountInfo,
    config: &Config,
    clock: &Clock,
) -> Result<u64> {
    let price_data = PriceUpdateV2::try_deserialize(
        &mut &price_update.data.borrow()[..]
    )?;
    
    // Validate feed ID matches config
    require!(
        price_data.price_message.feed_id == config.pyth_feed_id,
        ErrorCode::InvalidPriceFeed
    );
    
    // Validate staleness
    let price_timestamp = price_data.price_message.publish_time;
    let current_timestamp = clock.unix_timestamp;
    require!(
        current_timestamp - price_timestamp <= config.max_price_staleness_sec as i64,
        ErrorCode::StalePriceFeed
    );
    
    // Get price with confidence check
    let price = price_data.price_message.price;
    let conf = price_data.price_message.conf;
    let expo = price_data.price_message.exponent;
    
    // Normalize to 8 decimal places
    let normalized_price = normalize_price(price, expo)?;
    
    Ok(normalized_price)
}
```

### 4.2 Confidence Interval Handling

For liquidations at extreme leverage, use the conservative edge:

```rust
fn get_liquidation_price(
    price_data: &PriceUpdateV2,
    position_side: PositionSide,
) -> u64 {
    let price = price_data.price_message.price;
    let conf = price_data.price_message.conf;
    
    // Use worst-case price for liquidation checks
    match position_side {
        // For longs, use lower bound (price - confidence)
        PositionSide::Long => price.saturating_sub(conf as i64) as u64,
        // For shorts, use upper bound (price + confidence)
        PositionSide::Short => (price + conf as i64) as u64,
    }
}
```

---

## 5. Liquidation Keeper

### 5.1 Architecture

```
┌─────────────────────────────────────────────────────────────┐
│                    Liquidation Keeper                        │
├─────────────────────────────────────────────────────────────┤
│  ┌──────────────┐  ┌──────────────┐  ┌──────────────┐      │
│  │ Price Stream │  │ Position     │  │ TX Executor  │      │
│  │ (Pyth WS)    │──│ Monitor      │──│              │      │
│  └──────────────┘  └──────────────┘  └──────────────┘      │
│         │                  │                  │              │
│         ▼                  ▼                  ▼              │
│  ┌──────────────┐  ┌──────────────┐  ┌──────────────┐      │
│  │ Price Cache  │  │ Position     │  │ RPC Pool     │      │
│  │              │  │ B-Tree Index │  │ (Helius/QN)  │      │
│  └──────────────┘  └──────────────┘  └──────────────┘      │
└─────────────────────────────────────────────────────────────┘
```

### 5.2 Core Components

#### Price Stream
```rust
struct PriceStream {
    ws_url: String,
    feed_ids: Vec<String>,
    price_tx: mpsc::Sender<PriceUpdate>,
}

impl PriceStream {
    async fn run(&self) {
        loop {
            match self.connect_and_stream().await {
                Ok(_) => {},
                Err(e) => {
                    error!("Price stream error: {}", e);
                    tokio::time::sleep(Duration::from_secs(1)).await;
                }
            }
        }
    }
}
```

#### Position Monitor
```rust
struct PositionMonitor {
    // B-Tree indexed by liquidation price for O(log n) lookups
    long_positions: BTreeMap<u64, Vec<PositionKey>>,  // Keyed by liq price (ascending)
    short_positions: BTreeMap<u64, Vec<PositionKey>>, // Keyed by liq price (descending)
    
    price_rx: mpsc::Receiver<PriceUpdate>,
    liquidation_tx: mpsc::Sender<LiquidationBatch>,
}

impl PositionMonitor {
    async fn run(&mut self) {
        while let Some(price) = self.price_rx.recv().await {
            let liquidations = self.check_liquidations(price);
            if !liquidations.is_empty() {
                self.liquidation_tx.send(liquidations).await.unwrap();
            }
        }
    }
    
    fn check_liquidations(&self, price: u64) -> Vec<PositionKey> {
        let mut to_liquidate = Vec::new();
        
        // Check longs (liquidate if price <= liq_price)
        for (&liq_price, positions) in self.long_positions.range(..=price) {
            to_liquidate.extend(positions.clone());
        }
        
        // Check shorts (liquidate if price >= liq_price)
        for (&liq_price, positions) in self.short_positions.range(price..) {
            to_liquidate.extend(positions.clone());
        }
        
        to_liquidate
    }
}
```

#### Transaction Executor
```rust
struct TxExecutor {
    rpc_pool: Vec<RpcClient>,
    current_rpc: AtomicUsize,
    liquidation_rx: mpsc::Receiver<LiquidationBatch>,
    keypair: Keypair,
}

impl TxExecutor {
    async fn run(&mut self) {
        while let Some(batch) = self.liquidation_rx.recv().await {
            self.execute_batch(batch).await;
        }
    }
    
    async fn execute_batch(&self, positions: Vec<PositionKey>) {
        // Batch up to 5 liquidations per transaction
        for chunk in positions.chunks(5) {
            let tx = self.build_liquidation_tx(chunk).await;
            
            match self.send_with_retry(tx).await {
                Ok(sig) => info!("Liquidated {} positions: {}", chunk.len(), sig),
                Err(e) => error!("Liquidation failed: {}", e),
            }
        }
    }
    
    fn get_next_rpc(&self) -> &RpcClient {
        let idx = self.current_rpc.fetch_add(1, Ordering::Relaxed) % self.rpc_pool.len();
        &self.rpc_pool[idx]
    }
}
```

### 5.3 Position Sync

```rust
async fn sync_positions(
    rpc: &RpcClient,
    program_id: &Pubkey,
    monitor: &mut PositionMonitor,
) -> Result<()> {
    // Get all Position accounts
    let accounts = rpc.get_program_accounts_with_config(
        program_id,
        RpcProgramAccountsConfig {
            filters: Some(vec![
                RpcFilterType::DataSize(Position::SIZE as u64),
            ]),
            ..Default::default()
        },
    ).await?;
    
    for (pubkey, account) in accounts {
        let position: Position = Position::try_deserialize(&mut &account.data[..])?;
        monitor.add_position(pubkey, position);
    }
    
    Ok(())
}
```

---

## 6. Backend Services

### 6.1 WebSocket Event Server

```typescript
// Event types broadcast to clients
interface ServerEvent {
  type: 'price' | 'position_opened' | 'position_closed' | 'liquidation';
  data: PriceEvent | PositionEvent | LiquidationEvent;
  timestamp: number;
}

interface PositionEvent {
  user: string;
  side: 'long' | 'short';
  size: number;
  leverage: number;
  entryPrice: number;
  pnl?: number;
}

interface LiquidationEvent {
  user: string;
  side: 'long' | 'short';
  size: number;
  leverage: number;
  entryPrice: number;
  liquidationPrice: number;
}
```

### 6.2 Geyser Integration

```rust
// Subscribe to program account changes via Geyser
async fn subscribe_to_positions(
    geyser_client: &mut GeyserClient,
    program_id: Pubkey,
    event_tx: mpsc::Sender<AccountUpdate>,
) {
    let subscription = geyser_client
        .subscribe_accounts(SubscribeRequest {
            program_ids: vec![program_id.to_string()],
            ..Default::default()
        })
        .await?;
    
    while let Some(update) = subscription.next().await {
        if let Some(account) = update.account {
            event_tx.send(AccountUpdate {
                pubkey: Pubkey::try_from(account.pubkey).unwrap(),
                data: account.data,
                slot: update.slot,
            }).await?;
        }
    }
}
```

### 6.3 Leaderboard Service

```typescript
interface LeaderboardEntry {
  wallet: string;
  totalPnl: number;
  winCount: number;
  lossCount: number;
  liquidationCount: number;
  avgLeverage: number;
  bestTrade: number;
  worstTrade: number;
}

// Calculate rankings
async function calculateLeaderboard(
  period: 'daily' | 'weekly' | 'alltime'
): Promise<LeaderboardEntry[]> {
  const cutoff = getCutoffTime(period);
  
  const results = await db.query(`
    SELECT 
      owner as wallet,
      SUM(pnl) as total_pnl,
      COUNT(*) FILTER (WHERE pnl > 0) as win_count,
      COUNT(*) FILTER (WHERE pnl < 0) as loss_count,
      COUNT(*) FILTER (WHERE liquidated = true) as liquidation_count,
      AVG(leverage) as avg_leverage,
      MAX(pnl) as best_trade,
      MIN(pnl) as worst_trade
    FROM positions
    WHERE closed_at >= $1
    GROUP BY owner
    ORDER BY total_pnl DESC
    LIMIT 100
  `, [cutoff]);
  
  return results.rows;
}
```

---

## 7. Testing Strategy

### 7.1 Unit Tests

```rust
#[cfg(test)]
mod tests {
    use super::*;
    
    #[test]
    fn test_liquidation_price_long() {
        let entry = 100_000_000; // $100.00
        let leverage = 1000;
        
        let liq = calculate_liquidation_price(entry, leverage, PositionSide::Long);
        
        // At 1000x, 0.1% move = liquidation
        // $100 - ($100 / 1000) = $99.90
        assert_eq!(liq, 99_900_000);
    }
    
    #[test]
    fn test_pnl_calculation_profit() {
        let position = Position {
            side: PositionSide::Long,
            entry_price: 100_000_000,
            size_lamports: 10_000_000, // 0.01 SOL
            leverage: 1000,
            ..Default::default()
        };
        
        let current_price = 100_050_000; // $100.05 (+0.05%)
        let pnl = calculate_pnl(&position, current_price);
        
        // 0.05% * 1000x = 50% profit
        // 0.01 SOL * 50% = 0.005 SOL profit
        assert_eq!(pnl, 5_000_000);
    }
}
```

### 7.2 Integration Tests

```rust
#[tokio::test]
async fn test_full_position_lifecycle() {
    let mut context = setup_test_context().await;
    
    // Initialize program
    initialize(&mut context).await.unwrap();
    
    // Deposit liquidity
    deposit_liquidity(&mut context, 100 * LAMPORTS_PER_SOL).await.unwrap();
    
    // Open long position
    let position = open_position(
        &mut context,
        PositionSide::Long,
        500, // $5
        1000, // 1000x
    ).await.unwrap();
    
    // Simulate price increase
    set_mock_price(&mut context, 101_000_000).await; // $101
    
    // Close position with profit
    let result = close_position(&mut context, position).await.unwrap();
    assert!(result.pnl > 0);
}
```

### 7.3 Simulation Tests

```rust
async fn run_stress_test(
    num_positions: usize,
    price_volatility: f64,
    duration_secs: u64,
) {
    let mut sim = Simulator::new();
    
    // Open random positions
    for _ in 0..num_positions {
        let side = if rand::random() { Long } else { Short };
        let leverage = [250, 500, 1000][rand::random::<usize>() % 3];
        sim.open_position(side, 500, leverage).await;
    }
    
    // Run price simulation
    for _ in 0..(duration_secs * 10) {
        sim.tick_price(price_volatility).await;
        sim.process_liquidations().await;
        tokio::time::sleep(Duration::from_millis(100)).await;
    }
    
    // Verify invariants
    assert!(sim.pool_solvent());
    assert!(sim.open_interest_balanced());
}
```

---

## 8. Phase 2 Deliverables Checklist

### On-Chain Program
- [ ] Account structures (Config, LpPool, Position, LpShare)
- [ ] initialize instruction
- [ ] deposit_liquidity / withdraw_liquidity
- [ ] open_position with Pyth price validation
- [ ] close_position with PnL calculation
- [ ] liquidate_position
- [ ] pause / unpause emergency controls
- [ ] Comprehensive error handling
- [ ] Event emissions for all state changes

### Liquidation Keeper
- [ ] Pyth WebSocket price stream
- [ ] Position B-tree index
- [ ] Liquidation detection
- [ ] Batch transaction execution
- [ ] RPC failover
- [ ] Prometheus metrics
- [ ] Docker deployment

### Backend Services
- [ ] WebSocket event server
- [ ] Geyser integration for account updates
- [ ] Leaderboard calculation service
- [ ] Position indexer
- [ ] REST API for historical data

### Frontend Integration
- [ ] Replace mock data with real transactions
- [ ] Transaction signing flow
- [ ] Position state from on-chain
- [ ] Real liquidation events
- [ ] Error handling for failed transactions

### Testing
- [ ] Unit tests (>90% coverage on math)
- [ ] Integration tests (full lifecycle)
- [ ] Simulation tests (stress testing)
- [ ] Frontend E2E tests

### Documentation
- [ ] Program documentation (instructions, accounts)
- [ ] API reference
- [ ] Deployment guide
- [ ] Keeper operations manual

---

## 9. Devnet Deployment

### 9.1 Deployment Steps

```bash
# 1. Build program
anchor build

# 2. Deploy to devnet
anchor deploy --provider.cluster devnet

# 3. Initialize program
anchor run initialize --provider.cluster devnet

# 4. Set Pyth feed address
anchor run set-pyth-feed --provider.cluster devnet -- \
  --feed 0xef0d8b6fda2ceba41da15d4095d1da392a0d2f8ed0c6c7bc0f4cfac8c280b56d

# 5. Deposit initial liquidity
anchor run seed-liquidity --provider.cluster devnet -- \
  --amount 100

# 6. Start keeper
./target/release/flatline-keeper \
  --rpc https://devnet.helius.xyz/YOUR_KEY \
  --program PROGRAM_ID \
  --keypair ./keeper-keypair.json
```

### 9.2 Environment Configuration

```env
# Frontend (.env.local)
NEXT_PUBLIC_CLUSTER=devnet
NEXT_PUBLIC_PROGRAM_ID=FLatXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXX
NEXT_PUBLIC_PYTH_FEED=0xef0d8b6fda2ceba41da15d4095d1da392a0d2f8ed0c6c7bc0f4cfac8c280b56d
NEXT_PUBLIC_WS_URL=wss://api.flatline.xyz/ws

# Keeper (.env)
RPC_URL=https://devnet.helius.xyz/YOUR_KEY
PROGRAM_ID=FLatXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXX
PYTH_WS_URL=wss://hermes.pyth.network/ws
KEEPER_KEYPAIR_PATH=./keeper-keypair.json
```

---

*Flat Line Technical Documentation v1.0*
