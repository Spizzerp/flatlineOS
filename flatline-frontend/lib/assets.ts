import { Connection, PublicKey } from '@solana/web3.js'
import { PROGRAM_ID } from './constants'

const ASSET_REGISTRY_SEED = 'asset_registry'
const ASSET_CONFIG_SEED = 'asset_config'
const ASSET_RESERVATION_SEED = 'asset_reservation'

// Backend API URL (strip trailing slash if present)
const BACKEND_URL = (process.env.NEXT_PUBLIC_BACKEND_URL || 'http://localhost:3002').replace(/\/+$/, '')

export interface Asset {
  id: number
  feedId: string  // hex with 0x prefix
  symbol: string
  name: string
  category: AssetCategory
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
  spreadBpsOverride: number
}

export type AssetCategory = 'Crypto' | 'Equity' | 'Commodity' | 'Forex' | 'Index'

const CATEGORY_MAP: Record<number, AssetCategory> = {
  0: 'Crypto',
  1: 'Equity',
  2: 'Commodity',
  3: 'Forex',
  4: 'Index',
}

// PDA derivation functions
export function deriveAssetRegistryPDA(): [PublicKey, number] {
  return PublicKey.findProgramAddressSync(
    [Buffer.from(ASSET_REGISTRY_SEED)],
    PROGRAM_ID
  )
}

export function deriveAssetConfigPDA(assetId: number): [PublicKey, number] {
  const assetIdBuf = Buffer.alloc(2)
  assetIdBuf.writeUInt16LE(assetId)
  return PublicKey.findProgramAddressSync(
    [Buffer.from(ASSET_CONFIG_SEED), assetIdBuf],
    PROGRAM_ID
  )
}

export function deriveAssetReservationPDA(assetId: number): [PublicKey, number] {
  const assetIdBuf = Buffer.alloc(2)
  assetIdBuf.writeUInt16LE(assetId)
  return PublicKey.findProgramAddressSync(
    [Buffer.from(ASSET_RESERVATION_SEED), assetIdBuf],
    PROGRAM_ID
  )
}

/**
 * Parse AssetConfig account data from a raw buffer.
 *
 * Layout (after 8-byte discriminator):
 *   asset_id: u16 LE (2)
 *   feed_id: 32 bytes
 *   symbol: 8 bytes (null-padded string)
 *   name: 32 bytes (null-padded string)
 *   category: u8 (1)
 *   is_enabled: bool (1)
 *   max_exposure_bps: u16 (2)
 *   trading_fee_bps_override: u16 (2)
 *   max_leverage: u16 (2)
 *   max_confidence_bps: u16 (2)
 *   market_hours: 4 bytes (has_market_hours: u8, open_hour: u8, close_hour: u8, trading_days: u8)
 *   created_at: i64 (8)
 *   updated_at: i64 (8)
 *   bump: u8 (1)
 *   _reserved: 32 bytes
 */
function parseAssetConfig(data: Buffer): Asset | null {
  try {
    let offset = 8 // skip discriminator

    const assetId = data.readUInt16LE(offset)
    offset += 2

    const feedIdBytes = data.slice(offset, offset + 32)
    const feedId = '0x' + feedIdBytes.toString('hex')
    offset += 32

    const symbolBytes = data.slice(offset, offset + 8)
    const symbol = symbolBytes.toString('utf8').replace(/\0/g, '').trim()
    offset += 8

    const nameBytes = data.slice(offset, offset + 32)
    const name = nameBytes.toString('utf8').replace(/\0/g, '').trim()
    offset += 32

    const categoryValue = data.readUInt8(offset)
    const category = CATEGORY_MAP[categoryValue] || 'Crypto'
    offset += 1

    const isEnabled = data.readUInt8(offset) === 1
    offset += 1

    const maxExposureBps = data.readUInt16LE(offset)
    offset += 2

    const tradingFeeBpsOverride = data.readUInt16LE(offset)
    offset += 2

    const maxLeverage = data.readUInt16LE(offset)
    offset += 2

    const maxConfidenceBps = data.readUInt16LE(offset)
    offset += 2

    // market_hours: 4 bytes
    const hasMarketHours = data.readUInt8(offset) === 1
    offset += 1
    const openHour = data.readUInt8(offset)
    offset += 1
    const closeHour = data.readUInt8(offset)
    offset += 1
    const tradingDays = data.readUInt8(offset)
    offset += 1

    // created_at (8), updated_at (8), bump (1)
    offset += 8 + 8 + 1

    // spread_bps_override (u16, 2 bytes) - Phase 1 revenue protection
    const spreadBpsOverride = data.readUInt16LE(offset)
    offset += 2

    // skip last_fee_adjustment (8), _reserved (22)

    return {
      id: assetId,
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
  } catch (error) {
    console.error('[assets] Failed to parse AssetConfig:', error)
    return null
  }
}

/**
 * Parse AssetRegistry to get total_assets count.
 * Layout after 8-byte discriminator:
 *   admin: 32 bytes (Pubkey)
 *   total_assets: u16 LE (2)
 *   ... rest we don't need
 */
export async function fetchAssetRegistry(connection: Connection): Promise<number> {
  const [registryPDA] = deriveAssetRegistryPDA()
  const accountInfo = await connection.getAccountInfo(registryPDA)
  if (!accountInfo || !accountInfo.data) {
    console.warn('[assets] AssetRegistry account not found')
    return 0
  }
  const data = Buffer.from(accountInfo.data)
  // 8 discriminator + 32 admin + 2 total_assets
  const totalAssets = data.readUInt16LE(8 + 32)
  return totalAssets
}

/**
 * Fetch all AssetConfig accounts from the chain.
 * Reads the registry for total count, then fetches all configs in parallel.
 */
export async function fetchAssetConfigs(connection: Connection): Promise<Asset[]> {
  const totalAssets = await fetchAssetRegistry(connection)
  if (totalAssets === 0) {
    console.warn('[assets] No assets found in registry')
    return []
  }

  console.log(`[assets] Fetching ${totalAssets} asset configs from chain`)

  // Derive all AssetConfig PDAs
  const pdas: PublicKey[] = []
  for (let i = 0; i < totalAssets; i++) {
    const [pda] = deriveAssetConfigPDA(i)
    pdas.push(pda)
  }

  // Fetch all accounts in parallel using getMultipleAccountsInfo
  const accounts = await connection.getMultipleAccountsInfo(pdas)

  const assets: Asset[] = []
  for (let i = 0; i < accounts.length; i++) {
    const accountInfo = accounts[i]
    if (accountInfo && accountInfo.data) {
      const asset = parseAssetConfig(Buffer.from(accountInfo.data))
      if (asset) {
        assets.push(asset)
      }
    }
  }

  console.log(`[assets] Loaded ${assets.length} assets from chain`)
  return assets
}

/**
 * Fetch asset configs from the backend API as a fallback.
 * The backend caches these and returns them from GET /pyth/assets.
 */
export async function fetchAssetsFromBackend(): Promise<Asset[]> {
  try {
    const response = await fetch(`${BACKEND_URL}/pyth/assets`)
    if (!response.ok) {
      throw new Error(`Backend returned ${response.status}`)
    }
    const data = await response.json()
    const rawAssets = Array.isArray(data) ? data : data.assets || []
    // Backend returns 'assetId' field, frontend expects 'id' — normalize
    const assets: Asset[] = rawAssets.map((a: any) => ({
      ...a,
      id: a.id ?? a.assetId ?? 0,
      category: CATEGORY_MAP[a.category] ?? a.category ?? 'Crypto',
    }))
    console.log(`[assets] Loaded ${assets.length} assets from backend`)
    return assets
  } catch (error) {
    console.error('[assets] Failed to fetch assets from backend:', error)
    return []
  }
}

// Cache for asset configs
let cachedAssets: Asset[] = []
let cacheTimestamp = 0
const CACHE_TTL_MS = 60_000 // 60 seconds

/**
 * Get asset configs with 60-second caching.
 * Prefers backend API (no RPC calls) to reduce Solana RPC load.
 * Falls back to on-chain fetch if backend is unavailable.
 */
export async function getAssets(connection: Connection): Promise<Asset[]> {
  const now = Date.now()
  if (cachedAssets.length > 0 && now - cacheTimestamp < CACHE_TTL_MS) {
    return cachedAssets
  }

  // Prefer backend API (zero RPC calls, reduces rate limit pressure)
  try {
    const assets = await fetchAssetsFromBackend()
    if (assets.length > 0) {
      cachedAssets = assets
      cacheTimestamp = now
      return assets
    }
  } catch (error) {
    console.warn('[assets] Failed to fetch from backend, trying on-chain:', error)
  }

  // Fallback to on-chain
  try {
    const assets = await fetchAssetConfigs(connection)
    if (assets.length > 0) {
      cachedAssets = assets
      cacheTimestamp = now
      return assets
    }
  } catch (error) {
    console.warn('[assets] Failed to fetch from chain:', error)
  }

  return cachedAssets
}

/**
 * Force refresh the asset cache.
 */
export function invalidateAssetCache(): void {
  cacheTimestamp = 0
}

/**
 * Get a single asset by ID from the cache.
 */
export function getAssetById(assetId: number): Asset | undefined {
  return cachedAssets.find((a) => a.id === assetId)
}

/**
 * Get a single asset by symbol from the cache.
 */
export function getAssetBySymbol(symbol: string): Asset | undefined {
  return cachedAssets.find((a) => a.symbol === symbol)
}
