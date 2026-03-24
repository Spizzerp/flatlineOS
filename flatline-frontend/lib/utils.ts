import { NETWORK, DEFAULT_SPREAD_BPS } from '@/lib/constants'
import type { PositionSide } from '@/types'

/**
 * Calculate PnL for a position given a current price.
 * Reverse-calculates the oracle entry price from the spread-adjusted on-chain entry,
 * then computes leveraged PnL.
 */
export function calculatePositionPnL(
  position: { entryPrice: number; side: PositionSide; leverage: number; size: number },
  currentPrice: number,
  spreadBps: number,
): { pnl: number; pnlPercent: number } {
  const spreadFactor = spreadBps / 10000
  const oracleEntry = position.side === 'long'
    ? position.entryPrice / (1 + spreadFactor)
    : position.entryPrice / (1 - spreadFactor)

  const priceChange = position.side === 'long'
    ? (currentPrice - oracleEntry) / oracleEntry
    : (oracleEntry - currentPrice) / oracleEntry

  const pnlPercent = priceChange * position.leverage * 100
  const pnl = (pnlPercent / 100) * position.size

  return { pnl, pnlPercent }
}

export function getExplorerUrl(signature: string): string {
  const base = `https://explorer.solana.com/tx/${signature}`
  return NETWORK === 'mainnet-beta' ? base : `${base}?cluster=${NETWORK}`
}

export function formatPrice(price: number): string {
  return price.toLocaleString('en-US', {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: 3,
    maximumFractionDigits: 3,
  })
}

export function formatPnL(pnl: number): string {
  const sign = pnl >= 0 ? '+' : ''
  return `${sign}$${pnl.toFixed(2)}`
}

export function formatPnLPercent(percent: number): string {
  const sign = percent >= 0 ? '+' : ''
  return `${sign}${percent.toFixed(2)}%`
}

export function shortenAddress(address: string, chars = 4): string {
  return `${address.slice(0, chars)}...${address.slice(-chars)}`
}

export function cn(...classes: (string | boolean | undefined | null)[]): string {
  return classes.filter(Boolean).join(' ')
}
