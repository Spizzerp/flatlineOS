'use client'

import { useRef, useState, useEffect } from 'react'
import { useStore } from '@/lib/store'
import { getGridLayout } from './useGridAnimation'

export function GridPriceAxis() {
  const containerRef = useRef<HTMLDivElement>(null)
  const currentPrice = useStore((s) => s.currentPrice)
  const gridAnchorPrice = useStore((s) => s.gridAnchorPrice)
  const [layout, setLayout] = useState<{ marginTop: number; cellSize: number; numRows: number } | null>(null)

  // Watch the sibling chart container for size changes
  useEffect(() => {
    const el = containerRef.current?.parentElement?.querySelector('[data-chart-container]') as HTMLElement | null
    if (!el) return
    const update = () => {
      const { marginTop, cellSize, numRows } = getGridLayout(el.clientWidth, el.clientHeight)
      setLayout({ marginTop, cellSize, numRows })
    }
    update()
    const ro = new ResizeObserver(update)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  if (!currentPrice || !layout) return <div ref={containerRef} className="w-14 shrink-0" />

  const anchorPrice = gridAnchorPrice || currentPrice
  const bandSize = anchorPrice * 5 / 10000
  const centerRow = Math.floor(layout.numRows / 2)

  return (
    <div ref={containerRef} className="w-14 shrink-0 relative">
      {Array.from({ length: layout.numRows }, (_, rowIdx) => {
        const rowOffset = rowIdx - centerRow
        const rowPrice = anchorPrice - rowOffset * bandSize
        const top = layout.marginTop + rowIdx * layout.cellSize + layout.cellSize / 2
        return (
          <span
            key={rowIdx}
            className="absolute right-1 text-[9px] font-mono text-text-secondary"
            style={{ top, transform: 'translateY(-50%)' }}
          >
            ${rowPrice.toFixed(2)}
          </span>
        )
      })}
    </div>
  )
}
