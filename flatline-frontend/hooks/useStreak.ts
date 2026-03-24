import { useState, useEffect, useCallback } from 'react'
import { useStore } from '@/lib/store'

const BACKEND_URL = process.env.NEXT_PUBLIC_BACKEND_URL || ''

interface StreakData {
  currentStreak: number
  bestStreak: number
  streakStartedAt: string | null
}

export function useStreak() {
  const walletAddress = useStore((state) => state.walletAddress)
  const lastTradeRecordedAt = useStore((state) => state.lastTradeRecordedAt)
  const [streak, setStreak] = useState<StreakData | null>(null)

  const refresh = useCallback(async () => {
    if (!walletAddress) { setStreak(null); return }
    try {
      const res = await fetch(`${BACKEND_URL}/api/streaks/user/${walletAddress}`)
      if (res.ok) {
        const data = await res.json()
        setStreak(data)
      }
    } catch { /* non-critical */ }
  }, [walletAddress])

  useEffect(() => { refresh() }, [refresh, lastTradeRecordedAt])

  return { streak, refresh }
}

interface StreakLeaderboardEntry {
  rank: number
  wallet: string
  currentStreak: number
  bestStreak: number
  totalTrades: number
  winCount: number
}

export function useStreakLeaderboard(sort: 'current' | 'best' = 'current') {
  const [entries, setEntries] = useState<StreakLeaderboardEntry[]>([])
  const [isLoading, setIsLoading] = useState(false)

  const refresh = useCallback(async () => {
    setIsLoading(true)
    try {
      const res = await fetch(`${BACKEND_URL}/api/streaks/leaderboard?sort=${sort}&limit=50`)
      if (res.ok) setEntries(await res.json())
    } catch { /* non-critical */ } finally { setIsLoading(false) }
  }, [sort])

  useEffect(() => { refresh() }, [refresh])

  return { entries, isLoading, refresh }
}
