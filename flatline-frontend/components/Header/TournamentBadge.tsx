'use client'

import { useState, useEffect } from 'react'
import { useTournament } from '@/hooks/useTournament'
import { useStore } from '@/lib/store'

function formatCountdown(ms: number): string {
  const totalSecs = Math.floor(ms / 1000)
  const mins = Math.floor(totalSecs / 60)
  const secs = totalSecs % 60
  return `${mins}:${secs.toString().padStart(2, '0')}`
}

export function TournamentBadge() {
  const { countdownMs, hourlyTournament } = useTournament()
  const setShowLeaderboard = useStore((state) => state.setShowLeaderboard)
  const [displayMs, setDisplayMs] = useState(countdownMs)

  // Countdown timer
  useEffect(() => {
    setDisplayMs(countdownMs)
    if (countdownMs <= 0) return

    const interval = setInterval(() => {
      setDisplayMs((prev) => Math.max(0, prev - 1000))
    }, 1000)

    return () => clearInterval(interval)
  }, [countdownMs])

  if (!hourlyTournament || displayMs <= 0) return null

  const isUrgent = displayMs < 5 * 60 * 1000 // less than 5 min

  return (
    <button
      onClick={() => setShowLeaderboard(true)}
      className={`
        flex items-center gap-1.5 px-2 py-1 rounded-lg text-xs font-mono font-bold
        border border-border bg-surface/50
        ${isUrgent ? 'text-negative animate-pulse' : 'text-text-secondary'}
        hover:text-text-primary transition-colors
      `}
      title="Tournament ending soon"
    >
      <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <circle cx="12" cy="12" r="10" />
        <polyline points="12 6 12 12 16 14" />
      </svg>
      {formatCountdown(displayMs)}
    </button>
  )
}
