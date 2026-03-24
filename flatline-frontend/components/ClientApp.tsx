'use client'

import { useMemo, useState, useEffect, useCallback } from 'react'
import { ConnectionProvider, WalletProvider, useConnection, useWallet } from '@solana/wallet-adapter-react'
import { WalletModalProvider } from '@solana/wallet-adapter-react-ui'
import { PhantomWalletAdapter, SolflareWalletAdapter } from '@solana/wallet-adapter-wallets'
import {
  SolanaMobileWalletAdapter,
  createDefaultAddressSelector,
  createDefaultAuthorizationResultCache,
  createDefaultWalletNotFoundHandler,
} from '@solana-mobile/wallet-adapter-mobile'
import { RPC_ENDPOINT, NETWORK } from '@/lib/constants'
import { Header } from '@/components/Header/Header'
import { PriceDisplay } from '@/components/PriceDisplay/PriceDisplay'
import { ChartCanvas } from '@/components/Chart/ChartCanvas'
import { GridPriceAxis } from '@/components/Chart/GridPriceAxis'
import { ControlPanel } from '@/components/Controls/ControlPanel'
import { PositionButtons } from '@/components/Controls/PositionButtons'
import { LeaderboardModal } from '@/components/Modals/LeaderboardModal'
import { WalletModal } from '@/components/Modals/WalletModal'
import { PnLResultModal } from '@/components/Modals/PnLResultModal'
import { ConfirmTransactionModal } from '@/components/Modals/ConfirmTransactionModal'
import { AssetInfoModal } from '@/components/PriceDisplay/AssetInfoModal'
import { AudioControl } from '@/components/AudioControl'
import { DegenToggle } from '@/components/DegenToggle'
import { GridToggle } from '@/components/Grid/GridToggle'
import { GridSessionPrompt } from '@/components/Grid/GridSessionPrompt'
import { DegenPriceDisplay } from '@/components/Degen/DegenPriceDisplay'
import { DegenChartCanvas } from '@/components/Degen/DegenChartCanvas'
import { DegenControlPanel } from '@/components/Degen/DegenControlPanel'
import { ToastContainer } from '@/components/Toast/Toast'
import { PnLAnimation } from '@/components/PnLAnimation'
import { usePythPrice } from '@/hooks/usePythPrice'
import { usePoolStats } from '@/hooks/usePoolStats'
import { useFundingRate } from '@/hooks/useFundingRate'
import { usePositionAudio } from '@/hooks/usePositionAudio'
import { useWalletSync } from '@/hooks/useWalletSync'
import { useTransaction } from '@/hooks/useTransaction'
import { useDegenTransaction } from '@/hooks/useDegenTransaction'
import { useOnChainPosition } from '@/hooks/useOnChainPosition'
import { useWebSocket } from '@/hooks/useWebSocket'
import { useGridBets } from '@/hooks/useGridBets'
import { useGridSession } from '@/hooks/useGridSession'
import { useStore, convertOnChainToPosition } from '@/lib/store'
import { formatPnL, formatPnLPercent } from '@/lib/utils'
import { getAssets } from '@/lib/assets'
import { recordTransaction } from '@/lib/api'
import { FundingRateBadge } from '@/components/FundingRateBadge'
import { StreakBadge } from '@/components/StreakBadge'
import { TournamentResultsModal } from '@/components/Modals/TournamentResultsModal'
import { InsuranceFundModal } from '@/components/Modals/InsuranceFundModal'

// Import wallet adapter styles
import '@solana/wallet-adapter-react-ui/styles.css'

function GridSessionBadge() {
  const gridSession = useStore((s) => s.gridSession)
  const gridMode = useStore((s) => s.gridMode)
  if (!gridMode || !gridSession?.isActive) return null
  const balanceSol = parseInt(gridSession.balanceLamports) / 1e9
  return (
    <span className="text-accent">
      Budget: {balanceSol.toFixed(3)} SOL (~{Math.floor(balanceSol * 1e9 / 7000)} bets)
    </span>
  )
}

function PositionInfo() {
  const position = useStore((state) => state.position)
  const currentPnL = useStore((state) => state.currentPnL)
  const currentPnLPercent = useStore((state) => state.currentPnLPercent)

  const isProfit = currentPnL >= 0

  return (
    <div className="h-16 sm:h-20 flex flex-col items-center justify-center gap-1 sm:gap-2 px-4 sm:px-6">
      {position && (
        <>
          <div className="flex items-center gap-4 text-sm">
            <span className="text-text-secondary font-medium">
              {position.asset}
            </span>
            <span className="text-text-secondary">
              {position.side.toUpperCase()} @ ${position.entryPrice.toFixed(3)}
            </span>
            <span className="text-text-secondary">
              ${position.size}
            </span>
            <span className="text-text-secondary">
              {position.leverage}x
            </span>
          </div>
          <div className={`text-2xl font-bold ${isProfit ? 'text-positive' : 'text-negative'}`}>
            {formatPnL(currentPnL)} ({formatPnLPercent(currentPnLPercent)})
          </div>
          <div className="flex items-center gap-3 text-xs text-text-muted">
            <span>Liquidation: ${position.liquidationPrice.toFixed(3)}</span>
            <FundingRateBadge />
            <StreakBadge />
            <GridSessionBadge />
          </div>
        </>
      )}
      {!position && (
        <div className="flex items-center justify-center h-full">
          <StreakBadge />
        </div>
      )}
    </div>
  )
}

function TradingInterface() {
  const { connection } = useConnection()
  const setAssets = useStore((state) => state.setAssets)
  const assets = useStore((state) => state.assets)

  // Load dynamic asset configs from chain/backend on mount
  useEffect(() => {
    let cancelled = false
    async function loadAssets() {
      const loaded = await getAssets(connection)
      if (!cancelled && loaded.length > 0) {
        setAssets(loaded)
      }
    }
    loadAssets()
    return () => { cancelled = true }
  }, [connection, setAssets])

  // Initialize Pyth price stream (depends on assets being loaded)
  usePythPrice()

  // Revenue protection hooks
  usePoolStats()
  useFundingRate()

  // Sync Solana wallet state with Zustand store
  useWalletSync()

  // Grid mode: poll bets when position is open
  useGridBets()

  // Grid session: poll session state when grid mode is active
  useGridSession()

  // Transaction hook for on-chain operations
  const {
    openPosition: txOpenPosition,
    closePosition: txClosePosition,
    status: txStatus,
    error: txError,
    signature: txSignature,
    reset: resetTransaction,
  } = useTransaction()

  // Degen transaction hook
  const degenTx = useDegenTransaction()

  // On-chain position sync
  const {
    position: onChainPosition,
    fetchPosition,
    fetchDegenPositions,
    subscribeDegenPositions,
    subscribe: subscribeToPosition,
  } = useOnChainPosition()

  // WebSocket for real-time events
  const walletAddress = useStore((state) => state.walletAddress)
  useWebSocket(walletAddress)

  // Store state
  const gridMode = useStore((state) => state.gridMode)
  const degenMode = useStore((state) => state.degenMode)
  const degenSlots = useStore((state) => state.degenSlots)
  const setDegenPositions = useStore((state) => state.setDegenPositions)
  const setDegenMode = useStore((state) => state.setDegenMode)
  const position = useStore((state) => state.position)
  const currentPnL = useStore((state) => state.currentPnL)
  const currentPnLPercent = useStore((state) => state.currentPnLPercent)
  const showConfirmModal = useStore((state) => state.showConfirmModal)
  const setShowConfirmModal = useStore((state) => state.setShowConfirmModal)
  const transactionState = useStore((state) => state.transactionState)
  const setPositionFromOnChain = useStore((state) => state.setPositionFromOnChain)
  const setTransactionStatus = useStore((state) => state.setTransactionStatus)
  const setTransactionSignature = useStore((state) => state.setTransactionSignature)
  const setTransactionError = useStore((state) => state.setTransactionError)
  const setLastTradeRecordedAt = useStore((state) => state.setLastTradeRecordedAt)
  const setPnlResult = useStore((state) => state.setPnlResult)
  const showAssetInfo = useStore((state) => state.showAssetInfo)
  const setShowAssetInfo = useStore((state) => state.setShowAssetInfo)
  const assetInfoConfig = useStore((state) => {
    const symbol = state.assetInfoSymbol ?? state.selectedAsset
    return state.assets.find((a) => a.symbol === symbol)
  })

  // Sync on-chain position to store
  useEffect(() => {
    if (onChainPosition) {
      setPositionFromOnChain(onChainPosition)
    } else {
      setPositionFromOnChain(null)
    }
  }, [onChainPosition, setPositionFromOnChain])

  // Sync transaction state to store
  useEffect(() => {
    setTransactionStatus(txStatus)
    if (txSignature) setTransactionSignature(txSignature)
    if (txError) setTransactionError(txError)
  }, [txStatus, txSignature, txError, setTransactionStatus, setTransactionSignature, setTransactionError])

  // Auto-detect degen positions on wallet connect (Bug 5: degen mode lost on refresh)
  useEffect(() => {
    if (!walletAddress || degenMode) return
    let cancelled = false
    const detect = async () => {
      const onChainPositions = await fetchDegenPositions()
      if (cancelled) return
      // If positions exist at nonces 1 or 2, user had degen mode active
      const hasDegenPositions = onChainPositions[1] !== null || onChainPositions[2] !== null
      if (hasDegenPositions) {
        const currentAssets = useStore.getState().assets
        const converted = onChainPositions.map((p) =>
          p ? convertOnChainToPosition(p, currentAssets) : null
        ) as [any, any, any]
        // Reconstruct degen slots from on-chain position assets
        const slots = converted.map((pos, i) => {
          if (pos) return { asset: pos.asset, side: pos.side }
          return { asset: ['SOL', 'ETH', 'BTC'][i], side: 'long' as const }
        }) as [any, any, any]
        useStore.setState({ degenSlots: slots })
        setDegenPositions(converted)
        setDegenMode(true)
        console.log('[ClientApp] Auto-detected degen positions, restoring degen mode')
      }
    }
    // Stagger after initial position fetch (useOnChainPosition auto-fetches at 500ms)
    const timer = setTimeout(detect, 1000)
    return () => { cancelled = true; clearTimeout(timer) }
  }, [walletAddress, degenMode, fetchDegenPositions, setDegenPositions, setDegenMode])

  // Poll for position with retries (account may not appear immediately due to RPC lag)
  // Uses exponential backoff: 1s, 1.5s, 2.25s, 3s, 3s, 3s... (capped at 3s)
  // Total wait time with 10 attempts: ~20 seconds
  const pollForPosition = useCallback(async (nonce: number, maxAttempts: number = 10) => {
    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      console.log(`[ClientApp] Fetching position attempt ${attempt}/${maxAttempts}`)
      const result = await fetchPosition(nonce)
      if (result) {
        console.log('[ClientApp] Position found:', result)
        // Re-subscribe to get live updates
        subscribeToPosition(nonce)
        return result
      }
      // Exponential backoff: 1000 * 1.5^(attempt-1), capped at 3000ms
      if (attempt < maxAttempts) {
        const delay = Math.min(1000 * Math.pow(1.5, attempt - 1), 3000)
        console.log(`[ClientApp] Position not found, waiting ${delay}ms before retry...`)
        await new Promise(resolve => setTimeout(resolve, delay))
      }
    }
    console.log('[ClientApp] Position not found after all attempts')
    return null
  }, [fetchPosition, subscribeToPosition])

  // Poll for degen positions with retries (reuses same backoff pattern as pollForPosition)
  const pollDegenPositions = useCallback(async (maxAttempts: number = 10) => {
    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      console.log(`[ClientApp] Fetching degen positions attempt ${attempt}/${maxAttempts}`)
      const onChainPositions = await fetchDegenPositions()
      const currentAssets = useStore.getState().assets
      const converted = onChainPositions.map((p) =>
        p ? convertOnChainToPosition(p, currentAssets) : null
      ) as [any, any, any]
      setDegenPositions(converted)
      // For open: done when all 3 found. For close: done when all null.
      if (converted.every(p => p !== null) || converted.every(p => p === null)) break
      if (attempt < maxAttempts) {
        const delay = Math.min(1000 * Math.pow(1.5, attempt - 1), 3000)
        await new Promise(resolve => setTimeout(resolve, delay))
      }
    }
  }, [fetchDegenPositions, setDegenPositions])

  // Subscribe to degen position changes when in degen mode
  useEffect(() => {
    if (!degenMode) return
    const unsubscribe = subscribeDegenPositions((positions) => {
      const currentAssets = useStore.getState().assets
      const converted = positions.map((p) =>
        p ? convertOnChainToPosition(p, currentAssets) : null
      ) as [any, any, any]
      setDegenPositions(converted)
    })
    return unsubscribe
  }, [degenMode, subscribeDegenPositions, setDegenPositions])

  // Handle confirm action from modal
  const handleConfirmTransaction = useCallback(async () => {
    const pendingAction = transactionState.pendingAction
    if (!pendingAction) return

    // Check for degen mode actions
    const isDegen = pendingAction.assetSymbol?.startsWith('DEGEN:')

    if (isDegen && pendingAction.type === 'open_position') {
      // Degen open: build slot configs with asset IDs
      setTransactionStatus('awaiting_signature')
      const currentAssets = useStore.getState().assets
      const slotsWithAssetId = degenSlots.map((slot, i) => {
        const assetConfig = currentAssets.find((a: any) => a.symbol === slot.asset)
        return { asset: slot.asset, side: slot.side, assetId: assetConfig?.id ?? 0 }
      })

      try {
        const sigs = await degenTx.openAll(
          slotsWithAssetId,
          pendingAction.size!,
          pendingAction.leverage!
        )
        if (sigs) {
          setTransactionSignature(sigs[sigs.length - 1])
          setTransactionStatus('confirmed')
          // Poll for degen positions with retries (RPC may lag)
          pollDegenPositions()
          sigs.forEach((sig) => recordTransaction(sig))
          setLastTradeRecordedAt(Date.now())
        } else {
          // openAll returned null (wallet not connected or user rejected)
          setTransactionStatus('idle')
        }
      } catch (error) {
        setTransactionError(error instanceof Error ? error.message : 'Degen open failed')
      }
    } else if (isDegen && pendingAction.type === 'close_position') {
      // Degen close: close all open degen positions
      setTransactionStatus('awaiting_signature')
      const degenPositions = useStore.getState().degenPositions
      const currentAssets = useStore.getState().assets
      const positionsToClose = degenPositions
        .map((pos, i) => {
          if (!pos) return null
          const assetConfig = currentAssets.find((a: any) => a.symbol === pos.asset)
          return { assetId: assetConfig?.id ?? 0, nonce: i }
        })
        .filter((p): p is { assetId: number; nonce: number } => p !== null)

      if (positionsToClose.length > 0) {
        try {
          const sigs = await degenTx.closeAll(positionsToClose)
          if (sigs) {
            setTransactionSignature(sigs[sigs.length - 1])
            setTransactionStatus('confirmed')
            // Poll to confirm positions are closed
            pollDegenPositions()
            sigs.forEach((sig) => recordTransaction(sig))
            setLastTradeRecordedAt(Date.now())
          } else {
            setTransactionStatus('idle')
          }
        } catch (error) {
          setTransactionError(error instanceof Error ? error.message : 'Degen close failed')
        }
      }
    } else if (pendingAction.type === 'open_position') {
      // Regular open position
      const { side, size, leverage, nonce, assetId } = pendingAction
      if (side && size && leverage !== undefined && assetId !== undefined) {
        const gridBudget = useStore.getState().gridBudgetLamports
        const sig = await txOpenPosition(side, size, leverage, nonce ?? 0, assetId, gridBudget)
        if (sig) {
          pollForPosition(nonce ?? 0)
          recordTransaction(sig)
          setLastTradeRecordedAt(Date.now())
        }
      }
    } else if (pendingAction.type === 'close_position') {
      // Regular close position
      const sig = await txClosePosition(pendingAction.nonce ?? 0, pendingAction.assetId ?? 0)
      if (sig) {
        setTimeout(() => fetchPosition(pendingAction.nonce ?? 0), 2000)
        recordTransaction(sig)
        setLastTradeRecordedAt(Date.now())
      }
    }
  }, [transactionState.pendingAction, txOpenPosition, txClosePosition, fetchPosition, pollForPosition, pollDegenPositions, setLastTradeRecordedAt, degenTx, degenSlots, fetchDegenPositions, setDegenPositions, assets])

  // Extract stable ref to degenTx.reset (useCallback in hook = stable identity)
  const degenTxReset = degenTx.reset

  // Handle modal close
  const handleCloseModal = useCallback(() => {
    setShowConfirmModal(false)
    resetTransaction()
    degenTxReset()
  }, [setShowConfirmModal, resetTransaction, degenTxReset])

  // Position audio
  usePositionAudio(position)

  return (
    <main className="flex flex-col h-screen overflow-hidden bg-bg-primary">
      <Header />

      <div className="flex-1 min-h-0 px-4 sm:px-6 lg:px-10 pt-20 pb-6">
        <div className={`h-full overflow-hidden flex flex-col relative ${degenMode ? 'border-2 border-border rounded-2xl bg-bg-primary/50 dither-glow' : ''}`}>
          {degenMode ? (
            <>
              <section className="py-3 sm:py-8 relative z-10">
                <DegenPriceDisplay />
              </section>

              <section className="flex-1 min-h-0 flex flex-col">
                <DegenChartCanvas />
              </section>

              <section className="py-3 sm:py-8 relative z-10">
                <DegenControlPanel />
              </section>
            </>
          ) : (
            <>
              <section className="py-3 relative z-10">
                <PriceDisplay />
              </section>

              <section className="relative z-10">
                <PositionInfo />
              </section>

              <section className="flex-1 min-h-0 flex flex-row">
                <div data-chart-container className="flex-1 min-w-0 flex flex-col border-2 border-border rounded-2xl bg-bg-primary/50 overflow-hidden relative">
                  <ChartCanvas />
                  <PnLAnimation />
                </div>
                {gridMode && <GridPriceAxis />}
              </section>

              {gridMode && (
                <section className="px-4 py-1 relative z-10">
                  <GridSessionPrompt />
                </section>
              )}

              <section className={`${position && gridMode ? 'py-2' : 'py-3'} relative z-10`}>
                {position && gridMode ? (
                  <PositionButtons />
                ) : (
                  <ControlPanel />
                )}
              </section>
            </>
          )}

          {degenMode && <PnLAnimation />}
        </div>
      </div>

      <div className="flex justify-center gap-6 py-4">
        <a
          href="https://x.com/_spiz_"
          target="_blank"
          rel="noopener noreferrer"
          className="text-text-muted hover:text-text-primary transition-colors"
        >
          <svg viewBox="0 0 24 24" className="w-5 h-5" fill="currentColor">
            <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
          </svg>
        </a>
        <a
          href="/docs"
          className="text-text-muted hover:text-text-primary transition-colors"
        >
          <svg viewBox="0 0 24 24" className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
            <polyline points="14 2 14 8 20 8" />
            <line x1="16" y1="13" x2="8" y2="13" />
            <line x1="16" y1="17" x2="8" y2="17" />
            <polyline points="10 9 9 9 8 9" />
          </svg>
        </a>
      </div>

      <AudioControl />
      <DegenToggle />
      <GridToggle />
      <LeaderboardModal />
      <WalletModal />
      <PnLResultModal />
      <TournamentResultsModal />
      <InsuranceFundModal />
      <ConfirmTransactionModal
        isOpen={showConfirmModal}
        onClose={handleCloseModal}
        onConfirm={handleConfirmTransaction}
        pendingAction={transactionState.pendingAction}
        status={transactionState.status}
        error={transactionState.error}
        signature={transactionState.signature}
      />
      {assetInfoConfig && (
        <AssetInfoModal
          isOpen={showAssetInfo}
          onClose={() => setShowAssetInfo(false)}
          asset={assetInfoConfig}
        />
      )}
      <ToastContainer />
    </main>
  )
}

export default function ClientApp() {
  const [mounted, setMounted] = useState(false)

  useEffect(() => {
    setMounted(true)
  }, [])

  useEffect(() => {
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.register('/sw.js').catch(console.error)
    }
  }, [])

  const endpoint = useMemo(() => RPC_ENDPOINT, [])

  const wallets = useMemo(
    () => [
      new SolanaMobileWalletAdapter({
        addressSelector: createDefaultAddressSelector(),
        appIdentity: {
          name: 'FLAT-LINE',
          uri: 'https://flatline.fun',
          icon: '/android-chrome-192x192.png',
        },
        authorizationResultCache: createDefaultAuthorizationResultCache(),
        chain: NETWORK === 'mainnet-beta' ? 'solana:mainnet' : 'solana:devnet',
        onWalletNotFound: createDefaultWalletNotFoundHandler(),
      }),
      new PhantomWalletAdapter(),
      new SolflareWalletAdapter(),
    ],
    []
  )

  if (!mounted) {
    return (
      <div className="flex items-center justify-center h-screen bg-bg-primary">
        <div className="text-text-primary animate-pulse text-xl">FLAT-LINE</div>
      </div>
    )
  }

  return (
    <ConnectionProvider endpoint={endpoint}>
      <WalletProvider wallets={wallets} autoConnect>
        <WalletModalProvider>
          <TradingInterface />
        </WalletModalProvider>
      </WalletProvider>
    </ConnectionProvider>
  )
}
