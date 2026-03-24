import { PublicKey } from '@solana/web3.js'

// Program ID - FLAT LINE on devnet
export const PROGRAM_ID = new PublicKey('AZTe4xxdjbLMntRUXnq1joQKELFnfNeGXvtqdhL2Uj7J')

// Network configuration
export const NETWORK = process.env.NEXT_PUBLIC_SOLANA_NETWORK || 'devnet'
export const RPC_ENDPOINT = process.env.NEXT_PUBLIC_RPC_ENDPOINT || 'https://api.devnet.solana.com'
export const WS_ENDPOINT = process.env.NEXT_PUBLIC_WS_ENDPOINT || 'wss://api.flatline.xyz/ws'
export const API_ENDPOINT = process.env.NEXT_PUBLIC_API_URL || 'https://api.flatline.xyz'

// PDA Seeds
export const CONFIG_SEED = 'config'
export const LP_POOL_SEED = 'lp_pool'
export const LP_VAULT_SEED = 'lp_vault'
export const LP_SHARE_SEED = 'lp_share'
export const POSITION_SEED = 'position'
export const ASSET_CONFIG_SEED = 'asset_config'
export const ASSET_REGISTRY_SEED = 'asset_registry'
export const ASSET_RESERVATION_SEED = 'asset_reservation'

// Trading Parameters
export const LEVERAGE_TIERS = [100, 500, 1000] as const
export const AMOUNT_TIERS = [1, 5, 10, 15, 20, 25, 50] as const // USD
export const MAX_POSITION_SIZE_USD = 50 // $50 max (streak-gated)

// Position size in microUSD (scaled by 1e6)
export const AMOUNT_TO_MICRO_USD: Record<number, number> = {
  1: 1_000_000,
  5: 5_000_000,
  10: 10_000_000,
  15: 15_000_000,
  20: 20_000_000,
  25: 25_000_000,
  50: 50_000_000,
}

// Streak Tier definitions for dynamic position sizing
export interface StreakTier {
  name: string
  minStreak: number
  maxSizeUsd: number
  maxSizeMicroUsd: number
}

export const STREAK_TIERS: StreakTier[] = [
  { name: 'Standard', minStreak: 0, maxSizeUsd: 10, maxSizeMicroUsd: 10_000_000 },
  { name: 'Hot Streak', minStreak: 3, maxSizeUsd: 15, maxSizeMicroUsd: 15_000_000 },
  { name: 'On Fire', minStreak: 5, maxSizeUsd: 20, maxSizeMicroUsd: 20_000_000 },
  { name: 'Unstoppable', minStreak: 10, maxSizeUsd: 25, maxSizeMicroUsd: 25_000_000 },
  { name: 'Legend', minStreak: 20, maxSizeUsd: 50, maxSizeMicroUsd: 50_000_000 },
]

export function getCurrentStreakTier(streak: number): StreakTier {
  let tier = STREAK_TIERS[0]
  for (const t of STREAK_TIERS) {
    if (streak >= t.minStreak) tier = t
  }
  return tier
}

export function getNextStreakTier(streak: number): StreakTier | null {
  for (const t of STREAK_TIERS) {
    if (streak < t.minStreak) return t
  }
  return null
}

// Fee configuration (basis points)
export const TRADING_FEE_BPS = 50 // 0.5%
export const DEFAULT_SPREAD_BPS = 2 // 0.02%
export const LP_FEE_BPS = 7000 // 70%
export const TREASURY_FEE_BPS = 2500 // 25%
export const INSURANCE_FEE_BPS = 500 // 5%
export const LIQUIDATOR_REWARD_BPS = 500 // 5%

// Price staleness
export const MAX_PRICE_STALENESS_SECS = 2

// Lamports per SOL
export const LAMPORTS_PER_SOL = 1_000_000_000

// Position side enum values
export const SIDE_LONG = 0
export const SIDE_SHORT = 1

// Transaction confirmation options
export const CONFIRMATION_COMMITMENT = 'confirmed' as const
export const PREFLIGHT_COMMITMENT = 'processed' as const

// Retry configuration
export const MAX_RETRIES = 3
export const RETRY_DELAY_MS = 1000

// WebSocket reconnection
export const WS_RECONNECT_DELAY_MS = 3000
export const WS_MAX_RECONNECT_ATTEMPTS = 5

// Derive PDA helper functions are in program.ts
