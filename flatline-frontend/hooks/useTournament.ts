import { useState, useEffect, useCallback } from 'react'

const BACKEND_URL = process.env.NEXT_PUBLIC_BACKEND_URL || ''

export interface TournamentInfo {
  id: string
  type: string
  status: string
  startTime: string
  endTime: string
  participantCount: number
  totalTrades: number
}

export function useTournament() {
  const [activeTournaments, setActiveTournaments] = useState<TournamentInfo[]>([])
  const [isLoading, setIsLoading] = useState(false)

  const refresh = useCallback(async () => {
    setIsLoading(true)
    try {
      const res = await fetch(`${BACKEND_URL}/api/tournaments?status=active`)
      if (res.ok) {
        const data = await res.json()
        setActiveTournaments(data.tournaments || [])
      }
    } catch { /* non-critical */ } finally { setIsLoading(false) }
  }, [])

  useEffect(() => { refresh() }, [refresh])

  // Find next ending hourly tournament
  const hourly = activeTournaments.find((t) => t.type === 'HOURLY' && t.status === 'ACTIVE')
  const countdownMs = hourly ? Math.max(0, new Date(hourly.endTime).getTime() - Date.now()) : 0

  return { activeTournaments, countdownMs, hourlyTournament: hourly, isLoading, refresh }
}
