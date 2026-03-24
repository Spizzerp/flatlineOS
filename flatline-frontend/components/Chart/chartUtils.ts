// Create 4x4 Bayer dither pattern
export function createDitherPattern(ctx: CanvasRenderingContext2D): CanvasPattern | null {
  const patternCanvas = document.createElement('canvas')
  patternCanvas.width = 4
  patternCanvas.height = 4
  const pCtx = patternCanvas.getContext('2d')
  if (!pCtx) return null

  const imageData = pCtx.createImageData(4, 4)
  const data = imageData.data

  // Bayer dithering pattern values
  const pattern = [
    0, 8, 2, 10,
    12, 4, 14, 6,
    3, 11, 1, 9,
    15, 7, 13, 5,
  ]

  for (let i = 0; i < 16; i++) {
    const alpha = pattern[i] > 8 ? 255 : 0
    data[i * 4] = 255     // R
    data[i * 4 + 1] = 255 // G
    data[i * 4 + 2] = 255 // B
    data[i * 4 + 3] = alpha // A
  }

  pCtx.putImageData(imageData, 0, 0)
  return ctx.createPattern(patternCanvas, 'repeat')
}

// Calculate Y position based on PnL percentage
export function pnlToY(
  pnlPercent: number,
  baselineY: number,
  height: number,
  maxPnlPercent: number = 200
): number {
  // Clamp PnL to reasonable range
  const clampedPnl = Math.max(-maxPnlPercent, Math.min(maxPnlPercent, pnlPercent))

  // Scale factor: how many pixels per 1% PnL
  const pixelsPerPercent = height / (maxPnlPercent * 2)

  // Y = baseline - (pnlPercent * pixelsPerPercent)
  // Negative because canvas Y increases downward
  return baselineY - (clampedPnl * pixelsPerPercent)
}

// Smooth value using exponential moving average
export function smoothValue(current: number, target: number, smoothingFactor: number = 0.15): number {
  return current + (target - current) * smoothingFactor
}
