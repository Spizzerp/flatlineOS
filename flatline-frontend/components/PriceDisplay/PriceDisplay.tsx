'use client'

import { useEffect, useState, useMemo } from 'react'
import { useStore } from '@/lib/store'
import { formatPrice } from '@/lib/utils'
import { LiveIndicator } from './LiveIndicator'
import { useMarketCountdown } from '@/hooks/useMarketCountdown'

export function PriceDisplay() {
  const currentPrice = useStore((state) => state.currentPrice)
  const previousPrice = useStore((state) => state.previousPrice)
  const isPriceConnected = useStore((state) => state.isPriceConnected)
  const selectedAsset = useStore((state) => state.selectedAsset)
  const setSelectedAsset = useStore((state) => state.setSelectedAsset)
  const position = useStore((state) => state.position)
  const assets = useStore((state) => state.assets)
  const setShowAssetInfo = useStore((state) => state.setShowAssetInfo)
  const [flashClass, setFlashClass] = useState('')
  const { isOpen: isMarketOpen, hours, minutes } = useMarketCountdown()

  const isDisabled = position !== null
  const currentAsset = useMemo(() => assets.find((a) => a.symbol === selectedAsset), [assets, selectedAsset])

  // Build list of enabled asset symbols for navigation
  const enabledSymbols = useMemo(() => {
    return assets.filter((a) => a.isEnabled).map((a) => a.symbol)
  }, [assets])

  // Get current asset index
  const currentIndex = enabledSymbols.indexOf(selectedAsset)

  const handlePrev = () => {
    if (isDisabled || enabledSymbols.length === 0) return
    const prevIndex = currentIndex <= 0 ? enabledSymbols.length - 1 : currentIndex - 1
    setSelectedAsset(enabledSymbols[prevIndex])
  }

  const handleNext = () => {
    if (isDisabled || enabledSymbols.length === 0) return
    const nextIndex = currentIndex >= enabledSymbols.length - 1 ? 0 : currentIndex + 1
    setSelectedAsset(enabledSymbols[nextIndex])
  }

  // Flash effect on significant price moves
  useEffect(() => {
    if (previousPrice === 0 || currentPrice === 0) return

    const change = (currentPrice - previousPrice) / previousPrice
    if (Math.abs(change) > 0.001) {
      setFlashClass(change > 0 ? 'text-positive' : 'text-negative')
      const timeout = setTimeout(() => setFlashClass(''), 150)
      return () => clearTimeout(timeout)
    }
  }, [currentPrice, previousPrice])

  const chevronClass = `
    text-2xl font-black select-none
    transition-all duration-150
    ${isDisabled
      ? 'opacity-30 cursor-not-allowed text-text-muted'
      : `cursor-pointer text-text-secondary
         hover:text-text-primary hover:-translate-y-0.5
         hover:drop-shadow-[0_0_8px_rgba(255,255,255,0.4)]
         active:translate-y-0.5`
    }
  `

  return (
    <div className="flex flex-col items-center gap-1 sm:gap-0">
      {/* Ticker — top row on mobile, inline on desktop */}
      <span className="flex items-center gap-1 sm:hidden text-sm font-medium text-text-secondary">
        {selectedAsset}
        <button
          onClick={() => setShowAssetInfo(true)}
          className="text-text-muted hover:text-text-primary transition-colors"
          aria-label="Asset info"
        >
          <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
          </svg>
        </button>
      </span>

      {/* Price row — chevrons + price (+ ticker on desktop) */}
      <div className="flex items-center justify-center gap-2 sm:gap-6">
        {/* Left Chevron */}
        <button
          onClick={handlePrev}
          disabled={isDisabled}
          className={chevronClass}
          aria-label="Previous asset"
        >
          &lt;
        </button>

        {/* Asset Label + Info — desktop only (hidden on mobile) */}
        <span className="hidden sm:flex items-center gap-1.5 text-lg font-medium text-text-secondary min-w-[40px] justify-center">
          {selectedAsset}
          <button
            onClick={() => setShowAssetInfo(true)}
            className="text-text-muted hover:text-text-primary transition-colors"
            aria-label="Asset info"
          >
            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
            </svg>
          </button>
        </span>

        {/* Price or Market Closed Countdown */}
        {isMarketOpen ? (
          <span
            className={`text-3xl sm:text-5xl md:text-6xl font-bold text-text-primary tabular-nums transition-colors duration-150 ${flashClass}`}
          >
            {currentPrice > 0 ? formatPrice(currentPrice) : '$---.---'}
          </span>
        ) : (
          <div className="flex flex-col items-center">
            <span className="text-lg sm:text-3xl font-bold text-text-secondary">
              Markets Open
            </span>
            <span className="text-xl sm:text-4xl font-bold text-text-primary tabular-nums">
              {hours}h {minutes}m
            </span>
          </div>
        )}

        {/* Live Indicator — desktop only (hidden on mobile) */}
        <span className="hidden sm:block">
          <LiveIndicator isConnected={isPriceConnected && isMarketOpen} />
        </span>

        {/* Right Chevron */}
        <button
          onClick={handleNext}
          disabled={isDisabled}
          className={chevronClass}
          aria-label="Next asset"
        >
          &gt;
        </button>
      </div>

      {/* Live Indicator — bottom row on mobile */}
      <span className="sm:hidden">
        <LiveIndicator isConnected={isPriceConnected && isMarketOpen} />
      </span>

    </div>
  )
}
