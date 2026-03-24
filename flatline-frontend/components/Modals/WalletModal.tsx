'use client'

import { useEffect } from 'react'
import { useWallet } from '@solana/wallet-adapter-react'
import { useStore } from '@/lib/store'
import { shortenAddress, formatPrice, formatPnL, getExplorerUrl } from '@/lib/utils'
import { NETWORK } from '@/lib/constants'
import { useTradeHistory } from '@/hooks/useTradeHistory'

export function WalletModal() {
  const { select, connect, disconnect, wallets, connecting } = useWallet()

  const showWallet = useStore((state) => state.showWallet)
  const setShowWallet = useStore((state) => state.setShowWallet)
  const isWalletConnected = useStore((state) => state.isWalletConnected)
  const walletAddress = useStore((state) => state.walletAddress)
  const solBalance = useStore((state) => state.solBalance)

  const handleConnect = async (walletName: string) => {
    console.log(`[Wallet] Connecting ${walletName}...`)
    const wallet = wallets.find(
      (w) => w.adapter.name.toLowerCase() === walletName.toLowerCase()
    )
    if (wallet) {
      try {
        // Select the wallet first
        select(wallet.adapter.name)
        // Connect directly via adapter (avoids race condition with select)
        await wallet.adapter.connect()
        setShowWallet(false)
      } catch (error) {
        console.error(`[Wallet] Failed to connect ${walletName}:`, error)
      }
    }
  }

  const handleDisconnect = async () => {
    try {
      await disconnect()
      setShowWallet(false)
    } catch (error) {
      console.error('[Wallet] Failed to disconnect:', error)
    }
  }

  const handleCopy = () => {
    if (walletAddress) {
      navigator.clipboard.writeText(walletAddress)
    }
  }

  // Deduplicate wallets by adapter name (some wallets register multiple times)
  const uniqueWallets = wallets.filter(
    (wallet, index, self) =>
      index === self.findIndex((w) => w.adapter.name === wallet.adapter.name)
  )

  if (!showWallet) return null

  // Connected State
  if (isWalletConnected && walletAddress) {
    return (
      <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
        {/* Backdrop */}
        <div
          className="absolute inset-0 bg-black/80 backdrop-blur-sm"
          onClick={() => setShowWallet(false)}
        />

        {/* Modal */}
        <div className="relative w-full max-w-md animate-popup">
          {/* Outer glow */}
          <div className="absolute -inset-1 rounded-2xl opacity-30 blur-lg bg-gradient-to-br from-positive/40 to-transparent" />

          {/* Modal content */}
          <div className="relative bg-bg-primary border-2 border-border rounded-2xl overflow-hidden dither-glow">
            <div className="p-6 max-h-[85vh] overflow-y-auto">
              {/* Title row */}
              <div className="flex justify-between items-center mb-6">
                <h2 className="text-xl font-bold text-white tracking-wide">Wallet</h2>
                <button
                  onClick={() => setShowWallet(false)}
                  className="p-2 text-text-muted hover:text-white transition-colors rounded-lg hover:bg-surface"
                >
                  <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                  </svg>
                </button>
              </div>

              {/* Address */}
              <div className="bg-surface rounded-xl p-4 border border-border mb-4">
                <div className="flex items-center justify-between">
                  <span className="font-mono text-white">
                    {shortenAddress(walletAddress, 6)}
                  </span>
                  <button
                    onClick={handleCopy}
                    className="p-2 text-text-secondary hover:text-positive transition-colors rounded-lg hover:bg-surface-hover"
                    title="Copy address"
                  >
                    <svg
                      xmlns="http://www.w3.org/2000/svg"
                      width="18"
                      height="18"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    >
                      <rect width="14" height="14" x="8" y="8" rx="2" ry="2" />
                      <path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2" />
                    </svg>
                  </button>
                </div>
              </div>

              {/* SOL Balance */}
              <div className="bg-surface rounded-xl p-4 border border-border mb-6 text-center">
                <div className="text-xs text-text-muted uppercase tracking-wider mb-2">SOL Balance</div>
                <div className="text-3xl font-bold text-white font-mono">
                  {solBalance !== null ? solBalance.toFixed(4) : '---'}
                </div>
                <div className="text-sm text-text-secondary mt-1">SOL</div>
              </div>

              {/* Disconnect Button */}
              <button
                onClick={handleDisconnect}
                className="
                  w-full mb-6 px-6 py-4 text-lg font-bold rounded-xl tracking-wide
                  text-white bg-gradient-to-b from-[#ED6265] via-[#ED6265] to-[#c94d50]
                  border-t border-l border-[#f28a8c]
                  shadow-[0_6px_0_0_#a33b3d,0_6px_0_1px_#7a2c2e,0_8px_4px_0_rgba(0,0,0,0.3),inset_0_1px_0_0_rgba(255,255,255,0.3)]
                  hover:-translate-y-0.5
                  hover:shadow-[0_8px_0_0_#a33b3d,0_8px_0_1px_#7a2c2e,0_10px_8px_0_rgba(0,0,0,0.3),inset_0_1px_0_0_rgba(255,255,255,0.3),0_0_30px_rgba(237,98,101,0.5)]
                  active:translate-y-1 active:shadow-[0_2px_0_0_#a33b3d,0_2px_0_1px_#7a2c2e,inset_0_1px_0_0_rgba(255,255,255,0.3)]
                  transition-all duration-200
                "
              >
                Disconnect
              </button>

              {/* History Section */}
              <TradeHistorySection />
            </div>
          </div>
        </div>
      </div>
    )
  }

  // Disconnected State
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      {/* Backdrop */}
      <div
        className="absolute inset-0 bg-black/80 backdrop-blur-sm"
        onClick={() => setShowWallet(false)}
      />

      {/* Modal */}
      <div className="relative w-full max-w-sm animate-popup">
        {/* Outer glow */}
        <div className="absolute -inset-1 rounded-2xl opacity-30 blur-lg bg-gradient-to-br from-white/20 to-transparent" />

        {/* Modal content */}
        <div className="relative bg-bg-primary border-2 border-border rounded-2xl overflow-hidden dither-glow">
          <div className="p-6">
            {/* Title row */}
            <div className="flex justify-between items-center mb-6">
              <h2 className="text-xl font-bold text-white tracking-wide">Connect Wallet</h2>
              <button
                onClick={() => setShowWallet(false)}
                className="p-2 text-text-muted hover:text-white transition-colors rounded-lg hover:bg-surface"
              >
                <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>

            {/* Wallet options */}
            <div className="space-y-3 mb-6">
              {uniqueWallets.map((wallet) => (
                <button
                  key={wallet.adapter.name}
                  onClick={() => handleConnect(wallet.adapter.name)}
                  disabled={connecting}
                  className="
                    w-full flex items-center gap-4 p-4
                    bg-surface rounded-xl border border-border
                    shadow-[0_4px_0_0_#222222,0_4px_0_1px_#111111]
                    hover:-translate-y-0.5
                    hover:shadow-[0_6px_0_0_#333333,0_6px_0_1px_#222222,0_0_15px_rgba(255,255,255,0.1)]
                    hover:border-text-muted
                    active:translate-y-0.5 active:shadow-[0_1px_0_0_#222222]
                    transition-all duration-200
                    disabled:opacity-50 disabled:cursor-not-allowed
                  "
                >
                  <div className="w-10 h-10 rounded-lg overflow-hidden flex items-center justify-center bg-bg-primary">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={wallet.adapter.icon}
                      alt={`${wallet.adapter.name} icon`}
                      className="w-10 h-10"
                    />
                  </div>
                  <span className="text-lg font-bold text-white">
                    {wallet.adapter.name}
                  </span>
                  {wallet.readyState === 'NotDetected' && (
                    <span className="ml-auto text-xs text-text-muted bg-surface-hover px-2 py-1 rounded">
                      Not installed
                    </span>
                  )}
                </button>
              ))}
            </div>

            {/* Info */}
            <p className="text-center text-sm text-text-secondary">
              {connecting ? (
                <span className="text-positive">Connecting...</span>
              ) : (
                'Connect your Solana wallet to start trading.'
              )}
            </p>
            {NETWORK !== 'mainnet-beta' && (
              <p className="text-center text-xs text-text-muted mt-2">
                Using {NETWORK.charAt(0).toUpperCase() + NETWORK.slice(1)}
              </p>
            )}
          </div>
        </div>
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

function TradeHistorySection() {
  const showWallet = useStore((state) => state.showWallet)
  const { entries, total, page, setPage, totalPages, isLoading, refresh } = useTradeHistory()

  // Refresh when wallet modal opens
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (showWallet) refresh()
  }, [showWallet])

  return (
    <div>
      <div className="flex items-center justify-between mb-3">
        <h3 className="text-sm font-bold text-text-secondary uppercase tracking-wider">History</h3>
        {total > 0 && (
          <span className="text-xs text-text-muted">{total} trade{total !== 1 ? 's' : ''}</span>
        )}
      </div>

      {isLoading ? (
        <div className="space-y-2 animate-pulse">
          {[...Array(3)].map((_, i) => (
            <div key={i} className="flex items-center py-3 px-3 rounded-xl bg-surface/50">
              <div className="w-12 h-4 bg-surface-hover rounded" />
              <div className="flex-1 mx-3 h-4 bg-surface-hover rounded" />
              <div className="w-16 h-4 bg-surface-hover rounded" />
            </div>
          ))}
        </div>
      ) : entries.length === 0 ? (
        <div className="py-6 text-center">
          <div className="text-sm text-text-muted">No trades yet</div>
        </div>
      ) : (
        <div className="space-y-2">
          {entries.map((trade) => (
            <div
              key={trade.id}
              className="bg-surface/50 rounded-xl p-3 border border-border/50 hover:border-border transition-colors"
            >
              <div className="flex items-center justify-between mb-1.5">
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

              <div className="flex items-center justify-between mt-1.5 text-xs">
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

      {totalPages > 1 && (
        <div className="flex items-center justify-between mt-3 pt-3 border-t border-border">
          <button
            onClick={() => setPage(Math.max(0, page - 1))}
            disabled={page === 0}
            className={`px-3 py-1 text-sm rounded-lg transition-colors ${
              page === 0
                ? 'text-text-muted cursor-not-allowed'
                : 'text-text-secondary hover:text-white hover:bg-surface'
            }`}
          >
            Prev
          </button>
          <span className="text-xs text-text-muted">
            {page + 1} / {totalPages}
          </span>
          <button
            onClick={() => setPage(Math.min(totalPages - 1, page + 1))}
            disabled={page >= totalPages - 1}
            className={`px-3 py-1 text-sm rounded-lg transition-colors ${
              page >= totalPages - 1
                ? 'text-text-muted cursor-not-allowed'
                : 'text-text-secondary hover:text-white hover:bg-surface'
            }`}
          >
            Next
          </button>
        </div>
      )}
    </div>
  )
}
