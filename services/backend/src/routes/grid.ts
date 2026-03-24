import { FastifyPluginAsync } from 'fastify'
import { z } from 'zod'
import {
  buildGridBetTransaction,
  buildAndSendGridBetSessionTransaction,
  buildInitializeGridSessionTransaction,
  buildTopUpGridSessionTransaction,
} from '../services/pyth-builder.js'
import { Connection, PublicKey } from '@solana/web3.js'
import { config } from '../config.js'
import { PROGRAM_ID, deriveGridSessionPDA } from '../lib/constants.js'

// GridBet v3 account layout offsets (after 8-byte discriminator)
const GRID_BET_LAYOUT = {
  owner: 8,                  // Pubkey (32)
  assetId: 40,               // u16 (2)
  centerPrice: 42,           // i64 (8)
  priceExpo: 50,             // i32 (4)
  rowBandBps: 54,            // u16 (2)
  numRows: 56,               // u8 (1)
  targetRow: 57,             // u8 (1)
  wager: 58,                 // u64 (8)
  rowMultiplierBps: 66,      // u16 (2)
  columnMultiplierBps: 68,   // u16 (2)
  combinedMultiplierBps: 70, // u16 (2)
  maxPayout: 72,             // u64 (8)
  status: 80,                // u8 (1)
  placedAt: 81,              // i64 (8)
  finalizationTs: 89,        // i64 (8)
  minDwellSecs: 97,          // u16 (2)
}

function parseGridBet(data: Buffer) {
  const statusByte = data.readUInt8(GRID_BET_LAYOUT.status)
  return {
    owner: new PublicKey(data.subarray(GRID_BET_LAYOUT.owner, GRID_BET_LAYOUT.owner + 32)).toBase58(),
    assetId: data.readUInt16LE(GRID_BET_LAYOUT.assetId),
    centerPrice: Number(data.readBigInt64LE(GRID_BET_LAYOUT.centerPrice)),
    priceExpo: data.readInt32LE(GRID_BET_LAYOUT.priceExpo),
    rowBandBps: data.readUInt16LE(GRID_BET_LAYOUT.rowBandBps),
    numRows: data.readUInt8(GRID_BET_LAYOUT.numRows),
    targetRow: data.readUInt8(GRID_BET_LAYOUT.targetRow),
    wager: data.readBigUInt64LE(GRID_BET_LAYOUT.wager).toString(),
    rowMultiplierBps: data.readUInt16LE(GRID_BET_LAYOUT.rowMultiplierBps),
    columnMultiplierBps: data.readUInt16LE(GRID_BET_LAYOUT.columnMultiplierBps),
    combinedMultiplierBps: data.readUInt16LE(GRID_BET_LAYOUT.combinedMultiplierBps),
    maxPayout: data.readBigUInt64LE(GRID_BET_LAYOUT.maxPayout).toString(),
    status: statusByte === 0 ? 'active' as const
      : statusByte === 1 ? 'won' as const
      : statusByte === 2 ? 'expired' as const
      : 'cancelled' as const,
    placedAt: Number(data.readBigInt64LE(GRID_BET_LAYOUT.placedAt)),
    finalizationTs: Number(data.readBigInt64LE(GRID_BET_LAYOUT.finalizationTs)),
    minDwellSecs: data.readUInt16LE(GRID_BET_LAYOUT.minDwellSecs),
  }
}

const placeBetSchema = z.object({
  userPublicKey: z.string().min(32).max(64),
  assetId: z.number().int().min(0).max(65535),
  rowIndex: z.number().int().min(0).max(6),
  wagerUsd: z.string(), // microUSD as string
  finalizationTs: z.number(),
  columnIndex: z.number().int().min(0),
  numColumns: z.number().int().min(1).max(20),
})

export const gridRoutes: FastifyPluginAsync = async (fastify) => {
  const connection = new Connection(config.rpcEndpoint, 'confirmed')

  /**
   * Build place_grid_bet transaction
   * POST /grid/build-place-bet
   */
  fastify.post('/build-place-bet', async (request, reply) => {
    try {
      const body = placeBetSchema.parse(request.body)
      const result = await buildGridBetTransaction(body)
      return result
    } catch (error) {
      fastify.log.error(error, 'Failed to build grid bet transaction')
      if (error instanceof z.ZodError) {
        return reply.status(400).send({ error: 'Invalid request', details: error.errors })
      }
      const message = error instanceof Error ? error.message : 'Unknown error'
      return reply.status(500).send({ error: message })
    }
  })

  /**
   * Get user's grid bets via getProgramAccounts with owner filter
   * GET /grid/bets/:address
   */
  fastify.get('/bets/:address', async (request, reply) => {
    try {
      const { address } = request.params as { address: string }
      const user = new PublicKey(address)
      const now = Math.floor(Date.now() / 1000)

      // Use getProgramAccounts with memcmp filter on owner field (offset 8, 32 bytes)
      const accounts = await connection.getProgramAccounts(PROGRAM_ID, {
        filters: [
          { memcmp: { offset: GRID_BET_LAYOUT.owner, bytes: user.toBase58() } },
        ],
      })

      const bets = []
      for (const { account } of accounts) {
        try {
          const parsed = parseGridBet(account.data as Buffer)
          // Only include if owner matches (sanity check) and it's a grid bet account
          if (parsed.owner === address) {
            const timeRemaining = Math.max(0, parsed.finalizationTs - now)
            bets.push({ ...parsed, timeRemaining })
          }
        } catch {
          // Skip malformed accounts
        }
      }

      return { bets }
    } catch (error) {
      fastify.log.error(error, 'Failed to fetch grid bets')
      const message = error instanceof Error ? error.message : 'Unknown error'
      return reply.status(500).send({ error: message })
    }
  })

  /**
   * Get grid column dwell results from the resolver service
   * GET /grid/columns
   */
  fastify.get('/columns', async (_request, _reply) => {
    const resolver = fastify.gridResolverService
    if (!resolver) {
      return { columns: [] }
    }
    return { columns: resolver.getColumnResults() }
  })

  // ── Grid Session Routes ──────────────────────────────────────────────────

  const initSessionSchema = z.object({
    userPublicKey: z.string().min(32).max(64),
    depositLamports: z.string().regex(/^\d+$/, 'must be numeric string'),
  })

  /**
   * Initialize a standalone grid session (user signs)
   * POST /grid/initialize-session
   */
  fastify.post('/initialize-session', async (request, reply) => {
    try {
      const body = initSessionSchema.parse(request.body)
      const result = await buildInitializeGridSessionTransaction(
        body.userPublicKey,
        BigInt(body.depositLamports)
      )
      return result
    } catch (error) {
      fastify.log.error(error, 'Failed to build initialize-session tx')
      if (error instanceof z.ZodError) {
        return reply.status(400).send({ error: 'Invalid request', details: error.errors })
      }
      const message = error instanceof Error ? error.message : 'Unknown error'
      return reply.status(500).send({ error: message })
    }
  })

  const placeBetSessionSchema = z.object({
    userPublicKey: z.string().min(32).max(64),
    assetId: z.number().int().min(0).max(65535),
    rowIndex: z.number().int().min(0).max(6),
    wagerUsd: z.string(),
    finalizationTs: z.number(),
    columnIndex: z.number().int().min(0),
    numColumns: z.number().int().min(1).max(20),
  })

  /**
   * Place a grid bet from session escrow (relayer signs + sends)
   * POST /grid/place-bet-session
   */
  fastify.post('/place-bet-session', async (request, reply) => {
    try {
      if (!config.relayerKeypair) {
        return reply.status(503).send({ error: 'Relayer not configured' })
      }
      const body = placeBetSessionSchema.parse(request.body)
      const result = await buildAndSendGridBetSessionTransaction(body, config.relayerKeypair)
      return result
    } catch (error) {
      fastify.log.error(error, 'Failed to place session grid bet')
      if (error instanceof z.ZodError) {
        return reply.status(400).send({ error: 'Invalid request', details: error.errors })
      }
      const message = error instanceof Error ? error.message : 'Unknown error'
      return reply.status(500).send({ error: message })
    }
  })

  // GridSession PDA layout (after 8-byte discriminator)
  const GRID_SESSION_LAYOUT = {
    owner: 8,           // Pubkey (32)
    relayer: 40,         // Pubkey (32)
    maxWagerUsd: 72,     // u64 (8)
    totalDeposited: 80,  // u64 (8)
    totalWagered: 88,    // u64 (8)
    betsPlaced: 96,      // u32 (4)
    isActive: 100,       // bool (1)
    expiresAt: 101,      // i64 (8)
  }

  /**
   * Get user's grid session state
   * GET /grid/session/:address
   */
  fastify.get('/session/:address', async (request, reply) => {
    try {
      const { address } = request.params as { address: string }
      const user = new PublicKey(address)
      const [sessionPDA] = deriveGridSessionPDA(user)

      const accountInfo = await connection.getAccountInfo(sessionPDA)
      if (!accountInfo) {
        return { isActive: false, balanceLamports: '0', totalDeposited: '0', totalWagered: '0', betsPlaced: 0, expiresAt: 0 }
      }

      const data = accountInfo.data as Buffer
      const rent = await connection.getMinimumBalanceForRentExemption(data.length)
      const balance = accountInfo.lamports - rent

      return {
        isActive: data.readUInt8(GRID_SESSION_LAYOUT.isActive) === 1,
        balanceLamports: Math.max(0, balance).toString(),
        totalDeposited: data.readBigUInt64LE(GRID_SESSION_LAYOUT.totalDeposited).toString(),
        totalWagered: data.readBigUInt64LE(GRID_SESSION_LAYOUT.totalWagered).toString(),
        betsPlaced: data.readUInt32LE(GRID_SESSION_LAYOUT.betsPlaced),
        expiresAt: Number(data.readBigInt64LE(GRID_SESSION_LAYOUT.expiresAt)),
      }
    } catch (error) {
      fastify.log.error(error, 'Failed to fetch grid session')
      const message = error instanceof Error ? error.message : 'Unknown error'
      return reply.status(500).send({ error: message })
    }
  })

  const topUpSchema = z.object({
    userPublicKey: z.string().min(32).max(64),
    amount: z.string().regex(/^\d+$/, 'must be numeric string'),
  })

  /**
   * Build top-up grid session transaction (user signs)
   * POST /grid/top-up-session
   */
  fastify.post('/top-up-session', async (request, reply) => {
    try {
      const body = topUpSchema.parse(request.body)
      const result = await buildTopUpGridSessionTransaction(
        body.userPublicKey,
        BigInt(body.amount)
      )
      return result
    } catch (error) {
      fastify.log.error(error, 'Failed to build top-up tx')
      if (error instanceof z.ZodError) {
        return reply.status(400).send({ error: 'Invalid request', details: error.errors })
      }
      const message = error instanceof Error ? error.message : 'Unknown error'
      return reply.status(500).send({ error: message })
    }
  })
}
