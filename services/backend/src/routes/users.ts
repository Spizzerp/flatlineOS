import { FastifyInstance, FastifyRequest, FastifyReply } from 'fastify'
import { getPrisma } from '../lib/fastify-helpers.js'
import { getCurrentTier, getNextTier, getMaxAllowedSize, getAvailableSizes } from '../lib/streak-tiers.js'

export async function usersRoutes(fastify: FastifyInstance) {
  // GET /api/users/:address/stats
  fastify.get('/:address/stats', async (request: FastifyRequest, reply: FastifyReply) => {
    const params = request.params as { address: string }

    const user = await getPrisma(fastify).user.findUnique({
      where: { walletAddress: params.address },
      include: {
        stats: true,
        lpShares: true,
      },
    })

    if (!user) {
      return reply.status(404).send({ error: 'User not found' })
    }

    const stats = user.stats
    const streak = stats?.currentStreak ?? 0
    const currentTier = getCurrentTier(streak)
    const nextTier = getNextTier(streak)

    return {
      walletAddress: user.walletAddress,
      createdAt: user.createdAt.toISOString(),

      // Trading stats
      trading: stats ? {
        totalTrades: stats.totalTrades,
        winCount: stats.winCount,
        lossCount: stats.lossCount,
        liquidationCount: stats.liquidationCount,
        winRate: stats.totalTrades > 0
          ? (stats.winCount / stats.totalTrades * 100).toFixed(2)
          : '0.00',
        totalPnl: stats.totalPnl.toString(),
        bestPnl: stats.bestPnl.toString(),
        worstPnl: stats.worstPnl.toString(),
        totalVolumeUsd: stats.totalVolumeUsd.toString(),
        firstTradeAt: stats.firstTradeAt?.toISOString() || null,
        lastTradeAt: stats.lastTradeAt?.toISOString() || null,
        currentStreak: stats.currentStreak,
        bestStreak: stats.bestStreak,
        streakStartedAt: stats.streakStartedAt?.toISOString() ?? null,
      } : null,

      // Streak-based position sizing
      streakTier: {
        maxAllowedSize: getMaxAllowedSize(streak),
        currentTier: currentTier.name,
        availableSizes: getAvailableSizes(streak),
        nextTier: nextTier ? {
          name: nextTier.name,
          winsNeeded: nextTier.minStreak - streak,
        } : null,
      },

      // LP stats
      lp: user.lpShares[0] ? {
        shares: user.lpShares[0].shares.toString(),
        cumulativeDeposits: user.lpShares[0].cumulativeDeposits.toString(),
        cumulativeWithdrawals: user.lpShares[0].cumulativeWithdrawals.toString(),
        lastDepositAt: user.lpShares[0].lastDepositAt?.toISOString() || null,
      } : null,
    }
  })

  // GET /api/users/:address
  fastify.get('/:address', async (request: FastifyRequest, reply: FastifyReply) => {
    const params = request.params as { address: string }

    const user = await getPrisma(fastify).user.findUnique({
      where: { walletAddress: params.address },
    })

    if (!user) {
      return reply.status(404).send({ error: 'User not found' })
    }

    return {
      walletAddress: user.walletAddress,
      createdAt: user.createdAt.toISOString(),
    }
  })

  // POST /api/users - Create or get user
  fastify.post('/', async (request: FastifyRequest, reply: FastifyReply) => {
    const body = request.body as { walletAddress: string }

    if (!body.walletAddress) {
      return reply.status(400).send({ error: 'walletAddress is required' })
    }

    const user = await getPrisma(fastify).user.upsert({
      where: { walletAddress: body.walletAddress },
      update: {},
      create: {
        walletAddress: body.walletAddress,
        stats: {
          create: {},
        },
      },
      include: { stats: true },
    })

    return {
      walletAddress: user.walletAddress,
      createdAt: user.createdAt.toISOString(),
      isNew: user.createdAt.getTime() > Date.now() - 1000, // Created in last second
    }
  })
}
