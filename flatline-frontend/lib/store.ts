import { create } from 'zustand'
import type { Asset } from '@/lib/assets'
import { DEFAULT_SPREAD_BPS } from '@/lib/constants'
import { calculatePositionPnL } from '@/lib/utils'
import type {
  LeverageTier,
  AmountTier,
  Position,
  PricePoint,
  PositionState,
  TransactionState,
  TransactionStatus,
  PendingAction,
  PnLResult,
  OnChainPosition,
  PoolStatsData,
  FundingRateData,
  PositionSide,
  DegenSlot,
  SocialFeedEvent,
  GridBetState,
  GridColumn,
  GridSessionState,
} from '@/types'

interface FlatLineStore {
  // Price State
  currentPrice: number
  previousPrice: number
  priceHistory: PricePoint[]
  isPriceConnected: boolean

  // Dynamic asset registry
  assets: Asset[]

  // Multi-asset support
  selectedAsset: string
  assetPrices: Record<string, number | null>

  // Selection State
  leverage: LeverageTier | null
  amount: AmountTier | null

  // Position State
  position: Position | null
  positionState: PositionState
  currentPnL: number
  currentPnLPercent: number

  // PnL Result (for popup)
  pnlResult: PnLResult | null

  // Transaction State (Phase 2)
  transactionState: TransactionState
  showConfirmModal: boolean

  // Wallet State
  isWalletConnected: boolean
  walletAddress: string | null
  solBalance: number | null  // Real SOL balance from wallet
  mockBalance: number        // Mock USD balance for position P&L (Phase 1)

  // Revenue protection
  poolStats: PoolStatsData | null
  fundingRates: Record<number, FundingRateData>

  // Leaderboard refresh trigger
  lastTradeRecordedAt: number

  // Tournament state
  showTournamentResults: boolean
  tournamentResults: { type: string; winners: Array<{ wallet: string; pnl: string; rank: number }> } | null

  // UI State
  showInsuranceFund: boolean
  showLeaderboard: boolean
  socialFeedEvents: SocialFeedEvent[]
  showWallet: boolean
  showTradeHistory: boolean
  showAssetInfo: boolean
  assetInfoSymbol: string | null
  degenMode: boolean

  // Degen mode state
  degenSlots: [DegenSlot, DegenSlot, DegenSlot]
  degenPositions: [Position | null, Position | null, Position | null]
  degenPnL: Record<string, { pnl: number; pnlPercent: number }>
  assetPriceHistories: Record<string, PricePoint[]>

  // Grid mode state
  gridMode: boolean
  gridBets: GridBetState[]
  gridColumns: GridColumn[]
  gridSession: GridSessionState | null
  gridBudgetLamports: number
  gridAnchorPrice: number

  // Actions
  setLeverage: (leverage: LeverageTier) => void
  setAmount: (amount: AmountTier) => void
  setAssets: (assets: Asset[]) => void
  getSelectedAssetConfig: () => Asset | undefined
  setSelectedAsset: (asset: string) => void
  updateAssetPrice: (symbol: string, price: number) => void
  updatePrice: (price: number) => void
  setIsPriceConnected: (connected: boolean) => void
  openPosition: (side: 'long' | 'short') => void
  closePosition: () => void
  clearPnlResult: () => void
  connectWallet: (address: string) => void
  disconnectWallet: () => void
  setSolBalance: (balance: number | null) => void
  setPoolStats: (stats: PoolStatsData | null) => void
  setFundingRate: (assetId: number, data: FundingRateData) => void
  setLastTradeRecordedAt: (ts: number) => void
  setShowTournamentResults: (show: boolean) => void
  setTournamentResults: (results: { type: string; winners: Array<{ wallet: string; pnl: string; rank: number }> } | null) => void
  setShowInsuranceFund: (show: boolean) => void
  setShowLeaderboard: (show: boolean) => void
  addSocialFeedEvent: (event: SocialFeedEvent) => void
  setSocialFeedEvents: (events: SocialFeedEvent[]) => void
  setShowWallet: (show: boolean) => void
  setShowTradeHistory: (show: boolean) => void
  setShowAssetInfo: (show: boolean, symbol?: string) => void
  toggleDegenMode: () => void
  setDegenMode: (enabled: boolean) => void

  // Grid Actions
  setGridMode: (enabled: boolean) => void
  toggleGridMode: () => void
  setGridBets: (bets: GridBetState[]) => void
  addGridBet: (bet: GridBetState) => void
  setGridColumns: (columns: GridColumn[]) => void
  setGridSession: (session: GridSessionState | null) => void
  setGridBudgetLamports: (lamports: number) => void
  setGridAnchorPrice: (price: number) => void

  // Degen Actions
  setDegenSlotAsset: (index: 0 | 1 | 2, symbol: string) => void
  setDegenSlotSide: (index: 0 | 1 | 2, side: PositionSide) => void
  setDegenPositions: (positions: [Position | null, Position | null, Position | null]) => void

  // Transaction Actions (Phase 2)
  setTransactionStatus: (status: TransactionStatus) => void
  setTransactionSignature: (signature: string | null) => void
  setTransactionError: (error: string | null) => void
  setPendingAction: (action: PendingAction | null) => void
  setShowConfirmModal: (show: boolean) => void
  resetTransaction: () => void
  setPositionFromOnChain: (onChain: OnChainPosition | null) => void
  setPnlResult: (result: PnLResult | null) => void
}

const MAX_PRICE_HISTORY = 300 // ~5 minutes at 1 update/sec

const DEFAULT_DEGEN_SLOTS: [DegenSlot, DegenSlot, DegenSlot] = [
  { asset: 'SOL', side: 'long' },
  { asset: 'ETH', side: 'long' },
  { asset: 'BTC', side: 'long' },
]

/** Convert an on-chain position to frontend Position format (USD-scaled) */
export function convertOnChainToPosition(onChain: OnChainPosition, assets: Asset[]): Position {
  const assetConfig = assets.find((a) => a.id === onChain.assetId)
  const asset = assetConfig ? assetConfig.symbol : 'SOL'
  const priceMultiplier = Math.pow(10, onChain.priceExpo)

  return {
    asset,
    side: onChain.side,
    entryPrice: onChain.entryPrice * priceMultiplier,
    size: (onChain.sizeUsd / 1_000_000) as AmountTier,
    leverage: onChain.leverage as LeverageTier,
    liquidationPrice: onChain.liquidationPrice * priceMultiplier,
    openTime: onChain.openTimestamp * 1000,
    nonce: onChain.nonce,
    collateral: onChain.collateral,
    isOnChain: true,
  }
}

/** Resolve effective spread bps for a position's asset */
function resolveSpreadBps(
  positionAsset: string,
  assets: Asset[],
  poolStats: PoolStatsData | null,
): number {
  const assetConfig = assets.find((a) => a.symbol === positionAsset)
  return (assetConfig?.spreadBpsOverride && assetConfig.spreadBpsOverride > 0)
    ? assetConfig.spreadBpsOverride
    : (poolStats?.globalSpreadBps ?? DEFAULT_SPREAD_BPS)
}

const initialTransactionState: TransactionState = {
  status: 'idle',
  signature: null,
  error: null,
  pendingAction: null,
}

export const useStore = create<FlatLineStore>((set, get) => ({
  // Initial State
  currentPrice: 0,
  previousPrice: 0,
  priceHistory: [],
  isPriceConnected: false,

  // Dynamic asset registry (populated from chain/backend)
  assets: [],

  // Multi-asset support (keyed by symbol string)
  selectedAsset: 'SOL',
  assetPrices: {},

  leverage: null,
  amount: null,

  position: null,
  positionState: 'neutral',
  currentPnL: 0,
  currentPnLPercent: 0,

  pnlResult: null,

  // Revenue protection
  poolStats: null,
  fundingRates: {},

  // Leaderboard refresh trigger
  lastTradeRecordedAt: 0,

  // Transaction State (Phase 2)
  transactionState: initialTransactionState,
  showConfirmModal: false,

  isWalletConnected: false,
  walletAddress: null,
  solBalance: null,
  mockBalance: 100, // Start with $100 mock balance for position P&L

  showTournamentResults: false,
  tournamentResults: null,

  showInsuranceFund: false,
  showLeaderboard: false,
  socialFeedEvents: [],
  showWallet: false,
  showTradeHistory: false,
  showAssetInfo: false,
  assetInfoSymbol: null,
  degenMode: false,

  // Degen mode
  degenSlots: [...DEFAULT_DEGEN_SLOTS] as [DegenSlot, DegenSlot, DegenSlot],
  degenPositions: [null, null, null],
  degenPnL: {},
  assetPriceHistories: {},

  // Grid mode
  gridMode: false,
  gridBets: [],
  gridColumns: [],
  gridSession: null,
  gridBudgetLamports: 0,
  gridAnchorPrice: 0,

  // Actions
  setLeverage: (leverage) => set({ leverage }),

  setAmount: (amount) => set({ amount }),

  setAssets: (assets) => set({ assets }),

  getSelectedAssetConfig: () => {
    const state = get()
    return state.assets.find((a) => a.symbol === state.selectedAsset)
  },

  setSelectedAsset: (asset) => {
    const state = get()
    // Only allow changing asset when no position is open
    if (state.position) return
    // Update currentPrice to the selected asset's price and clear price history
    const assetPrice = state.assetPrices[asset]
    set({
      selectedAsset: asset,
      currentPrice: assetPrice || 0,
      previousPrice: assetPrice || 0,
      priceHistory: [], // Clear history to avoid chart spikes when switching assets
    })
  },

  updateAssetPrice: (symbol, price) => {
    const state = get()

    // Always update the asset price
    const newAssetPrices = { ...state.assetPrices, [symbol]: price }

    // Degen mode: track price histories and PnL for slot assets
    if (state.degenMode) {
      const isSlotAsset = state.degenSlots.some((s) => s.asset === symbol)
      if (isSlotAsset) {
        const timestamp = Date.now()
        const histories = { ...state.assetPriceHistories }
        const existing = histories[symbol] || []
        const updated = [...existing, { timestamp, price }]
        if (updated.length > MAX_PRICE_HISTORY) updated.shift()
        histories[symbol] = updated

        // Compute degen PnL for slots with active positions on this asset
        const newDegenPnL = { ...state.degenPnL }
        for (let i = 0; i < 3; i++) {
          const slot = state.degenSlots[i]
          const pos = state.degenPositions[i]
          if (pos && slot.asset === symbol) {
            const spreadBps = resolveSpreadBps(pos.asset, state.assets, state.poolStats)
            const result = calculatePositionPnL(pos, price, spreadBps)
            newDegenPnL[`${i}`] = result
          }
        }

        set({ assetPriceHistories: histories, degenPnL: newDegenPnL })
      }
    }

    // If this isn't the selected asset, just update assetPrices
    if (state.selectedAsset !== symbol) {
      set({ assetPrices: newAssetPrices })
      return
    }

    // For selected asset: update price history and calculate PnL
    const timestamp = Date.now()
    const newHistory = [...state.priceHistory, { timestamp, price }]
    if (newHistory.length > MAX_PRICE_HISTORY) {
      newHistory.shift()
    }

    // Calculate PnL if position is open
    let currentPnL = 0
    let currentPnLPercent = 0
    let positionState: PositionState = 'neutral'
    let position = state.position

    if (position) {
      const spreadBps = resolveSpreadBps(position.asset, state.assets, state.poolStats)
      const result = calculatePositionPnL(position, price, spreadBps)
      currentPnL = result.pnl
      currentPnLPercent = result.pnlPercent

      // Check for liquidation
      if (currentPnLPercent <= -100) {
        set({
          pnlResult: {
            type: 'liquidation',
            pnl: -position.size,
            pnlPercent: -100,
            side: position.side,
            leverage: position.leverage,
            size: position.size,
            entryPrice: position.entryPrice,
          },
          mockBalance: state.mockBalance - position.size,
        })
        position = null
        positionState = 'neutral'
        currentPnL = 0
        currentPnLPercent = 0
      } else {
        positionState = currentPnLPercent >= 0 ? 'profit' : 'loss'
      }
    }

    set({
      assetPrices: newAssetPrices,
      currentPrice: price,
      previousPrice: state.currentPrice,
      priceHistory: newHistory,
      position,
      positionState,
      currentPnL,
      currentPnLPercent,
    })
  },

  updatePrice: (price) => {
    const state = get()
    const timestamp = Date.now()

    // Update price history
    const newHistory = [...state.priceHistory, { timestamp, price }]
    if (newHistory.length > MAX_PRICE_HISTORY) {
      newHistory.shift()
    }

    // Calculate PnL if position is open
    let currentPnL = 0
    let currentPnLPercent = 0
    let positionState: PositionState = 'neutral'
    let position = state.position

    if (position) {
      const spreadBps = resolveSpreadBps(position.asset, state.assets, state.poolStats)
      const result = calculatePositionPnL(position, price, spreadBps)
      currentPnL = result.pnl
      currentPnLPercent = result.pnlPercent

      // Check for liquidation
      if (currentPnLPercent <= -100) {
        const liquidatedPosition = state.position!
        set({
          pnlResult: {
            type: 'liquidation',
            pnl: -liquidatedPosition.size,
            pnlPercent: -100,
            side: liquidatedPosition.side,
            leverage: liquidatedPosition.leverage,
            size: liquidatedPosition.size,
            entryPrice: liquidatedPosition.entryPrice,
          },
          mockBalance: state.mockBalance - liquidatedPosition.size,
        })
        position = null
        positionState = 'neutral'
        currentPnL = 0
        currentPnLPercent = 0
      } else {
        positionState = currentPnLPercent >= 0 ? 'profit' : 'loss'
      }
    }

    set({
      currentPrice: price,
      previousPrice: state.currentPrice,
      priceHistory: newHistory,
      position,
      positionState,
      currentPnL,
      currentPnLPercent,
    })
  },

  setIsPriceConnected: (connected) => set({ isPriceConnected: connected }),

  openPosition: (side) => {
    const state = get()
    if (!state.leverage || !state.amount || !state.currentPrice) return
    if (!state.isWalletConnected) return
    if (state.position) return // Already have a position

    const entryPrice = state.currentPrice
    const liquidationDelta = entryPrice / state.leverage
    const liquidationPrice = side === 'long'
      ? entryPrice - liquidationDelta
      : entryPrice + liquidationDelta

    const position: Position = {
      asset: state.selectedAsset,
      side,
      entryPrice,
      size: state.amount,
      leverage: state.leverage,
      liquidationPrice,
      openTime: Date.now(),
    }

    set({ position, positionState: 'neutral' })
  },

  closePosition: () => {
    const state = get()
    if (!state.position) return

    // Add PnL to mock balance
    const newBalance = state.mockBalance + state.position.size + state.currentPnL

    set({
      pnlResult: {
        type: 'closed',
        pnl: state.currentPnL,
        pnlPercent: state.currentPnLPercent,
        side: state.position.side,
        leverage: state.position.leverage,
        size: state.position.size,
        entryPrice: state.position.entryPrice,
      },
      position: null,
      positionState: 'neutral',
      currentPnL: 0,
      currentPnLPercent: 0,
      mockBalance: Math.max(0, newBalance),
    })
  },

  clearPnlResult: () => set({ pnlResult: null }),

  connectWallet: (address) => set({
    isWalletConnected: true,
    walletAddress: address,
  }),

  disconnectWallet: () => set({
    isWalletConnected: false,
    walletAddress: null,
    solBalance: null,
  }),

  setSolBalance: (balance) => set({ solBalance: balance }),

  setPoolStats: (stats) => set({ poolStats: stats }),

  setFundingRate: (assetId, data) => set((state) => ({
    fundingRates: { ...state.fundingRates, [assetId]: data },
  })),

  setLastTradeRecordedAt: (ts) => set({ lastTradeRecordedAt: ts }),

  setShowTournamentResults: (show) => set({ showTournamentResults: show }),
  setTournamentResults: (results) => set({ tournamentResults: results }),

  setShowInsuranceFund: (show) => set({ showInsuranceFund: show }),

  setShowLeaderboard: (show) => set({ showLeaderboard: show }),

  addSocialFeedEvent: (event) => set((state) => {
    const events = [...state.socialFeedEvents, event].slice(-50)
    return { socialFeedEvents: events }
  }),

  setSocialFeedEvents: (events) => set({ socialFeedEvents: events }),

  setShowWallet: (show) => set({ showWallet: show }),
  setShowTradeHistory: (show) => set({ showTradeHistory: show }),
  setShowAssetInfo: (show, symbol) => set({ showAssetInfo: show, assetInfoSymbol: symbol ?? null }),

  toggleDegenMode: () => {
    const state = get()
    // Block toggle when any position is open
    if (state.position !== null || state.degenPositions.some((p) => p !== null)) return
    if (state.degenMode) {
      // Turning off: clear degen state
      set({
        degenMode: false,
        degenSlots: [...DEFAULT_DEGEN_SLOTS] as [DegenSlot, DegenSlot, DegenSlot],
        degenPositions: [null, null, null],
        degenPnL: {},
        assetPriceHistories: {},
      })
    } else {
      // Turning on: clear histories and init
      set({
        degenMode: true,
        degenSlots: [...DEFAULT_DEGEN_SLOTS] as [DegenSlot, DegenSlot, DegenSlot],
        degenPnL: {},
        assetPriceHistories: {},
      })
    }
  },

  setDegenMode: (enabled) => set({ degenMode: enabled }),

  // Grid mode actions
  setGridMode: (enabled) => set({ gridMode: enabled }),
  toggleGridMode: () => set((state) => ({ gridMode: !state.gridMode })),
  setGridBets: (bets) => set({ gridBets: bets }),
  addGridBet: (bet) => set((state) => ({
    gridBets: [...state.gridBets, bet],
  })),
  setGridColumns: (columns) => set({ gridColumns: columns }),
  setGridSession: (session) => set({ gridSession: session }),
  setGridBudgetLamports: (lamports) => set({ gridBudgetLamports: lamports }),
  setGridAnchorPrice: (price) => set({ gridAnchorPrice: price }),

  setDegenSlotAsset: (index, symbol) => set((state) => {
    // Block when degen positions are open
    if (state.degenPositions.some((p) => p !== null)) return state
    const newSlots = [...state.degenSlots] as [DegenSlot, DegenSlot, DegenSlot]
    newSlots[index] = { ...newSlots[index], asset: symbol }
    return { degenSlots: newSlots }
  }),

  setDegenSlotSide: (index, side) => set((state) => {
    // Block when degen positions are open
    if (state.degenPositions.some((p) => p !== null)) return state
    const newSlots = [...state.degenSlots] as [DegenSlot, DegenSlot, DegenSlot]
    newSlots[index] = { ...newSlots[index], side }
    return { degenSlots: newSlots }
  }),

  setDegenPositions: (positions) => set({ degenPositions: positions }),

  // Transaction Actions (Phase 2)
  setTransactionStatus: (status) => set((state) => ({
    transactionState: { ...state.transactionState, status }
  })),

  setTransactionSignature: (signature) => set((state) => ({
    transactionState: { ...state.transactionState, signature }
  })),

  setTransactionError: (error) => set((state) => ({
    transactionState: { ...state.transactionState, error, status: error ? 'failed' : state.transactionState.status }
  })),

  setPendingAction: (action) => set(() => ({
    transactionState: action
      ? { status: 'idle' as const, signature: null, error: null, pendingAction: action }
      : initialTransactionState
  })),

  setShowConfirmModal: (show) => set({ showConfirmModal: show }),

  resetTransaction: () => set({ transactionState: initialTransactionState }),

  setPositionFromOnChain: (onChain) => {
    if (!onChain || !onChain.isActive) {
      set({
        position: null,
        positionState: 'neutral',
        currentPnL: 0,
        currentPnLPercent: 0,
      })
      return
    }

    const state = get()
    const position = convertOnChainToPosition(onChain, state.assets)
    // Also update selectedAsset to match the position's asset
    set({ position, selectedAsset: position.asset })
  },

  setPnlResult: (result) => set({ pnlResult: result }),
}))
