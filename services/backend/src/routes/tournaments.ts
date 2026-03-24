import { FastifyInstance, FastifyRequest, FastifyReply } from 'fastify'

export async function tournamentRoutes(fastify: FastifyInstance) {
  // GET /api/tournaments?status=active
  fastify.get('/', async (request: FastifyRequest) => {
    const query = request.query as { status?: string }

    if (!fastify.tournamentService) {
      return { tournaments: [] }
    }

    const tournaments = await fastify.tournamentService.getActiveTournaments()

    return {
      tournaments: tournaments.map((t) => ({
        id: t.id,
        type: t.type,
        status: t.status,
        startTime: t.startTime.toISOString(),
        endTime: t.endTime.toISOString(),
        participantCount: t.participantCount,
        totalTrades: t.totalTrades,
      })),
    }
  })

  // GET /api/tournaments/:id/leaderboard?limit=50
  fastify.get('/:id/leaderboard', async (request: FastifyRequest, reply: FastifyReply) => {
    const params = request.params as { id: string }
    const query = request.query as { limit?: string }
    const limit = Math.min(parseInt(query.limit || '50', 10), 100)

    if (!fastify.tournamentService) {
      return reply.status(503).send({ error: 'Tournament service not available' })
    }

    const entries = await fastify.tournamentService.getTournamentLeaderboard(params.id, limit)

    if (!entries) {
      return reply.status(404).send({ error: 'Tournament not found' })
    }

    return {
      entries: entries.map((e: any) => ({
        wallet: e.walletAddress,
        pnl: e.pnl.toString(),
        tradeCount: e.tradeCount,
        rank: e.rank,
      })),
    }
  })

  // GET /api/tournaments/history?type=hourly&limit=10
  fastify.get('/history', async (request: FastifyRequest) => {
    const query = request.query as { type?: string; limit?: string }
    const limit = Math.min(parseInt(query.limit || '10', 10), 50)
    const type = query.type?.toUpperCase()

    if (!fastify.prisma) return { tournaments: [] }

    const where: any = { status: 'COMPLETED' }
    if (type && ['HOURLY', 'DAILY', 'WEEKLY'].includes(type)) {
      where.type = type
    }

    const tournaments = await fastify.prisma.tournament.findMany({
      where,
      orderBy: { endTime: 'desc' },
      take: limit,
      include: {
        entries: {
          where: { rank: { lte: 3 } },
          orderBy: { rank: 'asc' },
        },
      },
    })

    return {
      tournaments: tournaments.map((t) => ({
        id: t.id,
        type: t.type,
        startTime: t.startTime.toISOString(),
        endTime: t.endTime.toISOString(),
        participantCount: t.participantCount,
        totalTrades: t.totalTrades,
        winners: t.entries.map((e) => ({
          wallet: e.walletAddress,
          pnl: e.pnl.toString(),
          rank: e.rank,
        })),
      })),
    }
  })
}
