import { Connection } from '@solana/web3.js'
import { Prisma, PrismaClient } from '@prisma/client'
import { parseEventsFromLogs, type PositionOpenedEvent, type PositionClosedEvent, type PositionLiquidatedEvent } from './event-parser.js'
import { LeaderboardService } from './leaderboard.js'
import { redisPublisher } from './redis.js'
import { STREAK_TIERS } from '../lib/streak-tiers.js'

function isUniqueConstraintError(err: unknown): boolean {
  return err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002'
}

export type RecordResult =
  | { status: 'recorded'; eventsProcessed: number }
  | { status: 'already_recorded' }
  | { status: 'not_confirmed' }
  | { status: 'tx_failed' }
  | { status: 'no_events' }

export class TransactionRecorder {
  constructor(
    private connection: Connection,
    private prisma: PrismaClient,
    private leaderboardService: LeaderboardService
  ) {}

  async recordTransaction(signature: string): Promise<RecordResult> {
    // 1. Idempotency check
    const existing = await this.prisma.position.findFirst({
      where: {
        OR: [
          { signature },
          { closeSignature: signature },
        ],
      },
    })
    if (existing) {
      return { status: 'already_recorded' }
    }

    // Also check liquidation events
    const existingLiq = await this.prisma.liquidationEvent.findUnique({
      where: { signature },
    })
    if (existingLiq) {
      return { status: 'already_recorded' }
    }

    // 2. Fetch tx
    const tx = await this.connection.getTransaction(signature, {
      commitment: 'confirmed',
      maxSupportedTransactionVersion: 0,
    })

    if (!tx) {
      return { status: 'not_confirmed' }
    }

    // 3. Check tx success
    if (tx.meta?.err) {
      return { status: 'tx_failed' }
    }

    // 4. Parse events
    const logs = tx.meta?.logMessages || []
    const events = parseEventsFromLogs(logs)

    if (events.length === 0) {
      return { status: 'no_events' }
    }

    // 5. Process each event
    let needsCacheInvalidation = false

    for (const event of events) {
      switch (event.type) {
        case 'PositionOpened':
          await this.handlePositionOpened(signature, event.data)
          break
        case 'PositionClosed':
          await this.handlePositionClosed(signature, event.data)
          needsCacheInvalidation = true
          break
        case 'PositionLiquidated':
          await this.handlePositionLiquidated(signature, event.data)
          needsCacheInvalidation = true
          break
      }
    }

    // 6. Invalidate leaderboard cache after close/liquidation
    if (needsCacheInvalidation) {
      try {
        await this.leaderboardService.refreshAllCaches()
      } catch (err) {
        console.error('[TransactionRecorder] Failed to invalidate leaderboard cache:', err)
      }
    }

    return { status: 'recorded', eventsProcessed: events.length }
  }

  private async getOrCreateUser(walletAddress: string): Promise<string> {
    const user = await this.prisma.user.upsert({
      where: { walletAddress },
      update: {},
      create: {
        walletAddress,
        stats: { create: {} },
      },
    })
    return user.id
  }

  private async handlePositionOpened(
    signature: string,
    event: PositionOpenedEvent
  ): Promise<void> {
    const userId = await this.getOrCreateUser(event.user)

    try {
      await this.prisma.position.create({
        data: {
          userId,
          signature,
          nonce: event.nonce,
          side: event.side === 0 ? 'LONG' : 'SHORT',
          sizeUsd: event.sizeUsd,
          leverage: event.leverage,
          collateral: event.collateral,
          entryPrice: event.entryPrice,
          liquidationPrice: event.liquidationPrice,
          priceExpo: -8, // Pyth SOL/USD expo
          status: 'OPEN',
          openedAt: new Date(Number(event.timestamp) * 1000),
        },
      })
      console.log(`[TransactionRecorder] Position opened: ${event.user} ${event.side === 0 ? 'LONG' : 'SHORT'} ${event.leverage}x`)

      // Publish to Redis for WebSocket broadcast
      try {
        await redisPublisher.publish('positions:opened', {
          user: event.user,
          nonce: event.nonce,
          side: event.side === 0 ? 'long' : 'short',
          sizeUsd: event.sizeUsd.toString(),
          leverage: event.leverage,
          entryPrice: event.entryPrice.toString(),
          liquidationPrice: event.liquidationPrice.toString(),
          collateral: event.collateral.toString(),
          timestamp: Number(event.timestamp),
          signature,
        })
      } catch (err) {
        console.error('[TransactionRecorder] Failed to publish position opened to Redis:', err)
      }
    } catch (err) {
      if (isUniqueConstraintError(err)) return // Already recorded by concurrent request
      throw err
    }
  }

  private async handlePositionClosed(
    signature: string,
    event: PositionClosedEvent
  ): Promise<void> {
    const userId = await this.getOrCreateUser(event.user)

    // Try to find and update existing OPEN position
    const position = await this.prisma.position.findFirst({
      where: {
        userId,
        nonce: event.nonce,
        status: 'OPEN',
      },
    })

    if (position) {
      await this.prisma.position.update({
        where: { id: position.id },
        data: {
          closeSignature: signature,
          exitPrice: event.exitPrice,
          pnl: event.pnl,
          pnlPercent: event.pnlPercent,
          status: 'CLOSED',
          closedAt: new Date(Number(event.timestamp) * 1000),
        },
      })
    } else {
      // Open was never recorded -- create directly in CLOSED state
      try {
        await this.prisma.position.create({
          data: {
            userId,
            signature: `open_unknown_${signature}`, // Unique placeholder for open sig
            closeSignature: signature,
            nonce: event.nonce,
            side: event.side === 0 ? 'LONG' : 'SHORT',
            sizeUsd: event.sizeUsd,
            leverage: event.leverage,
            collateral: BigInt(0), // Unknown from close event
            entryPrice: event.entryPrice,
            exitPrice: event.exitPrice,
            liquidationPrice: BigInt(0), // Unknown from close event
            priceExpo: -8,
            pnl: event.pnl,
            pnlPercent: event.pnlPercent,
            status: 'CLOSED',
            openedAt: new Date(Number(event.timestamp) * 1000), // Best approximation
            closedAt: new Date(Number(event.timestamp) * 1000),
          },
        })
      } catch (err) {
        if (isUniqueConstraintError(err)) return // Already recorded by concurrent request
        throw err
      }
    }

    // Update user stats
    await this.updateUserStats(userId, event.pnl, event.sizeUsd, false, event.user)

    console.log(`[TransactionRecorder] Position closed: ${event.user} PnL: ${event.pnl}`)

    // Publish to Redis for WebSocket broadcast
    try {
      await redisPublisher.publish('positions:closed', {
        user: event.user,
        nonce: event.nonce,
        side: event.side === 0 ? 'long' : 'short',
        sizeUsd: event.sizeUsd.toString(),
        leverage: event.leverage,
        entryPrice: event.entryPrice.toString(),
        exitPrice: event.exitPrice.toString(),
        pnl: event.pnl.toString(),
        pnlPercent: event.pnlPercent,
        timestamp: Number(event.timestamp),
        signature,
      })
    } catch (err) {
      console.error('[TransactionRecorder] Failed to publish position closed to Redis:', err)
    }
  }

  private async handlePositionLiquidated(
    signature: string,
    event: PositionLiquidatedEvent
  ): Promise<void> {
    const userId = await this.getOrCreateUser(event.user)
    const liquidatorId = event.liquidator ? await this.getOrCreateUser(event.liquidator) : null

    // Find and update existing position
    const position = await this.prisma.position.findFirst({
      where: {
        userId,
        nonce: event.nonce,
        status: 'OPEN',
      },
    })

    if (position) {
      await this.prisma.position.update({
        where: { id: position.id },
        data: {
          closeSignature: signature,
          exitPrice: event.liquidationPrice,
          pnl: -BigInt(position.collateral.toString()),
          pnlPercent: -10000, // -100%
          status: 'LIQUIDATED',
          closedAt: new Date(Number(event.timestamp) * 1000),
        },
      })
    }

    // Create liquidation event, handling concurrent inserts gracefully
    try {
      await this.prisma.liquidationEvent.create({
        data: {
          userId,
          liquidatorId,
          signature,
          nonce: event.nonce,
          side: event.side === 0 ? 'LONG' : 'SHORT',
          sizeUsd: event.sizeUsd,
          leverage: event.leverage,
          entryPrice: event.entryPrice,
          liquidationPrice: event.liquidationPrice,
          collateralSeized: event.collateralSeized,
          liquidatorReward: event.liquidatorReward,
          timestamp: new Date(Number(event.timestamp) * 1000),
        },
      })
    } catch (err) {
      if (!isUniqueConstraintError(err)) throw err
      // Already recorded by concurrent request -- continue to update stats
    }

    // Update user stats
    const pnl = -BigInt(event.collateralSeized.toString())
    await this.updateUserStats(userId, pnl, event.sizeUsd, true, event.user)

    console.log(`[TransactionRecorder] Position liquidated: ${event.user} by ${event.liquidator}`)

    // Publish to Redis for WebSocket broadcast
    try {
      await redisPublisher.publish('liquidations', {
        user: event.user,
        nonce: event.nonce,
        liquidator: event.liquidator,
        side: event.side === 0 ? 'long' : 'short',
        sizeUsd: event.sizeUsd.toString(),
        leverage: event.leverage,
        entryPrice: event.entryPrice.toString(),
        liquidationPrice: event.liquidationPrice.toString(),
        collateralSeized: event.collateralSeized.toString(),
        liquidatorReward: event.liquidatorReward.toString(),
        timestamp: Number(event.timestamp),
        signature,
      })
    } catch (err) {
      console.error('[TransactionRecorder] Failed to publish liquidation to Redis:', err)
    }
  }

  private async updateUserStats(
    userId: string,
    pnl: bigint,
    volumeUsd: bigint,
    isLiquidation: boolean = false,
    walletAddress?: string
  ): Promise<void> {
    const result = await this.prisma.$transaction(async (tx) => {
      const stats = await tx.userStats.findUnique({
        where: { userId },
      })

      if (!stats) return null

      const isWin = pnl > 0n
      const isLoss = pnl < 0n || isLiquidation

      // Streak logic
      let newCurrentStreak = stats.currentStreak
      let newBestStreak = stats.bestStreak
      let newStreakStartedAt = stats.streakStartedAt

      if (isWin) {
        newCurrentStreak = stats.currentStreak + 1
        if (newCurrentStreak === 1) {
          newStreakStartedAt = new Date()
        }
        if (newCurrentStreak > stats.bestStreak) {
          newBestStreak = newCurrentStreak
        }
      } else if (isLoss) {
        newCurrentStreak = 0
        newStreakStartedAt = null
      }

      await tx.userStats.update({
        where: { userId },
        data: {
          totalTrades: { increment: 1 },
          winCount: isWin ? { increment: 1 } : undefined,
          lossCount: isLoss ? { increment: 1 } : undefined,
          liquidationCount: isLiquidation ? { increment: 1 } : undefined,
          totalPnl: { increment: pnl },
          bestPnl: pnl > stats.bestPnl ? pnl : undefined,
          worstPnl: pnl < stats.worstPnl ? pnl : undefined,
          totalVolumeUsd: { increment: volumeUsd },
          lastTradeAt: new Date(),
          firstTradeAt: stats.firstTradeAt || new Date(),
          currentStreak: newCurrentStreak,
          bestStreak: newBestStreak,
          streakStartedAt: newStreakStartedAt,
        },
      })

      return { isWin, newCurrentStreak }
    }, {
      isolationLevel: 'Serializable',
    })

    if (!result) return

    // Publish streak milestones to Redis (outside transaction)
    const milestones = STREAK_TIERS.filter(t => t.minStreak > 0).map(t => t.minStreak)
    if (result.isWin && milestones.includes(result.newCurrentStreak) && walletAddress) {
      const tierName = STREAK_TIERS.find(t => t.minStreak === result.newCurrentStreak)?.name ?? 'Unknown'
      try {
        await redisPublisher.publish('streaks', {
          user: walletAddress,
          streak: result.newCurrentStreak,
          milestone: tierName,
          timestamp: Math.floor(Date.now() / 1000),
        })
      } catch (err) {
        console.error('[TransactionRecorder] Failed to publish streak milestone to Redis:', err)
      }
    }
  }
}
