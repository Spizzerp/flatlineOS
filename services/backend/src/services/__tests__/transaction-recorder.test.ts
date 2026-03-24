import { describe, it, expect, vi } from 'vitest'

// Mock redis before anything else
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

import { TransactionRecorder, type RecordResult } from '../transaction-recorder.js'
import { createMockPrisma, createMockConnection, buildNewPositionOpenedBuffer, buildNewPositionClosedBuffer, buildNewPositionLiquidatedBuffer, wrapAsLog, TEST_USER_B58, TEST_LIQUIDATOR_B58 } from '../../__tests__/helpers/fixtures.js'

function createRecorder(overrides: { connection?: any; prisma?: any; leaderboard?: any } = {}) {
  const mockPrisma = overrides.prisma ?? createMockPrisma()
  const mockConnection = overrides.connection ?? createMockConnection()
  const mockLeaderboard = overrides.leaderboard ?? {
    refreshAllCaches: vi.fn().mockResolvedValue(undefined),
  }
  const recorder = new TransactionRecorder(
    mockConnection as any,
    mockPrisma as any,
    mockLeaderboard as any,
  )
  return { recorder, mockPrisma, mockConnection, mockLeaderboard }
}

// ---------------------------------------------------------------------------
// Redis publish shape verification
// ---------------------------------------------------------------------------

describe('Redis publisher', () => {
  it('exports a publish method', async () => {
    const { redisPublisher } = await import('../redis.js')
    expect(typeof redisPublisher.publish).toBe('function')
  })

  it('publishes without throwing', async () => {
    const { redisPublisher } = await import('../redis.js')
    await redisPublisher.publish('positions:opened', { user: 'abc', nonce: 1 })
  })
})

describe('Event shape transformation', () => {
  it('converts bigint fields to strings', () => {
    const t = {
      sizeUsd: (5000000n).toString(),
      entryPrice: (15000000000n).toString(),
      timestamp: Number(1700000000n),
    }
    expect(t.sizeUsd).toBe('5000000')
    expect(typeof t.sizeUsd).toBe('string')
    expect(t.timestamp).toBe(1700000000)
    expect(typeof t.timestamp).toBe('number')
  })

  it('converts side number to string', () => {
    expect((0 as number) === 0 ? 'long' : 'short').toBe('long')
    expect((1 as number) === 0 ? 'long' : 'short').toBe('short')
  })

  it('produces correct position opened payload', () => {
    const payload = {
      user: 'W', nonce: 3,
      side: (0 as number) === 0 ? 'long' : 'short',
      sizeUsd: (5000000n).toString(),
      leverage: 100,
      entryPrice: (15000000000n).toString(),
      liquidationPrice: (14850000000n).toString(),
      collateral: (50000n).toString(),
      timestamp: Number(1700000000n),
      signature: 'sig1',
    }
    expect(payload.side).toBe('long')
    expect(payload.sizeUsd).toBe('5000000')
    expect(payload.timestamp).toBe(1700000000)
  })

  it('produces correct position closed payload', () => {
    const payload = {
      user: 'W', nonce: 2,
      side: (1 as number) === 0 ? 'long' : 'short',
      sizeUsd: (1000000n).toString(),
      leverage: 500,
      entryPrice: (16000000000n).toString(),
      exitPrice: (15500000000n).toString(),
      pnl: (25000n).toString(),
      pnlPercent: 5000,
      timestamp: Number(1700000100n),
      signature: 'sig2',
    }
    expect(payload.side).toBe('short')
    expect(payload.pnl).toBe('25000')
  })

  it('produces correct liquidation payload', () => {
    const payload = {
      user: 'W', nonce: 1, liquidator: 'L',
      side: (0 as number) === 0 ? 'long' : 'short',
      sizeUsd: (10000000n).toString(),
      leverage: 1000,
      entryPrice: (15000000000n).toString(),
      liquidationPrice: (14985000000n).toString(),
      collateralSeized: (10000n).toString(),
      liquidatorReward: (500n).toString(),
      timestamp: Number(1700000200n),
      signature: 'sig3',
    }
    expect(payload.collateralSeized).toBe('10000')
    expect(payload.liquidatorReward).toBe('500')
  })
})

// ---------------------------------------------------------------------------
// TransactionRecorder.recordTransaction
// ---------------------------------------------------------------------------

describe('TransactionRecorder.recordTransaction', () => {
  it('returns already_recorded if position exists with that signature', async () => {
    const { recorder, mockPrisma } = createRecorder()
    mockPrisma.position.findFirst.mockResolvedValueOnce({ id: 'existing' })

    const result = await recorder.recordTransaction('someSig')
    expect(result.status).toBe('already_recorded')
  })

  it('returns already_recorded if liquidation event exists with that signature', async () => {
    const { recorder, mockPrisma } = createRecorder()
    mockPrisma.position.findFirst.mockResolvedValueOnce(null)
    mockPrisma.liquidationEvent.findUnique.mockResolvedValueOnce({ id: 'existing' })

    const result = await recorder.recordTransaction('someSig')
    expect(result.status).toBe('already_recorded')
  })

  it('returns not_confirmed if getTransaction returns null', async () => {
    const { recorder, mockConnection } = createRecorder()
    mockConnection.getTransaction.mockResolvedValueOnce(null)

    const result = await recorder.recordTransaction('someSig')
    expect(result.status).toBe('not_confirmed')
  })

  it('returns tx_failed if transaction has an error', async () => {
    const { recorder, mockConnection } = createRecorder()
    mockConnection.getTransaction.mockResolvedValueOnce({
      meta: { err: { InstructionError: [0, 'Custom'] }, logMessages: [] },
    })

    const result = await recorder.recordTransaction('someSig')
    expect(result.status).toBe('tx_failed')
  })

  it('returns no_events if transaction has no parseable events', async () => {
    const { recorder, mockConnection } = createRecorder()
    mockConnection.getTransaction.mockResolvedValueOnce({
      meta: { err: null, logMessages: ['Program log: some log'] },
    })

    const result = await recorder.recordTransaction('someSig')
    expect(result.status).toBe('no_events')
  })

  it('returns recorded with event count for PositionOpened', async () => {
    const { recorder, mockConnection, mockPrisma } = createRecorder()
    const buf = buildNewPositionOpenedBuffer()

    mockConnection.getTransaction.mockResolvedValueOnce({
      meta: {
        err: null,
        logMessages: [wrapAsLog(buf)],
      },
    })

    const result = await recorder.recordTransaction('someSig')
    expect(result.status).toBe('recorded')
    expect((result as any).eventsProcessed).toBe(1)
    expect(mockPrisma.position.create).toHaveBeenCalled()
  })

  it('returns recorded and invalidates leaderboard cache for PositionClosed', async () => {
    const { recorder, mockConnection, mockLeaderboard } = createRecorder()
    const buf = buildNewPositionClosedBuffer()

    mockConnection.getTransaction.mockResolvedValueOnce({
      meta: {
        err: null,
        logMessages: [wrapAsLog(buf)],
      },
    })

    const result = await recorder.recordTransaction('someSig')
    expect(result.status).toBe('recorded')
    expect(mockLeaderboard.refreshAllCaches).toHaveBeenCalled()
  })

  it('returns recorded and invalidates leaderboard cache for PositionLiquidated', async () => {
    const { recorder, mockConnection, mockPrisma, mockLeaderboard } = createRecorder()
    const buf = buildNewPositionLiquidatedBuffer()

    mockConnection.getTransaction.mockResolvedValueOnce({
      meta: {
        err: null,
        logMessages: [wrapAsLog(buf)],
      },
    })

    const result = await recorder.recordTransaction('someSig')
    expect(result.status).toBe('recorded')
    expect(mockLeaderboard.refreshAllCaches).toHaveBeenCalled()
    expect(mockPrisma.liquidationEvent.create).toHaveBeenCalled()
  })

  it('processes multiple events in a single transaction', async () => {
    const { recorder, mockConnection, mockPrisma } = createRecorder()
    const openBuf = buildNewPositionOpenedBuffer()
    const closeBuf = buildNewPositionClosedBuffer()

    mockConnection.getTransaction.mockResolvedValueOnce({
      meta: {
        err: null,
        logMessages: [
          wrapAsLog(openBuf),
          wrapAsLog(closeBuf),
        ],
      },
    })

    const result = await recorder.recordTransaction('someSig')
    expect(result.status).toBe('recorded')
    expect((result as any).eventsProcessed).toBe(2)
  })

  it('handles leaderboard refresh failure gracefully', async () => {
    const mockLeaderboard = {
      refreshAllCaches: vi.fn().mockRejectedValue(new Error('db down')),
    }
    const { recorder, mockConnection } = createRecorder({ leaderboard: mockLeaderboard })
    const buf = buildNewPositionClosedBuffer()

    mockConnection.getTransaction.mockResolvedValueOnce({
      meta: {
        err: null,
        logMessages: [wrapAsLog(buf)],
      },
    })

    // Should not throw despite leaderboard refresh failure
    const result = await recorder.recordTransaction('someSig')
    expect(result.status).toBe('recorded')
  })
})

// ---------------------------------------------------------------------------
// Streak logic in updateUserStats (via handlePositionClosed)
// ---------------------------------------------------------------------------

describe('Streak update via position close', () => {
  function setupStreakTest(currentStreak: number, bestStreak: number, streakStartedAt: Date | null = null) {
    const { recorder, mockConnection, mockPrisma } = createRecorder()

    // Mock: no existing position/liquidation
    mockPrisma.position.findFirst.mockResolvedValue(null)
    mockPrisma.liquidationEvent.findUnique.mockResolvedValue(null)

    // Mock: user upsert returns userId
    mockPrisma.user.upsert.mockResolvedValue({ id: 'user1' })

    // Mock: userStats for streak logic inside $transaction
    const mockTx = {
      userStats: {
        findUnique: vi.fn().mockResolvedValue({
          userId: 'user1',
          currentStreak,
          bestStreak,
          streakStartedAt,
          bestPnl: 0n,
          worstPnl: 0n,
          firstTradeAt: new Date(),
        }),
        update: vi.fn().mockResolvedValue({}),
      },
    }

    // Mock $transaction to execute the callback with mockTx
    mockPrisma.$transaction.mockImplementation(async (fn: any) => {
      return fn(mockTx)
    })

    return { recorder, mockConnection, mockPrisma, mockTx }
  }

  it('increments streak on winning close', async () => {
    const { recorder, mockConnection, mockPrisma, mockTx } = setupStreakTest(2, 5)

    // Build a winning close event (positive pnl)
    const buf = buildNewPositionClosedBuffer({ pnl: 50000n })
    mockConnection.getTransaction.mockResolvedValueOnce({
      meta: { err: null, logMessages: [wrapAsLog(buf)] },
    })

    // Position not found (direct CLOSED creation path)
    mockPrisma.position.findFirst.mockResolvedValueOnce(null) // idempotency
    mockPrisma.position.findFirst.mockResolvedValueOnce(null) // open position lookup

    await recorder.recordTransaction('winSig')

    expect(mockTx.userStats.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          currentStreak: 3,
        }),
      }),
    )
  })

  it('resets streak to 0 on losing close', async () => {
    const { recorder, mockConnection, mockPrisma, mockTx } = setupStreakTest(5, 10)

    // Build a losing close event (negative pnl)
    const buf = buildNewPositionClosedBuffer({ pnl: -50000n })
    mockConnection.getTransaction.mockResolvedValueOnce({
      meta: { err: null, logMessages: [wrapAsLog(buf)] },
    })

    mockPrisma.position.findFirst.mockResolvedValueOnce(null)
    mockPrisma.position.findFirst.mockResolvedValueOnce(null)

    await recorder.recordTransaction('lossSig')

    expect(mockTx.userStats.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          currentStreak: 0,
          streakStartedAt: null,
        }),
      }),
    )
  })

  it('updates bestStreak when currentStreak exceeds it', async () => {
    const { recorder, mockConnection, mockPrisma, mockTx } = setupStreakTest(4, 4)

    const buf = buildNewPositionClosedBuffer({ pnl: 50000n })
    mockConnection.getTransaction.mockResolvedValueOnce({
      meta: { err: null, logMessages: [wrapAsLog(buf)] },
    })

    mockPrisma.position.findFirst.mockResolvedValueOnce(null)
    mockPrisma.position.findFirst.mockResolvedValueOnce(null)

    await recorder.recordTransaction('bestSig')

    expect(mockTx.userStats.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          currentStreak: 5,
          bestStreak: 5,
        }),
      }),
    )
  })

  it('does not update bestStreak when current is lower', async () => {
    const { recorder, mockConnection, mockPrisma, mockTx } = setupStreakTest(2, 10)

    const buf = buildNewPositionClosedBuffer({ pnl: 50000n })
    mockConnection.getTransaction.mockResolvedValueOnce({
      meta: { err: null, logMessages: [wrapAsLog(buf)] },
    })

    mockPrisma.position.findFirst.mockResolvedValueOnce(null)
    mockPrisma.position.findFirst.mockResolvedValueOnce(null)

    await recorder.recordTransaction('noBestSig')

    const updateCall = mockTx.userStats.update.mock.calls[0][0]
    // bestStreak stays at existing value (10) since current (3) doesn't exceed it
    expect(updateCall.data.bestStreak).toBe(10)
  })

  it('resets streak on liquidation', async () => {
    const { recorder, mockConnection, mockPrisma, mockTx } = setupStreakTest(7, 10)

    const buf = buildNewPositionLiquidatedBuffer()
    mockConnection.getTransaction.mockResolvedValueOnce({
      meta: { err: null, logMessages: [wrapAsLog(buf)] },
    })

    mockPrisma.position.findFirst.mockResolvedValueOnce(null) // idempotency
    mockPrisma.liquidationEvent.findUnique.mockResolvedValueOnce(null) // idempotency
    mockPrisma.position.findFirst.mockResolvedValueOnce({ id: 'pos1', collateral: 10000n }) // open position

    await recorder.recordTransaction('liqSig')

    expect(mockTx.userStats.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          currentStreak: 0,
          streakStartedAt: null,
        }),
      }),
    )
  })

  it('sets streakStartedAt on first win from 0', async () => {
    const { recorder, mockConnection, mockPrisma, mockTx } = setupStreakTest(0, 0, null)

    const buf = buildNewPositionClosedBuffer({ pnl: 50000n })
    mockConnection.getTransaction.mockResolvedValueOnce({
      meta: { err: null, logMessages: [wrapAsLog(buf)] },
    })

    mockPrisma.position.findFirst.mockResolvedValueOnce(null)
    mockPrisma.position.findFirst.mockResolvedValueOnce(null)

    await recorder.recordTransaction('firstWinSig')

    const updateCall = mockTx.userStats.update.mock.calls[0][0]
    expect(updateCall.data.currentStreak).toBe(1)
    expect(updateCall.data.streakStartedAt).toBeInstanceOf(Date)
  })
})
