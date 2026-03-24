'use client'

import { useEffect, useRef } from 'react'
import { Howl } from 'howler'
import { useStore } from '@/lib/store'
import { formatPnL } from '@/lib/utils'

const WIN_SOUNDS = [
  '/sfx/yeah-boy-114748.mp3',
  '/sfx/tung-tung-tung-tung-sahur.mp3',
]

const LOSE_SOUNDS = [
  '/sfx/fah-469417.mp3',
  '/sfx/goofy-ahh-car-horn-200870.mp3',
  '/sfx/guy-cooper-thick-of-it.mp3',
  '/sfx/sus-meme-sound-181271.mp3',
  '/sfx/thud-sound-effect-319090.mp3',
  '/sfx/what-meme-388653.mp3',
]

export function PnLResultModal() {
  const pnlResult = useStore((state) => state.pnlResult)
  const clearPnlResult = useStore((state) => state.clearPnlResult)
  const soundRef = useRef<Howl | null>(null)

  // Play sound effect when popup appears
  useEffect(() => {
    if (pnlResult) {
      const isWin = pnlResult.type !== 'liquidation' && pnlResult.pnl >= 0
      const sounds = isWin ? WIN_SOUNDS : LOSE_SOUNDS
      const randomSound = sounds[Math.floor(Math.random() * sounds.length)]

      soundRef.current = new Howl({
        src: [randomSound],
        volume: 0.7,
      })
      soundRef.current.play()

      return () => {
        if (soundRef.current) {
          soundRef.current.stop()
          soundRef.current.unload()
        }
      }
    }
  }, [pnlResult])

  if (!pnlResult) return null

  const isProfit = pnlResult.pnl >= 0
  const isLiquidation = pnlResult.type === 'liquidation'

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm"
      onClick={clearPnlResult}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className={`
          px-10 py-8 rounded-2xl
          flex flex-col items-center gap-4
          animate-popup
          ${isLiquidation
            ? 'bg-gradient-to-b from-[#ED6265] to-[#c94d50] shadow-[0_0_60px_rgba(237,98,101,0.5)]'
            : isProfit
              ? 'bg-gradient-to-b from-[#1BE6B3] to-[#15b890] shadow-[0_0_60px_rgba(27,230,179,0.5)]'
              : 'bg-gradient-to-b from-[#ED6265] to-[#c94d50] shadow-[0_0_60px_rgba(237,98,101,0.5)]'
          }
        `}
      >
        {/* Title */}
        <span className={`text-lg font-bold uppercase tracking-widest ${isProfit && !isLiquidation ? 'text-bg-primary/80' : 'text-white/80'}`}>
          {isLiquidation ? 'Liquidated' : isProfit ? 'Winner' : 'Loser'}
        </span>

        {/* PnL Amount */}
        <span className={`text-5xl font-bold ${isProfit && !isLiquidation ? 'text-bg-primary' : 'text-white'}`}>
          {isLiquidation ? `-$${pnlResult.size.toFixed(2)}` : formatPnL(pnlResult.pnl)}
        </span>

        {/* Position Details */}
        <span className={`text-sm ${isProfit && !isLiquidation ? 'text-bg-primary/70' : 'text-white/70'}`}>
          {pnlResult.side.toUpperCase()} {pnlResult.leverage}x @ ${pnlResult.entryPrice.toFixed(2)}
        </span>

        {/* Tap to dismiss hint */}
        <span className={`text-xs mt-2 ${isProfit && !isLiquidation ? 'text-bg-primary/50' : 'text-white/50'}`}>
          tap to dismiss
        </span>
      </div>
    </div>
  )
}
