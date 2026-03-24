'use client'

import { useStore } from '@/lib/store'
import { LeverageSelector } from './LeverageSelector'
import { AmountSelector } from './AmountSelector'
import { PositionButtons } from './PositionButtons'
import { GridBudgetSelector } from './GridBudgetSelector'

export function ControlPanel() {
  const isWalletConnected = useStore((state) => state.isWalletConnected)
  const gridMode = useStore((state) => state.gridMode)

  return (
    <div className="flex flex-col items-center gap-8 sm:gap-6 px-4 py-2 sm:p-6">
      {isWalletConnected && (
        <>
          <AmountSelector />
          <LeverageSelector />
          {gridMode && <GridBudgetSelector />}
        </>
      )}
      <PositionButtons />
    </div>
  )
}
