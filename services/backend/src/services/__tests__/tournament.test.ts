import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

// Mock Redis before imports
vi.mock('ioredis', () => {
  class MockRedis {
    publish = vi.fn().mockResolvedValue(1)
    on = vi.fn().mockReturnThis()
    connect = vi.fn().mockResolvedValue(undefined)
    quit = vi.fn().mockResolvedValue(undefined)
  }
  return { default: MockRedis, Redis: MockRedis }
})

vi.mock('../../config.js', () => ({
  config: {
    redisUrl: 'redis://localhost:6379',
    rpcEndpoint: 'https://api.devnet.solana.com',
    programId: 'AZTe4xxdjbLMntRUXnq1joQKELFnfNeGXvtqdhL2Uj7J',
  },
}))

import { TournamentService } from '../tournament.js'

function createMockPrisma() {
  return {
    tournament: {
      findFirst: vi.fn().mockResolvedValue(null),
      findMany: vi.fn().mockResolvedValue([]),
      findUnique: vi.fn().mockResolvedValue(null),
      create: vi.fn().mockResolvedValue({ id: 'tourn1' }),
      update: vi.fn().mockResolvedValue({}),
      updateMany: vi.fn().mockResolvedValue({ count: 0 }),
    },
    tournamentEntry: {
      findMany: vi.fn().mockResolvedValue([]),
      upsert: vi.fn().mockResolvedValue({}),
    },
    position: {
      groupBy: vi.fn().mockResolvedValue([]),
    },
    user: {
      findMany: vi.fn().mockResolvedValue([]),
    },
    $transaction: vi.fn().mockImplementation(async (ops: unknown) => {
      // Execute each operation if it's an array of promises
      if (Array.isArray(ops)) return Promise.all(ops)
      // If it's a callback, execute it
      if (typeof ops === 'function') return (ops as () => unknown)()
      return ops
    }),
  }
}

describe('TournamentService', () => {
  let service: TournamentService
  let mockPrisma: ReturnType<typeof createMockPrisma>

  beforeEach(() => {
    mockPrisma = createMockPrisma()
    service = new TournamentService(mockPrisma as any)
  })

  afterEach(() => {
    service.stop()
  })

  describe('ensureUpcomingTournaments (via tick)', () => {
    it('creates hourly tournament when none exists', async () => {
      mockPrisma.tournament.findFirst.mockResolvedValue(null)

      // Call tick directly (it's private, so we use the public accessor pattern)
      await (service as any).tick()

      // Should have called create for hourly
      expect(mockPrisma.tournament.create).toHaveBeenCalled()
      const createCalls = mockPrisma.tournament.create.mock.calls
      const hourlyCreate = createCalls.find((c: any) => c[0].data.type === 'HOURLY')
      expect(hourlyCreate).toBeDefined()
    })

    it('creates daily tournament when none exists', async () => {
      mockPrisma.tournament.findFirst.mockResolvedValue(null)

      await (service as any).tick()

      const createCalls = mockPrisma.tournament.create.mock.calls
      const dailyCreate = createCalls.find((c: any) => c[0].data.type === 'DAILY')
      expect(dailyCreate).toBeDefined()
    })

    it('does not create hourly tournament when one already exists', async () => {
      // First findFirst returns existing hourly, second returns null for daily
      mockPrisma.tournament.findFirst
        .mockResolvedValueOnce({ id: 'existing', type: 'HOURLY', status: 'ACTIVE' })
        .mockResolvedValueOnce(null)

      await (service as any).tick()

      const createCalls = mockPrisma.tournament.create.mock.calls
      const hourlyCreate = createCalls.find((c: any) => c[0].data.type === 'HOURLY')
      expect(hourlyCreate).toBeUndefined()
    })
  })

  describe('activateReadyTournaments', () => {
    it('transitions UPCOMING tournaments to ACTIVE when startTime passes', async () => {
      await (service as any).activateReadyTournaments(new Date())

      expect(mockPrisma.tournament.updateMany).toHaveBeenCalledWith({
        where: {
          status: 'UPCOMING',
          startTime: { lte: expect.any(Date) },
        },
        data: { status: 'ACTIVE' },
      })
    })
  })

  describe('finalizeExpiredTournaments', () => {
    it('finalizes expired ACTIVE tournament to COMPLETED', async () => {
      const now = new Date()
      const tournament = {
        id: 'tourn1',
        type: 'HOURLY',
        status: 'ACTIVE',
        startTime: new Date(now.getTime() - 3600_000),
        endTime: new Date(now.getTime() - 1000),
      }
      mockPrisma.tournament.findMany.mockResolvedValueOnce([tournament])

      await (service as any).finalizeExpiredTournaments(now)

      // Should set to FINALIZING then COMPLETED
      expect(mockPrisma.tournament.update).toHaveBeenCalledWith({
        where: { id: 'tourn1' },
        data: expect.objectContaining({ status: 'FINALIZING' }),
      })
      expect(mockPrisma.tournament.update).toHaveBeenCalledWith({
        where: { id: 'tourn1' },
        data: { status: 'COMPLETED' },
      })
    })

    it('handles empty results (0 participants)', async () => {
      const now = new Date()
      const tournament = {
        id: 'empty1',
        type: 'HOURLY',
        status: 'ACTIVE',
        startTime: new Date(now.getTime() - 3600_000),
        endTime: new Date(now.getTime() - 1000),
      }
      mockPrisma.tournament.findMany.mockResolvedValueOnce([tournament])
      mockPrisma.position.groupBy.mockResolvedValueOnce([])

      await (service as any).finalizeExpiredTournaments(now)

      expect(mockPrisma.tournament.update).toHaveBeenCalledWith({
        where: { id: 'empty1' },
        data: expect.objectContaining({ participantCount: 0, totalTrades: 0 }),
      })
    })
  })

  describe('getTournamentLeaderboard', () => {
    it('returns null for non-existent tournament', async () => {
      mockPrisma.tournament.findUnique.mockResolvedValueOnce(null)
      const result = await service.getTournamentLeaderboard('nonexistent')
      expect(result).toBeNull()
    })

    it('returns cached entries for COMPLETED tournaments', async () => {
      mockPrisma.tournament.findUnique.mockResolvedValueOnce({ id: 't1', status: 'COMPLETED' })
      mockPrisma.tournamentEntry.findMany.mockResolvedValueOnce([
        { walletAddress: 'w1', pnl: 100n, tradeCount: 5, rank: 1 },
      ])

      const result = await service.getTournamentLeaderboard('t1')
      expect(result).toHaveLength(1)
      expect(mockPrisma.tournamentEntry.findMany).toHaveBeenCalled()
      // Should NOT call position.groupBy for completed tournaments
      expect(mockPrisma.position.groupBy).not.toHaveBeenCalled()
    })

    it('computes live leaderboard for ACTIVE tournaments', async () => {
      const now = new Date()
      mockPrisma.tournament.findUnique.mockResolvedValueOnce({
        id: 't2',
        status: 'ACTIVE',
        startTime: new Date(now.getTime() - 1800_000),
        endTime: new Date(now.getTime() + 1800_000),
      })
      mockPrisma.position.groupBy.mockResolvedValueOnce([
        { userId: 'u1', _sum: { pnl: 100n }, _count: { id: 3 } },
        { userId: 'u2', _sum: { pnl: -50n }, _count: { id: 2 } },
      ])
      mockPrisma.user.findMany.mockResolvedValueOnce([
        { id: 'u1', walletAddress: 'wallet1' },
        { id: 'u2', walletAddress: 'wallet2' },
      ])

      const result = await service.getTournamentLeaderboard('t2')
      expect(result).toHaveLength(2)
      expect(result![0].rank).toBe(1)
      expect(result![0].walletAddress).toBe('wallet1')
      expect(result![1].rank).toBe(2)
    })
  })

  describe('getActiveTournaments', () => {
    it('queries for ACTIVE and UPCOMING tournaments', async () => {
      await service.getActiveTournaments()
      expect(mockPrisma.tournament.findMany).toHaveBeenCalledWith({
        where: { status: { in: ['ACTIVE', 'UPCOMING'] } },
        orderBy: { startTime: 'asc' },
      })
    })
  })
})
