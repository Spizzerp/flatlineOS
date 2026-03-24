'use client'

import { useStore } from '@/lib/store'
import { LAMPORTS_PER_SOL } from '@solana/web3.js'

const BUDGET_PRESETS = [
  { label: '0.05', lamports: Math.floor(0.05 * LAMPORTS_PER_SOL) },
  { label: '0.1', lamports: Math.floor(0.1 * LAMPORTS_PER_SOL) },
  { label: '0.5', lamports: Math.floor(0.5 * LAMPORTS_PER_SOL) },
  { label: 'None', lamports: 0 },
]

export function GridBudgetSelector() {
  const gridBudgetLamports = useStore((s) => s.gridBudgetLamports)
  const setGridBudgetLamports = useStore((s) => s.setGridBudgetLamports)
  const gridMode = useStore((s) => s.gridMode)

  if (!gridMode) return null

  return (
    <div className="flex items-center gap-2">
      <span className="text-xs text-text-secondary whitespace-nowrap">Grid Budget:</span>
      <div className="flex gap-1">
        {BUDGET_PRESETS.map((preset) => (
          <button
            key={preset.label}
            onClick={() => setGridBudgetLamports(preset.lamports)}
            className={`px-2 py-0.5 text-xs rounded border transition-colors ${
              gridBudgetLamports === preset.lamports
                ? 'border-accent text-accent bg-accent/10'
                : 'border-border text-text-muted hover:text-text-secondary hover:border-text-muted'
            }`}
          >
            {preset.lamports > 0 ? `${preset.label} SOL` : preset.label}
          </button>
        ))}
      </div>
    </div>
  )
}
