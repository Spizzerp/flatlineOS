'use client'

import { useStore } from '@/lib/store'
import { LeverageSelector } from '@/components/Controls/LeverageSelector'
import { AmountSelector } from '@/components/Controls/AmountSelector'
import { formatPnL } from '@/lib/utils'

export function DegenControlPanel() {
  const isWalletConnected = useStore((s) => s.isWalletConnected)
  const leverage = useStore((s) => s.leverage)
  const amount = useStore((s) => s.amount)
  const degenPositions = useStore((s) => s.degenPositions)
  const degenPnL = useStore((s) => s.degenPnL)
  const transactionState = useStore((s) => s.transactionState)
  const degenSlots = useStore((s) => s.degenSlots)
  const assets = useStore((s) => s.assets)
  const setShowWallet = useStore((s) => s.setShowWallet)
  const setPendingAction = useStore((s) => s.setPendingAction)
  const setShowConfirmModal = useStore((s) => s.setShowConfirmModal)

  const hasAnyPosition = degenPositions.some((p) => p !== null)
  const isTransacting = ['building', 'awaiting_signature', 'sending', 'confirming'].includes(transactionState.status)
  const isReady = leverage !== null && amount !== null

  // Calculate total PnL across all degen positions
  let totalPnL = 0
  for (let i = 0; i < 3; i++) {
    const pnl = degenPnL[`${i}`]
    if (pnl) totalPnL += pnl.pnl
  }

  const handleOpen = () => {
    if (!leverage || !amount || isTransacting) return

    // Build degen open action
    const positions = degenSlots.map((slot, i) => {
      const assetConfig = assets.find((a) => a.symbol === slot.asset)
      return {
        assetId: assetConfig?.id ?? 0,
        side: slot.side,
        size: amount,
        leverage,
        nonce: i,
      }
    })

    setPendingAction({
      type: 'open_position',
      side: 'long', // placeholder - degen uses per-slot sides
      size: amount,
      leverage,
      nonce: 0,
      // Store degen positions data in assetSymbol as JSON for the confirm modal
      assetSymbol: `DEGEN:${JSON.stringify(positions)}`,
    })
    setShowConfirmModal(true)
  }

  const handleCloseAll = () => {
    if (isTransacting) return

    setPendingAction({
      type: 'close_position',
      nonce: 0,
      assetSymbol: 'DEGEN:close',
    })
    setShowConfirmModal(true)
  }

  if (!isWalletConnected) {
    return (
      <div className="flex flex-col items-center gap-3 sm:gap-6 px-4 py-2 sm:p-6">
        <button
          onClick={() => setShowWallet(true)}
          className="
            px-6 py-2 text-base sm:px-8 sm:py-3 sm:text-lg font-bold rounded-xl tracking-wide
            text-bg-primary bg-gradient-to-b from-white via-white to-gray-200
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

  return (
    <div className="flex flex-col items-center gap-3 sm:gap-6 px-4 py-2 sm:p-6">
      {/* Amount + Leverage selectors */}
      <AmountSelector disabled={hasAnyPosition} />
      <LeverageSelector disabled={hasAnyPosition} />

      {/* Action buttons */}
      {hasAnyPosition ? (
        <div className="flex justify-center mt-2 sm:mt-4">
          <button
            onClick={handleCloseAll}
            disabled={isTransacting}
            className={`
              px-6 py-2 text-base sm:px-8 sm:py-3 sm:text-lg font-bold rounded-xl tracking-wide
              text-white bg-gradient-to-b from-[#ED6265] via-[#ED6265] to-[#c94d50]
              border-t border-l border-[#f28a8c]
              transition-all duration-200
              shadow-[0_6px_0_0_#a33b3d,0_6px_0_1px_#7a2c2e,0_8px_4px_0_rgba(0,0,0,0.3),inset_0_1px_0_0_rgba(255,255,255,0.3)]
              hover:shadow-[0_8px_0_0_#a33b3d,0_8px_0_1px_#7a2c2e,0_10px_8px_0_rgba(0,0,0,0.3),inset_0_1px_0_0_rgba(255,255,255,0.3),0_0_30px_rgba(237,98,101,0.5)]
              hover:-translate-y-0.5
              active:translate-y-1 active:shadow-[0_2px_0_0_#a33b3d,0_2px_0_1px_#7a2c2e,inset_0_1px_0_0_rgba(255,255,255,0.3)]
              ${isTransacting ? 'opacity-50 cursor-not-allowed' : ''}
            `}
          >
            {isTransacting ? 'Processing...' : `CLOSE ALL (${formatPnL(totalPnL)})`}
          </button>
        </div>
      ) : isReady ? (
        <div className="flex justify-center mt-2 sm:mt-4">
          <button
            onClick={handleOpen}
            disabled={isTransacting}
            className={`
              px-8 py-2 text-base sm:px-10 sm:py-3 sm:text-lg font-bold rounded-xl tracking-wide
              text-bg-primary bg-gradient-to-b from-white via-white to-gray-200
              border-t border-l border-white/80
              transition-all duration-200
              shadow-[0_8px_0_0_#666666,0_8px_0_1px_#444444,0_10px_8px_0_rgba(0,0,0,0.3),inset_0_1px_0_0_rgba(255,255,255,0.8),0_0_30px_rgba(255,255,255,0.4)]
              hover:shadow-[0_10px_0_0_#666666,0_10px_0_1px_#444444,0_12px_10px_0_rgba(0,0,0,0.3),inset_0_1px_0_0_rgba(255,255,255,0.8),0_0_40px_rgba(255,255,255,0.5)]
              hover:-translate-y-1
              active:translate-y-1 active:shadow-[0_2px_0_0_#666666,0_2px_0_1px_#444444,inset_0_1px_0_0_rgba(255,255,255,0.8)]
              ${isTransacting ? 'opacity-50 cursor-not-allowed' : ''}
            `}
          >
            {isTransacting ? 'Processing...' : 'OPEN 3 POSITIONS'}
          </button>
        </div>
      ) : (
        <div className="flex justify-center mt-2 sm:mt-4">
          <button
            disabled
            className="px-5 py-2 text-sm sm:px-6 sm:py-2.5 sm:text-base font-bold text-text-muted bg-surface border border-border rounded-xl cursor-not-allowed opacity-50"
          >
            Select Options
          </button>
        </div>
      )}
    </div>
  )
}
