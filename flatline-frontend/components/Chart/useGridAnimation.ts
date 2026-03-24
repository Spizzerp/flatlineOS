'use client'

import { useCallback, useRef, useEffect } from 'react'
import { useStore } from '@/lib/store'
import type { GridBetState } from '@/types'

const COLORS = {
  gridLine: '#282828',
  cellEmpty: 'rgba(40, 40, 40, 0.3)',
  cellBorder: '#4A4A4A',
  cellBetBorder: '#1BE6B3',
  cellBetFill: 'rgba(27, 230, 179, 0.15)',
  judgmentFill: 'rgba(255, 200, 50, 0.06)',
  judgmentBorder: 'rgba(255, 200, 50, 0.35)',
  cellWon: 'rgba(27, 230, 179, 0.5)',
  cellWonBright: 'rgba(27, 230, 179, 0.8)',
  cellLost: 'rgba(237, 98, 101, 0.3)',
  cellLostBright: 'rgba(237, 98, 101, 0.6)',
  cellCancelled: 'rgba(120, 120, 120, 0.3)',
  finalizationLine: 'rgba(255, 200, 50, 0.6)',
  priceIndicator: 'rgba(27, 230, 179, 0.4)',
  text: '#ffffff',
  textDim: '#888888',
  multiplierText: '#1BE6B3',
  costText: '#ED6265',
  pendingFill: 'rgba(255, 200, 50, 0.3)',
  pendingBorder: '#FFC832',
}

const GRID_NUM_ROWS = 7
const GRID_COLUMN_INTERVAL_SECS = 3

/** Shared grid layout calculation — single source of truth for positioning */
export function getGridLayout(width: number, height: number) {
  const cellSize = Math.floor(height / GRID_NUM_ROWS)
  const gridHeight = cellSize * GRID_NUM_ROWS
  const marginTop = Math.floor((height - gridHeight) / 2)
  const finalizationLineX = Math.floor(width * 0.5)
  const judgmentEntryX = finalizationLineX + cellSize
  return { cellSize, gridHeight, marginTop, finalizationLineX, judgmentEntryX, numRows: GRID_NUM_ROWS }
}

interface CellHitBox {
  x: number
  y: number
  width: number
  height: number
  finalizationTs: number
  rowIndex: number
}

interface LocalColumn {
  finalizationTs: number
  columnIndex: number
}

/** Calculate row payout multiplier (mirrors on-chain logic) */
function getRowMultiplierBps(rowIndex: number): number {
  const center = Math.floor(GRID_NUM_ROWS / 2)
  const distance = Math.abs(rowIndex - center)
  return Math.min(150 + distance * 120, 1000)
}

/** Calculate column multiplier: linear 100-200 bps based on column position */
function getColumnMultiplierBps(columnIndex: number, numColumns: number): number {
  if (numColumns <= 1) return 100
  return Math.round(100 + (columnIndex / (numColumns - 1)) * 100)
}

/** Calculate combined multiplier: row * col / 100, capped at 2000 bps */
function getCombinedMultiplierBps(rowIndex: number, columnIndex: number, numColumns: number): number {
  const rowMult = getRowMultiplierBps(rowIndex)
  const colMult = getColumnMultiplierBps(columnIndex, numColumns)
  return Math.min(Math.round((rowMult * colMult) / 100), 2000)
}

export function useGridAnimation(
  canvasRef: React.RefObject<HTMLCanvasElement | null>,
  containerRef: React.RefObject<HTMLDivElement | null>,
  onSquareClick?: (finalizationTs: number, rowIndex: number, numColumns: number) => void,
  pendingBet?: { finalizationTs: number; row: number } | null
) {
  const animationFrameRef = useRef<number | null>(null)
  const cellHitBoxesRef = useRef<CellHitBox[]>([])
  const localColumnsRef = useRef<LocalColumn[]>([])
  const lastColumnGenTimeRef = useRef<number>(0)
  const numColumnsRef = useRef<number>(10)
  const lerpedPriceRef = useRef<number>(0)
  const lastFrameTimeRef = useRef<number>(0)
  const smoothAnchorRef = useRef<number>(0)
  const lastPublishedAnchorRef = useRef<number>(0)

  const gridMode = useStore((s) => s.gridMode)
  const gridBets = useStore((s) => s.gridBets)
  const currentPrice = useStore((s) => s.currentPrice)
  const position = useStore((s) => s.position)

  // Click handler
  useEffect(() => {
    const container = containerRef.current
    if (!container || !gridMode || !onSquareClick) return

    const handleClick = (e: MouseEvent) => {
      const rect = container.getBoundingClientRect()
      const x = e.clientX - rect.left
      const y = e.clientY - rect.top

      for (const cell of cellHitBoxesRef.current) {
        if (
          x >= cell.x && x <= cell.x + cell.width &&
          y >= cell.y && y <= cell.y + cell.height
        ) {
          onSquareClick(cell.finalizationTs, cell.rowIndex, numColumnsRef.current)
          return
        }
      }
    }

    container.addEventListener('click', handleClick)
    return () => container.removeEventListener('click', handleClick)
  }, [containerRef, gridMode, onSquareClick])

  // Render loop
  const draw = useCallback(() => {
    const canvas = canvasRef.current
    const container = containerRef.current
    if (!canvas || !container || !gridMode) return

    const ctx = canvas.getContext('2d')
    if (!ctx) return

    const dpr = window.devicePixelRatio || 1
    const width = container.clientWidth
    const height = container.clientHeight

    if (canvas.width !== width * dpr || canvas.height !== height * dpr) {
      canvas.width = width * dpr
      canvas.height = height * dpr
      canvas.style.width = `${width}px`
      canvas.style.height = `${height}px`
    }

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    ctx.clearRect(0, 0, width, height)

    if (currentPrice === 0) {
      animationFrameRef.current = requestAnimationFrame(draw)
      return
    }

    // Frame-independent adaptive lerp matching Liveline's smoothing algorithm
    const now_ms = performance.now()
    const dt = lastFrameTimeRef.current === 0 ? 16.67 : now_ms - lastFrameTimeRef.current
    lastFrameTimeRef.current = now_ms

    if (lerpedPriceRef.current === 0) {
      lerpedPriceRef.current = currentPrice
    } else {
      // Match Liveline's adaptive speed: boost when close, slow when far
      const BASE_SPEED = 0.12  // matches lerpSpeed prop passed to Liveline
      const ADAPTIVE_BOOST = 0.2  // matches Liveline's LINE_ADAPTIVE_BOOST
      const lerpAnchor = smoothAnchorRef.current || currentPrice
      const lerpBandSize = lerpAnchor * 5 / 10000
      const priceRange = lerpBandSize * GRID_NUM_ROWS
      const valGap = Math.abs(currentPrice - lerpedPriceRef.current)
      const gapRatio = Math.min(valGap / priceRange, 1)
      const adaptiveSpeed = BASE_SPEED + (1 - gapRatio) * ADAPTIVE_BOOST

      // Frame-independent lerp: factor = 1 - (1 - speed)^(dt/16.67)
      const factor = 1 - Math.pow(1 - adaptiveSpeed, dt / 16.67)
      lerpedPriceRef.current += (currentPrice - lerpedPriceRef.current) * factor
    }
    const smoothPrice = lerpedPriceRef.current

    const nowSecs = Date.now() / 1000

    // Layout
    const { cellSize, gridHeight, marginTop, finalizationLineX } = getGridLayout(width, height)

    // Grid area: finalizationLineX to width
    const availableWidth = width - finalizationLineX
    const numColumns = Math.max(1, Math.floor(availableWidth / cellSize))
    numColumnsRef.current = numColumns

    // Generate columns locally
    const columns = localColumnsRef.current
    if (columns.length === 0 || nowSecs - lastColumnGenTimeRef.current >= GRID_COLUMN_INTERVAL_SECS) {
      lastColumnGenTimeRef.current = nowSecs

      if (columns.length === 0) {
        const baseTs = Math.ceil(nowSecs / GRID_COLUMN_INTERVAL_SECS) * GRID_COLUMN_INTERVAL_SECS
        localColumnsRef.current = []
        for (let i = 0; i < numColumns + 5; i++) {
          localColumnsRef.current.push({
            finalizationTs: baseTs + i * GRID_COLUMN_INTERVAL_SECS,
            columnIndex: i,
          })
        }
      } else {
        const lastCol = columns[columns.length - 1]
        const newTs = lastCol.finalizationTs + GRID_COLUMN_INTERVAL_SECS
        columns.push({
          finalizationTs: newTs,
          columnIndex: lastCol.columnIndex + 1,
        })
      }

      localColumnsRef.current = localColumnsRef.current.filter(
        (col) => col.finalizationTs > nowSecs - 30
      )
    }

    // Build bet lookup: key = `${finalizationTs}_${targetRow}`
    const betLookup = new Map<string, GridBetState>()
    for (const bet of gridBets) {
      betLookup.set(`${bet.finalizationTs}_${bet.targetRow}`, bet)
    }

    const hitBoxes: CellHitBox[] = []

    // Sliding anchor: stays at entry price when in-band, slides to keep price visible
    const entryPrice = (position && position.entryPrice > 0) ? position.entryPrice : 0
    const baseAnchor = entryPrice > 0 ? entryPrice : smoothPrice
    const baseBandSize = baseAnchor * 5 / 10000
    const halfRange = (GRID_NUM_ROWS / 2) * baseBandSize

    if (smoothAnchorRef.current === 0) {
      smoothAnchorRef.current = baseAnchor
    }

    if (entryPrice > 0) {
      const currentAnchor = smoothAnchorRef.current
      const topBound = currentAnchor + halfRange
      const bottomBound = currentAnchor - halfRange

      if (smoothPrice > topBound || smoothPrice < bottomBound) {
        // Price drifted outside visible range — slide anchor to bring price to row 1 or 5
        const edgeOffset = 1.5 * baseBandSize
        const targetAnchor = smoothPrice > topBound
          ? smoothPrice - halfRange + edgeOffset
          : smoothPrice + halfRange - edgeOffset

        const slideFactor = 1 - Math.pow(1 - 0.08, dt / 16.67)
        smoothAnchorRef.current += (targetAnchor - smoothAnchorRef.current) * slideFactor
      } else {
        // Price is in-band — gently return anchor toward entry price
        const returnFactor = 1 - Math.pow(1 - 0.03, dt / 16.67)
        smoothAnchorRef.current += (entryPrice - smoothAnchorRef.current) * returnFactor
      }
    } else {
      // No position — anchor tracks current price
      smoothAnchorRef.current = smoothPrice
    }

    const anchorPrice = smoothAnchorRef.current
    const bandSize = anchorPrice * 5 / 10000 // 5 bps per row

    // Publish anchor to store (throttled)
    if (Math.abs(smoothAnchorRef.current - lastPublishedAnchorRef.current) > 0.001) {
      useStore.getState().setGridAnchorPrice(smoothAnchorRef.current)
      lastPublishedAnchorRef.current = smoothAnchorRef.current
    }

    // Draw judgment zone entry line (right edge of judgment column)
    const judgmentEntryX = finalizationLineX + cellSize
    ctx.strokeStyle = COLORS.judgmentBorder
    ctx.lineWidth = 1
    ctx.setLineDash([4, 4])
    ctx.beginPath()
    ctx.moveTo(judgmentEntryX, marginTop)
    ctx.lineTo(judgmentEntryX, marginTop + gridHeight)
    ctx.stroke()
    ctx.setLineDash([])

    // Draw finalization line (settle)
    ctx.strokeStyle = COLORS.finalizationLine
    ctx.lineWidth = 2
    ctx.setLineDash([6, 4])
    ctx.beginPath()
    ctx.moveTo(finalizationLineX, marginTop)
    ctx.lineTo(finalizationLineX, marginTop + gridHeight)
    ctx.stroke()
    ctx.setLineDash([])

    // Label
    ctx.fillStyle = COLORS.finalizationLine
    ctx.font = '9px monospace'
    ctx.textAlign = 'center'
    ctx.fillText('SETTLE', finalizationLineX, marginTop - 4)

    // Draw columns
    for (const col of localColumnsRef.current) {
      const timeDelta = col.finalizationTs - nowSecs
      const colX = finalizationLineX + timeDelta * (cellSize / GRID_COLUMN_INTERVAL_SECS)

      if (colX + cellSize < 0 || colX > width) continue

      const isPast = timeDelta < 0
      const cellRightEdge = colX + cellSize

      // Check if any bet in this column is resolved (won/expired/cancelled)
      let hasResolvedBet = false
      if (isPast) {
        for (let r = 0; r < GRID_NUM_ROWS; r++) {
          const bk = `${col.finalizationTs}_${r}`
          const b = betLookup.get(bk)
          if (b && (b.status === 'won' || b.status === 'expired' || b.status === 'cancelled')) {
            hasResolvedBet = true
            break
          }
        }
      }

      // Resolved bets persist and stream through the chart; empty past cells fade out
      const fadeAlpha = isPast && !hasResolvedBet
        ? Math.max(0, Math.min(1, (cellRightEdge - finalizationLineX + cellSize) / (cellSize * 2)))
        : 1

      if (fadeAlpha <= 0) continue

      const relativeColIndex = Math.max(0, Math.round(timeDelta / GRID_COLUMN_INTERVAL_SECS))
      const isJudgmentCol = !isPast && timeDelta < GRID_COLUMN_INTERVAL_SECS

      for (let rowIdx = 0; rowIdx < GRID_NUM_ROWS; rowIdx++) {
        const cellX = colX + 1
        const cellY = marginTop + rowIdx * cellSize + 1
        const cw = cellSize - 2
        const ch = cellSize - 2

        if (cellX + cw < 0 || cellX > width) continue

        const betKey = `${col.finalizationTs}_${rowIdx}`
        const bet = betLookup.get(betKey)
        const isPending = pendingBet && pendingBet.finalizationTs === col.finalizationTs && pendingBet.row === rowIdx

        let fillColor = COLORS.cellEmpty
        let borderColor = COLORS.cellBorder
        let borderWidth = 1
        let textContent: { top: string; bottom: string; topColor: string; bottomColor: string } | null = null

        const rowMultBps = getRowMultiplierBps(rowIdx)
        const colMultBps = getColumnMultiplierBps(relativeColIndex, numColumns)
        const combinedMultBps = getCombinedMultiplierBps(rowIdx, relativeColIndex, numColumns)
        const combinedMult = combinedMultBps / 100

        if (isPending) {
          // In-flight bet: rapid pulse yellow
          const pulse = Math.sin(Date.now() / 150) * 0.15 + 0.35
          fillColor = `rgba(255, 200, 50, ${pulse})`
          borderColor = COLORS.pendingBorder
          borderWidth = 2
          textContent = {
            top: 'PLACING...',
            bottom: `$1 | ${combinedMult.toFixed(1)}x`,
            topColor: COLORS.pendingBorder,
            bottomColor: COLORS.multiplierText,
          }
        } else if (bet) {
          if (bet.status === 'won') {
            fillColor = isPast ? COLORS.cellWonBright : COLORS.cellWon
            borderColor = '#1BE6B3'
            borderWidth = 2
            const payoutUsd = (parseInt(bet.maxPayout) / 1_000_000).toFixed(1)
            textContent = {
              top: `+$${payoutUsd}`,
              bottom: 'WON',
              topColor: '#1BE6B3',
              bottomColor: '#1BE6B3',
            }
          } else if (bet.status === 'expired') {
            fillColor = isPast ? COLORS.cellLostBright : COLORS.cellLost
            borderColor = '#ED6265'
            borderWidth = 2
            const wagerUsd = (parseInt(bet.wager) / 1_000_000).toFixed(0)
            textContent = {
              top: `-$${wagerUsd}`,
              bottom: 'LOST',
              topColor: '#ED6265',
              bottomColor: '#ED6265',
            }
          } else if (bet.status === 'cancelled') {
            fillColor = COLORS.cellCancelled
            borderColor = '#666'
            borderWidth = 1
            textContent = {
              top: 'CANCELLED',
              bottom: '',
              topColor: '#888',
              bottomColor: '#888',
            }
          } else {
            // Active bet with pulsing border
            const pulse = Math.sin(Date.now() / 300) * 0.1 + 0.2
            fillColor = `rgba(27, 230, 179, ${pulse})`
            borderColor = COLORS.cellBetBorder
            borderWidth = 2
            const countdown = Math.max(0, Math.round(col.finalizationTs - nowSecs))
            const wagerUsd = (parseInt(bet.wager) / 1_000_000).toFixed(0)
            textContent = {
              top: `$${wagerUsd} | ${countdown}s`,
              bottom: `${combinedMult.toFixed(1)}x`,
              topColor: COLORS.cellBetBorder,
              bottomColor: COLORS.multiplierText,
            }
          }
        } else if (isPast && hasResolvedBet) {
          // Empty cell in a resolved-bet column: don't render (only the bet cell persists)
          continue
        } else if (!isPast || cellRightEdge > finalizationLineX - cellSize) {
          // Empty cell - draw while still visible (future cells are clickable, past cells fade out)
          const isJudgmentOrPast = isJudgmentCol || isPast
          if (isJudgmentOrPast) {
            fillColor = COLORS.judgmentFill
            borderColor = COLORS.judgmentBorder
          }
          textContent = {
            top: '$1',
            bottom: `${combinedMult.toFixed(1)}x`,
            topColor: COLORS.textDim,
            bottomColor: COLORS.multiplierText,
          }
        }

        // Apply fade for past cells
        ctx.globalAlpha = fadeAlpha

        // Draw cell
        if (bet || isPending) {
          // Bet/pending cells: filled box with border
          ctx.fillStyle = fillColor
          ctx.fillRect(cellX, cellY, cw, ch)
          ctx.strokeStyle = borderColor
          ctx.lineWidth = borderWidth
          ctx.strokeRect(cellX, cellY, cw, ch)
        } else {
          // Empty cells: no per-cell markers (intersection markers drawn in separate pass)
        }

        // Cell text
        if (textContent && cw > 20) {
          const fontSize = Math.max(8, Math.min(11, cw / 8))
          ctx.font = `bold ${fontSize}px monospace`
          ctx.textAlign = 'center'
          ctx.fillStyle = textContent.topColor
          ctx.fillText(textContent.top, cellX + cw / 2, cellY + ch / 2 - 2, cw - 4)
          if (textContent.bottom) {
            ctx.font = `${Math.max(7, fontSize - 1)}px monospace`
            ctx.fillStyle = textContent.bottomColor
            ctx.fillText(textContent.bottom, cellX + cw / 2, cellY + ch / 2 + fontSize, cw - 4)
          }
        }

        ctx.globalAlpha = 1

        // Only add hit boxes for future (clickable) cells without existing bets
        if (!isPast && !bet && !isPending) {
          hitBoxes.push({
            x: cellX,
            y: cellY,
            width: cw,
            height: ch,
            finalizationTs: col.finalizationTs,
            rowIndex: rowIdx,
          })
        }
      }

      // Column finalization timestamp label
      if (!isPast && colX > finalizationLineX - cellSize / 2) {
        const countdown = Math.max(0, Math.round(col.finalizationTs - nowSecs))
        ctx.fillStyle = isJudgmentCol ? COLORS.finalizationLine : COLORS.textDim
        ctx.font = '8px monospace'
        ctx.textAlign = 'center'
        ctx.fillText(`${countdown}s`, colX + cellSize / 2, marginTop - 4)
      }
    }

    // Draw intersection "+" markers at grid points (between cells, not per-cell)
    const arm = Math.max(3, Math.floor(cellSize / 15))
    ctx.fillStyle = COLORS.cellBorder
    ctx.globalAlpha = 1
    for (const col of localColumnsRef.current) {
      const timeDelta = col.finalizationTs - nowSecs
      const colX = finalizationLineX + timeDelta * (cellSize / GRID_COLUMN_INTERVAL_SECS)
      // Only draw intersections for future columns (not past the finalization line)
      if (colX > width || colX + cellSize < 0 || timeDelta < 0) continue
      // Draw "+" at each intersection point (right edge of this column × row boundaries)
      const ix = colX // left edge of column = right edge of previous column
      for (let rowIdx = 0; rowIdx <= GRID_NUM_ROWS; rowIdx++) {
        const iy = marginTop + rowIdx * cellSize
        if (iy < marginTop || iy > marginTop + GRID_NUM_ROWS * cellSize) continue
        ctx.fillRect(ix - arm, iy, arm * 2 + 1, 1)
        ctx.fillRect(ix, iy - arm, 1, arm * 2 + 1)
      }
    }

    cellHitBoxesRef.current = hitBoxes

    animationFrameRef.current = requestAnimationFrame(draw)
  }, [canvasRef, containerRef, gridMode, gridBets, currentPrice, pendingBet, position])

  useEffect(() => {
    if (gridMode) {
      localColumnsRef.current = []
      lastColumnGenTimeRef.current = 0
      lastFrameTimeRef.current = 0
      smoothAnchorRef.current = 0
      lastPublishedAnchorRef.current = 0
      animationFrameRef.current = requestAnimationFrame(draw)
    }
    return () => {
      if (animationFrameRef.current) {
        cancelAnimationFrame(animationFrameRef.current)
      }
    }
  }, [gridMode, draw])

  return { smoothAnchorRef }
}
