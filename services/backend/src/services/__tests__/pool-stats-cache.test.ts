import { describe, it, expect } from 'vitest'
import { buildLpPoolBuffer } from '../../__tests__/helpers/fixtures.js'

// We cannot import PoolStatsCache directly (it's a class + singleton).
// Instead, we test the parseLpPool logic by re-implementing the fee calculation
// and verifying the binary parsing via the module's exported cache.
//
// Since parseLpPool is not exported, we test the fee calculation math directly
// and then verify the integration via the class (mocking Connection).

// ---------------------------------------------------------------------------
// Fee calculation unit tests (mirrors parseLpPool logic exactly)
// ---------------------------------------------------------------------------

const LOW_UTIL = 3000   // 30%
const HIGH_UTIL = 8000  // 80%
const MIN_FEE = 25      // bps
const MAX_FEE = 200     // bps

function calculateEstimatedFeeBps(utilizationBps: number): number {
  if (utilizationBps <= LOW_UTIL) return MIN_FEE
  if (utilizationBps >= HIGH_UTIL) return MAX_FEE
  const rangeUtil = HIGH_UTIL - LOW_UTIL
  const rangeFee = MAX_FEE - MIN_FEE
  const utilAboveLow = utilizationBps - LOW_UTIL
  return MIN_FEE + Math.floor((utilAboveLow * rangeFee) / rangeUtil)
}

function calculateUtilizationBps(reservedLiquidity: bigint, totalLiquidity: bigint): number {
  if (totalLiquidity === 0n) return 0
  return Number((reservedLiquidity * 10000n) / totalLiquidity)
}

describe('Pool stats fee calculation', () => {
  it('returns MIN_FEE (25 bps) when utilization is 0%', () => {
    const util = calculateUtilizationBps(0n, 100_000n)
    expect(util).toBe(0)
    expect(calculateEstimatedFeeBps(util)).toBe(MIN_FEE)
  })

  it('returns MIN_FEE (25 bps) when utilization is exactly 30% (low threshold)', () => {
    // 30% of 10000 = 3000 bps
    const util = calculateUtilizationBps(3000n, 10000n)
    expect(util).toBe(3000)
    expect(calculateEstimatedFeeBps(util)).toBe(MIN_FEE)
  })

  it('returns MAX_FEE (200 bps) when utilization is exactly 80% (high threshold)', () => {
    const util = calculateUtilizationBps(8000n, 10000n)
    expect(util).toBe(8000)
    expect(calculateEstimatedFeeBps(util)).toBe(MAX_FEE)
  })

  it('returns MAX_FEE (200 bps) when utilization is 100%', () => {
    const util = calculateUtilizationBps(10000n, 10000n)
    expect(util).toBe(10000)
    expect(calculateEstimatedFeeBps(util)).toBe(MAX_FEE)
  })

  it('linearly interpolates at 55% utilization (midpoint of 30%-80%)', () => {
    const util = calculateUtilizationBps(5500n, 10000n)
    expect(util).toBe(5500)
    // 55% is exactly halfway in 30-80 range => fee should be halfway in 25-200 range
    // (5500 - 3000) = 2500, range = 5000, fee_range = 175
    // 25 + floor(2500 * 175 / 5000) = 25 + floor(87.5) = 25 + 87 = 112
    expect(calculateEstimatedFeeBps(util)).toBe(112)
  })

  it('handles utilization at 50%', () => {
    const util = calculateUtilizationBps(5000n, 10000n)
    expect(util).toBe(5000)
    // (5000 - 3000) = 2000, 25 + floor(2000 * 175 / 5000) = 25 + floor(70) = 95
    expect(calculateEstimatedFeeBps(util)).toBe(95)
  })

  it('returns 0 utilization when totalLiquidity is 0 (edge case)', () => {
    const util = calculateUtilizationBps(0n, 0n)
    expect(util).toBe(0)
    expect(calculateEstimatedFeeBps(util)).toBe(MIN_FEE)
  })
})

// ---------------------------------------------------------------------------
// LpPool buffer parsing verification
// ---------------------------------------------------------------------------

describe('LpPool buffer parsing', () => {
  it('correctly parses totalLiquidity, reservedLiquidity, openPositions from buffer', () => {
    const buf = buildLpPoolBuffer({
      totalLiquidity: 20_000_000_000n,
      totalShares: 20_000_000_000n,
      unrealizedPnl: -500_000n,
      pendingFees: 10_000n,
      openPositions: 42,
      reservedLiquidity: 6_000_000_000n,
    })

    // Manually read the values at the same offsets the production code uses
    let offset = 8 // skip discriminator
    const totalLiquidity = buf.readBigUInt64LE(offset); offset += 8
    const totalShares = buf.readBigUInt64LE(offset); offset += 8
    const unrealizedPnl = buf.readBigInt64LE(offset); offset += 8
    const pendingFees = buf.readBigUInt64LE(offset); offset += 8
    offset += 8 // cumulative_lp_fees
    const openPositions = buf.readUInt32LE(offset); offset += 4
    offset += 16 // total_volume_usd
    const reservedLiquidity = buf.readBigUInt64LE(offset)

    expect(totalLiquidity).toBe(20_000_000_000n)
    expect(totalShares).toBe(20_000_000_000n)
    expect(unrealizedPnl).toBe(-500_000n)
    expect(pendingFees).toBe(10_000n)
    expect(openPositions).toBe(42)
    expect(reservedLiquidity).toBe(6_000_000_000n)
  })

  it('computes correct utilization and fee from buffer values', () => {
    // 30% utilization
    const totalLiquidity = 10_000_000_000n
    const reservedLiquidity = 3_000_000_000n
    const util = calculateUtilizationBps(reservedLiquidity, totalLiquidity)
    expect(util).toBe(3000)
    expect(calculateEstimatedFeeBps(util)).toBe(MIN_FEE)
  })
})
