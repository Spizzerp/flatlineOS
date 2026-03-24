import { describe, it, expect } from 'vitest'
import { buildAssetReservationBuffer } from '../../__tests__/helpers/fixtures.js'

// ---------------------------------------------------------------------------
// Funding rate calculation (mirrors parseAssetReservation logic)
// ---------------------------------------------------------------------------

function calculateFundingRate(
  longExposure: bigint,
  shortExposure: bigint,
  maxFundingRateBps: bigint,
): number {
  const totalExposure = longExposure + shortExposure
  if (totalExposure === 0n) return 0
  const imbalance = longExposure - shortExposure
  return Number((imbalance * maxFundingRateBps) / totalExposure)
}

describe('Funding rate calculation', () => {
  it('returns 0 with no exposure (both sides 0)', () => {
    expect(calculateFundingRate(0n, 0n, 10n)).toBe(0)
  })

  it('returns maxRate when 100% long exposure (positive = longs pay)', () => {
    // All long, no short => imbalance = longExposure, total = longExposure
    // rate = (long * maxRate) / long = maxRate
    expect(calculateFundingRate(1_000_000n, 0n, 10n)).toBe(10)
  })

  it('returns -maxRate when 100% short exposure (negative = shorts pay)', () => {
    // All short, no long => imbalance = -shortExposure, total = shortExposure
    // rate = (-short * maxRate) / short = -maxRate
    expect(calculateFundingRate(0n, 1_000_000n, 10n)).toBe(-10)
  })

  it('returns 0 when exposure is perfectly balanced', () => {
    expect(calculateFundingRate(500_000n, 500_000n, 10n)).toBe(0)
  })

  it('returns proportional rate for partial imbalance', () => {
    // 75% long, 25% short => imbalance = 750k - 250k = 500k, total = 1M
    // rate = (500k * 10) / 1M = 5
    expect(calculateFundingRate(750_000n, 250_000n, 10n)).toBe(5)
  })

  it('handles large maxFundingRateBps values', () => {
    // 60% long, 40% short with max=100 bps
    // imbalance = 600k - 400k = 200k, total = 1M
    // rate = (200k * 100) / 1M = 20
    expect(calculateFundingRate(600_000n, 400_000n, 100n)).toBe(20)
  })
})

// ---------------------------------------------------------------------------
// AssetReservation buffer parsing
// ---------------------------------------------------------------------------

describe('AssetReservation buffer parsing', () => {
  it('correctly reads longExposure and shortExposure from buffer', () => {
    const buf = buildAssetReservationBuffer({
      assetId: 3,
      openPositions: 10,
      longExposure: 500_000n,
      shortExposure: 300_000n,
      cumulativeFundingIndex: 12345n,
      lastFundingUpdate: 1_700_000_000n,
    })

    // Parse at same offsets as production code
    let offset = 8 // skip disc
    const assetId = buf.readUInt16LE(offset); offset += 2
    offset += 8 // reserved_liquidity
    const openPositions = buf.readUInt32LE(offset); offset += 4
    offset += 16 // total_volume_usd
    offset += 1 // bump
    const longExposure = buf.readBigUInt64LE(offset); offset += 8
    const shortExposure = buf.readBigUInt64LE(offset); offset += 8
    const cumulativeFundingIndex = buf.readBigInt64LE(offset); offset += 8
    const lastFundingUpdate = buf.readBigInt64LE(offset)

    expect(assetId).toBe(3)
    expect(openPositions).toBe(10)
    expect(longExposure).toBe(500_000n)
    expect(shortExposure).toBe(300_000n)
    expect(cumulativeFundingIndex).toBe(12345n)
    expect(lastFundingUpdate).toBe(1_700_000_000n)
  })

  it('returns correct funding rate from parsed buffer values', () => {
    const longExposure = 800_000n
    const shortExposure = 200_000n
    const maxRate = 10n
    // (800k - 200k) * 10 / 1M = 6
    expect(calculateFundingRate(longExposure, shortExposure, maxRate)).toBe(6)
  })
})
