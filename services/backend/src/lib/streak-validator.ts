import { PrismaClient } from '@prisma/client'
import { getMaxAllowedSize } from './streak-tiers.js'

/**
 * Validates that a position size is allowed for the user's current streak.
 * Sizes <= $10 (10_000_000 microUSD) are always allowed.
 * Returns null if valid, or an error message string if invalid.
 */
export async function validateStreakSize(
  sizeMicroUsd: number,
  walletAddress: string,
  prisma: PrismaClient | null | undefined,
): Promise<string | null> {
  // Sizes at or below $10 are always allowed
  if (sizeMicroUsd <= 10_000_000) {
    return null
  }

  // Sizes above $10 require streak verification
  if (!prisma) {
    return `Position size $${sizeMicroUsd / 1_000_000} requires streak verification (database unavailable)`
  }

  const userStats = await prisma.userStats.findFirst({
    where: { user: { walletAddress } },
    select: { currentStreak: true },
  })
  const streak = userStats?.currentStreak ?? 0
  const maxAllowed = getMaxAllowedSize(streak)

  if (sizeMicroUsd > maxAllowed) {
    return `Position size $${sizeMicroUsd / 1_000_000} requires a higher win streak. Current streak: ${streak}, max allowed: $${maxAllowed / 1_000_000}`
  }

  return null
}
