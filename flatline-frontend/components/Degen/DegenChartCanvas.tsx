'use client'

import { useRef } from 'react'
import { useDegenChartAnimation } from './useDegenChartAnimation'

export function DegenChartCanvas() {
  const canvasRef = useRef<HTMLCanvasElement>(null)

  useDegenChartAnimation(canvasRef)

  return (
    <div className="relative flex-1 w-full min-h-0">
      <canvas
        ref={canvasRef}
        className="absolute top-0 left-0 w-full h-full"
        style={{ imageRendering: 'pixelated' }}
      />
    </div>
  )
}
