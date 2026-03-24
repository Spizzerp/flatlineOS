'use client'

import { useStore } from '@/lib/store'
import type { LeverageTier } from '@/types'

const LEVERAGE_OPTIONS: LeverageTier[] = [100, 500, 1000]

export function LeverageSelector({ disabled: externalDisabled }: { disabled?: boolean } = {}) {
  const leverage = useStore((state) => state.leverage)
  const setLeverage = useStore((state) => state.setLeverage)
  const position = useStore((state) => state.position)

  const isDisabled = externalDisabled ?? (position !== null)

  return (
    <div className="flex gap-3 sm:gap-4">
      {LEVERAGE_OPTIONS.map((option) => {
        const isSelected = leverage === option
        return (
          <button
            key={option}
            onClick={() => !isDisabled && setLeverage(option)}
            disabled={isDisabled}
            className={`
              px-3 py-1.5 text-sm sm:px-5 sm:py-2.5 sm:text-base font-bold rounded-xl tracking-wide
              transition-all duration-200
              ${isDisabled ? 'cursor-not-allowed opacity-50' : 'cursor-pointer'}
              ${
                isSelected
                  ? `text-bg-primary bg-gradient-to-b from-white via-white to-gray-200
                     border-t border-l border-white/80
                     -translate-y-0.5
                     shadow-[0_8px_0_0_#666666,0_8px_0_1px_#444444,0_10px_8px_0_rgba(0,0,0,0.3),inset_0_1px_0_0_rgba(255,255,255,0.8),0_0_30px_rgba(255,255,255,0.4)]`
                  : `text-text-secondary bg-surface border border-border
                     shadow-[0_4px_0_0_#222222,0_4px_0_1px_#111111]
                     hover:text-text-primary hover:-translate-y-0.5
                     hover:shadow-[0_6px_0_0_#333333,0_6px_0_1px_#222222,0_0_15px_rgba(255,255,255,0.1)]
                     active:translate-y-0.5 active:shadow-[0_1px_0_0_#222222]`
              }
            `}
          >
            {option}x
          </button>
        )
      })}
    </div>
  )
}
