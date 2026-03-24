import type { Asset } from '@/lib/assets'

/**
 * Maps JS UTC day (0=Sun, 1=Mon, ..., 6=Sat) to on-chain bitmask bits.
 * On-chain encoding: Mon=1, Tue=2, Wed=4, Thu=8, Fri=16, Sat=32, Sun=64
 * See programs/flatline/src/state/asset_config.rs:71-80
 */
const UTC_DAY_TO_BIT: Record<number, number> = {
  0: 64, // Sunday
  1: 1,  // Monday
  2: 2,  // Tuesday
  3: 4,  // Wednesday
  4: 8,  // Thursday
  5: 16, // Friday
  6: 32, // Saturday
}

/**
 * Check if a market is currently open based on the asset's market hours config.
 * Matches on-chain logic exactly (asset_config.rs MarketHours::is_market_open).
 */
export function isMarketOpen(asset: Asset): boolean {
  if (!asset.marketHours.hasMarketHours) {
    return true // No market hours means always open (e.g. crypto)
  }

  const now = new Date()
  const utcHour = now.getUTCHours()
  const utcDay = now.getUTCDay() // 0 = Sunday

  // Check trading days bitmask using on-chain encoding
  const dayBit = UTC_DAY_TO_BIT[utcDay] ?? 0
  const isTradingDay = (asset.marketHours.tradingDays & dayBit) !== 0
  if (!isTradingDay) return false

  // Check trading hours
  const { openHour, closeHour } = asset.marketHours
  if (openHour <= closeHour) {
    // Normal range: e.g. 14-21
    return utcHour >= openHour && utcHour < closeHour
  } else {
    // Wraps midnight: e.g. 23-22
    return utcHour >= openHour || utcHour < closeHour
  }
}

/**
 * Find the next Date when the market opens, scanning up to 7 days forward.
 * Returns null if the asset has no market hours (always open).
 */
export function getNextMarketOpenDate(asset: Asset): Date | null {
  if (!asset.marketHours.hasMarketHours) return null

  const now = new Date()
  const { openHour, closeHour, tradingDays } = asset.marketHours

  // Check if we're currently on a trading day before the open hour
  const utcDay = now.getUTCDay()
  const utcHour = now.getUTCHours()
  const dayBit = UTC_DAY_TO_BIT[utcDay] ?? 0
  const isTradingDay = (tradingDays & dayBit) !== 0

  if (isTradingDay) {
    if (openHour <= closeHour) {
      // Normal hours (e.g. 14-21): if before open today, market opens today
      if (utcHour < openHour) {
        const next = new Date(now)
        next.setUTCHours(openHour, 0, 0, 0)
        return next
      }
    } else {
      // Wraps midnight (e.g. 23-22): if before open but after close, opens today
      if (utcHour < closeHour) {
        // We're in the overnight session that started yesterday — market is open
        return null
      }
      if (utcHour >= closeHour && utcHour < openHour) {
        // Between close and re-open on the same trading day
        const next = new Date(now)
        next.setUTCHours(openHour, 0, 0, 0)
        return next
      }
    }
  }

  // Scan forward up to 7 days
  for (let daysAhead = 1; daysAhead <= 7; daysAhead++) {
    const candidate = new Date(now)
    candidate.setUTCDate(candidate.getUTCDate() + daysAhead)
    candidate.setUTCHours(openHour, 0, 0, 0)

    const candidateDay = candidate.getUTCDay()
    const candidateBit = UTC_DAY_TO_BIT[candidateDay] ?? 0

    if ((tradingDays & candidateBit) !== 0) {
      return candidate
    }
  }

  return null
}

/**
 * Get time remaining until the market opens.
 * Returns null if the market is currently open or has no market hours.
 */
export function getTimeUntilMarketOpen(
  asset: Asset
): { hours: number; minutes: number } | null {
  if (isMarketOpen(asset)) return null

  const nextOpen = getNextMarketOpenDate(asset)
  if (!nextOpen) return null

  const now = new Date()
  const diffMs = nextOpen.getTime() - now.getTime()
  if (diffMs <= 0) return null

  const totalMinutes = Math.floor(diffMs / 60_000)
  return {
    hours: Math.floor(totalMinutes / 60),
    minutes: totalMinutes % 60,
  }
}
