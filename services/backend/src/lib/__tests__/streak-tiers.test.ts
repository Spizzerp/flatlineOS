import { describe, it, expect } from 'vitest'
import { getCurrentTier, getNextTier, getMaxAllowedSize, getAvailableSizes, STREAK_TIERS } from '../streak-tiers.js'

describe('STREAK_TIERS', () => {
  it('has 5 tiers in ascending minStreak order', () => {
    expect(STREAK_TIERS).toHaveLength(5)
    for (let i = 1; i < STREAK_TIERS.length; i++) {
      expect(STREAK_TIERS[i].minStreak).toBeGreaterThan(STREAK_TIERS[i - 1].minStreak)
    }
  })

  it('Standard tier starts at streak 0 with $10 max', () => {
    expect(STREAK_TIERS[0]).toMatchObject({ name: 'Standard', minStreak: 0, maxSizeUsd: 10 })
  })

  it('Legend tier starts at streak 20 with $50 max', () => {
    expect(STREAK_TIERS[4]).toMatchObject({ name: 'Legend', minStreak: 20, maxSizeUsd: 50 })
  })
})

describe('getCurrentTier', () => {
  it('returns Standard for streak 0', () => {
    expect(getCurrentTier(0).name).toBe('Standard')
  })

  it('returns Standard for streak 2 (below Hot Streak threshold)', () => {
    expect(getCurrentTier(2).name).toBe('Standard')
  })

  it('returns Hot Streak at exactly streak 3', () => {
    expect(getCurrentTier(3).name).toBe('Hot Streak')
  })

  it('returns On Fire at streak 5', () => {
    expect(getCurrentTier(5).name).toBe('On Fire')
  })

  it('returns Unstoppable at streak 10', () => {
    expect(getCurrentTier(10).name).toBe('Unstoppable')
  })

  it('returns Legend at streak 20', () => {
    expect(getCurrentTier(20).name).toBe('Legend')
  })

  it('returns Legend for streak above 20', () => {
    expect(getCurrentTier(100).name).toBe('Legend')
  })
})

describe('getNextTier', () => {
  it('returns Hot Streak as next tier for streak 0', () => {
    expect(getNextTier(0)?.name).toBe('Hot Streak')
  })

  it('returns Hot Streak for streak 2', () => {
    expect(getNextTier(2)?.name).toBe('Hot Streak')
  })

  it('returns On Fire for streak 3', () => {
    expect(getNextTier(3)?.name).toBe('On Fire')
  })

  it('returns null at streak 20 (max tier)', () => {
    expect(getNextTier(20)).toBeNull()
  })

  it('returns null for streak above 20', () => {
    expect(getNextTier(100)).toBeNull()
  })
})

describe('getMaxAllowedSize', () => {
  it('returns 10M microUSD ($10) for streak 0', () => {
    expect(getMaxAllowedSize(0)).toBe(10_000_000)
  })

  it('returns 15M microUSD ($15) for streak 3', () => {
    expect(getMaxAllowedSize(3)).toBe(15_000_000)
  })

  it('returns 20M microUSD ($20) for streak 5', () => {
    expect(getMaxAllowedSize(5)).toBe(20_000_000)
  })

  it('returns 25M microUSD ($25) for streak 10', () => {
    expect(getMaxAllowedSize(10)).toBe(25_000_000)
  })

  it('returns 50M microUSD ($50) for streak 20', () => {
    expect(getMaxAllowedSize(20)).toBe(50_000_000)
  })
})

describe('getAvailableSizes', () => {
  it('returns [$1, $5, $10] for streak 0', () => {
    expect(getAvailableSizes(0)).toEqual([1_000_000, 5_000_000, 10_000_000])
  })

  it('includes $15 for streak 3', () => {
    expect(getAvailableSizes(3)).toContain(15_000_000)
  })

  it('includes all sizes for streak 20', () => {
    expect(getAvailableSizes(20)).toEqual([
      1_000_000, 5_000_000, 10_000_000, 15_000_000, 20_000_000, 25_000_000, 50_000_000,
    ])
  })
})
