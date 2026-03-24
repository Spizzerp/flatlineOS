export const ASSET_COLORS: Record<string, string> = {
  SOL: '#9945FF',
  ETH: '#627EEA',
  BTC: '#F7931A',
  XAU: '#FFD700',
  XAG: '#C0C0C0',
  USOIL: '#4A90D9',
  AAPL: '#A2AAAD',
  TSLA: '#CC0000',
  AMZN: '#FF9900',
  GOOG: '#4285F4',
  NVDA: '#76B900',
}

const FALLBACK_COLORS = ['#FF6B6B', '#4ECDC4', '#45B7D1']

export function getAssetColor(symbol: string, index?: number): string {
  return ASSET_COLORS[symbol] ?? FALLBACK_COLORS[(index ?? 0) % FALLBACK_COLORS.length]
}
