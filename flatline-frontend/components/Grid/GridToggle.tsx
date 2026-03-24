'use client'

import { useEffect } from 'react'
import { useStore } from '@/lib/store'

export function GridToggle() {
  const gridMode = useStore((s) => s.gridMode)
  const setGridMode = useStore((s) => s.setGridMode)
  const position = useStore((s) => s.position)
  const degenMode = useStore((s) => s.degenMode)

  // Auto-show grid when position opens, auto-hide when position closes
  useEffect(() => {
    if (position && position.isOnChain) {
      setGridMode(true)
    } else {
      setGridMode(false)
    }
  }, [position, setGridMode])

  // Don't show in degen mode or when no position
  if (degenMode || !position) return null

  return (
    <button
      onClick={() => setGridMode(!gridMode)}
      className={`fixed bottom-4 right-20 z-50 px-3 py-1.5 text-xs font-mono border transition-colors ${
        gridMode
          ? 'border-[#1BE6B3] text-[#1BE6B3] bg-black/80'
          : 'border-[#4A4A4A] text-[#4A4A4A] bg-black/80 hover:border-[#888] hover:text-[#888]'
      }`}
      title={gridMode ? 'Hide grid' : 'Show grid'}
    >
      GRID
    </button>
  )
}
