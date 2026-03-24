import { describe, it, expect } from 'vitest'
import { calculatePositionPnL } from '../utils'

describe('calculatePositionPnL', () => {
  const makePosition = (overrides: Partial<{
    entryPrice: number
    side: 'long' | 'short'
    leverage: number
    size: number
  }> = {}) => ({
    entryPrice: 100,
    side: 'long' as const,
    leverage: 100,
    size: 5,
    ...overrides,
  })

  it('long profit with zero spread', () => {
    const pos = makePosition({ entryPrice: 100, side: 'long', leverage: 100, size: 5 })
    const result = calculatePositionPnL(pos, 101, 0)
    // 1% price increase * 100x leverage = 100% PnL
    expect(result.pnlPercent).toBeCloseTo(100, 1)
    expect(result.pnl).toBeCloseTo(5, 1)
  })

  it('long loss with zero spread', () => {
    const pos = makePosition({ entryPrice: 100, side: 'long', leverage: 100, size: 5 })
    const result = calculatePositionPnL(pos, 99, 0)
    expect(result.pnlPercent).toBeCloseTo(-100, 1)
    expect(result.pnl).toBeCloseTo(-5, 1)
  })

  it('short profit with zero spread', () => {
    const pos = makePosition({ entryPrice: 100, side: 'short', leverage: 100, size: 5 })
    const result = calculatePositionPnL(pos, 99, 0)
    // Price went down 1%, short profits
    expect(result.pnlPercent).toBeCloseTo(100, 1)
    expect(result.pnl).toBeCloseTo(5, 1)
  })

  it('short loss with zero spread', () => {
    const pos = makePosition({ entryPrice: 100, side: 'short', leverage: 100, size: 5 })
    const result = calculatePositionPnL(pos, 101, 0)
    expect(result.pnlPercent).toBeCloseTo(-100, 1)
    expect(result.pnl).toBeCloseTo(-5, 1)
  })

  it('applies spread correctly for long', () => {
    // Entry price 100 with 10 bps (0.1%) spread on long:
    // on-chain entry = oracle * (1 + 0.001) → oracle = 100 / 1.001 ≈ 99.9
    const pos = makePosition({ entryPrice: 100, side: 'long', leverage: 100, size: 5 })
    const resultWithSpread = calculatePositionPnL(pos, 100, 10)
    const resultNoSpread = calculatePositionPnL(pos, 100, 0)
    // With spread, the oracle entry is slightly lower, so current price at 100 means
    // slight profit (price went up from oracle entry)
    expect(resultWithSpread.pnlPercent).toBeGreaterThan(0)
    // No spread: price equals entry → zero PnL
    expect(resultNoSpread.pnlPercent).toBeCloseTo(0, 5)
  })

  it('applies spread correctly for short', () => {
    const pos = makePosition({ entryPrice: 100, side: 'short', leverage: 100, size: 5 })
    const resultWithSpread = calculatePositionPnL(pos, 100, 10)
    // Short with spread: oracle entry = 100 / (1 - 0.001) ≈ 100.1
    // Current at 100 means price dropped from oracle entry → profit
    expect(resultWithSpread.pnlPercent).toBeGreaterThan(0)
  })

  it('extreme leverage 1000x', () => {
    const pos = makePosition({ entryPrice: 100, side: 'long', leverage: 1000, size: 1 })
    const result = calculatePositionPnL(pos, 100.1, 0)
    // 0.1% move * 1000x = 100% PnL
    expect(result.pnlPercent).toBeCloseTo(100, 1)
    expect(result.pnl).toBeCloseTo(1, 1)
  })

  it('liquidation threshold at -100% PnL', () => {
    const pos = makePosition({ entryPrice: 100, side: 'long', leverage: 100, size: 10 })
    const result = calculatePositionPnL(pos, 99, 0)
    // 1% drop * 100x = -100%
    expect(result.pnlPercent).toBeCloseTo(-100, 1)
    expect(result.pnl).toBeCloseTo(-10, 1)
  })

  it('beyond liquidation (PnL < -100%)', () => {
    const pos = makePosition({ entryPrice: 100, side: 'long', leverage: 100, size: 10 })
    const result = calculatePositionPnL(pos, 98, 0)
    // 2% drop * 100x = -200%
    expect(result.pnlPercent).toBeCloseTo(-200, 1)
    expect(result.pnl).toBeCloseTo(-20, 1)
  })

  it('equal entry and current price with zero spread → zero PnL', () => {
    const pos = makePosition({ entryPrice: 150, side: 'long', leverage: 500, size: 5 })
    const result = calculatePositionPnL(pos, 150, 0)
    expect(result.pnlPercent).toBeCloseTo(0, 5)
    expect(result.pnl).toBeCloseTo(0, 5)
  })

  it('per-asset spread override (200 bps)', () => {
    const pos = makePosition({ entryPrice: 100, side: 'long', leverage: 100, size: 5 })
    const result = calculatePositionPnL(pos, 100, 200)
    // 2% spread: oracle entry = 100 / 1.02 ≈ 98.04
    // Current 100 → price increased ~2% from oracle → 200% PnL
    expect(result.pnlPercent).toBeGreaterThan(150)
  })

  it('small position size $1', () => {
    const pos = makePosition({ entryPrice: 50000, side: 'long', leverage: 100, size: 1 })
    const result = calculatePositionPnL(pos, 50500, 0)
    // 1% move * 100x = 100% on $1 = $1 profit
    expect(result.pnl).toBeCloseTo(1, 1)
  })

  it('handles very small price changes', () => {
    const pos = makePosition({ entryPrice: 100, side: 'long', leverage: 100, size: 5 })
    const result = calculatePositionPnL(pos, 100.001, 0)
    // 0.001% * 100x = 0.1% → $0.005
    expect(result.pnlPercent).toBeCloseTo(0.1, 1)
    expect(result.pnl).toBeCloseTo(0.005, 3)
  })
})
