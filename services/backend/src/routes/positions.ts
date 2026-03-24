import { FastifyInstance, FastifyRequest, FastifyReply } from 'fastify'
import rateLimit from '@fastify/rate-limit'
import { z } from 'zod'
import { PrismaClient } from '@prisma/client'
import { TransactionRecorder } from '../services/transaction-recorder.js'

const BASE58_REGEX = /^[1-9A-HJ-NP-Za-km-z]+$/

// Helper to get prisma client with type assertion
// These routes are only loaded when DATABASE_URL is configured
function getPrisma(fastify: FastifyInstance): PrismaClient {
  if (!fastify.prisma) {
    throw new Error('Database not configured')
  }
  return fastify.prisma
}

const positionStatusSchema = z.enum(['OPEN', 'CLOSED', 'LIQUIDATED']).optional()

const recordBodySchema = z.object({
  signature: z.string().min(80).max(90),
})

export async function positionsRoutes(fastify: FastifyInstance) {
  // Rate limit the record endpoint to prevent RPC exhaustion
  await fastify.register(rateLimit, {
    max: 30,
    timeWindow: '1 minute',
    keyGenerator: (request) => request.ip,
  })

  // Reuse a single recorder instance across requests
  let recorder: TransactionRecorder | null = null
  function getRecorder(fastify: FastifyInstance): TransactionRecorder {
    if (!recorder) {
      recorder = new TransactionRecorder(
        fastify.connection!,
        getPrisma(fastify),
        fastify.leaderboardService!
      )
    }
    return recorder
  }

  // POST /api/positions/record
  fastify.post('/record', async (request: FastifyRequest, reply: FastifyReply) => {
    const parseResult = recordBodySchema.safeParse(request.body)
    if (!parseResult.success) {
      return reply.status(400).send({ error: 'Invalid signature format' })
    }

    const { signature } = parseResult.data

    if (!BASE58_REGEX.test(signature)) {
      return reply.status(400).send({ error: 'Invalid base58 signature' })
    }

    if (!fastify.connection || !fastify.leaderboardService) {
      return reply.status(503).send({ error: 'Services not available' })
    }

    const result = await getRecorder(fastify).recordTransaction(signature)

    switch (result.status) {
      case 'recorded':
      case 'already_recorded':
      case 'no_events':
        return reply.status(200).send(result)
      case 'not_confirmed':
        return reply.status(202).send(result)
      case 'tx_failed':
        return reply.status(422).send(result)
    }
  })

  // GET /api/positions/:address/history
  fastify.get('/:address/history', async (request: FastifyRequest, reply: FastifyReply) => {
    const params = request.params as { address: string }
    const query = request.query as {
      status?: string
      limit?: string
      offset?: string
    }

    const status = positionStatusSchema.parse(query.status)
    const limit = Math.min(parseInt(query.limit || '50', 10), 100)
    const offset = parseInt(query.offset || '0', 10)

    const user = await getPrisma(fastify).user.findUnique({
      where: { walletAddress: params.address },
    })

    if (!user) {
      return reply.status(404).send({ error: 'User not found' })
    }

    const where = {
      userId: user.id,
      ...(status && { status }),
    }

    const [positions, total] = await Promise.all([
      getPrisma(fastify).position.findMany({
        where,
        orderBy: { openedAt: 'desc' },
        skip: offset,
        take: limit,
      }),
      getPrisma(fastify).position.count({ where }),
    ])

    return {
      positions: positions.map((p) => ({
        id: p.id,
        signature: p.signature,
        closeSignature: p.closeSignature,
        nonce: p.nonce,
        side: p.side.toLowerCase(),
        sizeUsd: p.sizeUsd.toString(),
        leverage: p.leverage,
        collateral: p.collateral.toString(),
        entryPrice: p.entryPrice.toString(),
        exitPrice: p.exitPrice?.toString() || null,
        liquidationPrice: p.liquidationPrice.toString(),
        priceExpo: p.priceExpo,
        pnl: p.pnl?.toString() || null,
        pnlPercent: p.pnlPercent,
        status: p.status.toLowerCase(),
        openedAt: p.openedAt.toISOString(),
        closedAt: p.closedAt?.toISOString() || null,
      })),
      total,
      limit,
      offset,
    }
  })

  // GET /api/positions/recent-liquidations
  fastify.get('/recent-liquidations', async (request: FastifyRequest, reply: FastifyReply) => {
    const query = request.query as { limit?: string }
    const limit = Math.min(parseInt(query.limit || '20', 10), 50)

    const liquidations = await getPrisma(fastify).liquidationEvent.findMany({
      orderBy: { timestamp: 'desc' },
      take: limit,
      include: {
        user: {
          select: { walletAddress: true },
        },
        liquidator: {
          select: { walletAddress: true },
        },
      },
    })

    return {
      liquidations: liquidations.map((l) => ({
        id: l.id,
        signature: l.signature,
        userWallet: l.user.walletAddress,
        liquidatorWallet: l.liquidator?.walletAddress || null,
        nonce: l.nonce,
        side: l.side.toLowerCase(),
        sizeUsd: l.sizeUsd.toString(),
        leverage: l.leverage,
        entryPrice: l.entryPrice.toString(),
        liquidationPrice: l.liquidationPrice.toString(),
        collateralSeized: l.collateralSeized.toString(),
        liquidatorReward: l.liquidatorReward.toString(),
        timestamp: l.timestamp.toISOString(),
      })),
    }
  })

  // GET /api/positions/:signature
  fastify.get('/tx/:signature', async (request: FastifyRequest, reply: FastifyReply) => {
    const params = request.params as { signature: string }

    const position = await getPrisma(fastify).position.findUnique({
      where: { signature: params.signature },
      include: {
        user: {
          select: { walletAddress: true },
        },
      },
    })

    if (!position) {
      return reply.status(404).send({ error: 'Position not found' })
    }

    return {
      id: position.id,
      userWallet: position.user.walletAddress,
      signature: position.signature,
      closeSignature: position.closeSignature,
      nonce: position.nonce,
      side: position.side.toLowerCase(),
      sizeUsd: position.sizeUsd.toString(),
      leverage: position.leverage,
      collateral: position.collateral.toString(),
      entryPrice: position.entryPrice.toString(),
      exitPrice: position.exitPrice?.toString() || null,
      liquidationPrice: position.liquidationPrice.toString(),
      priceExpo: position.priceExpo,
      pnl: position.pnl?.toString() || null,
      pnlPercent: position.pnlPercent,
      status: position.status.toLowerCase(),
      openedAt: position.openedAt.toISOString(),
      closedAt: position.closedAt?.toISOString() || null,
    }
  })
}
