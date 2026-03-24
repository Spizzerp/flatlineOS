import { Prisma, PrismaClient, LeaderboardPeriod } from '@prisma/client'

const CACHE_DURATION_MS = {
  DAILY: 5 * 60 * 1000,     // 5 minutes
  WEEKLY: 15 * 60 * 1000,   // 15 minutes
  ALL_TIME: 60 * 60 * 1000, // 1 hour
}

export class LeaderboardService {
  constructor(private prisma: PrismaClient) {}

  async refreshCache(period: LeaderboardPeriod): Promise<void> {
    const now = new Date()
    let startDate: Date | undefined

    if (period === 'DAILY') {
      startDate = new Date(now.getTime() - 24 * 60 * 60 * 1000)
    } else if (period === 'WEEKLY') {
      startDate = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000)
    }

    // Aggregate PnL by user for the period
    const dateFilter = startDate
      ? Prisma.sql`AND p.closed_at >= ${startDate}`
      : Prisma.empty

    const aggregated = await this.prisma.$queryRaw<
      Array<{
        user_id: string
        wallet_address: string
        total_pnl: bigint
        win_count: bigint
        loss_count: bigint
        trade_count: bigint
      }>
    >`
      SELECT
        u.id as user_id,
        u.wallet_address,
        COALESCE(SUM(p.pnl), 0) as total_pnl,
        COUNT(CASE WHEN p.pnl > 0 THEN 1 END) as win_count,
        COUNT(CASE WHEN p.pnl < 0 THEN 1 END) as loss_count,
        COUNT(p.id) as trade_count
      FROM users u
      INNER JOIN positions p ON p.user_id = u.id
        AND p.status IN ('CLOSED', 'LIQUIDATED')
        ${dateFilter}
      GROUP BY u.id, u.wallet_address
      HAVING COUNT(p.id) > 0
      ORDER BY total_pnl DESC
      LIMIT 1000
    `

    // Delete old cache for this period
    await this.prisma.leaderboardCache.deleteMany({
      where: { period },
    })

    // Insert new cache entries
    const expiresAt = new Date(now.getTime() + CACHE_DURATION_MS[period])

    if (aggregated.length > 0) {
      await this.prisma.leaderboardCache.createMany({
        data: aggregated.map((row, index) => ({
          period,
          walletAddress: row.wallet_address,
          rank: index + 1,
          pnl: row.total_pnl,
          winCount: Number(row.win_count),
          lossCount: Number(row.loss_count),
          tradeCount: Number(row.trade_count),
          computedAt: now,
          expiresAt,
        })),
      })
    }

    console.log(`Refreshed ${period} leaderboard with ${aggregated.length} entries`)
  }

  async refreshAllCaches(): Promise<void> {
    await Promise.all([
      this.refreshCache('DAILY'),
      this.refreshCache('WEEKLY'),
      this.refreshCache('ALL_TIME'),
    ])
  }

  async invalidateAllCaches(): Promise<void> {
    await this.prisma.leaderboardCache.deleteMany({})
  }

  async getTopTraders(
    period: LeaderboardPeriod,
    limit: number = 50,
    offset: number = 0
  ): Promise<{
    entries: Array<{
      wallet: string
      rank: number
      pnl: string
      winCount: number
      lossCount: number
      tradeCount: number
    }>
    total: number
  }> {
    const cached = await this.prisma.leaderboardCache.findMany({
      where: {
        period,
        expiresAt: { gt: new Date() },
      },
      orderBy: { rank: 'asc' },
      skip: offset,
      take: limit,
    })

    // If cache is empty or expired, refresh
    if (cached.length === 0) {
      await this.refreshCache(period)
      return this.getTopTraders(period, limit, offset)
    }

    const total = await this.prisma.leaderboardCache.count({
      where: { period },
    })

    return {
      entries: cached.map((c) => ({
        wallet: c.walletAddress,
        rank: c.rank,
        pnl: c.pnl.toString(),
        winCount: c.winCount,
        lossCount: c.lossCount,
        tradeCount: c.tradeCount,
      })),
      total,
    }
  }

  async getUserRank(
    walletAddress: string,
    period: LeaderboardPeriod
  ): Promise<{
    rank: number
    pnl: string
    winCount: number
    lossCount: number
    tradeCount: number
  } | null> {
    const cached = await this.prisma.leaderboardCache.findFirst({
      where: {
        period,
        walletAddress,
        expiresAt: { gt: new Date() },
      },
    })

    if (!cached) {
      return null
    }

    return {
      rank: cached.rank,
      pnl: cached.pnl.toString(),
      winCount: cached.winCount,
      lossCount: cached.lossCount,
      tradeCount: cached.tradeCount,
    }
  }
}
