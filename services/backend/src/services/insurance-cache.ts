import { Connection } from '@solana/web3.js'
import { config } from '../config.js'
import { deriveInsuranceFundPDA } from '../lib/constants.js'

// InsuranceFund account data layout (after 8-byte discriminator):
// total_deposits: u64 (8)
// total_shares: u64 (8)
// cumulative_fees_received: u64 (8)
// bump: u8 (1)
// _reserved: [u8; 48] (48)

const DISCRIMINATOR_SIZE = 8

export interface InsuranceStats {
  totalDeposits: bigint
  totalShares: bigint
  cumulativeFeesReceived: bigint
  sharePrice: number
  feeRatio: number
}

function parseInsuranceFund(data: Buffer): InsuranceStats {
  let offset = DISCRIMINATOR_SIZE

  const totalDeposits = data.readBigUInt64LE(offset); offset += 8
  const totalShares = data.readBigUInt64LE(offset); offset += 8
  const cumulativeFeesReceived = data.readBigUInt64LE(offset)

  // share_price = total_deposits / total_shares (or 1.0 if no shares)
  let sharePrice = 1.0
  if (totalShares > 0n) {
    sharePrice = Number(totalDeposits) / Number(totalShares)
  }

  // Fee ratio: cumulative fees as percentage of total deposits (no annualization)
  let feeRatio = 0
  if (totalDeposits > 0n) {
    feeRatio = Number(cumulativeFeesReceived) / Number(totalDeposits) * 100
  }

  return {
    totalDeposits,
    totalShares,
    cumulativeFeesReceived,
    sharePrice,
    feeRatio,
  }
}

class InsuranceCache {
  private stats: InsuranceStats | null = null
  private connection: Connection
  private refreshInterval: ReturnType<typeof setInterval> | null = null

  constructor() {
    this.connection = new Connection(config.rpcEndpoint, 'confirmed')
  }

  async initialize(): Promise<void> {
    await this.refresh()
    this.refreshInterval = setInterval(() => {
      this.refresh().catch((err) => {
        console.error('[insurance-cache] Refresh failed:', err)
      })
    }, 60_000)
  }

  async refresh(): Promise<void> {
    try {
      const [insuranceFundPDA] = deriveInsuranceFundPDA()
      const accountInfo = await this.connection.getAccountInfo(insuranceFundPDA)

      if (!accountInfo) {
        console.warn('[insurance-cache] InsuranceFund account not found')
        return
      }

      this.stats = parseInsuranceFund(accountInfo.data)
    } catch (err) {
      console.error('[insurance-cache] Error:', err)
    }
  }

  getStats(): InsuranceStats | null {
    return this.stats
  }

  stop(): void {
    if (this.refreshInterval) {
      clearInterval(this.refreshInterval)
      this.refreshInterval = null
    }
  }
}

export const insuranceCache = new InsuranceCache()
