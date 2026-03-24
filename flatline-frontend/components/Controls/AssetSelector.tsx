'use client'

import { useState, useMemo } from 'react'
import { useStore } from '@/lib/store'
import { isMarketOpen } from '@/lib/market-hours'
import type { Asset, AssetCategory } from '@/lib/assets'

const CATEGORY_ORDER: AssetCategory[] = ['Crypto', 'Equity', 'Commodity', 'Forex', 'Index']

const CATEGORY_LABELS: Record<AssetCategory, string> = {
  Crypto: 'Crypto',
  Equity: 'Equities',
  Commodity: 'Commodities',
  Forex: 'Forex',
  Index: 'Indices',
}

export function AssetSelector() {
  const selectedAsset = useStore((state) => state.selectedAsset)
  const setSelectedAsset = useStore((state) => state.setSelectedAsset)
  const assetPrices = useStore((state) => state.assetPrices)
  const position = useStore((state) => state.position)
  const assets = useStore((state) => state.assets)

  const isDisabled = position !== null

  // Group assets by category
  const groupedAssets = useMemo(() => {
    const groups: Partial<Record<AssetCategory, Asset[]>> = {}
    for (const asset of assets) {
      if (!asset.isEnabled) continue
      if (!groups[asset.category]) {
        groups[asset.category] = []
      }
      groups[asset.category]!.push(asset)
    }
    return groups
  }, [assets])

  // Get the categories that have assets, in order
  const activeCategories = useMemo(() => {
    return CATEGORY_ORDER.filter((cat) => groupedAssets[cat] && groupedAssets[cat]!.length > 0)
  }, [groupedAssets])

  // Default to first category with assets
  const [activeTab, setActiveTab] = useState<AssetCategory>('Crypto')

  // If there are no assets loaded yet, show a loading state
  if (assets.length === 0) {
    return (
      <div className="flex gap-4">
        <div className="px-5 py-3 text-lg font-bold rounded-xl text-text-muted animate-pulse">
          Loading assets...
        </div>
      </div>
    )
  }

  // If only one category, don't show tabs
  const showTabs = activeCategories.length > 1
  const currentCategory = activeCategories.includes(activeTab) ? activeTab : activeCategories[0]
  const currentAssets = groupedAssets[currentCategory] || []

  return (
    <div className="flex flex-col gap-3">
      {/* Category tabs */}
      {showTabs && (
        <div className="flex gap-2 justify-center">
          {activeCategories.map((cat) => (
            <button
              key={cat}
              onClick={() => setActiveTab(cat)}
              className={`
                px-3 py-1 text-xs font-medium rounded-lg tracking-wide
                transition-all duration-150
                ${currentCategory === cat
                  ? 'text-text-primary bg-surface border border-border'
                  : 'text-text-muted hover:text-text-secondary'
                }
              `}
            >
              {CATEGORY_LABELS[cat]}
            </button>
          ))}
        </div>
      )}

      {/* Asset buttons - scrollable for many assets */}
      <div className="flex gap-4 overflow-x-auto pb-1 scrollbar-hide justify-center">
        {currentAssets.map((asset) => {
          const isSelected = selectedAsset === asset.symbol
          const price = assetPrices[asset.symbol]
          const marketOpen = isMarketOpen(asset)
          const isAssetDisabled = isDisabled || !marketOpen

          return (
            <button
              key={asset.id}
              onClick={() => !isAssetDisabled && setSelectedAsset(asset.symbol)}
              disabled={isAssetDisabled}
              className={`
                px-5 py-3 text-lg font-bold rounded-xl tracking-wide
                transition-all duration-200 min-w-[100px] flex-shrink-0 relative
                ${isAssetDisabled ? 'cursor-not-allowed opacity-50' : 'cursor-pointer'}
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
              {/* Market status indicator */}
              {asset.marketHours.hasMarketHours && (
                <span
                  className={`absolute top-1.5 right-1.5 w-2 h-2 rounded-full ${
                    marketOpen ? 'bg-green-500' : 'bg-red-500'
                  }`}
                  title={marketOpen ? 'Market open' : 'Market closed'}
                />
              )}
              <div>{asset.symbol}</div>
              {price !== null && price !== undefined && (
                <div className={`text-xs font-normal mt-0.5 ${isSelected ? 'text-gray-600' : 'text-text-muted'}`}>
                  ${price.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                </div>
              )}
            </button>
          )
        })}
      </div>
    </div>
  )
}
