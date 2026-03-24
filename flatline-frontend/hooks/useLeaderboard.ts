'use client'

import { useState, useEffect, useCallback, useRef } from 'react'
import { useWallet } from '@solana/wallet-adapter-react'
import type { LeaderboardEntry } from '@/types'
import { useStore } from '@/lib/store'

type LeaderboardPeriod = 'daily' | 'weekly' | 'alltime'

// PnL from the backend is in lamports (SOL). Convert to USD for display.
const LAMPORTS_PER_SOL = 1_000_000_000

interface LeaderboardResponse {
  period: string
  entries: Array<{
    wallet: string
    rank: number
    pnl: string // lamports as string (BigInt)
    winCount: number
    lossCount: number
    tradeCount: number
  }>
  total: number
  limit: number
  offset: number
}

interface UserRankResponse {
  wallet: string
  rank: number
  pnl: string // lamports as string (BigInt)
  winCount: number
  lossCount: number
  tradeCount: number
  period: string
}

const BACKEND_URL = (process.env.NEXT_PUBLIC_BACKEND_URL || 'http://localhost:3002').replace(/\/+$/, '')

// Convert lamports PnL string to USD using current SOL price
function lamportsToUsd(lamportsStr: string, solPrice: number): number {
  const lamports = BigInt(lamportsStr)
  const sol = Number(lamports) / LAMPORTS_PER_SOL
  return sol * solPrice
}

export function useLeaderboard(period: LeaderboardPeriod = 'daily') {
  const { publicKey } = useWallet()
  const lastTradeRecordedAt = useStore((state) => state.lastTradeRecordedAt)
  const priceRef = useRef(useStore.getState().currentPrice || 200)
  useEffect(() => useStore.subscribe((s) => { priceRef.current = s.currentPrice || 200 }), [])
  const [entries, setEntries] = useState<LeaderboardEntry[]>([])
  const [userRank, setUserRank] = useState<LeaderboardEntry | null>(null)
  const [isLoading, setIsLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  /**
   * Fetch leaderboard entries for the given period
   */
  const fetchLeaderboard = useCallback(async () => {
    setIsLoading(true)
    setError(null)

    try {
      const response = await fetch(`${BACKEND_URL}/api/leaderboard?period=${period}`)

      if (!response.ok) {
        // API not available or database not configured - fail silently
        if (response.status === 404) {
          setEntries([])
          return
        }
        throw new Error(`Failed to fetch leaderboard: ${response.status}`)
      }

      const data: LeaderboardResponse = await response.json()

      // Convert backend response to frontend LeaderboardEntry format
      const solPrice = priceRef.current
      const converted: LeaderboardEntry[] = data.entries.map((entry) => ({
        wallet: entry.wallet,
        pnl: lamportsToUsd(entry.pnl, solPrice),
        winCount: entry.winCount,
        lossCount: entry.lossCount,
        rank: entry.rank,
        tradeCount: entry.tradeCount,
      }))

      setEntries(converted)
    } catch (err) {
      // Fail silently for network errors - database might not be configured
      console.warn('[useLeaderboard] Error fetching leaderboard:', err)
      setEntries([])
      // Don't set error state to avoid showing error UI
    } finally {
      setIsLoading(false)
    }
  }, [period])

  /**
   * Fetch current user's rank for the given period
   */
  const fetchUserRank = useCallback(async () => {
    if (!publicKey) {
      setUserRank(null)
      return
    }

    try {
      const response = await fetch(
        `${BACKEND_URL}/api/leaderboard/user/${publicKey.toBase58()}?period=${period}`
      )

      if (!response.ok) {
        // User not found or API not available - fail silently
        setUserRank(null)
        return
      }

      const data: UserRankResponse = await response.json()

      const solPrice = priceRef.current
      setUserRank({
        wallet: data.wallet,
        pnl: lamportsToUsd(data.pnl, solPrice),
        winCount: data.winCount,
        lossCount: data.lossCount,
        rank: data.rank,
        tradeCount: data.tradeCount,
      })
    } catch (err) {
      // Fail silently
      console.warn('[useLeaderboard] Error fetching user rank:', err)
      setUserRank(null)
    }
  }, [publicKey, period])

  /**
   * Refresh both leaderboard and user rank
   */
  const refresh = useCallback(async () => {
    await Promise.all([fetchLeaderboard(), fetchUserRank()])
  }, [fetchLeaderboard, fetchUserRank])

  // Fetch data when period changes or after a trade is recorded
  useEffect(() => {
    fetchLeaderboard()
  }, [fetchLeaderboard, lastTradeRecordedAt])

  // Fetch user rank when wallet connects or period changes
  useEffect(() => {
    fetchUserRank()
  }, [fetchUserRank])

  return {
    entries,
    userRank,
    isLoading,
    error,
    refresh,
  }
}
