'use client'

import { useStore } from '@/lib/store'

export function FundingRateBadge() {
  const selectedAsset = useStore((state) => state.selectedAsset)
  const assets = useStore((state) => state.assets)
  const fundingRates = useStore((state) => state.fundingRates)
  const position = useStore((state) => state.position)

  const assetConfig = assets.find((a) => a.symbol === selectedAsset)
  if (!assetConfig) return null

  const fundingData = fundingRates[assetConfig.id]
  if (!fundingData || fundingData.currentRateBps === 0) return null

  const rateBps = fundingData.currentRateBps
  const ratePercent = Math.abs(rateBps) / 100
  const longsPayLabel = rateBps > 0 ? 'L pay' : 'S pay'

  // Color: red if rate costs the current position side, green otherwise
  let colorClass = 'text-text-muted'
  if (position) {
    const costsCurrent =
      (position.side === 'long' && rateBps > 0) ||
      (position.side === 'short' && rateBps < 0)
    colorClass = costsCurrent ? 'text-negative' : 'text-positive'
  }

  return (
    <span className={`text-xs font-mono ${colorClass}`}>
      Funding: {rateBps > 0 ? '+' : '-'}{ratePercent.toFixed(3)}% ({longsPayLabel})
    </span>
  )
}
