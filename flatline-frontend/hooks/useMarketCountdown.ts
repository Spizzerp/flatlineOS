import { useState, useEffect } from 'react'
import { useStore } from '@/lib/store'
import { isMarketOpen, getTimeUntilMarketOpen } from '@/lib/market-hours'

interface MarketCountdown {
  isOpen: boolean
  hours: number
  minutes: number
}

export function useMarketCountdown(): MarketCountdown {
  const selectedAsset = useStore((state) => state.selectedAsset)
  const assets = useStore((state) => state.assets)

  const [countdown, setCountdown] = useState<MarketCountdown>({
    isOpen: true,
    hours: 0,
    minutes: 0,
  })

  useEffect(() => {
    const asset = assets.find((a) => a.symbol === selectedAsset)
    if (!asset) return

    const update = () => {
      const open = isMarketOpen(asset)
      const time = getTimeUntilMarketOpen(asset)
      setCountdown({
        isOpen: open,
        hours: time?.hours ?? 0,
        minutes: time?.minutes ?? 0,
      })
    }

    update() // Evaluate immediately
    const interval = setInterval(update, 60_000)
    return () => clearInterval(interval)
  }, [selectedAsset, assets])

  return countdown
}
