'use client'

import { useState, useEffect, useCallback } from 'react'
import { useWallet } from '@solana/wallet-adapter-react'
import { useStore } from '@/lib/store'
import { shortenAddress } from '@/lib/utils'
import { useLeaderboard } from '@/hooks/useLeaderboard'

type Period = 'daily' | 'weekly' | 'alltime'

function LoadingSkeleton() {
  return (
    <div className="space-y-2 animate-pulse">
      {[...Array(5)].map((_, i) => (
        <div key={i} className="flex items-center py-3 px-3 rounded-xl bg-surface/50">
          <div className="w-8 h-5 bg-surface-hover rounded" />
          <div className="flex-1 mx-3 h-5 bg-surface-hover rounded" />
          <div className="w-16 h-5 bg-surface-hover rounded" />
        </div>
      ))}
    </div>
  )
}

function EmptyState() {
  return (
    <div className="py-12 text-center">
      <div className="text-text-secondary mb-2">No trades yet</div>
      <div className="text-sm text-text-muted">
        Be the first to make it on the leaderboard!
      </div>
    </div>
  )
}

export function LeaderboardModal() {
  const showLeaderboard = useStore((state) => state.showLeaderboard)
  const setShowLeaderboard = useStore((state) => state.setShowLeaderboard)
  const [period, setPeriod] = useState<Period>('daily')
  const { publicKey } = useWallet()

  const { entries, userRank, isLoading, refresh } = useLeaderboard(period)

  // Refresh data when modal opens
  useEffect(() => {
    if (showLeaderboard) {
      refresh()
    }
  }, [showLeaderboard, refresh])

  // Escape to close
  const handleEscape = useCallback(
    (e: KeyboardEvent) => {
      if (e.key === 'Escape') setShowLeaderboard(false)
    },
    [setShowLeaderboard]
  )

  useEffect(() => {
    if (showLeaderboard) {
      document.addEventListener('keydown', handleEscape)
      document.body.style.overflow = 'hidden'
    }
    return () => {
      document.removeEventListener('keydown', handleEscape)
      document.body.style.overflow = ''
    }
  }, [showLeaderboard, handleEscape])

  if (!showLeaderboard) return null

  const userWallet = publicKey?.toBase58()
  const showUserRank = userRank && userWallet && (userRank.tradeCount ?? 0) > 0

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      {/* Backdrop */}
      <div
        className="absolute inset-0 bg-black/80 backdrop-blur-sm"
        onClick={() => setShowLeaderboard(false)}
      />

      {/* Modal */}
      <div className="relative w-full max-w-md animate-popup">
        {/* Outer glow */}
        <div className="absolute -inset-1 rounded-2xl opacity-30 blur-lg bg-gradient-to-br from-positive/40 to-transparent" />

        {/* Modal content */}
        <div className="relative bg-bg-primary border-2 border-border rounded-2xl overflow-hidden dither-glow">
          <div className="p-6 max-h-[80vh] overflow-y-auto">
            {/* Title row */}
            <div className="flex justify-between items-center mb-6">
              <h2 className="text-xl font-bold text-white tracking-wide">Leaderboard</h2>
              <button
                onClick={() => setShowLeaderboard(false)}
                className="p-2 text-text-muted hover:text-white transition-colors rounded-lg hover:bg-surface"
              >
                <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>

            {/* Period Tabs */}
            <div className="flex gap-2 mb-6">
              {(['daily', 'weekly', 'alltime'] as Period[]).map((p) => (
                <button
                  key={p}
                  onClick={() => setPeriod(p)}
                  className={`
                    px-4 py-2 text-sm font-medium rounded-lg transition-all duration-200
                    ${
                      period === p
                        ? 'bg-surface text-text-primary border border-border'
                        : 'text-text-muted hover:text-text-secondary'
                    }
                  `}
                >
                  {p === 'alltime' ? 'All Time' : p.charAt(0).toUpperCase() + p.slice(1)}
                </button>
              ))}
            </div>

            {/* User's Rank Section - only show if user has trades */}
            {showUserRank && (
              <div className="mb-6 bg-surface rounded-xl p-4 border border-border">
                <div className="text-xs text-text-muted uppercase tracking-wider mb-3">
                  Your Rank
                </div>
                <div className="flex items-center">
                  <span className="w-10 text-lg font-bold text-positive">
                    #{userRank.rank}
                  </span>
                  <span className="flex-1 font-mono text-white">
                    {shortenAddress(userRank.wallet)}
                  </span>
                  <span
                    className={`font-bold font-mono ${
                      userRank.pnl >= 0 ? 'text-positive' : 'text-negative'
                    }`}
                  >
                    {userRank.pnl >= 0 ? '+' : ''}${userRank.pnl.toFixed(2)}
                  </span>
                </div>
                <div className="flex gap-4 mt-2 text-xs text-text-muted">
                  <span>W: {userRank.winCount}</span>
                  <span>L: {userRank.lossCount}</span>
                  {userRank.tradeCount !== undefined && (
                    <span>Trades: {userRank.tradeCount}</span>
                  )}
                </div>
              </div>
            )}

            {/* Rankings List */}
            {isLoading ? (
              <LoadingSkeleton />
            ) : entries.length === 0 ? (
              <EmptyState />
            ) : (
              <div className="space-y-1">
                {entries.map((entry, index) => {
                  const isCurrentUser = userWallet && entry.wallet === userWallet
                  return (
                    <div
                      key={entry.wallet}
                      className={`
                        flex items-center py-3 px-3 rounded-xl transition-colors
                        ${isCurrentUser
                          ? 'bg-positive/10 border border-positive/20'
                          : index % 2 === 0
                            ? 'bg-surface/30'
                            : ''
                        }
                      `}
                    >
                      <span className={`w-8 text-sm font-bold ${
                        entry.rank <= 3
                          ? 'text-positive'
                          : isCurrentUser
                            ? 'text-positive'
                            : 'text-text-muted'
                      }`}>
                        #{entry.rank}
                      </span>
                      <span className={`flex-1 font-mono text-sm ${
                        isCurrentUser ? 'text-positive' : 'text-white'
                      }`}>
                        {shortenAddress(entry.wallet)}
                        {isCurrentUser && (
                          <span className="ml-2 text-xs text-positive">(you)</span>
                        )}
                      </span>
                      <span
                        className={`font-bold font-mono text-sm ${
                          entry.pnl >= 0 ? 'text-positive' : 'text-negative'
                        }`}
                      >
                        {entry.pnl >= 0 ? '+' : ''}${entry.pnl.toFixed(2)}
                      </span>
                    </div>
                  )
                })}
              </div>
            )}

            {/* Close button */}
            <button
              onClick={() => setShowLeaderboard(false)}
              className="
                w-full mt-6 px-8 py-3 text-base font-bold rounded-xl tracking-wide
                text-text-secondary bg-surface border border-border
                shadow-[0_4px_0_0_#222222,0_4px_0_1px_#111111]
                hover:text-text-primary hover:-translate-y-0.5
                hover:shadow-[0_6px_0_0_#333333,0_6px_0_1px_#222222,0_0_15px_rgba(255,255,255,0.1)]
                active:translate-y-0.5 active:shadow-[0_1px_0_0_#222222]
                transition-all duration-200
              "
            >
              Close
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
