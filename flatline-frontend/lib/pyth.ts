import type { Asset } from './assets'

const HERMES_SSE_URL = 'https://hermes.pyth.network/v2/updates/price/stream'

type AssetPriceCallback = (symbol: string, price: number) => void
type ConnectionCallback = (connected: boolean) => void

interface PriceFeed {
  id: string
  price: {
    price: string
    conf: string
    expo: number
    publish_time: number
  }
  ema_price: {
    price: string
    conf: string
    expo: number
    publish_time: number
  }
}

interface SSEMessage {
  binary?: {
    data: string[]
    encoding: string
  }
  parsed?: PriceFeed[]
}

class PythPriceStream {
  private eventSource: EventSource | null = null
  private reconnectAttempts = 0
  private maxReconnectAttempts = 5
  private onAssetPriceUpdate: AssetPriceCallback | null = null
  private onConnectionChange: ConnectionCallback | null = null
  private reconnectTimeout: ReturnType<typeof setTimeout> | null = null

  // Dynamic feed-to-symbol lookup, built from assets list
  private feedIdToSymbol: Record<string, string> = {}
  private feedIds: string[] = []

  connect(assets: Asset[], onAssetPrice: AssetPriceCallback, onConnection: ConnectionCallback) {
    this.onAssetPriceUpdate = onAssetPrice
    this.onConnectionChange = onConnection
    this.updateAssets(assets)
  }

  /**
   * Update the list of assets to subscribe to.
   * Rebuilds the feed lookup and reconnects the SSE stream.
   */
  reconnect(assets: Asset[]) {
    this.updateAssets(assets)
  }

  private updateAssets(assets: Asset[]) {
    // Build feed-to-symbol lookup from the assets list
    this.feedIdToSymbol = {}
    this.feedIds = []

    for (const asset of assets) {
      if (asset.isEnabled && asset.feedId) {
        const normalizedFeedId = asset.feedId.startsWith('0x') ? asset.feedId : `0x${asset.feedId}`
        this.feedIdToSymbol[normalizedFeedId] = asset.symbol
        this.feedIds.push(normalizedFeedId)
      }
    }

    // (Re)initialize the SSE connection with the new feed IDs
    if (this.feedIds.length > 0) {
      this.initSSE()
    } else {
      console.warn('[Pyth] No enabled assets with feed IDs, not connecting')
    }
  }

  private initSSE() {
    if (this.eventSource) {
      this.eventSource.close()
    }

    if (this.feedIds.length === 0) {
      return
    }

    try {
      // Build SSE URL with all price feed IDs
      const url = new URL(HERMES_SSE_URL)
      this.feedIds.forEach(feedId => url.searchParams.append('ids[]', feedId))
      url.searchParams.append('parsed', 'true')
      url.searchParams.append('allow_unordered', 'true')
      url.searchParams.append('benchmarks_only', 'false')

      console.log('[Pyth] Connecting to SSE with', this.feedIds.length, 'feeds')

      this.eventSource = new EventSource(url.toString())

      this.eventSource.onopen = () => {
        console.log('[Pyth] SSE Connected')
        this.reconnectAttempts = 0
        this.onConnectionChange?.(true)
      }

      this.eventSource.onmessage = (event) => {
        try {
          const data: SSEMessage = JSON.parse(event.data)
          this.handleMessage(data)
        } catch (e) {
          console.error('[Pyth] Failed to parse SSE message:', e)
        }
      }

      this.eventSource.onerror = () => {
        // SSE errors are common (network drops, etc.) - just log and reconnect
        console.warn('[Pyth] SSE connection lost, reconnecting...')
        this.onConnectionChange?.(false)
        this.eventSource?.close()
        this.attemptReconnect()
      }
    } catch (error) {
      console.error('[Pyth] Failed to create EventSource:', error)
      this.attemptReconnect()
    }
  }

  private handleMessage(data: SSEMessage) {
    if (data.parsed && data.parsed.length > 0) {
      // Process all price feeds in the message
      for (const priceFeed of data.parsed) {
        if (priceFeed.price) {
          // Calculate actual price: price * 10^expo
          const rawPrice = parseInt(priceFeed.price.price, 10)
          const expo = priceFeed.price.expo
          const price = rawPrice * Math.pow(10, expo)

          // Look up which asset this feed corresponds to (normalize with 0x prefix)
          const normalizedId = priceFeed.id.startsWith('0x') ? priceFeed.id : `0x${priceFeed.id}`
          const symbol = this.feedIdToSymbol[normalizedId]
          if (symbol) {
            this.onAssetPriceUpdate?.(symbol, price)
          }
        }
      }
    }
  }

  private attemptReconnect() {
    if (this.reconnectAttempts >= this.maxReconnectAttempts) {
      console.error('[Pyth] Max reconnection attempts reached')
      return
    }

    this.reconnectAttempts++
    const delay = Math.min(1000 * Math.pow(2, this.reconnectAttempts), 30000)
    console.log(`[Pyth] Reconnecting in ${delay}ms (attempt ${this.reconnectAttempts})`)

    this.reconnectTimeout = setTimeout(() => {
      this.initSSE()
    }, delay)
  }

  disconnect() {
    if (this.reconnectTimeout) {
      clearTimeout(this.reconnectTimeout)
    }
    if (this.eventSource) {
      this.eventSource.close()
      this.eventSource = null
    }
    this.onAssetPriceUpdate = null
    this.onConnectionChange = null
  }
}

// Singleton instance
export const pythPriceStream = new PythPriceStream()
