import { describe, it, expect, vi } from 'vitest'

vi.mock('../../config.js', () => ({
  config: {
    redisUrl: '',
    rpcEndpoint: 'https://api.devnet.solana.com',
    programId: 'AZTe4xxdjbLMntRUXnq1joQKELFnfNeGXvtqdhL2Uj7J',
  },
}))

import { validateStreakSize } from '../streak-validator.js'

function mockPrisma(currentStreak: number | null) {
  return {
    userStats: {
      findFirst: vi.fn().mockResolvedValue(
        currentStreak !== null ? { currentStreak } : null
      ),
    },
  }
}

describe('validateStreakSize', () => {
  it('allows $1 without streak check', async () => {
    const result = await validateStreakSize(1_000_000, 'someWallet', null as any)
    expect(result).toBeNull()
  })

  it('allows $5 without streak check', async () => {
    const result = await validateStreakSize(5_000_000, 'someWallet', null as any)
    expect(result).toBeNull()
  })

  it('allows $10 without streak check', async () => {
    const result = await validateStreakSize(10_000_000, 'someWallet', null as any)
    expect(result).toBeNull()
  })

  it('rejects $15 when streak is 0', async () => {
    const prisma = mockPrisma(0)
    const result = await validateStreakSize(15_000_000, 'someWallet', prisma as any)
    expect(result).not.toBeNull()
    expect(result).toContain('requires a higher win streak')
  })

  it('allows $15 when streak is 3', async () => {
    const prisma = mockPrisma(3)
    const result = await validateStreakSize(15_000_000, 'someWallet', prisma as any)
    expect(result).toBeNull()
  })

  it('rejects $50 when streak is 10', async () => {
    const prisma = mockPrisma(10)
    const result = await validateStreakSize(50_000_000, 'someWallet', prisma as any)
    expect(result).not.toBeNull()
  })

  it('allows $50 when streak is 20 (Legend)', async () => {
    const prisma = mockPrisma(20)
    const result = await validateStreakSize(50_000_000, 'someWallet', prisma as any)
    expect(result).toBeNull()
  })

  it('rejects $15+ when prisma is null (no DB)', async () => {
    const result = await validateStreakSize(15_000_000, 'someWallet', null as any)
    expect(result).not.toBeNull()
    expect(result).toContain('database unavailable')
  })

  it('treats missing user as 0 streak', async () => {
    const prisma = mockPrisma(null)
    const result = await validateStreakSize(15_000_000, 'someWallet', prisma as any)
    expect(result).not.toBeNull()
  })
})
