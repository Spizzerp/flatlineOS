'use client'

import { useEffect, useRef } from 'react'
import { useStore } from '@/lib/store'
import type { GridSessionState } from '@/types'

const BACKEND_URL = (process.env.NEXT_PUBLIC_BACKEND_URL || 'http://localhost:3002').replace(/\/+$/, '')

const POLL_INTERVAL_MS = 5000

export function useGridSession() {
  const walletAddress = useStore((s) => s.walletAddress)
  const gridMode = useStore((s) => s.gridMode)
  const position = useStore((s) => s.position)
  const setGridSession = useStore((s) => s.setGridSession)
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null)

  useEffect(() => {
    if (!walletAddress || !gridMode || !position) {
      setGridSession(null)
      return
    }

    const fetchSession = async () => {
      try {
        const res = await fetch(`${BACKEND_URL}/grid/session/${walletAddress}`)
        if (!res.ok) return
        const data: GridSessionState = await res.json()
        setGridSession(data)
      } catch {
        // Silently fail — session may not exist
      }
    }

    fetchSession()
    intervalRef.current = setInterval(fetchSession, POLL_INTERVAL_MS)

    return () => {
      if (intervalRef.current) clearInterval(intervalRef.current)
    }
  }, [walletAddress, gridMode, position, setGridSession])
}
