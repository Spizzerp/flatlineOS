import { FastifyInstance, FastifyRequest, FastifyReply } from 'fastify'
import { getPrisma } from '../lib/fastify-helpers.js'
import { STREAK_TIERS } from '../lib/streak-tiers.js'

export async function streakRoutes(fastify: FastifyInstance) {
  // GET /api/streaks/tiers
  fastify.get('/tiers', async (_request: FastifyRequest, _reply: FastifyReply) => {
    return {
      tiers: STREAK_TIERS,
    }
  })

  // GET /api/streaks/leaderboard?sort=current|best&limit=50
  fastify.get('/leaderboard', async (request: FastifyRequest, reply: FastifyReply) => {
    const query = request.query as { sort?: string; limit?: string }
    const sort = query.sort === 'best' ? 'best' : 'current'
    const limit = Math.min(parseInt(query.limit || '50', 10), 100)

    const orderBy = sort === 'best' ? { bestStreak: 'desc' as const } : { currentStreak: 'desc' as const }

    const stats = await getPrisma(fastify).userStats.findMany({
      where: sort === 'current' ? { currentStreak: { gt: 0 } } : { bestStreak: { gt: 0 } },
      orderBy,
      take: limit,
      include: { user: { select: { walletAddress: true } } },
    })

    return stats.map((s, i) => ({
      rank: i + 1,
      wallet: s.user.walletAddress,
      currentStreak: s.currentStreak,
      bestStreak: s.bestStreak,
      streakStartedAt: s.streakStartedAt?.toISOString() ?? null,
      totalTrades: s.totalTrades,
      winCount: s.winCount,
    }))
  })

  // GET /api/streaks/user/:address
  fastify.get('/user/:address', async (request: FastifyRequest, reply: FastifyReply) => {
    const params = request.params as { address: string }

    const user = await getPrisma(fastify).user.findUnique({
      where: { walletAddress: params.address },
      include: { stats: true },
    })

    if (!user || !user.stats) {
      return reply.status(404).send({ error: 'User not found' })
    }

    return {
      walletAddress: user.walletAddress,
      currentStreak: user.stats.currentStreak,
      bestStreak: user.stats.bestStreak,
      streakStartedAt: user.stats.streakStartedAt?.toISOString() ?? null,
    }
  })
}
