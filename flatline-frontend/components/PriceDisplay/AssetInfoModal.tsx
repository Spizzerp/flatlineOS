'use client'

import type { Asset } from '@/lib/assets'

interface AssetInfoModalProps {
  isOpen: boolean
  onClose: () => void
  asset: Asset
}

const CATEGORY_LABELS: Record<string | number, string> = {
  Crypto: 'Cryptocurrency',
  Equity: 'US Equity',
  Commodity: 'Commodity',
  Forex: 'Forex',
  Index: 'Index',
  0: 'Cryptocurrency',
  1: 'US Equity',
  2: 'Commodity',
  3: 'Forex',
  4: 'Index',
}

function formatMarketHours(asset: Asset): string {
  if (!asset.marketHours.hasMarketHours) return '24/7'
  const { openHour, closeHour } = asset.marketHours
  const fmt = (h: number) => `${h.toString().padStart(2, '0')}:00`
  return `${fmt(openHour)} – ${fmt(closeHour)} UTC`
}

function formatTradingDays(asset: Asset): string {
  if (!asset.marketHours.hasMarketHours) return 'Every day'
  const { tradingDays } = asset.marketHours
  // On-chain: Mon=1, Tue=2, Wed=4, Thu=8, Fri=16, Sat=32, Sun=64
  const days = [
    [1, 'Mon'],
    [2, 'Tue'],
    [4, 'Wed'],
    [8, 'Thu'],
    [16, 'Fri'],
    [32, 'Sat'],
    [64, 'Sun'],
  ] as const
  const active = days.filter(([bit]) => (tradingDays & bit) !== 0).map(([, label]) => label)
  if (active.length === 5 && !active.includes('Sat') && !active.includes('Sun')) return 'Mon – Fri'
  return active.join(', ')
}

export function AssetInfoModal({ isOpen, onClose, asset }: AssetInfoModalProps) {
  if (!isOpen) return null

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      {/* Backdrop */}
      <div className="absolute inset-0 bg-black/80 backdrop-blur-sm" onClick={onClose} />

      {/* Modal */}
      <div className="relative w-full max-w-sm animate-popup">
        <div className="relative bg-bg-primary border-2 border-border rounded-2xl overflow-hidden dither-glow">
          <div className="p-6">
            {/* Header */}
            <div className="flex justify-between items-center mb-5">
              <h2 className="text-xl font-bold text-white tracking-wide">
                {asset.symbol}
              </h2>
              <button
                onClick={onClose}
                className="p-2 text-text-muted hover:text-white transition-colors rounded-lg hover:bg-surface"
              >
                <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>

            {/* Info rows */}
            <div className="bg-surface rounded-xl p-4 space-y-3 border border-border">
              <Row label="Name" value={asset.name} />
              <Row label="Type" value={CATEGORY_LABELS[asset.category] || String(asset.category)} />
              <Row label="Max Leverage" value={`${asset.maxLeverage}x`} />
              <Row label="Trading Fee" value={asset.tradingFeeBpsOverride ? `${(asset.tradingFeeBpsOverride / 100).toFixed(1)}%` : '0.5%'} />
              <Row label="Hours" value={formatMarketHours(asset)} />
              <Row label="Trading Days" value={formatTradingDays(asset)} />
            </div>

            {/* Close button */}
            <button
              onClick={onClose}
              className="
                w-full mt-5 px-8 py-3 text-base font-bold rounded-xl tracking-wide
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

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between text-sm">
      <span className="text-text-muted">{label}</span>
      <span className="text-white font-medium">{value}</span>
    </div>
  )
}
