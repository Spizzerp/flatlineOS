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

export function getCurrentTier(streak: number): StreakTier {
  // Return the highest tier the user qualifies for
  let tier = STREAK_TIERS[0]
  for (const t of STREAK_TIERS) {
    if (streak >= t.minStreak) tier = t
  }
  return tier
}

export function getNextTier(streak: number): StreakTier | null {
  for (const t of STREAK_TIERS) {
    if (streak < t.minStreak) return t
  }
  return null
}

export function getMaxAllowedSize(streak: number): number {
  return getCurrentTier(streak).maxSizeMicroUsd
}

export function getAvailableSizes(streak: number): number[] {
  const maxAllowed = getMaxAllowedSize(streak)
  const allSizes = [1_000_000, 5_000_000, 10_000_000, 15_000_000, 20_000_000, 25_000_000, 50_000_000]
  return allSizes.filter(s => s <= maxAllowed)
}
