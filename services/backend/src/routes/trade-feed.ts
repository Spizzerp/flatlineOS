import { FastifyInstance, FastifyRequest, FastifyReply } from 'fastify'
import { getPrisma } from '../lib/fastify-helpers.js'

export async function tradeFeedRoutes(fastify: FastifyInstance) {
  // GET /api/trade-feed?limit=50
  fastify.get('/', async (request: FastifyRequest, reply: FastifyReply) => {
    const query = request.query as { limit?: string }
    const limit = Math.min(parseInt(query.limit || '50', 10), 100)

    const positions = await getPrisma(fastify).position.findMany({
      where: { status: { in: ['OPEN', 'CLOSED', 'LIQUIDATED'] } },
      orderBy: { updatedAt: 'desc' },
      take: limit,
      include: { user: { select: { walletAddress: true } } },
    })

    return positions.map((p) => ({
      id: p.id,
      type: p.status === 'OPEN' ? 'position_opened' : p.status === 'LIQUIDATED' ? 'liquidation' : 'position_closed',
      wallet: p.user.walletAddress,
      side: p.side.toLowerCase(),
      leverage: p.leverage,
      sizeUsd: p.sizeUsd.toString(),
      pnl: p.pnl?.toString() ?? null,
      pnlPercent: p.pnlPercent ?? null,
      status: p.status.toLowerCase(),
      timestamp: (p.closedAt || p.openedAt).toISOString(),
      signature: p.closeSignature || p.signature,
    }))
  })
}
