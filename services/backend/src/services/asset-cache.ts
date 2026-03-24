import { Connection, PublicKey } from '@solana/web3.js'
import { config } from '../config.js'
import {
  PROGRAM_ID,
  deriveAssetRegistryPDA,
  deriveAssetConfigPDA,
} from '../lib/constants.js'

// AssetConfig account data layout (after 8-byte discriminator):
// asset_id: u16 (2)
// feed_id: [u8; 32] (32)
// symbol: [u8; 8] (8)
// name: [u8; 32] (32)
// category: u8 (1)
// is_enabled: bool (1)
// max_exposure_bps: u16 (2)
// trading_fee_bps_override: u16 (2)
// max_leverage: u16 (2)
// max_confidence_bps: u16 (2)
// market_hours: { has_market_hours: bool (1), open_hour: u8 (1), close_hour: u8 (1), trading_days: u8 (1) } (4)
// created_at: i64 (8)
// updated_at: i64 (8)
// bump: u8 (1)
// _reserved: [u8; 32] (32)

const DISCRIMINATOR_SIZE = 8
const ASSET_CONFIG_DATA_SIZE =
  2 + 32 + 8 + 32 + 1 + 1 + 2 + 2 + 2 + 2 + 4 + 8 + 8 + 1 + 32 // = 137
const ASSET_CONFIG_ACCOUNT_SIZE = DISCRIMINATOR_SIZE + ASSET_CONFIG_DATA_SIZE

// AssetRegistry account data layout (after 8-byte discriminator):
// total_assets: u16 (2)
// next_asset_id: u16 (2)
// enabled_assets: u16 (2)
// bump: u8 (1)
// _reserved: [u8; 64] (64)

const ASSET_REGISTRY_DATA_SIZE = 2 + 2 + 2 + 1 + 64 // = 71

export interface CachedAsset {
  assetId: number
  feedId: string  // hex with 0x prefix
  symbol: string
  name: string
  category: number
  isEnabled: boolean
  maxExposureBps: number
  tradingFeeBpsOverride: number
  maxLeverage: number
  maxConfidenceBps: number
  marketHours: {
    hasMarketHours: boolean
    openHour: number
    closeHour: number
    tradingDays: number
  }
  // Phase 1: Spread
  spreadBpsOverride: number
}

interface AssetRegistryData {
  totalAssets: number
  nextAssetId: number
  enabledAssets: number
}

function parseAssetConfig(data: Buffer): CachedAsset {
  let offset = DISCRIMINATOR_SIZE

  const assetId = data.readUInt16LE(offset)
  offset += 2

  const feedIdBytes = data.subarray(offset, offset + 32)
  const feedId = '0x' + Buffer.from(feedIdBytes).toString('hex')
  offset += 32

  const symbolBytes = data.subarray(offset, offset + 8)
  const symbol = Buffer.from(symbolBytes).toString('utf-8').replace(/\0+$/, '')
  offset += 8

  const nameBytes = data.subarray(offset, offset + 32)
  const name = Buffer.from(nameBytes).toString('utf-8').replace(/\0+$/, '')
  offset += 32

  const category = data.readUInt8(offset)
  offset += 1

  const isEnabled = data.readUInt8(offset) !== 0
  offset += 1

  const maxExposureBps = data.readUInt16LE(offset)
  offset += 2

  const tradingFeeBpsOverride = data.readUInt16LE(offset)
  offset += 2

  const maxLeverage = data.readUInt16LE(offset)
  offset += 2

  const maxConfidenceBps = data.readUInt16LE(offset)
  offset += 2

  const hasMarketHours = data.readUInt8(offset) !== 0
  offset += 1

  const openHour = data.readUInt8(offset)
  offset += 1

  const closeHour = data.readUInt8(offset)
  offset += 1

  const tradingDays = data.readUInt8(offset)
  offset += 1

  // created_at: i64 (8)
  offset += 8
  // updated_at: i64 (8)
  offset += 8
  // bump: u8 (1)
  offset += 1

  // Phase 1: spread_bps_override: u16 (2)
  const spreadBpsOverride = data.readUInt16LE(offset)
  // remaining: last_fee_adjustment (8) + _reserved (22) not needed for cache

  return {
    assetId,
    feedId,
    symbol,
    name,
    category,
    isEnabled,
    maxExposureBps,
    tradingFeeBpsOverride,
    maxLeverage,
    maxConfidenceBps,
    marketHours: {
      hasMarketHours,
      openHour,
      closeHour,
      tradingDays,
    },
    spreadBpsOverride,
  }
}

function parseAssetRegistry(data: Buffer): AssetRegistryData {
  let offset = DISCRIMINATOR_SIZE

  const totalAssets = data.readUInt16LE(offset)
  offset += 2

  const nextAssetId = data.readUInt16LE(offset)
  offset += 2

  const enabledAssets = data.readUInt16LE(offset)

  return { totalAssets, nextAssetId, enabledAssets }
}

class AssetCache {
  private assets: Map<number, CachedAsset> = new Map()
  private symbolIndex: Map<string, number> = new Map()
  private connection: Connection
  private refreshInterval: ReturnType<typeof setInterval> | null = null
  private initialized = false

  constructor() {
    this.connection = new Connection(config.rpcEndpoint, 'confirmed')
  }

  /**
   * Initialize the cache by fetching registry + all asset configs from chain.
   * Sets up a 60-second refresh interval.
   */
  async initialize(): Promise<void> {
    await this.refresh()
    this.initialized = true

    // Refresh every 60 seconds
    this.refreshInterval = setInterval(() => {
      this.refresh().catch((err) => {
        console.error('[asset-cache] Failed to refresh asset cache:', err)
      })
    }, 60_000)
  }

  /**
   * Re-fetch all asset data from chain.
   */
  async refresh(): Promise<void> {
    try {
      // 1. Read the AssetRegistry to learn how many assets exist
      const [registryPDA] = deriveAssetRegistryPDA()
      const registryAccountInfo = await this.connection.getAccountInfo(registryPDA)

      if (!registryAccountInfo) {
        console.warn('[asset-cache] AssetRegistry account not found on chain')
        return
      }

      const registry = parseAssetRegistry(registryAccountInfo.data)
      console.log(
        `[asset-cache] Registry: ${registry.totalAssets} total, ${registry.enabledAssets} enabled, next_id=${registry.nextAssetId}`
      )

      // 2. Derive PDAs for all asset IDs and batch fetch
      const assetIds: number[] = []
      const pdas: PublicKey[] = []
      for (let id = 0; id < registry.nextAssetId; id++) {
        const [pda] = deriveAssetConfigPDA(id)
        assetIds.push(id)
        pdas.push(pda)
      }

      // Fetch in batches of 100 using getMultipleAccountsInfo
      const newAssets = new Map<number, CachedAsset>()
      const newSymbolIndex = new Map<string, number>()
      const BATCH_SIZE = 100

      for (let i = 0; i < pdas.length; i += BATCH_SIZE) {
        const batch = pdas.slice(i, i + BATCH_SIZE)
        const accounts = await this.connection.getMultipleAccountsInfo(batch)

        for (let j = 0; j < accounts.length; j++) {
          const accountInfo = accounts[j]
          if (!accountInfo) continue

          try {
            const asset = parseAssetConfig(accountInfo.data)
            newAssets.set(asset.assetId, asset)
            newSymbolIndex.set(asset.symbol.toUpperCase(), asset.assetId)
          } catch (err) {
            console.warn(`[asset-cache] Failed to parse asset config for id ${assetIds[i + j]}:`, err)
          }
        }
      }

      // Swap in new data atomically
      this.assets = newAssets
      this.symbolIndex = newSymbolIndex

      console.log(`[asset-cache] Loaded ${newAssets.size} asset(s)`)
    } catch (err) {
      console.error('[asset-cache] Error refreshing asset cache:', err)
      // Keep stale data rather than clearing
    }
  }

  /**
   * Get a cached asset by its numeric ID.
   */
  getAsset(assetId: number): CachedAsset | undefined {
    return this.assets.get(assetId)
  }

  /**
   * Get a cached asset by its symbol (case-insensitive).
   */
  getAssetBySymbol(symbol: string): CachedAsset | undefined {
    const id = this.symbolIndex.get(symbol.toUpperCase())
    if (id === undefined) return undefined
    return this.assets.get(id)
  }

  /**
   * Get all cached assets.
   */
  getAllAssets(): CachedAsset[] {
    return Array.from(this.assets.values())
  }

  /**
   * Get only enabled assets.
   */
  getEnabledAssets(): CachedAsset[] {
    return Array.from(this.assets.values()).filter((a) => a.isEnabled)
  }

  /**
   * Stop the refresh interval (for graceful shutdown).
   */
  stop(): void {
    if (this.refreshInterval) {
      clearInterval(this.refreshInterval)
      this.refreshInterval = null
    }
  }
}

// Export singleton instance
export const assetCache = new AssetCache()
