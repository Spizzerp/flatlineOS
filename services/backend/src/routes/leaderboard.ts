import { FastifyInstance, FastifyRequest, FastifyReply } from 'fastify'
import { z } from 'zod'
import { LeaderboardPeriod, Prisma, PrismaClient } from '@prisma/client'

// Helper to get prisma client with type assertion
// These routes are only loaded when DATABASE_URL is configured
function getPrisma(fastify: FastifyInstance): PrismaClient {
  if (!fastify.prisma) {
    throw new Error('Database not configured')
  }
  return fastify.prisma
}

const periodSchema = z.enum(['daily', 'weekly', 'alltime']).default('daily')

const periodMap: Record<string, LeaderboardPeriod> = {
  daily: 'DAILY',
  weekly: 'WEEKLY',
  alltime: 'ALL_TIME',
}

interface LeaderboardEntry {
  wallet: string
  rank: number
  pnl: string
  winCount: number
  lossCount: number
  tradeCount: number
}

export async function leaderboardRoutes(fastify: FastifyInstance) {
  // GET /api/leaderboard?period=daily|weekly|alltime
  fastify.get('/', async (request: FastifyRequest, reply: FastifyReply) => {
    const query = request.query as { period?: string; limit?: string; offset?: string }
    const period = periodSchema.parse(query.period)
    const limit = Math.min(parseInt(query.limit || '50', 10), 100)
    const offset = parseInt(query.offset || '0', 10)

    const dbPeriod = periodMap[period]

    // Try to get from cache first
    const cached = await getPrisma(fastify).leaderboardCache.findMany({
      where: {
        period: dbPeriod,
        expiresAt: { gt: new Date() },
      },
      orderBy: { rank: 'asc' },
      skip: offset,
      take: limit,
    })

    if (cached.length > 0) {
      const entries: LeaderboardEntry[] = cached.map((c) => ({
        wallet: c.walletAddress,
        rank: c.rank,
        pnl: c.pnl.toString(),
        winCount: c.winCount,
        lossCount: c.lossCount,
        tradeCount: c.tradeCount,
      }))

      return {
        period,
        entries,
        total: await getPrisma(fastify).leaderboardCache.count({
          where: { period: dbPeriod },
        }),
        limit,
        offset,
      }
    }

    // If no cache, compute from positions
    const now = new Date()
    let startDate: Date | undefined

    if (period === 'daily') {
      startDate = new Date(now.getTime() - 24 * 60 * 60 * 1000)
    } else if (period === 'weekly') {
      startDate = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000)
    }

    // Aggregate from positions table
    const dateFilter = startDate
      ? Prisma.sql`AND p.closed_at >= ${startDate}`
      : Prisma.empty

    const aggregated = await getPrisma(fastify).$queryRaw<
      Array<{
        wallet_address: string
        total_pnl: bigint
        win_count: bigint
        loss_count: bigint
        trade_count: bigint
      }>
    >`
      SELECT
        u.wallet_address,
        COALESCE(SUM(p.pnl), 0) as total_pnl,
        COUNT(CASE WHEN p.pnl > 0 THEN 1 END) as win_count,
        COUNT(CASE WHEN p.pnl < 0 THEN 1 END) as loss_count,
        COUNT(p.id) as trade_count
      FROM users u
      LEFT JOIN positions p ON p.user_id = u.id
        AND p.status IN ('CLOSED', 'LIQUIDATED')
        ${dateFilter}
      GROUP BY u.id, u.wallet_address
      HAVING COUNT(p.id) > 0
      ORDER BY total_pnl DESC
      LIMIT ${limit}
      OFFSET ${offset}
    `

    const entries: LeaderboardEntry[] = aggregated.map((row, index) => ({
      wallet: row.wallet_address,
      rank: offset + index + 1,
      pnl: row.total_pnl.toString(),
      winCount: Number(row.win_count),
      lossCount: Number(row.loss_count),
      tradeCount: Number(row.trade_count),
    }))

    return {
      period,
      entries,
      total: entries.length,
      limit,
      offset,
    }
  })

  // GET /api/leaderboard/user/:address
  fastify.get('/user/:address', async (request: FastifyRequest, reply: FastifyReply) => {
    const params = request.params as { address: string }
    const query = request.query as { period?: string }
    const period = periodSchema.parse(query.period)
    const dbPeriod = periodMap[period]

    // Try cache first
    const cached = await getPrisma(fastify).leaderboardCache.findFirst({
      where: {
        period: dbPeriod,
        walletAddress: params.address,
        expiresAt: { gt: new Date() },
      },
    })

    if (cached) {
      return {
        wallet: cached.walletAddress,
        rank: cached.rank,
        pnl: cached.pnl.toString(),
        winCount: cached.winCount,
        lossCount: cached.lossCount,
        tradeCount: cached.tradeCount,
        period,
      }
    }

    // Get user stats
    const user = await getPrisma(fastify).user.findUnique({
      where: { walletAddress: params.address },
      include: { stats: true },
    })

    if (!user) {
      return reply.status(404).send({ error: 'User not found' })
    }

    // Calculate rank by counting users with higher PnL
    const now = new Date()
    let startDate: Date | undefined

    if (period === 'daily') {
      startDate = new Date(now.getTime() - 24 * 60 * 60 * 1000)
    } else if (period === 'weekly') {
      startDate = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000)
    }

    // Get user's PnL for the period
    const userPnl = await getPrisma(fastify).position.aggregate({
      where: {
        userId: user.id,
        status: { in: ['CLOSED', 'LIQUIDATED'] },
        ...(startDate && { closedAt: { gte: startDate } }),
      },
      _sum: { pnl: true },
      _count: true,
    })

    if (userPnl._count === 0) {
      return reply.status(404).send({ error: 'No trades in this period' })
    }

    const pnl = userPnl._sum.pnl || BigInt(0)

    // Count users with higher PnL to determine rank
    const rankDateFilter = startDate
      ? Prisma.sql`AND p.closed_at >= ${startDate}`
      : Prisma.empty

    const higherRanked = await getPrisma(fastify).$queryRaw<Array<{ user_id: string }>>`
      SELECT u.id as user_id
      FROM users u
      INNER JOIN positions p ON p.user_id = u.id
        AND p.status IN ('CLOSED', 'LIQUIDATED')
        ${rankDateFilter}
      GROUP BY u.id
      HAVING SUM(p.pnl) > ${pnl}
    `

    const rank = higherRanked.length + 1

    // Get win/loss counts
    const winCount = await getPrisma(fastify).position.count({
      where: {
        userId: user.id,
        status: { in: ['CLOSED', 'LIQUIDATED'] },
        pnl: { gt: 0 },
        ...(startDate && { closedAt: { gte: startDate } }),
      },
    })

    const lossCount = await getPrisma(fastify).position.count({
      where: {
        userId: user.id,
        status: { in: ['CLOSED', 'LIQUIDATED'] },
        pnl: { lt: 0 },
        ...(startDate && { closedAt: { gte: startDate } }),
      },
    })

    return {
      wallet: user.walletAddress,
      rank,
      pnl: pnl.toString(),
      winCount,
      lossCount,
      tradeCount: userPnl._count || 0,
      period,
    }
  })
}
