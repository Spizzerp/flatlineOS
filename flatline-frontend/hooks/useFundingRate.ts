'use client'

import { useEffect, useRef } from 'react'
import { useStore } from '@/lib/store'
import type { FundingRateData } from '@/types'

const BACKEND_URL = (process.env.NEXT_PUBLIC_BACKEND_URL || 'http://localhost:3002').replace(/\/+$/, '')
const POLL_INTERVAL_MS = 60_000

export function useFundingRate() {
  const selectedAsset = useStore((state) => state.selectedAsset)
  const assets = useStore((state) => state.assets)
  const setFundingRate = useStore((state) => state.setFundingRate)
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null)

  useEffect(() => {
    const assetConfig = assets.find((a) => a.symbol === selectedAsset)
    if (!assetConfig) return

    const assetId = assetConfig.id

    async function fetchFundingRate() {
      try {
        const res = await fetch(`${BACKEND_URL}/pyth/funding-rate?assetId=${assetId}`)
        if (!res.ok) return
        const data: FundingRateData = await res.json()
        setFundingRate(assetId, data)
      } catch {
        // Funding rate is informational — don't break the UI
      }
    }

    fetchFundingRate()
    intervalRef.current = setInterval(fetchFundingRate, POLL_INTERVAL_MS)

    return () => {
      if (intervalRef.current) clearInterval(intervalRef.current)
    }
  }, [selectedAsset, assets, setFundingRate])
}
