'use client'

import { useState, useEffect, useCallback } from 'react'
import { useStore } from '@/lib/store'
import { getCurrentStreakTier, getNextStreakTier, STREAK_TIERS } from '@/lib/constants'

const BACKEND_URL = (process.env.NEXT_PUBLIC_BACKEND_URL || '').replace(/\/+$/, '')

export interface UserStatsData {
  currentStreak: number
  bestStreak: number
  maxAllowedSize: number
  currentTier: string
  availableSizes: number[]
  nextTier: { name: string; winsNeeded: number } | null
}

const DEFAULT_STATS: UserStatsData = {
  currentStreak: 0,
  bestStreak: 0,
  maxAllowedSize: 10_000_000,
  currentTier: 'Standard',
  availableSizes: [1_000_000, 5_000_000, 10_000_000],
  nextTier: { name: 'Hot Streak', winsNeeded: 3 },
}

export function useUserStats() {
  const walletAddress = useStore((state) => state.walletAddress)
  const lastTradeRecordedAt = useStore((state) => state.lastTradeRecordedAt)
  const [stats, setStats] = useState<UserStatsData>(DEFAULT_STATS)
  const [isLoading, setIsLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const refresh = useCallback(async () => {
    if (!walletAddress) {
      setStats(DEFAULT_STATS)
      return
    }

    setIsLoading(true)
    setError(null)

    try {
      const res = await fetch(`${BACKEND_URL}/api/users/${walletAddress}/stats`)
      if (res.ok) {
        const data = await res.json()
        const streak = data.trading?.currentStreak ?? 0
        const bestStreak = data.trading?.bestStreak ?? 0

        // Use backend streak tier data if available, otherwise compute locally
        if (data.streakTier) {
          setStats({
            currentStreak: streak,
            bestStreak,
            maxAllowedSize: data.streakTier.maxAllowedSize,
            currentTier: data.streakTier.currentTier,
            availableSizes: data.streakTier.availableSizes,
            nextTier: data.streakTier.nextTier,
          })
        } else {
          // Compute locally from streak
          const currentTier = getCurrentStreakTier(streak)
          const nextTier = getNextStreakTier(streak)
          const allSizes = [1_000_000, 5_000_000, 10_000_000, 15_000_000, 20_000_000, 25_000_000, 50_000_000]
          setStats({
            currentStreak: streak,
            bestStreak,
            maxAllowedSize: currentTier.maxSizeMicroUsd,
            currentTier: currentTier.name,
            availableSizes: allSizes.filter(s => s <= currentTier.maxSizeMicroUsd),
            nextTier: nextTier ? { name: nextTier.name, winsNeeded: nextTier.minStreak - streak } : null,
          })
        }
      } else if (res.status === 404) {
        // User not found - use defaults
        setStats(DEFAULT_STATS)
      } else {
        setError('Failed to fetch user stats')
      }
    } catch {
      // Non-critical - use defaults
      setStats(DEFAULT_STATS)
    } finally {
      setIsLoading(false)
    }
  }, [walletAddress])

  useEffect(() => {
    refresh()
  }, [refresh, lastTradeRecordedAt])

  return { stats, isLoading, error, refresh }
}
