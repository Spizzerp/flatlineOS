'use client'

import { useEffect, useRef } from 'react'
import { useStore } from '@/lib/store'
import type { GridBetState } from '@/types'

const BACKEND_URL = process.env.NEXT_PUBLIC_BACKEND_URL || 'http://localhost:3002'
const POLL_INTERVAL = 3000 // 3 seconds

export function useGridBets() {
  const gridMode = useStore((s) => s.gridMode)
  const walletAddress = useStore((s) => s.walletAddress)
  const setGridBets = useStore((s) => s.setGridBets)
  const intervalRef = useRef<NodeJS.Timeout | null>(null)

  useEffect(() => {
    // Poll when grid mode is on and wallet is connected
    if (!gridMode || !walletAddress) {
      if (intervalRef.current) {
        clearInterval(intervalRef.current)
        intervalRef.current = null
      }
      return
    }

    const fetchBets = async () => {
      try {
        const res = await fetch(`${BACKEND_URL}/grid/bets/${walletAddress}`)
        if (res.ok) {
          const data = await res.json()
          setGridBets(data.bets as GridBetState[])
        }
      } catch {
        // Silently ignore fetch errors
      }
    }

    fetchBets()
    intervalRef.current = setInterval(fetchBets, POLL_INTERVAL)

    return () => {
      if (intervalRef.current) {
        clearInterval(intervalRef.current)
        intervalRef.current = null
      }
    }
  }, [gridMode, walletAddress, setGridBets])
}
