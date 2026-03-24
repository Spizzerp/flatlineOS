'use client'

import { useEffect, useCallback } from 'react'
import { useStore } from '@/lib/store'

function shortenAddr(addr: string): string {
  return addr.slice(0, 4) + '...' + addr.slice(-4)
}

export function TournamentResultsModal() {
  const showTournamentResults = useStore((state) => state.showTournamentResults)
  const setShowTournamentResults = useStore((state) => state.setShowTournamentResults)
  const tournamentResults = useStore((state) => state.tournamentResults)

  // Auto-dismiss after 10 seconds
  useEffect(() => {
    if (showTournamentResults) {
      const timer = setTimeout(() => setShowTournamentResults(false), 10000)
      return () => clearTimeout(timer)
    }
  }, [showTournamentResults, setShowTournamentResults])

  const handleEscape = useCallback(
    (e: KeyboardEvent) => { if (e.key === 'Escape') setShowTournamentResults(false) },
    [setShowTournamentResults]
  )

  useEffect(() => {
    if (showTournamentResults) {
      document.addEventListener('keydown', handleEscape)
    }
    return () => document.removeEventListener('keydown', handleEscape)
  }, [showTournamentResults, handleEscape])

  if (!showTournamentResults || !tournamentResults) return null

  const medals = ['1st', '2nd', '3rd']
  const medalColors = ['text-yellow-400', 'text-gray-300', 'text-orange-400']

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/80 backdrop-blur-sm" onClick={() => setShowTournamentResults(false)} />
      <div className="relative w-full max-w-sm animate-popup">
        <div className="absolute -inset-1 rounded-2xl opacity-30 blur-lg bg-gradient-to-br from-yellow-500/40 to-transparent" />
        <div className="relative bg-bg-primary border-2 border-border rounded-2xl overflow-hidden dither-glow">
          <div className="p-6">
            <h2 className="text-lg font-bold text-white text-center mb-1">Tournament Ended</h2>
            <p className="text-sm text-text-muted text-center mb-6">{tournamentResults.type} results</p>

            <div className="space-y-3">
              {tournamentResults.winners.map((winner: any, i: number) => (
                <div key={winner.wallet} className="flex items-center gap-3 py-2 px-3 rounded-xl bg-surface/50">
                  <span className={`text-lg font-bold ${medalColors[i] || 'text-text-muted'}`}>
                    {medals[i] || `#${i + 1}`}
                  </span>
                  <span className="flex-1 font-mono text-sm text-white">
                    {shortenAddr(winner.wallet)}
                  </span>
                  <span className={`font-bold font-mono text-sm ${Number(winner.pnl) >= 0 ? 'text-positive' : 'text-negative'}`}>
                    {Number(winner.pnl) >= 0 ? '+' : ''}{(Number(winner.pnl) / 1e9).toFixed(4)} SOL
                  </span>
                </div>
              ))}
            </div>

            <button
              onClick={() => setShowTournamentResults(false)}
              className="w-full mt-6 px-8 py-3 text-base font-bold rounded-xl tracking-wide text-text-secondary bg-surface border border-border shadow-[0_4px_0_0_#222222,0_4px_0_1px_#111111] hover:text-text-primary hover:-translate-y-0.5 transition-all duration-200"
            >
              Close
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
