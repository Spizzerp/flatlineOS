'use client'

import { useEffect, useRef } from 'react'
import { useStore } from '@/lib/store'
import { pythPriceStream } from '@/lib/pyth'

export function usePythPrice() {
  const updateAssetPrice = useStore((state) => state.updateAssetPrice)
  const setIsPriceConnected = useStore((state) => state.setIsPriceConnected)
  const currentPrice = useStore((state) => state.currentPrice)
  const isPriceConnected = useStore((state) => state.isPriceConnected)
  const selectedAsset = useStore((state) => state.selectedAsset)
  const assetPrices = useStore((state) => state.assetPrices)
  const assets = useStore((state) => state.assets)

  // Track previous assets list to detect changes
  const prevAssetsRef = useRef(assets)

  useEffect(() => {
    if (assets.length === 0) return

    // Connect with the current assets list
    pythPriceStream.connect(
      assets,
      (symbol, price) => updateAssetPrice(symbol, price),
      (connected) => setIsPriceConnected(connected)
    )

    prevAssetsRef.current = assets

    return () => {
      pythPriceStream.disconnect()
    }
  }, [assets, updateAssetPrice, setIsPriceConnected])

  // Reconnect when assets list changes after initial connect
  useEffect(() => {
    if (assets.length > 0 && prevAssetsRef.current !== assets && prevAssetsRef.current.length > 0) {
      pythPriceStream.reconnect(assets)
      prevAssetsRef.current = assets
    }
  }, [assets])

  return { currentPrice, isPriceConnected, selectedAsset, assetPrices }
}
