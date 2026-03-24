import Fastify from 'fastify'
import cors from '@fastify/cors'
import dotenv from 'dotenv'
import { Connection } from '@solana/web3.js'

import { pythRoutes } from './routes/pyth.js'
import { gridRoutes } from './routes/grid.js'
import { config } from './config.js'
import { assetCache } from './services/asset-cache.js'
import { poolStatsCache } from './services/pool-stats-cache.js'
import { fundingRateCache } from './services/funding-rate-cache.js'
import { insuranceCache } from './services/insurance-cache.js'
import { insuranceRoutes } from './routes/insurance.js'
import { GridResolverService } from './services/grid-resolver.js'

dotenv.config()

// Conditionally import database routes only if DATABASE_URL is set
const hasDatabaseUrl = !!config.databaseUrl

const fastify = Fastify({
  logger: {
    level: config.logLevel,
    transport: {
      target: 'pino-pretty',
      options: {
        colorize: true,
      },
    },
  },
})

// Register plugins
await fastify.register(cors, {
  origin: config.corsOrigin,
  methods: ['GET', 'POST', 'PUT', 'DELETE'],
})

// Register Pyth routes (always available, no database required)
fastify.register(pythRoutes, { prefix: '/pyth' })

// Start grid resolver service if relayer keypair is available
let gridResolverService: GridResolverService | null = null
if (config.relayerKeypair) {
  const resolverConnection = new Connection(config.rpcEndpoint, {
    commitment: 'confirmed',
    wsEndpoint: config.rpcEndpoint.replace('https', 'wss'),
  })
  gridResolverService = new GridResolverService(resolverConnection, config.relayerKeypair)
}

// Register grid mode routes (RPC only, no database required)
// Pass resolver service for the /columns endpoint
fastify.decorate('gridResolverService', gridResolverService)
fastify.register(gridRoutes, { prefix: '/grid' })

// Register insurance routes (RPC only, no database required)
fastify.register(insuranceRoutes, { prefix: '/api/insurance' })

// Register database-dependent routes only if DATABASE_URL is configured
if (hasDatabaseUrl) {
  try {
    const { PrismaClient } = await import('@prisma/client')
    const prisma = new PrismaClient()

    // Decorate fastify with prisma
    fastify.decorate('prisma', prisma)

    // Create shared services
    const connection = new Connection(config.rpcEndpoint, {
      commitment: 'confirmed',
      wsEndpoint: config.rpcEndpoint.replace('https', 'wss'),
    })

    const { LeaderboardService } = await import('./services/leaderboard.js')
    const leaderboardService = new LeaderboardService(prisma)

    // Populate leaderboard cache on startup
    leaderboardService.refreshAllCaches().catch((err) => {
      fastify.log.warn('Failed to initialize leaderboard cache:', err)
    })

    const { TournamentService } = await import('./services/tournament.js')
    const tournamentService = new TournamentService(prisma)
    tournamentService.start()
    fastify.decorate('tournamentService', tournamentService)

    // Decorate fastify with shared services
    fastify.decorate('connection', connection)
    fastify.decorate('leaderboardService', leaderboardService)

    const { leaderboardRoutes } = await import('./routes/leaderboard.js')
    const { usersRoutes } = await import('./routes/users.js')
    const { positionsRoutes } = await import('./routes/positions.js')
    const { tournamentRoutes } = await import('./routes/tournaments.js')

    const { streakRoutes } = await import('./routes/streaks.js')
    const { tradeFeedRoutes } = await import('./routes/trade-feed.js')

    fastify.register(leaderboardRoutes, { prefix: '/api/leaderboard' })
    fastify.register(usersRoutes, { prefix: '/api/users' })
    fastify.register(positionsRoutes, { prefix: '/api/positions' })
    fastify.register(streakRoutes, { prefix: '/api/streaks' })
    fastify.register(tradeFeedRoutes, { prefix: '/api/trade-feed' })
    fastify.register(tournamentRoutes, { prefix: '/api/tournaments' })

    // Start position sync worker
    const { PositionSyncWorker } = await import('./workers/position-sync.js')
    const syncWorker = new PositionSyncWorker(connection, prisma, leaderboardService)
    syncWorker.start().catch((err) => {
      fastify.log.error('Failed to start position sync worker:', err)
    })

    // Graceful shutdown for prisma + sync worker
    const gracefulShutdown = async () => {
      fastify.log.info('Shutting down gracefully...')
      assetCache.stop()
      poolStatsCache.stop()
      fundingRateCache.stop()
      insuranceCache.stop()
      tournamentService.stop()
      if (gridResolverService) await gridResolverService.stop()
      await syncWorker.stop()
      await fastify.close()
      await prisma.$disconnect()
      process.exit(0)
    }
    process.on('SIGINT', gracefulShutdown)
    process.on('SIGTERM', gracefulShutdown)

    fastify.log.info('Database routes enabled')
  } catch (error) {
    fastify.log.warn('Database routes disabled: Prisma not configured or database not available')
  }
} else {
  fastify.log.info('Database routes disabled: DATABASE_URL not set')

  // Simple shutdown without prisma
  const gracefulShutdown = async () => {
    fastify.log.info('Shutting down gracefully...')
    assetCache.stop()
    poolStatsCache.stop()
    fundingRateCache.stop()
    insuranceCache.stop()
    if (gridResolverService) await gridResolverService.stop()
    await fastify.close()
    process.exit(0)
  }
  process.on('SIGINT', gracefulShutdown)
  process.on('SIGTERM', gracefulShutdown)
}

// Health check
fastify.get('/health', async () => {
  return {
    status: 'ok',
    timestamp: new Date().toISOString(),
    database: hasDatabaseUrl ? 'enabled' : 'disabled',
  }
})

// Root route
fastify.get('/', async () => {
  const endpoints: Record<string, string> = {
    pyth: '/pyth',
    grid: '/grid',
    health: '/health',
    insurance: '/api/insurance',
  }

  if (hasDatabaseUrl) {
    endpoints.leaderboard = '/api/leaderboard'
    endpoints.users = '/api/users'
    endpoints.positions = '/api/positions'
    endpoints.streaks = '/api/streaks'
    endpoints.tradeFeed = '/api/trade-feed'
    endpoints.tournaments = '/api/tournaments'
  }

  return {
    name: 'FLAT LINE API',
    version: '0.1.0',
    database: hasDatabaseUrl ? 'enabled' : 'disabled',
    endpoints,
  }
})

// Start server
const start = async () => {
  try {
    // Initialize asset cache from on-chain registry before accepting requests
    fastify.log.info('Initializing caches from on-chain data...')
    await assetCache.initialize()
    await poolStatsCache.initialize()
    await fundingRateCache.initialize()
    await insuranceCache.initialize()
    fastify.log.info('All caches initialized (assets, pool stats, funding rates, insurance)')

    // Start grid resolver service after caches are ready
    if (gridResolverService) {
      gridResolverService.start().catch((err) => {
        fastify.log.error('Failed to start grid resolver service:', err)
      })
      fastify.log.info('Grid resolver service started')
    }

    await fastify.listen({ port: config.port, host: config.host })
    fastify.log.info(`FLAT LINE API running at http://${config.host}:${config.port}`)
  } catch (err) {
    fastify.log.error(err)
    process.exit(1)
  }
}

start()

// Type augmentation for Fastify (optional when database is disabled)
declare module 'fastify' {
  interface FastifyInstance {
    prisma?: import('@prisma/client').PrismaClient
    connection?: import('@solana/web3.js').Connection
    leaderboardService?: import('./services/leaderboard.js').LeaderboardService
    tournamentService?: import('./services/tournament.js').TournamentService
    gridResolverService?: import('./services/grid-resolver.js').GridResolverService | null
  }
}
