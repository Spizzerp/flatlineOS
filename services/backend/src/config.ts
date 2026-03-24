import dotenv from 'dotenv'
import { readFileSync, existsSync } from 'fs'
import { Keypair } from '@solana/web3.js'

dotenv.config()

// Load relayer keypair if configured
// Supports both RELAYER_KEYPAIR (JSON string) and RELAYER_KEYPAIR_PATH (file path)
function loadRelayerKeypair(): Keypair | null {
  // First try RELAYER_KEYPAIR env var (JSON array string) - preferred for cloud deployments
  const keypairJson = process.env.RELAYER_KEYPAIR
  if (keypairJson) {
    try {
      const keypairData = JSON.parse(keypairJson)
      const keypair = Keypair.fromSecretKey(Uint8Array.from(keypairData))
      console.log(`[config] Loaded relayer keypair from env: ${keypair.publicKey.toBase58()}`)
      return keypair
    } catch (error) {
      console.error(`[config] Failed to parse RELAYER_KEYPAIR env var:`, error)
      return null
    }
  }

  // Fall back to file path for local development
  const keypairPath = process.env.RELAYER_KEYPAIR_PATH
  if (!keypairPath) {
    console.warn('[config] RELAYER_KEYPAIR not set - relayer mode disabled, users will sign all transactions')
    return null
  }

  if (!existsSync(keypairPath)) {
    console.error(`[config] Relayer keypair file not found: ${keypairPath}`)
    return null
  }

  try {
    const keypairData = JSON.parse(readFileSync(keypairPath, 'utf-8'))
    const keypair = Keypair.fromSecretKey(Uint8Array.from(keypairData))
    console.log(`[config] Loaded relayer keypair from file: ${keypair.publicKey.toBase58()}`)
    return keypair
  } catch (error) {
    console.error(`[config] Failed to load relayer keypair:`, error)
    return null
  }
}

export const config = {
  // Server
  port: parseInt(process.env.PORT || '3002', 10),
  host: process.env.HOST || '0.0.0.0',
  logLevel: process.env.LOG_LEVEL || 'info',
  corsOrigin: process.env.CORS_ORIGIN || '*',

  // Solana
  rpcEndpoint: process.env.RPC_ENDPOINT || 'https://api.devnet.solana.com',
  programId: process.env.PROGRAM_ID || 'AZTe4xxdjbLMntRUXnq1joQKELFnfNeGXvtqdhL2Uj7J',

  // Pyth
  hermesEndpoint: process.env.HERMES_ENDPOINT || 'https://hermes.pyth.network',

  // Relayer (for single-signature UX)
  relayerKeypair: loadRelayerKeypair(),

  // Database (for Phase 2)
  databaseUrl: process.env.DATABASE_URL,

  // Redis (for Phase 2/3)
  redisUrl: process.env.REDIS_URL,
} as const

export type Config = typeof config
