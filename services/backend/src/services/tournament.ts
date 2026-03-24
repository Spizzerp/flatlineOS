import { PrismaClient } from '@prisma/client'
import { redisPublisher } from './redis.js'

export class TournamentService {
  private prisma: PrismaClient
  private checkInterval: ReturnType<typeof setInterval> | null = null
  private leaderboardCache = new Map<string, { data: any[]; expiresAt: number }>()
  private static readonly CACHE_TTL_MS = 15_000 // 15 seconds

  constructor(prisma: PrismaClient) {
    this.prisma = prisma
  }

  start(): void {
    // Check every 30 seconds for tournaments to create/finalize
    this.checkInterval = setInterval(() => {
      this.tick().catch((err) => {
        console.error('[TournamentService] Tick failed:', err)
      })
    }, 30_000)

    // Run immediately on start
    this.tick().catch((err) => {
      console.error('[TournamentService] Initial tick failed:', err)
    })

    console.log('[TournamentService] Started')
  }

  stop(): void {
    if (this.checkInterval) {
      clearInterval(this.checkInterval)
      this.checkInterval = null
    }
    console.log('[TournamentService] Stopped')
  }

  private async tick(): Promise<void> {
    const now = new Date()

    // 1. Create upcoming tournaments if none exist
    await this.ensureUpcomingTournaments(now)

    // 2. Activate upcoming tournaments whose start time has passed
    await this.activateReadyTournaments(now)

    // 3. Finalize expired active tournaments
    await this.finalizeExpiredTournaments(now)
  }

  private async ensureUpcomingTournaments(now: Date): Promise<void> {
    // Check if we have an ACTIVE or UPCOMING hourly tournament
    const existing = await this.prisma.tournament.findFirst({
      where: {
        type: 'HOURLY',
        status: { in: ['ACTIVE', 'UPCOMING'] },
      },
    })

    if (!existing) {
      // Create next hourly tournament
      const startTime = new Date(now)
      startTime.setMinutes(0, 0, 0)
      // If we're past the hour mark, start at next hour
      if (now > startTime) {
        startTime.setHours(startTime.getHours() + 1)
      }

      const endTime = new Date(startTime)
      endTime.setHours(endTime.getHours() + 1)

      await this.prisma.tournament.create({
        data: {
          type: 'HOURLY',
          status: now >= startTime ? 'ACTIVE' : 'UPCOMING',
          startTime,
          endTime,
        },
      })
      console.log(`[TournamentService] Created hourly tournament: ${startTime.toISOString()} - ${endTime.toISOString()}`)
    }

    // Daily tournament
    const existingDaily = await this.prisma.tournament.findFirst({
      where: {
        type: 'DAILY',
        status: { in: ['ACTIVE', 'UPCOMING'] },
      },
    })

    if (!existingDaily) {
      const startTime = new Date(now)
      startTime.setHours(0, 0, 0, 0)
      if (now > startTime) {
        startTime.setDate(startTime.getDate() + 1)
      }

      const endTime = new Date(startTime)
      endTime.setDate(endTime.getDate() + 1)

      await this.prisma.tournament.create({
        data: {
          type: 'DAILY',
          status: now >= startTime ? 'ACTIVE' : 'UPCOMING',
          startTime,
          endTime,
        },
      })
      console.log(`[TournamentService] Created daily tournament`)
    }
  }

  private async activateReadyTournaments(now: Date): Promise<void> {
    await this.prisma.tournament.updateMany({
      where: {
        status: 'UPCOMING',
        startTime: { lte: now },
      },
      data: { status: 'ACTIVE' },
    })
  }

  private async finalizeExpiredTournaments(now: Date): Promise<void> {
    const expired = await this.prisma.tournament.findMany({
      where: {
        OR: [
          { status: 'ACTIVE', endTime: { lte: now } },
          { status: 'FINALIZING', retryCount: { lt: 3 } },
        ],
      },
    })

    for (const tournament of expired) {
      try {
        // Mark as finalizing (increment retry count)
        await this.prisma.tournament.update({
          where: { id: tournament.id },
          data: {
            status: 'FINALIZING',
            retryCount: { increment: tournament.status === 'FINALIZING' ? 1 : 0 },
          },
        })

        // Compute leaderboard from closed positions in the time window
        await this.computeAndSaveResults(tournament.id, tournament.startTime, tournament.endTime)

        // Mark as completed
        await this.prisma.tournament.update({
          where: { id: tournament.id },
          data: { status: 'COMPLETED' },
        })

        // Publish results to Redis
        const topEntries = await this.prisma.tournamentEntry.findMany({
          where: { tournamentId: tournament.id },
          orderBy: { pnl: 'desc' },
          take: 3,
        })

        try {
          await redisPublisher.publish('tournaments:ended', {
            tournamentId: tournament.id,
            type: tournament.type,
            winners: topEntries.map((e) => ({
              wallet: e.walletAddress,
              pnl: e.pnl.toString(),
              rank: e.rank,
            })),
            timestamp: Math.floor(now.getTime() / 1000),
          })
        } catch (err) {
          console.error('[TournamentService] Failed to publish tournament results:', err)
        }

        console.log(`[TournamentService] Finalized tournament ${tournament.id} (${tournament.type})`)
      } catch (err) {
        const retries = (tournament as any).retryCount ?? 0
        if (retries >= 2) {
          // Max retries reached — mark as FAILED
          await this.prisma.tournament.update({
            where: { id: tournament.id },
            data: { status: 'FAILED' },
          }).catch((e) => console.error('[TournamentService] Failed to mark tournament as FAILED:', e))
          console.error(`[TournamentService] Tournament ${tournament.id} marked as FAILED after 3 retries`)
        } else {
          console.error(`[TournamentService] Failed to finalize tournament ${tournament.id} (retry ${retries + 1}/3):`, err)
        }
      }
    }
  }

  private async computeAndSaveResults(
    tournamentId: string,
    startTime: Date,
    endTime: Date
  ): Promise<void> {
    // Aggregate PnL from closed/liquidated positions in the time window
    const results = await this.prisma.position.groupBy({
      by: ['userId'],
      where: {
        status: { in: ['CLOSED', 'LIQUIDATED'] },
        closedAt: { gte: startTime, lte: endTime },
      },
      _sum: { pnl: true },
      _count: { id: true },
    })

    // Sort by PnL descending
    const sorted = results
      .map((r) => ({
        userId: r.userId,
        pnl: r._sum.pnl ?? BigInt(0),
        tradeCount: r._count.id,
      }))
      .sort((a, b) => {
        if (a.pnl > b.pnl) return -1
        if (a.pnl < b.pnl) return 1
        return 0
      })

    // Fetch wallet addresses for users
    const userIds = sorted.map((s) => s.userId)
    const users = await this.prisma.user.findMany({
      where: { id: { in: userIds } },
      select: { id: true, walletAddress: true },
    })
    const userMap = new Map(users.map((u) => [u.id, u.walletAddress]))

    // Update tournament stats
    await this.prisma.tournament.update({
      where: { id: tournamentId },
      data: {
        participantCount: sorted.length,
        totalTrades: sorted.reduce((sum, s) => sum + s.tradeCount, 0),
      },
    })

    // Upsert entries with rank (batched in a single transaction)
    const upsertOps = sorted.map((entry, i) => {
      const wallet = userMap.get(entry.userId) || ''
      return this.prisma.tournamentEntry.upsert({
        where: {
          tournamentId_userId: {
            tournamentId,
            userId: entry.userId,
          },
        },
        create: {
          tournamentId,
          userId: entry.userId,
          walletAddress: wallet,
          pnl: entry.pnl,
          tradeCount: entry.tradeCount,
          rank: i + 1,
        },
        update: {
          pnl: entry.pnl,
          tradeCount: entry.tradeCount,
          rank: i + 1,
          walletAddress: wallet,
        },
      })
    })

    await this.prisma.$transaction(upsertOps)
  }

  // Public method for route handlers
  async getActiveTournaments() {
    return this.prisma.tournament.findMany({
      where: { status: { in: ['ACTIVE', 'UPCOMING'] } },
      orderBy: { startTime: 'asc' },
    })
  }

  async getTournamentLeaderboard(tournamentId: string, limit: number = 50) {
    // Check if tournament exists
    const tournament = await this.prisma.tournament.findUnique({
      where: { id: tournamentId },
    })

    if (!tournament) return null

    // For completed tournaments, use cached entries
    if (tournament.status === 'COMPLETED') {
      return this.prisma.tournamentEntry.findMany({
        where: { tournamentId },
        orderBy: { rank: 'asc' },
        take: limit,
      })
    }

    // For active tournaments, check cache first
    const cacheKey = `${tournamentId}:${limit}`
    const cached = this.leaderboardCache.get(cacheKey)
    if (cached && cached.expiresAt > Date.now()) {
      return cached.data
    }

    // Compute live
    const results = await this.prisma.position.groupBy({
      by: ['userId'],
      where: {
        status: { in: ['CLOSED', 'LIQUIDATED'] },
        closedAt: { gte: tournament.startTime, lte: tournament.endTime },
      },
      _sum: { pnl: true },
      _count: { id: true },
    })

    const sorted = results
      .map((r) => ({
        userId: r.userId,
        pnl: r._sum.pnl ?? BigInt(0),
        tradeCount: r._count.id,
      }))
      .sort((a, b) => (a.pnl > b.pnl ? -1 : a.pnl < b.pnl ? 1 : 0))
      .slice(0, limit)

    const userIds = sorted.map((s) => s.userId)
    const users = await this.prisma.user.findMany({
      where: { id: { in: userIds } },
      select: { id: true, walletAddress: true },
    })
    const userMap = new Map(users.map((u) => [u.id, u.walletAddress]))

    const data = sorted.map((s, i) => ({
      walletAddress: userMap.get(s.userId) || '',
      pnl: s.pnl,
      tradeCount: s.tradeCount,
      rank: i + 1,
    }))

    // Cache the result
    this.leaderboardCache.set(cacheKey, {
      data,
      expiresAt: Date.now() + TournamentService.CACHE_TTL_MS,
    })

    return data
  }
}
