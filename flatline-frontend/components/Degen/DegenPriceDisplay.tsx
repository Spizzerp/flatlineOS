'use client'

import { useMemo } from 'react'
import { useStore } from '@/lib/store'
import { formatPrice } from '@/lib/utils'
import { getAssetColor } from '@/lib/colors'
import type { PositionSide } from '@/types'

function DegenSlotColumn({ index }: { index: 0 | 1 | 2 }) {
  const slot = useStore((s) => s.degenSlots[index])
  const assets = useStore((s) => s.assets)
  const assetPrices = useStore((s) => s.assetPrices)
  const isPriceConnected = useStore((s) => s.isPriceConnected)
  const degenPositions = useStore((s) => s.degenPositions)
  const setDegenSlotAsset = useStore((s) => s.setDegenSlotAsset)
  const setDegenSlotSide = useStore((s) => s.setDegenSlotSide)
  const setShowAssetInfo = useStore((s) => s.setShowAssetInfo)

  const hasAnyPosition = degenPositions.some((p) => p !== null)
  const price = assetPrices[slot.asset]
  const color = getAssetColor(slot.asset, index)

  const enabledSymbols = useMemo(() => {
    return assets.filter((a) => a.isEnabled).map((a) => a.symbol)
  }, [assets])

  const currentIndex = enabledSymbols.indexOf(slot.asset)

  const handlePrev = () => {
    if (hasAnyPosition || enabledSymbols.length === 0) return
    const prevIndex = currentIndex <= 0 ? enabledSymbols.length - 1 : currentIndex - 1
    setDegenSlotAsset(index, enabledSymbols[prevIndex])
  }

  const handleNext = () => {
    if (hasAnyPosition || enabledSymbols.length === 0) return
    const nextIndex = currentIndex >= enabledSymbols.length - 1 ? 0 : currentIndex + 1
    setDegenSlotAsset(index, enabledSymbols[nextIndex])
  }

  const toggleSide = () => {
    if (hasAnyPosition) return
    setDegenSlotSide(index, slot.side === 'long' ? 'short' : 'long')
  }

  const chevronClassMobile = `
    text-lg font-black select-none transition-all duration-150
    ${hasAnyPosition
      ? 'opacity-30 cursor-not-allowed text-text-muted'
      : 'cursor-pointer text-text-secondary hover:text-text-primary hover:-translate-y-0.5 active:translate-y-0.5'
    }
  `

  const chevronClassDesktop = `
    text-2xl font-black select-none transition-all duration-150
    ${hasAnyPosition
      ? 'opacity-30 cursor-not-allowed text-text-muted'
      : 'cursor-pointer text-text-secondary hover:text-text-primary hover:-translate-y-0.5 active:translate-y-0.5'
    }
  `

  const formattedPrice = price != null && price > 0 ? formatPrice(price) : '$---.---'

  const sideButton = (side: PositionSide, label: string, size: 'sm' | 'lg' = 'sm') => {
    const isSelected = slot.side === side
    const isLong = side === 'long'

    // Match regular mode's 3D raised button style
    const selectedClass = isLong
      ? `text-bg-primary bg-gradient-to-b from-[#1BE6B3] via-[#1BE6B3] to-[#15b890]
         border-t border-l border-[#4aedc7]
         shadow-[0_3px_0_0_#0f8a6b,0_3px_0_1px_#0a5c47,0_4px_2px_0_rgba(0,0,0,0.3),inset_0_1px_0_0_rgba(255,255,255,0.3)]
         hover:shadow-[0_4px_0_0_#0f8a6b,0_4px_0_1px_#0a5c47,0_5px_4px_0_rgba(0,0,0,0.3),inset_0_1px_0_0_rgba(255,255,255,0.3)]
         hover:-translate-y-px active:translate-y-0.5
         active:shadow-[0_1px_0_0_#0f8a6b,0_1px_0_1px_#0a5c47,inset_0_1px_0_0_rgba(255,255,255,0.3)]`
      : `text-white bg-gradient-to-b from-[#ED6265] via-[#ED6265] to-[#c94d50]
         border-t border-l border-[#f28a8c]
         shadow-[0_3px_0_0_#a33b3d,0_3px_0_1px_#7a2c2e,0_4px_2px_0_rgba(0,0,0,0.3),inset_0_1px_0_0_rgba(255,255,255,0.3)]
         hover:shadow-[0_4px_0_0_#a33b3d,0_4px_0_1px_#7a2c2e,0_5px_4px_0_rgba(0,0,0,0.3),inset_0_1px_0_0_rgba(255,255,255,0.3)]
         hover:-translate-y-px active:translate-y-0.5
         active:shadow-[0_1px_0_0_#a33b3d,0_1px_0_1px_#7a2c2e,inset_0_1px_0_0_rgba(255,255,255,0.3)]`

    const unselectedClass = `text-text-secondary bg-surface border border-border
         shadow-[0_3px_0_0_#222222,0_3px_0_1px_#111111]
         hover:text-text-primary hover:-translate-y-px
         hover:shadow-[0_4px_0_0_#333333,0_4px_0_1px_#222222,0_0_10px_rgba(255,255,255,0.05)]
         active:translate-y-0.5 active:shadow-[0_1px_0_0_#222222]`

    const sizeClass = size === 'lg'
      ? 'px-4 py-1 text-xs'
      : 'px-2 py-0.5 text-[10px]'

    return (
      <button
        onClick={() => { if (!hasAnyPosition) setDegenSlotSide(index, side) }}
        disabled={hasAnyPosition}
        className={`
          ${sizeClass} font-bold rounded-lg tracking-wide transition-all duration-150
          ${hasAnyPosition ? 'cursor-not-allowed opacity-50' : 'cursor-pointer'}
          ${isSelected ? selectedClass : unselectedClass}
        `}
      >
        {label}
      </button>
    )
  }

  const infoButton = (size: 'sm' | 'lg' = 'sm') => (
    <button
      onClick={() => setShowAssetInfo(true, slot.asset)}
      className="text-text-muted hover:text-text-primary transition-colors"
      aria-label="Asset info"
    >
      <svg className={size === 'lg' ? 'w-4 h-4' : 'w-3 h-3'} fill="none" viewBox="0 0 24 24" stroke="currentColor">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
      </svg>
    </button>
  )

  return (
    <>
      {/* Mobile: horizontal row */}
      <div className="flex sm:hidden items-center gap-2 w-full">
        <button
          onClick={handlePrev}
          disabled={hasAnyPosition}
          className={chevronClassMobile}
          aria-label="Previous asset"
        >
          &lt;
        </button>
        <span className="text-sm font-bold tracking-wide shrink-0" style={{ color }}>
          {slot.asset}
        </span>
        {infoButton('sm')}
        <span className="flex-1 text-center text-base font-bold text-text-primary tabular-nums">
          {formattedPrice}
        </span>
        <div className="flex gap-1 shrink-0">
          {sideButton('long', 'LONG', 'sm')}
          {sideButton('short', 'SHORT', 'sm')}
        </div>
        <button
          onClick={handleNext}
          disabled={hasAnyPosition}
          className={chevronClassMobile}
          aria-label="Next asset"
        >
          &gt;
        </button>
      </div>

      {/* Desktop: vertical column (sm+) */}
      <div className="hidden sm:flex flex-col items-center gap-2">
        {/* Asset label */}
        <div className="flex items-center gap-1.5">
          <span className="text-lg font-bold tracking-wide" style={{ color }}>
            {slot.asset}
          </span>
          {infoButton('lg')}
        </div>

        {/* Chevron nav + price */}
        <div className="flex items-center gap-3">
          <button
            onClick={handlePrev}
            disabled={hasAnyPosition}
            className={chevronClassDesktop}
            aria-label="Previous asset"
          >
            &lt;
          </button>
          <span className="text-3xl font-bold text-text-primary tabular-nums min-w-[140px] text-center">
            {formattedPrice}
          </span>
          <button
            onClick={handleNext}
            disabled={hasAnyPosition}
            className={chevronClassDesktop}
            aria-label="Next asset"
          >
            &gt;
          </button>
        </div>

        {/* LONG / SHORT toggle */}
        <div className="flex gap-2">
          {sideButton('long', 'LONG', 'lg')}
          {sideButton('short', 'SHORT', 'lg')}
        </div>
      </div>
    </>
  )
}

export function DegenPriceDisplay() {
  return (
    <div className="flex flex-col items-center gap-2">
      <div className="flex flex-col gap-2 sm:grid sm:grid-cols-3 sm:gap-16 w-full max-w-4xl mx-auto px-4">
        <DegenSlotColumn index={0} />
        <DegenSlotColumn index={1} />
        <DegenSlotColumn index={2} />
      </div>
    </div>
  )
}
