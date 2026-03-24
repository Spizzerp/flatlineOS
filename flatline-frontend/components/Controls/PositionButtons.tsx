'use client'

import { useStore } from '@/lib/store'
import { formatPnL } from '@/lib/utils'
import type { PositionSide } from '@/types'

export function PositionButtons() {
  const leverage = useStore((state) => state.leverage)
  const amount = useStore((state) => state.amount)
  const position = useStore((state) => state.position)
  const isWalletConnected = useStore((state) => state.isWalletConnected)
  const currentPnL = useStore((state) => state.currentPnL)
  const setShowWallet = useStore((state) => state.setShowWallet)
  const transactionState = useStore((state) => state.transactionState)
  const selectedAsset = useStore((state) => state.selectedAsset)
  const assets = useStore((state) => state.assets)
  const poolStats = useStore((state) => state.poolStats)

  // Transaction flow
  const setPendingAction = useStore((state) => state.setPendingAction)
  const setShowConfirmModal = useStore((state) => state.setShowConfirmModal)

  const isTransacting = ['building', 'awaiting_signature', 'sending', 'confirming'].includes(transactionState.status)
  const isUtilizationTooHigh = poolStats !== null && poolStats.utilizationBps > 9500

  // Handler for opening a position (triggers confirm modal)
  const handleOpenPosition = (side: PositionSide) => {
    if (!leverage || !amount) return
    if (isTransacting || isUtilizationTooHigh) return

    // Resolve asset at click time to avoid race conditions
    const assetConfig = assets.find((a) => a.symbol === selectedAsset)
    if (!assetConfig) return

    // Set pending action and show confirm modal
    setPendingAction({
      type: 'open_position',
      side,
      size: amount,
      leverage,
      nonce: 0, // Default to nonce 0 for single position
      assetId: assetConfig.id,
      assetSymbol: assetConfig.symbol,
    })
    setShowConfirmModal(true)
  }

  // Handler for closing a position (triggers confirm modal)
  const handleClosePosition = () => {
    if (!position) return
    if (isTransacting) return // Prevent double-click

    // Resolve asset from the current position
    const assetConfig = assets.find((a) => a.symbol === position.asset)

    // Set pending action and show confirm modal
    setPendingAction({
      type: 'close_position',
      nonce: position.nonce ?? 0,
      assetId: assetConfig?.id ?? 0,
      assetSymbol: position.asset,
    })
    setShowConfirmModal(true)
  }

  // If position is open, show close button
  if (position) {
    const isProfit = currentPnL >= 0
    return (
      <div className="flex justify-center mt-2 sm:mt-4">
        <button
          onClick={handleClosePosition}
          disabled={isTransacting}
          className={`
            px-6 py-2 text-base sm:px-8 sm:py-3 sm:text-lg font-bold rounded-xl tracking-wide
            transition-all duration-200
            ${
              isProfit
                ? `text-bg-primary bg-gradient-to-b from-[#1BE6B3] via-[#1BE6B3] to-[#15b890]
                   border-t border-l border-[#4aedc7]
                   shadow-[0_6px_0_0_#0f8a6b,0_6px_0_1px_#0a5c47,0_8px_4px_0_rgba(0,0,0,0.3),inset_0_1px_0_0_rgba(255,255,255,0.3)]
                   hover:shadow-[0_8px_0_0_#0f8a6b,0_8px_0_1px_#0a5c47,0_10px_8px_0_rgba(0,0,0,0.3),inset_0_1px_0_0_rgba(255,255,255,0.3),0_0_30px_rgba(27,230,179,0.5)]
                   active:shadow-[0_2px_0_0_#0f8a6b,0_2px_0_1px_#0a5c47,inset_0_1px_0_0_rgba(255,255,255,0.3)]`
                : `text-white bg-gradient-to-b from-[#ED6265] via-[#ED6265] to-[#c94d50]
                   border-t border-l border-[#f28a8c]
                   shadow-[0_6px_0_0_#a33b3d,0_6px_0_1px_#7a2c2e,0_8px_4px_0_rgba(0,0,0,0.3),inset_0_1px_0_0_rgba(255,255,255,0.3)]
                   hover:shadow-[0_8px_0_0_#a33b3d,0_8px_0_1px_#7a2c2e,0_10px_8px_0_rgba(0,0,0,0.3),inset_0_1px_0_0_rgba(255,255,255,0.3),0_0_30px_rgba(237,98,101,0.5)]
                   active:shadow-[0_2px_0_0_#a33b3d,0_2px_0_1px_#7a2c2e,inset_0_1px_0_0_rgba(255,255,255,0.3)]`
            }
            hover:-translate-y-0.5
            active:translate-y-1
            ${isTransacting ? 'opacity-50 cursor-not-allowed' : ''}
          `}
        >
          {isTransacting ? 'Processing...' : `Close Position (${formatPnL(currentPnL)})`}
        </button>
      </div>
    )
  }

  // If wallet not connected
  if (!isWalletConnected) {
    return (
      <div className="flex justify-center mt-2 sm:mt-4">
        <button
          onClick={() => setShowWallet(true)}
          className="
            px-6 py-2 text-base sm:px-8 sm:py-3 sm:text-lg font-bold rounded-xl tracking-wide
            text-bg-primary
            bg-gradient-to-b from-white via-white to-gray-200
            border-t border-l border-white/80
            transition-all duration-200
            shadow-[0_6px_0_0_#666666,0_6px_0_1px_#444444,0_8px_4px_0_rgba(0,0,0,0.3),inset_0_1px_0_0_rgba(255,255,255,0.8)]
            hover:shadow-[0_8px_0_0_#666666,0_8px_0_1px_#444444,0_10px_8px_0_rgba(0,0,0,0.3),inset_0_1px_0_0_rgba(255,255,255,0.8),0_0_30px_rgba(255,255,255,0.4)]
            hover:-translate-y-1
            active:translate-y-1 active:shadow-[0_2px_0_0_#666666,0_2px_0_1px_#444444,inset_0_1px_0_0_rgba(255,255,255,0.8)]
          "
        >
          Connect Wallet
        </button>
      </div>
    )
  }

  // If options not selected
  const isReady = leverage !== null && amount !== null

  if (!isReady) {
    return (
      <div className="flex justify-center mt-2 sm:mt-4">
        <button
          disabled
          className="px-5 py-2 text-sm sm:px-6 sm:py-2.5 sm:text-base font-bold text-text-muted bg-surface border border-border rounded-xl cursor-not-allowed opacity-50"
        >
          Select Options
        </button>
      </div>
    )
  }

  // Show LONG / SHORT buttons
  const isDisabled = isTransacting || isUtilizationTooHigh

  return (
    <div className="flex flex-col items-center gap-2 mt-2 sm:mt-4">
      {isUtilizationTooHigh && (
        <div className="flex items-center gap-2 px-4 py-2 bg-negative/10 border border-negative/30 rounded-xl text-sm text-negative">
          <svg className="w-4 h-4 flex-shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
          </svg>
          <span>LP pool utilization too high ({(poolStats!.utilizationBps / 100).toFixed(1)}%). Trading paused.</span>
        </div>
      )}
      <div className="flex justify-center gap-4 sm:gap-6">
        <button
          onClick={() => handleOpenPosition('long')}
          disabled={isDisabled}
          className={`
            px-6 py-2 text-base sm:px-8 sm:py-3 sm:text-lg font-bold rounded-xl tracking-wide
            text-bg-primary bg-gradient-to-b from-[#1BE6B3] via-[#1BE6B3] to-[#15b890]
            border-t border-l border-[#4aedc7]
            transition-all duration-200
            shadow-[0_6px_0_0_#0f8a6b,0_6px_0_1px_#0a5c47,0_8px_4px_0_rgba(0,0,0,0.3),inset_0_1px_0_0_rgba(255,255,255,0.3)]
            hover:shadow-[0_8px_0_0_#0f8a6b,0_8px_0_1px_#0a5c47,0_10px_8px_0_rgba(0,0,0,0.3),inset_0_1px_0_0_rgba(255,255,255,0.3),0_0_30px_rgba(27,230,179,0.5)]
            hover:-translate-y-0.5
            active:translate-y-1 active:shadow-[0_2px_0_0_#0f8a6b,0_2px_0_1px_#0a5c47,inset_0_1px_0_0_rgba(255,255,255,0.3)]
            ${isDisabled ? 'opacity-50 cursor-not-allowed' : ''}
          `}
        >
          LONG
        </button>
        <button
          onClick={() => handleOpenPosition('short')}
          disabled={isDisabled}
          className={`
            px-6 py-2 text-base sm:px-8 sm:py-3 sm:text-lg font-bold rounded-xl tracking-wide
            text-white bg-gradient-to-b from-[#ED6265] via-[#ED6265] to-[#c94d50]
            border-t border-l border-[#f28a8c]
            transition-all duration-200
            shadow-[0_6px_0_0_#a33b3d,0_6px_0_1px_#7a2c2e,0_8px_4px_0_rgba(0,0,0,0.3),inset_0_1px_0_0_rgba(255,255,255,0.3)]
            hover:shadow-[0_8px_0_0_#a33b3d,0_8px_0_1px_#7a2c2e,0_10px_8px_0_rgba(0,0,0,0.3),inset_0_1px_0_0_rgba(255,255,255,0.3),0_0_30px_rgba(237,98,101,0.5)]
            hover:-translate-y-0.5
            active:translate-y-1 active:shadow-[0_2px_0_0_#a33b3d,0_2px_0_1px_#7a2c2e,inset_0_1px_0_0_rgba(255,255,255,0.3)]
            ${isDisabled ? 'opacity-50 cursor-not-allowed' : ''}
          `}
        >
          SHORT
        </button>
      </div>
    </div>
  )
}
