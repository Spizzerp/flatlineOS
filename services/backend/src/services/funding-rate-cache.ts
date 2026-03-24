import { Connection } from '@solana/web3.js'
import { config } from '../config.js'
import { deriveAssetReservationPDA, deriveAssetRegistryPDA, deriveConfigPDA } from '../lib/constants.js'

// AssetReservation layout (after 8-byte discriminator):
// asset_id: u16 (2)
// reserved_liquidity: u64 (8)
// open_positions: u32 (4)
// total_volume_usd: u128 (16)
// bump: u8 (1)
// long_exposure: u64 (8)
// short_exposure: u64 (8)
// cumulative_funding_index: i64 (8)
// last_funding_update: i64 (8)

const DISCRIMINATOR_SIZE = 8

export interface FundingRateInfo {
  assetId: number
  longExposure: bigint
  shortExposure: bigint
  cumulativeFundingIndex: bigint
  lastFundingUpdate: bigint
  currentRateBps: number  // positive = longs pay
  openPositions: number
}

function parseAssetReservation(data: Buffer, maxFundingRateBps: bigint): FundingRateInfo {
  let offset = DISCRIMINATOR_SIZE

  const assetId = data.readUInt16LE(offset); offset += 2
  offset += 8 // reserved_liquidity
  const openPositions = data.readUInt32LE(offset); offset += 4
  offset += 16 // total_volume_usd (u128)
  offset += 1 // bump

  const longExposure = data.readBigUInt64LE(offset); offset += 8
  const shortExposure = data.readBigUInt64LE(offset); offset += 8
  const cumulativeFundingIndex = data.readBigInt64LE(offset); offset += 8
  const lastFundingUpdate = data.readBigInt64LE(offset)

  // Compute current funding rate from exposure ratio
  const totalExposure = longExposure + shortExposure
  let currentRateBps = 0
  if (totalExposure > 0n) {
    const imbalance = longExposure - shortExposure
    currentRateBps = Number((imbalance * maxFundingRateBps) / totalExposure)
  }

  return {
    assetId,
    longExposure,
    shortExposure,
    cumulativeFundingIndex,
    lastFundingUpdate,
    currentRateBps,
    openPositions,
  }
}

class FundingRateCache {
  private rates: Map<number, FundingRateInfo> = new Map()
  private connection: Connection
  private refreshInterval: ReturnType<typeof setInterval> | null = null

  constructor() {
    this.connection = new Connection(config.rpcEndpoint, 'confirmed')
  }

  async initialize(): Promise<void> {
    await this.refresh()
    this.refreshInterval = setInterval(() => {
      this.refresh().catch((err) => {
        console.error('[funding-rate-cache] Refresh failed:', err)
      })
    }, 60_000)
  }

  async refresh(): Promise<void> {
    try {
      // Read max_funding_rate_bps from Config PDA (u16 at byte offset 169)
      let maxFundingRateBps = 10n // fallback default
      try {
        const [configPDA] = deriveConfigPDA()
        const configInfo = await this.connection.getAccountInfo(configPDA)
        if (configInfo && configInfo.data.length >= 171) {
          maxFundingRateBps = BigInt(configInfo.data.readUInt16LE(169))
        }
      } catch (err) {
        console.warn('[funding-rate-cache] Failed to read Config PDA, using default max_funding_rate_bps:', err)
      }

      // Read asset registry to know how many assets exist
      const [registryPDA] = deriveAssetRegistryPDA()
      const registryInfo = await this.connection.getAccountInfo(registryPDA)
      if (!registryInfo) return

      const nextAssetId = registryInfo.data.readUInt16LE(DISCRIMINATOR_SIZE + 2)

      const newRates = new Map<number, FundingRateInfo>()

      for (let id = 0; id < nextAssetId; id++) {
        try {
          const [pda] = deriveAssetReservationPDA(id)
          const info = await this.connection.getAccountInfo(pda)
          if (!info) continue
          const rate = parseAssetReservation(info.data, maxFundingRateBps)
          newRates.set(id, rate)
        } catch (err) {
          console.warn(`[funding-rate-cache] Failed to parse asset reservation ${id}:`, err)
        }
      }

      this.rates = newRates
    } catch (err) {
      console.error('[funding-rate-cache] Error:', err)
    }
  }

  getRate(assetId: number): FundingRateInfo | undefined {
    return this.rates.get(assetId)
  }

  getAllRates(): FundingRateInfo[] {
    return Array.from(this.rates.values())
  }

  stop(): void {
    if (this.refreshInterval) {
      clearInterval(this.refreshInterval)
      this.refreshInterval = null
    }
  }
}

export const fundingRateCache = new FundingRateCache()
