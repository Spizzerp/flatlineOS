'use client'

import { useState, useEffect } from 'react'
import { useStore } from '@/lib/store'
import { useTournament } from '@/hooks/useTournament'

function formatCountdown(ms: number): string {
  const totalSecs = Math.floor(ms / 1000)
  const mins = Math.floor(totalSecs / 60)
  const secs = totalSecs % 60
  return `${mins}:${secs.toString().padStart(2, '0')}`
}

export function HeaderActions() {
  const isWalletConnected = useStore((state) => state.isWalletConnected)
  const setShowInsuranceFund = useStore((state) => state.setShowInsuranceFund)
  const setShowLeaderboard = useStore((state) => state.setShowLeaderboard)
  const setShowWallet = useStore((state) => state.setShowWallet)

  const { countdownMs, hourlyTournament } = useTournament()
  const [displayMs, setDisplayMs] = useState(countdownMs)

  useEffect(() => {
    setDisplayMs(countdownMs)
    if (countdownMs <= 0) return
    const interval = setInterval(() => {
      setDisplayMs((prev) => Math.max(0, prev - 1000))
    }, 1000)
    return () => clearInterval(interval)
  }, [countdownMs])

  const showCountdown = hourlyTournament && displayMs > 0
  const isUrgent = displayMs < 5 * 60 * 1000

  return (
    <div className="flex items-center gap-4">
      {/* Insurance Fund Button */}
      <button
        onClick={() => setShowInsuranceFund(true)}
        className="p-2 text-text-secondary hover:text-text-primary transition-colors hover:scale-105"
        aria-label="Insurance Fund"
      >
        <svg
          xmlns="http://www.w3.org/2000/svg"
          width="24"
          height="24"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
        </svg>
      </button>

      {/* Leaderboard Button (with tournament countdown) */}
      <button
        onClick={() => setShowLeaderboard(true)}
        className={`
          flex items-center gap-1.5 p-2 transition-colors hover:scale-105
          ${showCountdown && isUrgent ? 'text-negative animate-pulse' : 'text-text-secondary hover:text-text-primary'}
        `}
        aria-label="Leaderboard"
      >
        <svg
          xmlns="http://www.w3.org/2000/svg"
          width="24"
          height="24"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="M6 9H4.5a2.5 2.5 0 0 1 0-5H6" />
          <path d="M18 9h1.5a2.5 2.5 0 0 0 0-5H18" />
          <path d="M4 22h16" />
          <path d="M10 14.66V17c0 .55-.47.98-.97 1.21C7.85 18.75 7 20.24 7 22" />
          <path d="M14 14.66V17c0 .55.47.98.97 1.21C16.15 18.75 17 20.24 17 22" />
          <path d="M18 2H6v7a6 6 0 0 0 12 0V2Z" />
        </svg>
        {showCountdown && (
          <span className="text-xs font-mono font-bold">
            {formatCountdown(displayMs)}
          </span>
        )}
      </button>

      {/* Wallet Button */}
      <button
        onClick={() => setShowWallet(true)}
        className="relative p-2 text-text-secondary hover:text-text-primary transition-colors hover:scale-105"
        aria-label="Wallet"
      >
        <svg
          xmlns="http://www.w3.org/2000/svg"
          width="24"
          height="24"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="M19 7V4a1 1 0 0 0-1-1H5a2 2 0 0 0 0 4h15a1 1 0 0 1 1 1v4h-3a2 2 0 0 0 0 4h3a1 1 0 0 0 1-1v-2a1 1 0 0 0-1-1" />
          <path d="M3 5v14a2 2 0 0 0 2 2h15a1 1 0 0 0 1-1v-4" />
        </svg>
        {isWalletConnected && (
          <span className="absolute top-1 right-1 w-2 h-2 bg-positive rounded-full" />
        )}
      </button>
    </div>
  )
}
