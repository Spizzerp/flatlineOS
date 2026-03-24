'use client'

import { useEffect } from 'react'
import { useStore } from '@/lib/store'
import { formatPrice, formatPnL, getExplorerUrl } from '@/lib/utils'
import { estimateTotalCost, calculateLiquidationPrice } from '@/lib/transactions'
import { getAssetColor } from '@/lib/colors'
import { DEFAULT_SPREAD_BPS, TRADING_FEE_BPS } from '@/lib/constants'
import type { TransactionStatus, PendingAction } from '@/types'

interface ConfirmTransactionModalProps {
  isOpen: boolean
  onClose: () => void
  onConfirm: () => void
  pendingAction: PendingAction | null
  status: TransactionStatus
  error: string | null
  signature: string | null
}

export function ConfirmTransactionModal({
  isOpen,
  onClose,
  onConfirm,
  pendingAction,
  status,
  error,
  signature,
}: ConfirmTransactionModalProps) {
  const currentPrice = useStore((state) => state.currentPrice)
  const position = useStore((state) => state.position)
  const currentPnL = useStore((state) => state.currentPnL)
  const poolStats = useStore((state) => state.poolStats)
  const fundingRates = useStore((state) => state.fundingRates)
  const assets = useStore((state) => state.assets)
  const degenSlots = useStore((state) => state.degenSlots)
  const assetPrices = useStore((state) => state.assetPrices)
  const degenPositions = useStore((state) => state.degenPositions)
  const degenPnL = useStore((state) => state.degenPnL)

  // Auto-close on success after delay
  useEffect(() => {
    if (status === 'confirmed') {
      const timer = setTimeout(() => {
        onClose()
      }, 2000)
      return () => clearTimeout(timer)
    }
  }, [status, onClose])

  if (!isOpen) return null

  const isDegen = pendingAction?.assetSymbol?.startsWith('DEGEN:')
  const isLoading = ['building', 'awaiting_signature', 'sending', 'confirming'].includes(status)
  const isSuccess = status === 'confirmed'
  const isError = status === 'failed'
  const isOpen_ = pendingAction?.type === 'open_position'
  const isLong = isOpen_ ? pendingAction.side === 'long' : position?.side === 'long'
  // Circuit breaker: block confirm if utilization spiked after user clicked LONG/SHORT
  const isUtilizationBlocked = isOpen_ && poolStats !== null && poolStats.utilizationBps > 9500

  /** Resolve effective spread bps for an asset (matches store.ts logic) */
  const resolveSpread = (symbol?: string, assetId?: number): number => {
    const config = symbol
      ? assets.find((a) => a.symbol === symbol)
      : assets.find((a) => a.id === (assetId ?? 0))
    return (config?.spreadBpsOverride && config.spreadBpsOverride > 0)
      ? config.spreadBpsOverride
      : (poolStats?.globalSpreadBps ?? DEFAULT_SPREAD_BPS)
  }

  // Calculate display values for single open position
  const getOpenPositionDetails = () => {
    if (!pendingAction || pendingAction.type !== 'open_position') return null
    if (isDegen) return null
    const { side, size, leverage, assetId } = pendingAction
    if (!side || !size || !leverage) return null

    const spreadBps = resolveSpread(undefined, assetId)

    // Spread-adjusted entry price
    const spreadMultiplier = spreadBps / 10000
    const entryPrice = side === 'long'
      ? currentPrice * (1 + spreadMultiplier)
      : currentPrice * (1 - spreadMultiplier)

    // Use dynamic fee estimate from pool stats, fallback to static
    const effectiveFeeBps = poolStats?.estimatedFeeBps ?? TRADING_FEE_BPS

    const { collateral, fee, total } = estimateTotalCost(size, currentPrice, effectiveFeeBps)
    const liquidationPrice = calculateLiquidationPrice(entryPrice, leverage, side)

    // Resolve funding rate for this asset
    const fundingData = fundingRates[assetId ?? 0]
    const fundingRateBps = fundingData?.currentRateBps ?? 0
    // Positive rate = longs pay; negative rate = shorts pay
    const sidePaysFunding =
      (side === 'long' && fundingRateBps > 0) ||
      (side === 'short' && fundingRateBps < 0)
    const fundingRatePercent = Math.abs(fundingRateBps) / 100

    return {
      side,
      size,
      leverage,
      oraclePrice: currentPrice,
      entryPrice,
      liquidationPrice,
      collateral,
      fee,
      total,
      spreadBps,
      effectiveFeeBps,
      fundingRateBps,
      sidePaysFunding,
      fundingRatePercent,
    }
  }

  // Calculate display values for degen open (3 positions)
  const getDegenOpenDetails = () => {
    if (!pendingAction || pendingAction.type !== 'open_position') return null
    if (!isDegen) return null
    const { size, leverage } = pendingAction
    if (!size || !leverage) return null

    const effectiveFeeBps = poolStats?.estimatedFeeBps ?? TRADING_FEE_BPS
    // SOL price for collateral estimation (collateral is always in SOL)
    const solPrice = assetPrices['SOL'] ?? currentPrice

    const slots = degenSlots.map((slot, i) => {
      const oraclePrice = assetPrices[slot.asset] ?? 0
      const spreadBps = resolveSpread(slot.asset)
      const spreadMultiplier = spreadBps / 10000
      const entryPrice = slot.side === 'long'
        ? oraclePrice * (1 + spreadMultiplier)
        : oraclePrice * (1 - spreadMultiplier)
      const liquidationPrice = calculateLiquidationPrice(entryPrice, leverage, slot.side)
      // Resolve funding rate per slot asset
      const assetConfig = assets.find((a) => a.symbol === slot.asset)
      const slotFundingData = fundingRates[assetConfig?.id ?? 0]
      const slotFundingRateBps = slotFundingData?.currentRateBps ?? 0
      const slotSidePaysFunding =
        (slot.side === 'long' && slotFundingRateBps > 0) ||
        (slot.side === 'short' && slotFundingRateBps < 0)
      const slotFundingRatePercent = Math.abs(slotFundingRateBps) / 100
      return { asset: slot.asset, side: slot.side, oraclePrice, entryPrice, liquidationPrice, spreadBps, fundingRateBps: slotFundingRateBps, sidePaysFunding: slotSidePaysFunding, fundingRatePercent: slotFundingRatePercent }
    })

    const perPosition = estimateTotalCost(size, solPrice, effectiveFeeBps)

    return {
      size,
      leverage,
      effectiveFeeBps,
      slots,
      totalCollateral: perPosition.collateral * 3,
      totalFee: perPosition.fee * 3,
      totalCost: perPosition.total * 3,
    }
  }

  // Get close position details (single position)
  const getClosePositionDetails = () => {
    if (!pendingAction || pendingAction.type !== 'close_position') return null
    if (isDegen) return null
    if (!position) return null

    const spreadBps = resolveSpread(position.asset)

    // Spread-adjusted exit price (reverse direction from open)
    const spreadMultiplier = spreadBps / 10000
    const exitPrice = position.side === 'long'
      ? currentPrice * (1 - spreadMultiplier)  // long close gets lower price
      : currentPrice * (1 + spreadMultiplier)   // short close gets higher price

    // Resolve funding rate for this asset
    const assetConfig = assets.find((a) => a.symbol === position.asset)
    const closeFundingData = fundingRates[assetConfig?.id ?? 0]
    const closeFundingRateBps = closeFundingData?.currentRateBps ?? 0

    return {
      side: position.side,
      size: position.size,
      leverage: position.leverage,
      entryPrice: position.entryPrice,
      oraclePrice: currentPrice,
      exitPrice,
      pnl: currentPnL,
      spreadBps,
      fundingRateBps: closeFundingRateBps,
    }
  }

  // Get degen close details (3 positions)
  const getDegenCloseDetails = () => {
    if (!pendingAction || pendingAction.type !== 'close_position') return null
    if (!isDegen) return null

    const slots = degenSlots.map((slot, i) => {
      const pos = degenPositions[i]
      const pnl = degenPnL[`${i}`]
      const oraclePrice = assetPrices[slot.asset] ?? 0
      return {
        asset: slot.asset,
        side: pos?.side ?? slot.side,
        entryPrice: pos?.entryPrice ?? 0,
        oraclePrice,
        pnl: pnl?.pnl ?? 0,
        hasPosition: pos !== null,
      }
    })

    const totalPnL = slots.reduce((sum, s) => sum + s.pnl, 0)
    return { slots, totalPnL }
  }

  const openDetails = getOpenPositionDetails()
  const degenOpenDetails = getDegenOpenDetails()
  const closeDetails = getClosePositionDetails()
  const degenCloseDetails = getDegenCloseDetails()

  const getStatusMessage = () => {
    switch (status) {
      case 'building':
        return 'Building transaction...'
      case 'awaiting_signature':
        return 'Approve in wallet...'
      case 'sending':
        return 'Sending transaction...'
      case 'confirming':
        return 'Confirming on chain...'
      case 'confirmed':
        return 'Transaction confirmed!'
      case 'failed':
        return error || 'Transaction failed'
      default:
        return 'Review your position'
    }
  }

  // Color scheme based on position side
  const accentColor = isLong ? '#1BE6B3' : '#ED6265'
  const accentColorDark = isLong ? '#0f8a6b' : '#a33b3d'
  const accentColorDarker = isLong ? '#0a5c47' : '#7a2c2e'
  const accentColorLight = isLong ? '#4aedc7' : '#f28a8c'

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      {/* Backdrop */}
      <div
        className="absolute inset-0 bg-black/80 backdrop-blur-sm"
        onClick={!isLoading ? onClose : undefined}
      />

      {/* Modal */}
      <div className="relative w-full max-w-md animate-popup">
        {/* Outer glow */}
        <div
          className="absolute -inset-1 rounded-2xl opacity-50 blur-lg"
          style={{ background: `linear-gradient(135deg, ${accentColor}40, transparent 60%)` }}
        />

        {/* Modal content */}
        <div className="relative bg-bg-primary border-2 border-border rounded-2xl overflow-hidden dither-glow">
          <div className="p-6">
            {/* Title row */}
            <div className="flex justify-between items-center mb-6">
              <h2 className="text-xl font-bold text-white tracking-wide">
                {openDetails && (
                  pendingAction?.assetSymbol?.startsWith('DEGEN:')
                    ? `${openDetails.leverage}x DEGEN — ${degenSlots.map((s) => `${s.asset} ${s.side.toUpperCase()}`).join(', ')}`
                    : `${openDetails.leverage}x ${openDetails.side.toUpperCase()} ${pendingAction?.assetSymbol || ''}`
                )}
                {closeDetails && (
                  `Close ${closeDetails.leverage}x ${closeDetails.side.toUpperCase()} ${pendingAction?.assetSymbol || ''}`
                )}
                {degenCloseDetails && 'Close All Degen Positions'}
              </h2>
              {!isLoading && (
                <button
                  onClick={onClose}
                  className="p-2 text-text-muted hover:text-white transition-colors rounded-lg hover:bg-surface"
                >
                  <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                  </svg>
                </button>
              )}
            </div>

            {/* Single Open Position Details */}
            {openDetails && (
              <div className="space-y-4 mb-6">
                <div className="grid grid-cols-2 gap-3">
                  <DetailCard label="Position Size" value={`$${openDetails.size}`} />
                  <DetailCard
                    label="Entry Price"
                    value={formatPrice(openDetails.entryPrice)}
                    subtitle={`incl. ${(openDetails.spreadBps / 100).toFixed(2)}% spread`}
                  />
                  <DetailCard
                    label="Liquidation"
                    value={formatPrice(openDetails.liquidationPrice)}
                    valueColor="text-negative"
                  />
                  <DetailCard
                    label="Leverage"
                    value={`${openDetails.leverage}x`}
                    valueColor={isLong ? 'text-positive' : 'text-negative'}
                  />
                </div>

                {/* Cost breakdown */}
                <div className="bg-surface rounded-xl p-4 space-y-2 border border-border">
                  <div className="flex justify-between text-sm">
                    <span className="text-text-secondary">Oracle Price</span>
                    <span className="text-text-muted font-mono">{formatPrice(openDetails.oraclePrice)}</span>
                  </div>
                  <div className="flex justify-between text-sm">
                    <span className="text-text-secondary">Collateral</span>
                    <span className="text-white font-mono">{openDetails.collateral.toFixed(6)} SOL</span>
                  </div>
                  <div className="flex justify-between text-sm">
                    <span className="text-text-secondary">Fee (~{(openDetails.effectiveFeeBps / 100).toFixed(2)}%)</span>
                    <span className="text-white font-mono">{openDetails.fee.toFixed(6)} SOL</span>
                  </div>
                  {openDetails.fundingRateBps !== 0 && (
                    <div className="flex justify-between text-sm">
                      <span className="text-text-secondary">Funding Rate (per hr)</span>
                      <span className={`font-mono ${openDetails.sidePaysFunding ? 'text-negative' : 'text-positive'}`}>
                        {openDetails.sidePaysFunding ? '-' : '+'}{openDetails.fundingRatePercent.toFixed(3)}%
                      </span>
                    </div>
                  )}
                  <div className="border-t border-border pt-2 mt-2 flex justify-between font-bold">
                    <span className="text-white">Total</span>
                    <span style={{ color: accentColor }} className="font-mono">
                      {openDetails.total.toFixed(6)} SOL
                    </span>
                  </div>
                </div>
              </div>
            )}

            {/* Degen Open Details (3 positions) */}
            {degenOpenDetails && (
              <div className="space-y-4 mb-6">
                <div className="grid grid-cols-2 gap-3">
                  <DetailCard label="Per Position" value={`$${degenOpenDetails.size}`} subtitle="× 3 positions" />
                  <DetailCard
                    label="Leverage"
                    value={`${degenOpenDetails.leverage}x`}
                    valueColor="text-positive"
                  />
                </div>

                {/* Per-slot details */}
                <div className="bg-surface rounded-xl border border-border divide-y divide-border">
                  {degenOpenDetails.slots.map((slot, i) => (
                    <div key={i} className="px-4 py-3 space-y-1">
                      <div className="flex justify-between items-center">
                        <span className="text-sm font-bold" style={{ color: getAssetColor(slot.asset, i) }}>
                          {slot.asset} {slot.side.toUpperCase()}
                        </span>
                        <span className="text-xs text-text-muted">
                          {(slot.spreadBps / 100).toFixed(2)}% spread
                        </span>
                      </div>
                      <div className="flex justify-between text-xs">
                        <span className="text-text-secondary">Oracle</span>
                        <span className="text-text-muted font-mono">{formatPrice(slot.oraclePrice)}</span>
                      </div>
                      <div className="flex justify-between text-xs">
                        <span className="text-text-secondary">Entry</span>
                        <span className="text-white font-mono">{formatPrice(slot.entryPrice)}</span>
                      </div>
                      <div className="flex justify-between text-xs">
                        <span className="text-text-secondary">Liquidation</span>
                        <span className="text-negative font-mono">{formatPrice(slot.liquidationPrice)}</span>
                      </div>
                      {slot.fundingRateBps !== 0 && (
                        <div className="flex justify-between text-xs">
                          <span className="text-text-secondary">Funding/hr</span>
                          <span className={`font-mono ${slot.sidePaysFunding ? 'text-negative' : 'text-positive'}`}>
                            {slot.sidePaysFunding ? '-' : '+'}{slot.fundingRatePercent.toFixed(3)}%
                          </span>
                        </div>
                      )}
                    </div>
                  ))}
                </div>

                {/* Aggregate cost breakdown */}
                <div className="bg-surface rounded-xl p-4 space-y-2 border border-border">
                  <div className="flex justify-between text-sm">
                    <span className="text-text-secondary">Collateral (×3)</span>
                    <span className="text-white font-mono">{degenOpenDetails.totalCollateral.toFixed(6)} SOL</span>
                  </div>
                  <div className="flex justify-between text-sm">
                    <span className="text-text-secondary">Fee (~{(degenOpenDetails.effectiveFeeBps / 100).toFixed(2)}% ×3)</span>
                    <span className="text-white font-mono">{degenOpenDetails.totalFee.toFixed(6)} SOL</span>
                  </div>
                  <div className="border-t border-border pt-2 mt-2 flex justify-between font-bold">
                    <span className="text-white">Total</span>
                    <span style={{ color: accentColor }} className="font-mono">
                      {degenOpenDetails.totalCost.toFixed(6)} SOL
                    </span>
                  </div>
                </div>
              </div>
            )}

            {/* Single Close Position Details */}
            {closeDetails && (
              <div className="space-y-4 mb-6">
                <div className="grid grid-cols-2 gap-3">
                  <DetailCard label="Position Size" value={`$${closeDetails.size}`} />
                  <DetailCard label="Entry Price" value={formatPrice(closeDetails.entryPrice)} />
                  <DetailCard
                    label="Exit Price"
                    value={formatPrice(closeDetails.exitPrice)}
                    subtitle={`incl. ${(closeDetails.spreadBps / 100).toFixed(2)}% spread`}
                  />
                  <DetailCard
                    label="P&L"
                    value={formatPnL(closeDetails.pnl)}
                    valueColor={closeDetails.pnl >= 0 ? 'text-positive' : 'text-negative'}
                  />
                </div>
                <div className="bg-surface rounded-xl p-4 space-y-2 border border-border">
                  <div className="flex justify-between text-sm">
                    <span className="text-text-secondary">Oracle Price</span>
                    <span className="text-text-muted font-mono">{formatPrice(closeDetails.oraclePrice)}</span>
                  </div>
                  {closeDetails.fundingRateBps !== 0 && (
                    <div className="flex justify-between text-sm">
                      <span className="text-text-secondary">Active Funding Rate</span>
                      <span className="text-text-muted font-mono">
                        {Math.abs(closeDetails.fundingRateBps / 100).toFixed(3)}%/hr
                      </span>
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* Degen Close Details (3 positions) */}
            {degenCloseDetails && (
              <div className="space-y-4 mb-6">
                <div className="bg-surface rounded-xl border border-border divide-y divide-border">
                  {degenCloseDetails.slots.map((slot, i) => (
                    slot.hasPosition && (
                      <div key={i} className="px-4 py-3 space-y-1">
                        <div className="flex justify-between items-center">
                          <span className="text-sm font-bold" style={{ color: getAssetColor(slot.asset, i) }}>
                            {slot.asset} {slot.side.toUpperCase()}
                          </span>
                          <span className={`text-sm font-bold font-mono ${slot.pnl >= 0 ? 'text-positive' : 'text-negative'}`}>
                            {formatPnL(slot.pnl)}
                          </span>
                        </div>
                        <div className="flex justify-between text-xs">
                          <span className="text-text-secondary">Entry</span>
                          <span className="text-text-muted font-mono">{formatPrice(slot.entryPrice)}</span>
                        </div>
                        <div className="flex justify-between text-xs">
                          <span className="text-text-secondary">Oracle</span>
                          <span className="text-text-muted font-mono">{formatPrice(slot.oraclePrice)}</span>
                        </div>
                      </div>
                    )
                  ))}
                </div>
                <div className="bg-surface rounded-xl p-4 border border-border">
                  <div className="flex justify-between font-bold">
                    <span className="text-white">Total P&L</span>
                    <span className={`font-mono ${degenCloseDetails.totalPnL >= 0 ? 'text-positive' : 'text-negative'}`}>
                      {formatPnL(degenCloseDetails.totalPnL)}
                    </span>
                  </div>
                </div>
              </div>
            )}

            {/* Status indicator */}
            <div className={`
              flex items-center justify-center gap-3 p-4 rounded-xl mb-6 border
              ${isSuccess ? 'bg-positive/10 border-positive/30' : ''}
              ${isError ? 'bg-negative/10 border-negative/30' : ''}
              ${isLoading ? 'bg-surface border-border' : ''}
              ${status === 'idle' ? 'bg-surface border-border' : ''}
            `}>
              {isLoading && (
                <div className="relative">
                  <div
                    className="h-5 w-5 border-2 rounded-full animate-spin"
                    style={{
                      borderTopColor: 'transparent',
                      borderRightColor: `${accentColor}40`,
                      borderBottomColor: `${accentColor}40`,
                      borderLeftColor: `${accentColor}40`
                    }}
                  />
                  <div
                    className="absolute inset-0 h-5 w-5 border-2 rounded-full animate-spin"
                    style={{
                      borderTopColor: 'transparent',
                      borderRightColor: accentColor,
                      borderBottomColor: accentColor,
                      borderLeftColor: accentColor,
                      animationDirection: 'reverse',
                      animationDuration: '0.5s'
                    }}
                  />
                </div>
              )}
              {isSuccess && (
                <svg className="h-5 w-5 text-positive" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                </svg>
              )}
              {isError && (
                <svg className="h-5 w-5 text-negative" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                </svg>
              )}
              <span className={`
                text-sm font-medium
                ${isSuccess ? 'text-positive' : ''}
                ${isError ? 'text-negative' : ''}
                ${isLoading || status === 'idle' ? 'text-text-secondary' : ''}
              `}>
                {getStatusMessage()}
              </span>
            </div>

            {/* Signature link */}
            {signature && (
              <div className="mb-4 text-center">
                <a
                  href={getExplorerUrl(signature)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-sm hover:underline"
                  style={{ color: accentColor }}
                >
                  View on Explorer →
                </a>
              </div>
            )}

            {/* Action buttons */}
            <div className="flex gap-4">
              {!isLoading && !isSuccess && (
                <button
                  onClick={onClose}
                  className="
                    flex-1 px-8 py-4 text-lg font-bold rounded-xl tracking-wide
                    text-text-secondary bg-surface border border-border
                    shadow-[0_6px_0_0_#222222,0_6px_0_1px_#111111,0_8px_4px_0_rgba(0,0,0,0.3)]
                    hover:text-text-primary hover:-translate-y-0.5
                    hover:shadow-[0_8px_0_0_#333333,0_8px_0_1px_#222222,0_10px_8px_0_rgba(0,0,0,0.3),0_0_15px_rgba(255,255,255,0.1)]
                    active:translate-y-1 active:shadow-[0_2px_0_0_#222222,0_2px_0_1px_#111111]
                    transition-all duration-200
                  "
                >
                  Cancel
                </button>
              )}

              {!isSuccess && (
                <button
                  onClick={onConfirm}
                  disabled={isLoading || isUtilizationBlocked}
                  className={`
                    flex-1 px-8 py-4 text-lg font-bold rounded-xl tracking-wide
                    transition-all duration-200
                    ${isLoading ? 'opacity-50 cursor-not-allowed' : ''}
                    ${isLong
                      ? `text-bg-primary bg-gradient-to-b from-[#1BE6B3] via-[#1BE6B3] to-[#15b890]
                         border-t border-l border-[#4aedc7]
                         shadow-[0_6px_0_0_#0f8a6b,0_6px_0_1px_#0a5c47,0_8px_4px_0_rgba(0,0,0,0.3),inset_0_1px_0_0_rgba(255,255,255,0.3)]
                         hover:shadow-[0_8px_0_0_#0f8a6b,0_8px_0_1px_#0a5c47,0_10px_8px_0_rgba(0,0,0,0.3),inset_0_1px_0_0_rgba(255,255,255,0.3),0_0_30px_rgba(27,230,179,0.5)]
                         active:shadow-[0_2px_0_0_#0f8a6b,0_2px_0_1px_#0a5c47,inset_0_1px_0_0_rgba(255,255,255,0.3)]`
                      : `text-white bg-gradient-to-b from-[#ED6265] via-[#ED6265] to-[#c94d50]
                         border-t border-l border-[#f28a8c]
                         shadow-[0_6px_0_0_#a33b3d,0_6px_0_1px_#7a2c2e,0_8px_4px_0_rgba(0,0,0,0.3),inset_0_1px_0_0_rgba(255,255,255,0.3)]
                         hover:shadow-[0_8px_0_0_#a33b3d,0_8px_0_1px_#7a2c2e,0_10px_8px_0_rgba(0,0,0,0.3),inset_0_1px_0_0_rgba(255,255,255,0.3),0_0_30px_rgba(237,98,101,0.5)]
                         active:shadow-[0_2px_0_0_#a33b3d,0_2px_0_1px_#7a2c2e,inset_0_1px_0_0_rgba(255,255,255,0.3)]`
                    }
                    hover:-translate-y-0.5
                    active:translate-y-1
                  `}
                >
                  {isLoading ? 'Processing...' : isUtilizationBlocked ? 'Utilization Too High' : isError ? 'Retry' : 'Confirm'}
                </button>
              )}

              {isSuccess && (
                <button
                  onClick={onClose}
                  className="
                    flex-1 px-8 py-4 text-lg font-bold rounded-xl tracking-wide
                    text-bg-primary bg-gradient-to-b from-[#1BE6B3] via-[#1BE6B3] to-[#15b890]
                    border-t border-l border-[#4aedc7]
                    shadow-[0_6px_0_0_#0f8a6b,0_6px_0_1px_#0a5c47,0_8px_4px_0_rgba(0,0,0,0.3),inset_0_1px_0_0_rgba(255,255,255,0.3)]
                    hover:-translate-y-0.5
                    hover:shadow-[0_8px_0_0_#0f8a6b,0_8px_0_1px_#0a5c47,0_10px_8px_0_rgba(0,0,0,0.3),inset_0_1px_0_0_rgba(255,255,255,0.3),0_0_30px_rgba(27,230,179,0.5)]
                    active:translate-y-1 active:shadow-[0_2px_0_0_#0f8a6b,0_2px_0_1px_#0a5c47,inset_0_1px_0_0_rgba(255,255,255,0.3)]
                    transition-all duration-200
                  "
                >
                  Done
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}

// Helper component for detail cards
function DetailCard({
  label,
  value,
  valueColor = 'text-white',
  subtitle,
}: {
  label: string
  value: string
  valueColor?: string
  subtitle?: string
}) {
  return (
    <div className="bg-surface rounded-xl p-3 border border-border">
      <p className="text-text-muted text-xs uppercase tracking-wider mb-1">{label}</p>
      <p className={`${valueColor} font-bold font-mono`}>{value}</p>
      {subtitle && <p className="text-text-muted text-xs mt-0.5">{subtitle}</p>}
    </div>
  )
}
