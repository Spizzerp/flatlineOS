'use client'

import { useRef, useCallback, useState, useMemo, useEffect } from 'react'
import { useConnection, useWallet } from '@solana/wallet-adapter-react'
import { Liveline } from 'liveline'
import { useDotsAnimation } from './useDotsAnimation'
import { useGridAnimation, getGridLayout } from './useGridAnimation'
import { PositionDotTooltip } from './PositionDotTooltip'
import { useStore } from '@/lib/store'
import { executeGridBetTransaction, createWalletForPyth } from '@/lib/pyth-pull'

const BACKEND_URL = (process.env.NEXT_PUBLIC_BACKEND_URL || 'http://localhost:3002').replace(/\/+$/, '')

const GRID_COLUMN_INTERVAL_SECS = 3

export function ChartCanvas() {
  const gridCanvasRef = useRef<HTMLCanvasElement>(null)
  const dotsCanvasRef = useRef<HTMLCanvasElement>(null)
  const containerRef = useRef<HTMLDivElement>(null)

  const gridMode = useStore((s) => s.gridMode)
  const assets = useStore((s) => s.assets)
  const selectedAsset = useStore((s) => s.selectedAsset)
  const gridSession = useStore((s) => s.gridSession)
  const walletAddress = useStore((s) => s.walletAddress)
  const setGridSession = useStore((s) => s.setGridSession)
  const addGridBet = useStore((s) => s.addGridBet)
  const priceHistory = useStore((s) => s.priceHistory)
  const position = useStore((s) => s.position)
  const currentPrice = useStore((s) => s.currentPrice)

  const { connection } = useConnection()
  const { publicKey, signTransaction, signAllTransactions } = useWallet()

  const [betInFlight, setBetInFlight] = useState<{ finalizationTs: number; row: number } | null>(null)

  // Compute Liveline width: in grid mode, extend to judgment zone edge (40% + one cell)
  const [livelineWidth, setLivelineWidth] = useState<string>('100%')
  useEffect(() => {
    if (!gridMode || !containerRef.current) {
      setLivelineWidth('100%')
      return
    }
    const update = () => {
      const el = containerRef.current
      if (!el) return
      const { judgmentEntryX } = getGridLayout(el.clientWidth, el.clientHeight)
      // Liveline places the live dot at: pad.left + (1 - WINDOW_BUFFER) * chartW
      // where WINDOW_BUFFER = 0.05, chartW = containerWidth - pad.left - pad.right.
      // With pad.left=4, pad.right=0: dot at 4 + 0.95 * (containerWidth - 4)
      // Set this equal to judgmentEntryX and solve:
      // containerWidth = (judgmentEntryX - 4) / 0.95 + 4
      const containerW = (judgmentEntryX - 4) / 0.95 + 4
      setLivelineWidth(`${Math.ceil(containerW)}px`)
    }
    update()
    const ro = new ResizeObserver(update)
    ro.observe(containerRef.current)
    return () => ro.disconnect()
  }, [gridMode])

  const { selectedDot, tooltipPosition, clearSelection } = useDotsAnimation(dotsCanvasRef, containerRef)

  const handleGridSquareClick = useCallback(async (finalizationTs: number, rowIndex: number, numColumns: number) => {
    if (betInFlight) return

    const assetConfig = assets.find((a) => a.symbol === selectedAsset)
    if (!assetConfig) return

    // Session-based path: no wallet popup, just a fetch to the backend
    const sessionValid = gridSession?.isActive && gridSession.expiresAt > Date.now() / 1000
    if (sessionValid && walletAddress) {
      setBetInFlight({ finalizationTs, row: rowIndex })
      try {
        const nowSecs = Date.now() / 1000
        const columnIndex = Math.max(0, Math.round((finalizationTs - nowSecs) / GRID_COLUMN_INTERVAL_SECS))
        const res = await fetch(`${BACKEND_URL}/grid/place-bet-session`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            userPublicKey: walletAddress,
            assetId: assetConfig.id,
            rowIndex,
            wagerUsd: '1000000',
            finalizationTs,
            columnIndex,
            numColumns,
          }),
        })
        if (!res.ok) {
          const err = await res.json().catch(() => ({ error: 'Unknown error' }))
          throw new Error(err.error || 'Session bet failed')
        }
        // Add optimistic bet so the cell transitions instantly from "PLACING..." to active
        addGridBet({
          finalizationTs,
          targetRow: rowIndex,
          assetId: assetConfig.id,
          centerPrice: 0,
          priceExpo: 0,
          wager: '1000000',
          status: 'active',
          placedAt: Math.floor(Date.now() / 1000),
          rowMultiplierBps: 0,
          columnMultiplierBps: 0,
          combinedMultiplierBps: 0,
          maxPayout: '0',
        })
        // Optimistically decrement session balance (~7000 lamports per $1 bet at ~$140 SOL)
        if (gridSession) {
          const currentBalance = BigInt(gridSession.balanceLamports)
          const estimatedCost = BigInt(10000) // rough estimate, will be corrected by next poll
          const newBalance = currentBalance > estimatedCost ? (currentBalance - estimatedCost).toString() : '0'
          setGridSession({
            ...gridSession,
            balanceLamports: newBalance,
            betsPlaced: gridSession.betsPlaced + 1,
          })
        }
      } catch (err) {
        console.error('[GridBet] Session bet failed:', err)
      } finally {
        setBetInFlight(null)
      }
      return
    }

    // Fallback: wallet-signing path (no session)
    if (!publicKey || !signTransaction) return

    setBetInFlight({ finalizationTs, row: rowIndex })

    try {
      const wallet = createWalletForPyth(publicKey, signTransaction as any, signAllTransactions as any)
      const nowSecs = Date.now() / 1000
      const columnIndex = Math.max(0, Math.round((finalizationTs - nowSecs) / GRID_COLUMN_INTERVAL_SECS))

      await executeGridBetTransaction(connection, wallet, {
        assetId: assetConfig.id,
        targetRow: rowIndex,
        wagerUsd: '1000000',
        finalizationTs,
        columnIndex,
        numColumns,
      })
    } catch (err) {
      console.error('[GridBet] Transaction failed:', err)
    } finally {
      setBetInFlight(null)
    }
  }, [publicKey, signTransaction, signAllTransactions, betInFlight, assets, selectedAsset, connection, gridSession, walletAddress, setGridSession])

  useGridAnimation(gridCanvasRef, containerRef, handleGridSquareClick, betInFlight)

  // Convert priceHistory to Liveline format
  const livelineData = useMemo(() =>
    priceHistory.map(p => ({ time: p.timestamp / 1000, value: p.price })),
    [priceHistory]
  )

  const referenceLine = useMemo(() =>
    position ? { value: position.entryPrice, label: 'Entry' } : undefined,
    [position]
  )

  // In grid mode, lock Liveline's Y range to match the grid's price bands (reactive via store)
  const gridAnchorPrice = useStore((s) => s.gridAnchorPrice)
  const gridYRange = useMemo(() => {
    if (!gridMode || !currentPrice) return undefined
    const anchor = gridAnchorPrice || currentPrice
    const bandSize = anchor * 5 / 10000 // 5 bps per row
    const halfRows = 3.5 // 7 rows / 2
    return {
      min: anchor - halfRows * bandSize,
      max: anchor + halfRows * bandSize,
    }
  }, [gridMode, currentPrice, gridAnchorPrice, position])

  return (
    <div ref={containerRef} className="relative flex-1 w-full min-h-0">
      {/* Liveline chart - in grid mode extends to judgment zone edge (40% + one cell) */}
      <div
        className="absolute top-0 left-0 h-full"
        style={{ width: livelineWidth }}
      >
        <Liveline
          data={livelineData}
          value={currentPrice}
          color="#1BE6B3"
          theme="dark"
          fill={true}
          grid={false}
          badge={false}
          scrub={false}
          momentum={!gridMode}
          valueMomentumColor={true}
          exaggerate={true}
          degen={!!position}
          pulse={true}
          referenceLine={referenceLine}
          dashLine={true}
          minValue={gridYRange?.min}
          maxValue={gridYRange?.max}
          lerpSpeed={0.12}
          padding={{ top: 4, right: gridMode ? 0 : 4, bottom: 4, left: 4 }}
        />
      </div>
      {gridMode && (
        <canvas
          ref={gridCanvasRef}
          className="absolute top-0 left-0 w-full h-full"
          style={{ imageRendering: 'pixelated' }}
        />
      )}
      <canvas
        ref={dotsCanvasRef}
        className="absolute top-0 left-0 w-full h-full"
        style={{ imageRendering: 'pixelated' }}
      />
      {selectedDot && tooltipPosition && containerRef.current && (
        <PositionDotTooltip
          dot={selectedDot}
          position={tooltipPosition}
          containerWidth={containerRef.current.clientWidth}
          containerHeight={containerRef.current.clientHeight}
          currentPrice={currentPrice}
          onClose={clearSelection}
        />
      )}
    </div>
  )
}
