'use client'

import { useEffect, useRef } from 'react'
import { useStore } from '@/lib/store'
import type { PoolStatsData } from '@/types'

const BACKEND_URL = (process.env.NEXT_PUBLIC_BACKEND_URL || 'http://localhost:3002').replace(/\/+$/, '')
const POLL_INTERVAL_MS = 30_000

export function usePoolStats() {
  const setPoolStats = useStore((state) => state.setPoolStats)
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null)

  useEffect(() => {
    async function fetchPoolStats() {
      try {
        const res = await fetch(`${BACKEND_URL}/pyth/pool-stats`)
        if (!res.ok) return
        const data: PoolStatsData = await res.json()
        setPoolStats(data)
      } catch {
        // Pool stats are informational — don't break the UI
      }
    }

    fetchPoolStats()
    intervalRef.current = setInterval(fetchPoolStats, POLL_INTERVAL_MS)

    return () => {
      if (intervalRef.current) clearInterval(intervalRef.current)
    }
  }, [setPoolStats])
}
