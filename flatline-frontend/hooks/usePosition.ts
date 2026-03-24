'use client'

import { useStore } from '@/lib/store'

export function usePosition() {
  const position = useStore((state) => state.position)
  const positionState = useStore((state) => state.positionState)
  const currentPnL = useStore((state) => state.currentPnL)
  const currentPnLPercent = useStore((state) => state.currentPnLPercent)
  const openPosition = useStore((state) => state.openPosition)
  const closePosition = useStore((state) => state.closePosition)

  return {
    position,
    positionState,
    currentPnL,
    currentPnLPercent,
    openPosition,
    closePosition,
  }
}
