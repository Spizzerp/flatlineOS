export type LeverageTier = 100 | 500 | 1000

export type AmountTier = 1 | 5 | 10 | 15 | 20 | 25 | 50

export type PositionSide = 'long' | 'short'

export type AssetType = string

export type AssetCategory = 'Crypto' | 'Equity' | 'Commodity' | 'Forex' | 'Index'

export type PositionState = 'neutral' | 'profit' | 'loss'

export interface DegenSlot {
  asset: string
  side: PositionSide
}

export type DegenTxOverallStatus = 'idle' | 'opening' | 'closing' | 'done' | 'partial_failure'

export interface DegenSlotTxState {
  status: 'pending' | 'confirmed' | 'failed'
  signature: string | null
  error: string | null
}

export interface DegenTxState {
  slotStates: [DegenSlotTxState, DegenSlotTxState, DegenSlotTxState]
  overallStatus: DegenTxOverallStatus
}

export interface Position {
  asset: AssetType
  side: PositionSide
  entryPrice: number
  size: AmountTier
  leverage: LeverageTier
  liquidationPrice: number
  openTime: number
  // On-chain fields (Phase 2)
  nonce?: number
  collateral?: number // in lamports
  isOnChain?: boolean
}

export interface PricePoint {
  timestamp: number
  price: number
}

export interface LeaderboardEntry {
  wallet: string
  pnl: number
  winCount: number
  lossCount: number
  rank: number
  tradeCount?: number
}

export interface WalletState {
  publicKey: string
  connected: boolean
}

export interface PythPriceData {
  id: string
  price: {
    price: string
    conf: string
    expo: number
    publish_time: number
  }
}

// Transaction State Types (Phase 2)
export type TransactionStatus =
  | 'idle'
  | 'building'
  | 'awaiting_signature'
  | 'sending'
  | 'confirming'
  | 'confirmed'
  | 'failed'

export interface TransactionState {
  status: TransactionStatus
  signature: string | null
  error: string | null
  pendingAction: PendingAction | null
}

export interface PendingAction {
  type: 'open_position' | 'close_position'
  side?: PositionSide
  size?: AmountTier
  leverage?: LeverageTier
  nonce?: number
  assetId?: number
  assetSymbol?: string
}

export interface PnLResult {
  type: 'closed' | 'liquidation'
  pnl: number
  pnlPercent: number
  side: PositionSide
  leverage: LeverageTier
  size: AmountTier
  entryPrice: number
  signature?: string // Transaction signature for on-chain
}

// On-chain Position from Anchor
export interface OnChainPosition {
  owner: string
  nonce: number
  assetId: number
  side: PositionSide
  sizeUsd: number
  leverage: number
  entryPrice: number
  priceExpo: number
  liquidationPrice: number
  collateral: number
  maxPotentialPayout: number
  openTimestamp: number
  isActive: boolean
}

// LP Pool State
export interface LpPoolState {
  totalLiquidity: number
  totalShares: number
  unrealizedPnl: number
  pendingFees: number
  openPositions: number
}

// LP Share State
export interface LpShareState {
  owner: string
  shares: number
  lastDeposit: number
}

// Revenue Protection Types
export interface PoolStatsData {
  totalLiquidity: string
  reservedLiquidity: string
  utilizationBps: number
  estimatedFeeBps: number
  openPositions: number
  globalSpreadBps?: number
}

export interface FundingRateData {
  assetId: number
  currentRateBps: number
  longExposure: string
  shortExposure: string
  openPositions: number
}

// Trade History Types
export interface TradeHistoryEntry {
  id: string
  signature: string
  closeSignature: string | null
  nonce: number
  side: 'long' | 'short'
  sizeUsd: string
  leverage: number
  collateral: string
  entryPrice: string
  exitPrice: string | null
  liquidationPrice: string
  priceExpo: number
  pnl: string | null
  pnlPercent: number | null
  status: 'open' | 'closed' | 'liquidated'
  openedAt: string
  closedAt: string | null
}

export interface TradeHistoryResponse {
  positions: TradeHistoryEntry[]
  total: number
  limit: number
  offset: number
}

export interface DisplayTrade {
  id: string
  signature: string
  closeSignature: string | null
  side: 'long' | 'short'
  leverage: number
  displaySizeUsd: number
  displayEntryPrice: number
  displayExitPrice: number | null
  displayPnlUsd: number | null
  displayPnlPercent: number | null
  status: 'open' | 'closed' | 'liquidated'
  openedAt: string
  closedAt: string | null
}

// WebSocket Client Commands (outgoing)
export type ClientCommand =
  | { type: 'subscribe'; channel: string }
  | { type: 'subscribe_user'; user: string }
  | { type: 'unsubscribe'; channel?: string; user?: string }
  | { type: 'ping' }

// WebSocket Server Messages (incoming)
export type ServerMessage =
  | { type: 'liquidation'; data: LiquidationEvent }
  | { type: 'position_opened'; data: PositionOpenedWsEvent }
  | { type: 'position_closed'; data: PositionClosedWsEvent }
  | { type: 'pong'; timestamp: number }
  | { type: 'error'; message: string }
  | { type: 'subscribed'; channel?: string; user?: string }

export interface PositionOpenedWsEvent {
  user: string
  nonce: number
  side: 'long' | 'short'
  sizeUsd: string
  leverage: number
  entryPrice: string
  liquidationPrice: string
  collateral: string
  timestamp: number
  signature: string
}

export interface PositionClosedWsEvent {
  user: string
  nonce: number
  side: 'long' | 'short'
  sizeUsd: string
  leverage: number
  entryPrice: string
  exitPrice: string
  pnl: string
  pnlPercent: number
  timestamp: number
  signature: string
}

export interface LiquidationEvent {
  user: string
  nonce: number
  liquidator: string
  side: PositionSide
  sizeUsd: string
  leverage: number
  entryPrice: string
  liquidationPrice: string
  collateralSeized: string
  liquidatorReward: string
  timestamp: number
  signature: string
}

export interface SocialFeedEvent {
  id: string
  type: 'position_opened' | 'position_closed' | 'liquidation'
  wallet: string
  nonce?: number
  side: 'long' | 'short'
  leverage: number
  sizeUsd: string
  entryPrice?: string
  pnl: string | null
  pnlPercent: number | null
  status: string
  timestamp: string
  signature: string
}

// ── Grid Mode v3 Types ───────────────────────────────────────────────────────

export interface GridBetState {
  finalizationTs: number
  targetRow: number
  assetId: number
  centerPrice: number
  priceExpo: number
  wager: string          // lamports
  rowMultiplierBps: number
  columnMultiplierBps: number
  combinedMultiplierBps: number
  maxPayout: string      // lamports
  status: 'active' | 'won' | 'expired' | 'cancelled'
  placedAt: number
}

export interface GridColumn {
  finalizationTs: number
  centerPrice: number
  columnIndex: number
  qualifiedRows?: number[]
}

export interface GridSessionState {
  isActive: boolean
  balanceLamports: string
  totalDeposited: string
  totalWagered: string
  betsPlaced: number
  expiresAt: number
}

