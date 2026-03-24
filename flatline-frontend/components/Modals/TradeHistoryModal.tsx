'use client'

import { useEffect, useCallback } from 'react'
import { useStore } from '@/lib/store'
import { useTradeHistory } from '@/hooks/useTradeHistory'
import { formatPrice, formatPnL, getExplorerUrl } from '@/lib/utils'

function LoadingSkeleton() {
  return (
    <div className="space-y-2 animate-pulse">
      {[...Array(5)].map((_, i) => (
        <div key={i} className="flex items-center py-3 px-3 rounded-xl bg-surface/50">
          <div className="w-16 h-5 bg-surface-hover rounded" />
          <div className="flex-1 mx-3 h-5 bg-surface-hover rounded" />
          <div className="w-20 h-5 bg-surface-hover rounded" />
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
        Open your first position to see it here!
      </div>
    </div>
  )
}

function formatTimeAgo(isoDate: string): string {
  const diff = Date.now() - new Date(isoDate).getTime()
  const mins = Math.floor(diff / 60000)
  if (mins < 1) return 'just now'
  if (mins < 60) return `${mins}m ago`
  const hrs = Math.floor(mins / 60)
  if (hrs < 24) return `${hrs}h ago`
  const days = Math.floor(hrs / 24)
  if (days < 7) return `${days}d ago`
  return new Date(isoDate).toLocaleDateString()
}

export function TradeHistoryModal() {
  const showTradeHistory = useStore((state) => state.showTradeHistory)
  const setShowTradeHistory = useStore((state) => state.setShowTradeHistory)

  const { entries, total, page, setPage, totalPages, isLoading, refresh } = useTradeHistory()

  // Refresh when modal opens
  useEffect(() => {
    if (showTradeHistory) refresh()
  }, [showTradeHistory, refresh])

  // Escape to close
  const handleEscape = useCallback(
    (e: KeyboardEvent) => {
      if (e.key === 'Escape') setShowTradeHistory(false)
    },
    [setShowTradeHistory]
  )

  useEffect(() => {
    if (showTradeHistory) {
      document.addEventListener('keydown', handleEscape)
      document.body.style.overflow = 'hidden'
    }
    return () => {
      document.removeEventListener('keydown', handleEscape)
      document.body.style.overflow = ''
    }
  }, [showTradeHistory, handleEscape])

  if (!showTradeHistory) return null

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      {/* Backdrop */}
      <div
        className="absolute inset-0 bg-black/80 backdrop-blur-sm"
        onClick={() => setShowTradeHistory(false)}
      />

      {/* Modal */}
      <div className="relative w-full max-w-md animate-popup">
        {/* Outer glow */}
        <div className="absolute -inset-1 rounded-2xl opacity-30 blur-lg bg-gradient-to-br from-text-primary/20 to-transparent" />

        {/* Modal content */}
        <div className="relative bg-bg-primary border-2 border-border rounded-2xl overflow-hidden dither-glow">
          <div className="p-6 max-h-[80vh] overflow-y-auto">
            {/* Title row */}
            <div className="flex justify-between items-center mb-6">
              <h2 className="text-xl font-bold text-white tracking-wide">My Trades</h2>
              <button
                onClick={() => setShowTradeHistory(false)}
                className="p-2 text-text-muted hover:text-white transition-colors rounded-lg hover:bg-surface"
              >
                <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>

            {/* Trade count */}
            {total > 0 && (
              <div className="text-xs text-text-muted mb-4">{total} total trade{total !== 1 ? 's' : ''}</div>
            )}

            {/* Trade list */}
            {isLoading ? (
              <LoadingSkeleton />
            ) : entries.length === 0 ? (
              <EmptyState />
            ) : (
              <div className="space-y-2">
                {entries.map((trade) => (
                  <div
                    key={trade.id}
                    className="bg-surface/50 rounded-xl p-3 border border-border/50 hover:border-border transition-colors"
                  >
                    {/* Top row: side badge + leverage + PnL */}
                    <div className="flex items-center justify-between mb-2">
                      <div className="flex items-center gap-2">
                        <span className={`
                          px-2 py-0.5 text-xs font-bold rounded
                          ${trade.side === 'long'
                            ? 'bg-positive/20 text-positive'
                            : 'bg-negative/20 text-negative'}
                        `}>
                          {trade.side.toUpperCase()}
                        </span>
                        <span className="text-sm text-text-secondary font-mono">{trade.leverage}x</span>
                        <span className="text-sm text-text-muted">${trade.displaySizeUsd}</span>
                      </div>
                      {trade.displayPnlUsd !== null ? (
                        <span className={`text-sm font-bold font-mono ${
                          trade.displayPnlUsd >= 0 ? 'text-positive' : 'text-negative'
                        }`}>
                          {formatPnL(trade.displayPnlUsd)}
                        </span>
                      ) : (
                        <span className="text-xs text-text-muted">
                          {trade.status === 'open' ? 'OPEN' : '--'}
                        </span>
                      )}
                    </div>

                    {/* Middle row: prices */}
                    <div className="flex items-center gap-4 text-xs">
                      <div>
                        <span className="text-text-muted">Entry </span>
                        <span className="text-text-secondary font-mono">{formatPrice(trade.displayEntryPrice)}</span>
                      </div>
                      {trade.displayExitPrice !== null && (
                        <div>
                          <span className="text-text-muted">Exit </span>
                          <span className="text-text-secondary font-mono">{formatPrice(trade.displayExitPrice)}</span>
                        </div>
                      )}
                      {trade.displayPnlPercent !== null && (
                        <span className={`font-mono ${
                          trade.displayPnlPercent >= 0 ? 'text-positive' : 'text-negative'
                        }`}>
                          {trade.displayPnlPercent >= 0 ? '+' : ''}{trade.displayPnlPercent.toFixed(1)}%
                        </span>
                      )}
                    </div>

                    {/* Bottom row: status + time + tx link */}
                    <div className="flex items-center justify-between mt-2 text-xs">
                      <div className="flex items-center gap-2">
                        <span className={`
                          ${trade.status === 'closed' ? 'text-text-muted' : ''}
                          ${trade.status === 'liquidated' ? 'text-negative' : ''}
                          ${trade.status === 'open' ? 'text-positive' : ''}
                        `}>
                          {trade.status === 'liquidated' ? 'LIQUIDATED' : trade.status.toUpperCase()}
                        </span>
                        <span className="text-text-muted">
                          {formatTimeAgo(trade.closedAt || trade.openedAt)}
                        </span>
                      </div>
                      <a
                        href={getExplorerUrl(trade.closeSignature || trade.signature)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-text-muted hover:text-text-secondary transition-colors"
                      >
                        View tx
                      </a>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {/* Pagination */}
            {totalPages > 1 && (
              <div className="flex items-center justify-between mt-4 pt-4 border-t border-border">
                <button
                  onClick={() => setPage(Math.max(0, page - 1))}
                  disabled={page === 0}
                  className={`px-3 py-1.5 text-sm rounded-lg transition-colors ${
                    page === 0
                      ? 'text-text-muted cursor-not-allowed'
                      : 'text-text-secondary hover:text-white hover:bg-surface'
                  }`}
                >
                  Prev
                </button>
                <span className="text-xs text-text-muted">
                  Page {page + 1} of {totalPages}
                </span>
                <button
                  onClick={() => setPage(Math.min(totalPages - 1, page + 1))}
                  disabled={page >= totalPages - 1}
                  className={`px-3 py-1.5 text-sm rounded-lg transition-colors ${
                    page >= totalPages - 1
                      ? 'text-text-muted cursor-not-allowed'
                      : 'text-text-secondary hover:text-white hover:bg-surface'
                  }`}
                >
                  Next
                </button>
              </div>
            )}

            {/* Close button */}
            <button
              onClick={() => setShowTradeHistory(false)}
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
