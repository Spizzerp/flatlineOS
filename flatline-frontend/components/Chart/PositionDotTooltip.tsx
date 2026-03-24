'use client'

interface DotInfo {
  id: string
  wallet: string
  side: 'long' | 'short'
  leverage: number
  sizeUsd: string
  entryPriceUsd: number
  signature: string
  pnlState: 'neutral' | 'profit' | 'loss'
}

interface Props {
  dot: DotInfo
  position: { x: number; y: number }
  containerWidth: number
  containerHeight: number
  currentPrice: number
  onClose: () => void
}

function shortenAddr(addr: string): string {
  if (addr.length < 8) return addr
  return addr.slice(0, 4) + '...' + addr.slice(-4)
}

export function PositionDotTooltip({ dot, position, containerWidth, containerHeight, currentPrice, onClose }: Props) {
  const sizeUsd = Number(dot.sizeUsd) / 1_000_000

  // Calculate PnL
  const priceDiff = currentPrice - dot.entryPriceUsd
  const direction = dot.side === 'long' ? 1 : -1
  const pnlPercent = dot.entryPriceUsd > 0
    ? (priceDiff / dot.entryPriceUsd) * 100 * direction * dot.leverage
    : 0
  const pnlUsd = (pnlPercent / 100) * sizeUsd
  const isProfit = pnlPercent >= 0

  // Position tooltip: prefer right+above, flip if near edges
  const tooltipWidth = 200
  const tooltipHeight = 160
  const offset = 12

  let left = position.x + offset
  let top = position.y - tooltipHeight - offset

  if (left + tooltipWidth > containerWidth) {
    left = position.x - tooltipWidth - offset
  }
  if (top < 0) {
    top = position.y + offset
  }

  // Clamp to container
  left = Math.max(4, Math.min(left, containerWidth - tooltipWidth - 4))
  top = Math.max(4, Math.min(top, containerHeight - tooltipHeight - 4))

  return (
    <div
      className="absolute z-20 w-[200px] bg-bg-primary border border-border rounded-lg p-3 shadow-lg"
      style={{ left, top }}
      onClick={(e) => e.stopPropagation()}
    >
      <div className="flex items-center justify-between mb-2">
        <span className="font-mono text-xs text-text-secondary">
          {shortenAddr(dot.wallet)}
        </span>
        <button
          onClick={onClose}
          className="text-text-muted hover:text-text-primary transition-colors"
          aria-label="Close tooltip"
        >
          <svg className="h-3.5 w-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
          </svg>
        </button>
      </div>

      <div className="flex items-center gap-2 mb-2">
        <span className={`text-xs font-bold px-1.5 py-0.5 rounded ${dot.side === 'long' ? 'bg-positive/20 text-positive' : 'bg-negative/20 text-negative'}`}>
          {dot.side.toUpperCase()}
        </span>
        <span className="text-xs text-text-secondary">{dot.leverage}x</span>
        <span className="text-xs text-text-secondary">${sizeUsd}</span>
      </div>

      <div className="text-xs text-text-muted mb-1">
        Entry: ${dot.entryPriceUsd.toFixed(2)}
      </div>

      <div className={`text-sm font-bold ${isProfit ? 'text-positive' : 'text-negative'}`}>
        {isProfit ? '+' : ''}{pnlUsd.toFixed(4)} ({isProfit ? '+' : ''}{pnlPercent.toFixed(1)}%)
      </div>

      <a
        href={`https://explorer.solana.com/tx/${dot.signature}?cluster=devnet`}
        target="_blank"
        rel="noopener noreferrer"
        className="block mt-2 text-xs text-text-muted hover:text-text-primary transition-colors underline"
      >
        View on Explorer
      </a>
    </div>
  )
}
