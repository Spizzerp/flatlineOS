import { FastifyPluginAsync } from 'fastify'
import { z } from 'zod'
import { buildPositionTransaction, buildLiquidationTransaction, buildDegenTransaction, getCurrentPrice, buildInsuranceTransaction } from '../services/pyth-builder.js'
import { assetCache } from '../services/asset-cache.js'
import { poolStatsCache } from '../services/pool-stats-cache.js'
import { fundingRateCache } from '../services/funding-rate-cache.js'
import { AMOUNT_TO_MICRO_USD } from '../lib/constants.js'
import { validateStreakSize } from '../lib/streak-validator.js'

// Liquidation request schema
const buildLiquidationSchema = z.object({
  liquidatorPublicKey: z.string().min(32).max(64),
  positionOwner: z.string().min(32).max(64),
  nonce: z.number().int().min(0).max(255),
  assetId: z.number().int().min(0).max(65535).optional().default(0),
})

// Request schema
const buildTransactionSchema = z.object({
  action: z.enum(['open', 'close']),
  userPublicKey: z.string().min(32).max(64),
  assetId: z.number().int().min(0).max(65535).optional().default(0),
  side: z.enum(['long', 'short']).optional(),
  size: z.enum(['$1', '$5', '$10', '$15', '$20', '$25', '$50']).optional(),
  leverage: z.union([z.literal(100), z.literal(500), z.literal(1000)]).optional(),
  nonce: z.number().int().min(0).max(255).optional(),
  gridBudgetLamports: z.number().int().min(0).optional(),
})

// Degen batch request schema
const buildDegenSchema = z.object({
  action: z.enum(['open', 'close']),
  userPublicKey: z.string().min(32).max(64),
  positions: z.array(z.object({
    assetId: z.number().int().min(0).max(65535),
    side: z.enum(['long', 'short']),
    size: z.enum(['$1', '$5', '$10', '$15', '$20', '$25', '$50']).optional(),
    leverage: z.union([z.literal(100), z.literal(500), z.literal(1000)]).optional(),
    nonce: z.number().int().min(0).max(255),
  })).min(1).max(3),
})

// Insurance transaction schema
const buildInsuranceSchema = z.object({
  action: z.enum(['deposit', 'withdraw']),
  userPublicKey: z.string().min(32).max(64),
  amount: z.string().regex(/^\d+$/, 'amount must be a numeric string'),
})

export const pythRoutes: FastifyPluginAsync = async (fastify) => {
  /**
   * Build a position transaction with Pyth price update
   *
   * POST /pyth/build-transaction
   * Body: { action, userPublicKey, assetId?, side?, size?, leverage?, nonce? }
   *
   * Returns: { transactions, currentPrice, message }
   */
  fastify.post('/build-transaction', async (request, reply) => {
    try {
      const body = buildTransactionSchema.parse(request.body)

      // Streak-based position size validation
      if (body.action === 'open' && body.size) {
        const sizeMicroUsd = AMOUNT_TO_MICRO_USD[body.size]
        if (sizeMicroUsd) {
          const error = await validateStreakSize(sizeMicroUsd, body.userPublicKey, fastify.prisma ?? null)
          if (error) {
            return reply.status(403).send({ error })
          }
        }
      }

      const result = await buildPositionTransaction({
        action: body.action,
        userPublicKey: body.userPublicKey,
        assetId: body.assetId,
        side: body.side as 'long' | 'short' | undefined,
        size: body.size as '$1' | '$5' | '$10' | '$15' | '$20' | '$25' | '$50' | undefined,
        leverage: body.leverage as 100 | 500 | 1000 | undefined,
        nonce: body.nonce,
        gridBudgetLamports: body.gridBudgetLamports,
      })

      return result
    } catch (error) {
      fastify.log.error(error, 'Failed to build transaction')

      if (error instanceof z.ZodError) {
        return reply.status(400).send({
          error: 'Invalid request parameters',
          details: error.errors,
        })
      }

      const message = error instanceof Error ? error.message : 'Unknown error'
      return reply.status(500).send({
        error: message,
      })
    }
  })

  /**
   * Build a liquidation transaction with Pyth price update
   *
   * POST /pyth/build-liquidation
   * Body: { liquidatorPublicKey, positionOwner, nonce, assetId? }
   *
   * Returns: { transactions, currentPrice, message }
   */
  fastify.post('/build-liquidation', async (request, reply) => {
    try {
      const body = buildLiquidationSchema.parse(request.body)

      const result = await buildLiquidationTransaction({
        liquidatorPublicKey: body.liquidatorPublicKey,
        positionOwner: body.positionOwner,
        nonce: body.nonce,
        assetId: body.assetId,
      })

      return result
    } catch (error) {
      fastify.log.error(error, 'Failed to build liquidation transaction')

      if (error instanceof z.ZodError) {
        return reply.status(400).send({
          error: 'Invalid request parameters',
          details: error.errors,
        })
      }

      const message = error instanceof Error ? error.message : 'Unknown error'
      return reply.status(500).send({
        error: message,
      })
    }
  })

  /**
   * Build a batch degen transaction (open/close multiple positions at once)
   *
   * POST /pyth/build-degen-transaction
   * Body: { action, userPublicKey, positions: [{ assetId, side, size, leverage, nonce }] }
   *
   * Returns: { transactions, message }
   */
  fastify.post('/build-degen-transaction', async (request, reply) => {
    try {
      const body = buildDegenSchema.parse(request.body)

      // Streak-based position size validation for each position in batch
      if (body.action === 'open') {
        for (const pos of body.positions) {
          const size = pos.size
          if (size) {
            const sizeMicroUsd = AMOUNT_TO_MICRO_USD[size]
            if (sizeMicroUsd) {
              const error = await validateStreakSize(sizeMicroUsd, body.userPublicKey, fastify.prisma ?? null)
              if (error) {
                return reply.status(403).send({ error })
              }
            }
          }
        }
      }

      const result = await buildDegenTransaction({
        action: body.action,
        userPublicKey: body.userPublicKey,
        positions: body.positions.map((p) => ({
          assetId: p.assetId,
          side: p.side as 'long' | 'short',
          size: p.size as '$1' | '$5' | '$10' | '$15' | '$20' | '$25' | '$50' | undefined,
          leverage: p.leverage as 100 | 500 | 1000 | undefined,
          nonce: p.nonce,
        })),
      })

      return result
    } catch (error) {
      fastify.log.error(error, 'Failed to build degen transaction')

      if (error instanceof z.ZodError) {
        return reply.status(400).send({
          error: 'Invalid request parameters',
          details: error.errors,
        })
      }

      const message = error instanceof Error ? error.message : 'Unknown error'
      return reply.status(500).send({
        error: message,
      })
    }
  })

  /**
   * Get current price from Hermes for a given asset
   *
   * GET /pyth/price?assetId=0
   *
   * Returns: { price, confidence, publishTime }
   */
  fastify.get('/price', async (request, reply) => {
    try {
      const { assetId } = request.query as { assetId?: string }
      const id = assetId !== undefined ? parseInt(assetId, 10) : 0
      const result = await getCurrentPrice(id)
      return result
    } catch (error) {
      fastify.log.error(error, 'Failed to get price')
      const message = error instanceof Error ? error.message : 'Unknown error'
      return reply.status(500).send({
        error: message,
      })
    }
  })

  /**
   * Get all enabled assets from the on-chain registry
   *
   * GET /pyth/assets
   *
   * Returns: { assets: CachedAsset[] }
   */
  fastify.get('/assets', async (_request, _reply) => {
    const assets = assetCache.getEnabledAssets()
    return { assets }
  })

  /**
   * Get LP pool stats (utilization, estimated dynamic fee)
   *
   * GET /pyth/pool-stats
   *
   * Returns: { totalLiquidity, reservedLiquidity, utilizationBps, estimatedFeeBps, ... }
   */
  fastify.get('/pool-stats', async (_request, reply) => {
    const stats = poolStatsCache.getStats()
    if (!stats) {
      return reply.status(503).send({ error: 'Pool stats not yet available' })
    }
    return {
      totalLiquidity: stats.totalLiquidity.toString(),
      reservedLiquidity: stats.reservedLiquidity.toString(),
      utilizationBps: stats.utilizationBps,
      estimatedFeeBps: stats.estimatedFeeBps,
      openPositions: stats.openPositions,
      globalSpreadBps: stats.globalSpreadBps,
    }
  })

  /**
   * Get current funding rate for an asset
   *
   * GET /pyth/funding-rate?assetId=0
   *
   * Returns: { assetId, currentRateBps, longExposure, shortExposure, ... }
   */
  fastify.get('/funding-rate', async (request, reply) => {
    const { assetId } = request.query as { assetId?: string }
    const id = assetId !== undefined ? parseInt(assetId, 10) : 0
    const rate = fundingRateCache.getRate(id)
    if (!rate) {
      return reply.status(404).send({ error: `No funding rate data for asset ${id}` })
    }
    return {
      assetId: rate.assetId,
      currentRateBps: rate.currentRateBps,
      longExposure: rate.longExposure.toString(),
      shortExposure: rate.shortExposure.toString(),
      cumulativeFundingIndex: rate.cumulativeFundingIndex.toString(),
      openPositions: rate.openPositions,
    }
  })

  /**
   * Build an insurance fund deposit/withdraw transaction
   *
   * POST /pyth/build-insurance-transaction
   * Body: { action: 'deposit'|'withdraw', userPublicKey, amount }
   *
   * Returns: { transactions: [{ message, signers }] }
   */
  fastify.post('/build-insurance-transaction', async (request, reply) => {
    try {
      const body = buildInsuranceSchema.parse(request.body)

      const result = await buildInsuranceTransaction({
        action: body.action,
        userPublicKey: body.userPublicKey,
        amount: body.amount,
      })

      return result
    } catch (error) {
      fastify.log.error(error, 'Failed to build insurance transaction')

      if (error instanceof z.ZodError) {
        return reply.status(400).send({
          error: 'Invalid request parameters',
          details: error.errors,
        })
      }

      const message = error instanceof Error ? error.message : 'Unknown error'
      return reply.status(500).send({
        error: message,
      })
    }
  })
}
