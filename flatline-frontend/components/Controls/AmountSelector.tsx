'use client'

import { useState, useRef, useEffect } from 'react'
import { useStore } from '@/lib/store'
import { useUserStats } from '@/hooks/useUserStats'
import { AMOUNT_TO_MICRO_USD } from '@/lib/constants'
import type { AmountTier } from '@/types'

const ALL_AMOUNTS: AmountTier[] = [1, 5, 10, 15, 20, 25, 50]

export function AmountSelector({ disabled: externalDisabled }: { disabled?: boolean } = {}) {
  const amount = useStore((state) => state.amount)
  const setAmount = useStore((state) => state.setAmount)
  const position = useStore((state) => state.position)
  const isWalletConnected = useStore((state) => state.isWalletConnected)

  const { stats } = useUserStats()

  const isDisabled = externalDisabled ?? (position !== null)

  const isUnlocked = (tier: AmountTier): boolean => {
    const microUsd = AMOUNT_TO_MICRO_USD[tier]
    if (!microUsd) return false
    return microUsd <= stats.maxAllowedSize
  }

  // Tooltip state for locked amounts
  const [tooltipAnchor, setTooltipAnchor] = useState<HTMLButtonElement | null>(null)
  const tooltipTimeoutRef = useRef<NodeJS.Timeout | null>(null)

  const showTooltip = (el: HTMLButtonElement) => {
    if (tooltipTimeoutRef.current) clearTimeout(tooltipTimeoutRef.current)
    setTooltipAnchor(el)
  }

  const hideTooltip = () => {
    tooltipTimeoutRef.current = setTimeout(() => setTooltipAnchor(null), 150)
  }

  // Clean up timeout on unmount
  useEffect(() => {
    return () => {
      if (tooltipTimeoutRef.current) clearTimeout(tooltipTimeoutRef.current)
    }
  }, [])

  // Build tooltip text
  const tooltipText = !isWalletConnected
    ? 'Connect wallet to unlock'
    : stats.nextTier
      ? `${stats.nextTier.winsNeeded} win${stats.nextTier.winsNeeded !== 1 ? 's' : ''} to ${stats.nextTier.name}`
      : null

  const unlockedAmounts = ALL_AMOUNTS.filter((o) => isUnlocked(o))
  const lockedAmounts = ALL_AMOUNTS.filter((o) => !isUnlocked(o))

  const renderButton = (option: AmountTier) => {
    const unlocked = isUnlocked(option)
    const isSelected = amount === option
    const canClick = !isDisabled && unlocked

    return (
      <button
        key={option}
        onClick={() => canClick && setAmount(option)}
        onMouseEnter={!unlocked ? (e) => showTooltip(e.currentTarget) : undefined}
        onMouseLeave={!unlocked ? () => hideTooltip() : undefined}
        onTouchStart={!unlocked ? (e) => showTooltip(e.currentTarget) : undefined}
        disabled={isDisabled || !unlocked}
        className={`
          relative px-3 py-1.5 text-sm sm:px-4 sm:py-2 sm:text-base font-bold rounded-xl tracking-wide
          transition-all duration-200
          ${!unlocked
            ? 'cursor-not-allowed opacity-40 text-text-secondary bg-surface border border-border'
            : isDisabled
              ? 'cursor-not-allowed opacity-50 text-text-secondary bg-surface border border-border'
              : isSelected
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
        ${option}
        {!unlocked && (
          <span className="absolute -top-1 -right-1 text-[10px]">
            <svg
              xmlns="http://www.w3.org/2000/svg"
              viewBox="0 0 16 16"
              fill="currentColor"
              className="w-3 h-3 text-text-secondary"
            >
              <path
                fillRule="evenodd"
                d="M8 1a3.5 3.5 0 0 0-3.5 3.5V7A1.5 1.5 0 0 0 3 8.5v5A1.5 1.5 0 0 0 4.5 15h7a1.5 1.5 0 0 0 1.5-1.5v-5A1.5 1.5 0 0 0 11.5 7V4.5A3.5 3.5 0 0 0 8 1Zm2 6V4.5a2 2 0 1 0-4 0V7h4Z"
                clipRule="evenodd"
              />
            </svg>
          </span>
        )}
      </button>
    )
  }

  return (
    <div className="relative">
      {/* Mobile: unlocked row, then locked row. Desktop: single row */}
      <div className="sm:hidden space-y-3">
        <div className="flex flex-wrap justify-center gap-3">
          {unlockedAmounts.map(renderButton)}
        </div>
        {lockedAmounts.length > 0 && (
          <div className="flex flex-wrap justify-center gap-3">
            {lockedAmounts.map(renderButton)}
          </div>
        )}
      </div>
      <div className="hidden sm:flex flex-wrap gap-3">
        {ALL_AMOUNTS.map(renderButton)}
      </div>

      {/* Streak tooltip — appears above hovered/tapped locked amount */}
      {tooltipAnchor && tooltipText && (
        <LockedTooltip anchor={tooltipAnchor} text={tooltipText} />
      )}
    </div>
  )
}

function LockedTooltip({ anchor, text }: { anchor: HTMLButtonElement; text: string }) {
  const [style, setStyle] = useState<React.CSSProperties>({ opacity: 0 })
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const tooltip = ref.current
    if (!tooltip) return

    const anchorRect = anchor.getBoundingClientRect()
    const parent = anchor.closest('.relative')
    if (!parent) return
    const parentRect = parent.getBoundingClientRect()

    const tooltipW = tooltip.offsetWidth
    let left = anchorRect.left - parentRect.left + anchorRect.width / 2 - tooltipW / 2
    const top = anchorRect.top - parentRect.top - tooltip.offsetHeight - 6

    // Clamp horizontal so it doesn't overflow
    left = Math.max(0, Math.min(left, parentRect.width - tooltipW))

    setStyle({ left, top, opacity: 1 })
  }, [anchor])

  return (
    <div
      ref={ref}
      className="absolute z-30 px-2.5 py-1.5 text-xs text-text-primary bg-surface border border-border rounded-lg shadow-lg whitespace-nowrap transition-opacity duration-150"
      style={style}
    >
      {text}
      {/* Arrow */}
      <div className="absolute left-1/2 -translate-x-1/2 -bottom-1 w-2 h-2 bg-surface border-r border-b border-border rotate-45" />
    </div>
  )
}
