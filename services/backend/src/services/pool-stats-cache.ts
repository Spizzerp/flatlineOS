import { Connection } from '@solana/web3.js'
import { config } from '../config.js'
import { deriveLpPoolPDA, deriveConfigPDA } from '../lib/constants.js'

// LpPool account data layout (after 8-byte discriminator):
// total_liquidity: u64 (8)
// total_shares: u64 (8)
// unrealized_pnl: i64 (8)
// pending_fees: u64 (8)
// cumulative_lp_fees: u64 (8)
// open_positions: u32 (4)
// total_volume_usd: u128 (16)
// reserved_liquidity: u64 (8)
// pending_treasury_fees: u64 (8)
// pending_insurance_fees: u64 (8)
// bump: u8 (1)
// _reserved: [u8; 40] (40)

const DISCRIMINATOR_SIZE = 8

export interface PoolStats {
  totalLiquidity: bigint
  totalShares: bigint
  unrealizedPnl: bigint
  pendingFees: bigint
  reservedLiquidity: bigint
  openPositions: number
  utilizationBps: number
  estimatedFeeBps: number
  globalSpreadBps: number
}

function parseLpPool(data: Buffer, globalSpreadBps: number): PoolStats {
  let offset = DISCRIMINATOR_SIZE

  const totalLiquidity = data.readBigUInt64LE(offset); offset += 8
  const totalShares = data.readBigUInt64LE(offset); offset += 8
  const unrealizedPnl = data.readBigInt64LE(offset); offset += 8
  const pendingFees = data.readBigUInt64LE(offset); offset += 8
  offset += 8 // cumulative_lp_fees
  const openPositions = data.readUInt32LE(offset); offset += 4
  offset += 16 // total_volume_usd (u128)
  const reservedLiquidity = data.readBigUInt64LE(offset)

  // Calculate utilization
  let utilizationBps = 0
  if (totalLiquidity > 0n) {
    utilizationBps = Number((reservedLiquidity * 10000n) / totalLiquidity)
  }

  // Estimate dynamic fee (mirrors on-chain logic)
  // Defaults: min=25bps, max=200bps, low=30%, high=80%
  const LOW_UTIL = 3000
  const HIGH_UTIL = 8000
  const MIN_FEE = 25
  const MAX_FEE = 200
  let estimatedFeeBps: number
  if (utilizationBps <= LOW_UTIL) {
    estimatedFeeBps = MIN_FEE
  } else if (utilizationBps >= HIGH_UTIL) {
    estimatedFeeBps = MAX_FEE
  } else {
    const rangeUtil = HIGH_UTIL - LOW_UTIL
    const rangeFee = MAX_FEE - MIN_FEE
    const utilAboveLow = utilizationBps - LOW_UTIL
    estimatedFeeBps = MIN_FEE + Math.floor((utilAboveLow * rangeFee) / rangeUtil)
  }

  return {
    totalLiquidity,
    totalShares,
    unrealizedPnl,
    pendingFees,
    reservedLiquidity,
    openPositions,
    utilizationBps,
    estimatedFeeBps,
    globalSpreadBps,
  }
}

class PoolStatsCache {
  private stats: PoolStats | null = null
  private connection: Connection
  private refreshInterval: ReturnType<typeof setInterval> | null = null

  constructor() {
    this.connection = new Connection(config.rpcEndpoint, 'confirmed')
  }

  async initialize(): Promise<void> {
    await this.refresh()
    this.refreshInterval = setInterval(() => {
      this.refresh().catch((err) => {
        console.error('[pool-stats-cache] Refresh failed:', err)
      })
    }, 60_000)
  }

  async refresh(): Promise<void> {
    try {
      const [lpPoolPDA] = deriveLpPoolPDA()
      const accountInfo = await this.connection.getAccountInfo(lpPoolPDA)

      if (!accountInfo) {
        console.warn('[pool-stats-cache] LpPool account not found')
        return
      }

      // Read spread_bps from Config PDA (u16 at byte offset 157)
      let globalSpreadBps = 10 // fallback default
      try {
        const [configPDA] = deriveConfigPDA()
        const configInfo = await this.connection.getAccountInfo(configPDA)
        if (configInfo && configInfo.data.length >= 159) {
          globalSpreadBps = configInfo.data.readUInt16LE(157)
        }
      } catch (err) {
        console.warn('[pool-stats-cache] Failed to read Config PDA spread_bps, using default:', err)
      }

      this.stats = parseLpPool(accountInfo.data, globalSpreadBps)
    } catch (err) {
      console.error('[pool-stats-cache] Error:', err)
    }
  }

  getStats(): PoolStats | null {
    return this.stats
  }

  stop(): void {
    if (this.refreshInterval) {
      clearInterval(this.refreshInterval)
      this.refreshInterval = null
    }
  }
}

export const poolStatsCache = new PoolStatsCache()
