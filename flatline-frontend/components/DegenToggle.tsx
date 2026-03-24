'use client'

import { useStore } from '@/lib/store'

export function DegenToggle() {
  const degenMode = useStore((s) => s.degenMode)
  const toggleDegenMode = useStore((s) => s.toggleDegenMode)
  const position = useStore((s) => s.position)
  const degenPositions = useStore((s) => s.degenPositions)

  // Block toggle when any position is open (guard is also in store, but disable button too)
  const hasAnyPosition = position !== null || degenPositions.some((p) => p !== null)

  return (
    <button
      onClick={toggleDegenMode}
      disabled={hasAnyPosition}
      className={`fixed bottom-4 right-4 z-50 flex items-center gap-2 rounded-full transition-all duration-300 ${
        hasAnyPosition ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer'
      } ${
        degenMode
          ? 'bg-red-500/20 border border-red-500 px-3 py-1.5'
          : 'bg-surface/80 border border-border px-1.5 py-1.5 hover:border-text-muted'
      }`}
    >
      {degenMode && (
        <span className="text-[10px] font-mono font-bold tracking-wider text-red-500 animate-pulse">
          DEGEN
        </span>
      )}
      <div
        className={`relative w-8 h-4 rounded-full transition-colors duration-200 ${
          degenMode ? 'bg-red-500' : 'bg-text-muted'
        }`}
      >
        <span
          className={`absolute top-0.5 left-0.5 w-3 h-3 rounded-full bg-white transition-transform duration-200 ${
            degenMode ? 'translate-x-4' : 'translate-x-0'
          }`}
        />
      </div>
    </button>
  )
}
