'use client'

import { useCallback, useRef, useEffect } from 'react'
import { useStore } from '@/lib/store'
import { getAssetColor } from '@/lib/colors'
import { createDitherPattern } from '@/components/Chart/chartUtils'

const MAX_VISIBLE_POINTS = 100

const COLORS = {
  baseline: '#282828',
}

interface DataPoint {
  x: number
  value: number
}

export function useDegenChartAnimation(
  canvasRef: React.RefObject<HTMLCanvasElement | null>
) {
  const animationFrameRef = useRef<number | null>(null)
  const dataPointsRef = useRef<DataPoint[][]>([[], [], []])
  const basePricesRef = useRef<(number | null)[]>([null, null, null])
  const entryPricesRef = useRef<(number | null)[]>([null, null, null])
  const ditherPatternRef = useRef<CanvasPattern | null>(null)
  const frameCountRef = useRef<number>(0)
  const hoveredLineRef = useRef<number | null>(null)
  // Store last rendered screen Y for each line (for hover detection)
  const lastScreenYRef = useRef<number[]>([0, 0, 0])
  // Smooth Y-axis range transitions to prevent jumping
  const displayRangeRef = useRef<{ min: number; max: number } | null>(null)

  const degenSlots = useStore((s) => s.degenSlots)
  const degenPositions = useStore((s) => s.degenPositions)
  const assetPrices = useStore((s) => s.assetPrices)

  // Use refs for values that change frequently to avoid recreating the animate callback
  const assetPricesRef = useRef(assetPrices)
  useEffect(() => { assetPricesRef.current = assetPrices }, [assetPrices])
  const degenPositionsRef = useRef(degenPositions)
  useEffect(() => { degenPositionsRef.current = degenPositions }, [degenPositions])

  // Mouse handling for hover detection using last rendered screen Y positions
  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return

    const handleMouseMove = (e: MouseEvent) => {
      const rect = canvas.getBoundingClientRect()
      const mouseY = e.clientY - rect.top

      let closestIdx: number | null = null
      let closestDist = Infinity

      for (let i = 0; i < 3; i++) {
        if (dataPointsRef.current[i].length < 2) continue
        const dist = Math.abs(lastScreenYRef.current[i] - mouseY)
        if (dist < closestDist) {
          closestDist = dist
          closestIdx = i
        }
      }

      hoveredLineRef.current = closestDist < 40 ? closestIdx : null
    }

    const handleMouseLeave = () => {
      hoveredLineRef.current = null
    }

    canvas.addEventListener('mousemove', handleMouseMove)
    canvas.addEventListener('mouseleave', handleMouseLeave)
    return () => {
      canvas.removeEventListener('mousemove', handleMouseMove)
      canvas.removeEventListener('mouseleave', handleMouseLeave)
    }
  }, [canvasRef])

  const animate = useCallback(() => {
    const canvas = canvasRef.current
    if (!canvas) return

    const parent = canvas.parentElement
    if (!parent) return

    const ctx = canvas.getContext('2d')
    if (!ctx) return

    frameCountRef.current++

    const dpr = window.devicePixelRatio || 1
    const width = parent.clientWidth
    const height = parent.clientHeight

    canvas.width = width * dpr
    canvas.height = height * dpr
    ctx.scale(dpr, dpr)

    const baselineY = height / 2

    if (!ditherPatternRef.current) {
      ditherPatternRef.current = createDitherPattern(ctx)
    }

    ctx.clearRect(0, 0, width, height)

    // Add data points every 2 frames
    if (frameCountRef.current % 2 === 0) {
      const shiftAmount = width / MAX_VISIBLE_POINTS

      for (let i = 0; i < 3; i++) {
        const slot = degenSlots[i]
        const pos = degenPositionsRef.current[i]
        const price = assetPricesRef.current[slot.asset]

        let value: number

        if (pos && price != null && price > 0) {
          // Position mode: leverage-amplified movement
          if (entryPricesRef.current[i] === null) {
            entryPricesRef.current[i] = pos.entryPrice
          }
          const entry = entryPricesRef.current[i]!
          const priceChangePercent = ((price - entry) / entry) * 100
          value = pos.side === 'short'
            ? -priceChangePercent * pos.leverage
            : priceChangePercent * pos.leverage
        } else {
          entryPricesRef.current[i] = null
          if (price != null && price > 0) {
            if (basePricesRef.current[i] === null) {
              basePricesRef.current[i] = price
            }
            const base = basePricesRef.current[i]!
            value = ((price - base) / base) * 100
            basePricesRef.current[i] = base + (price - base) * 0.005
          } else {
            value = 0
          }
        }

        dataPointsRef.current[i] = dataPointsRef.current[i]
          .map((p) => ({ ...p, x: p.x - shiftAmount }))
          .filter((p) => p.x > -shiftAmount)

        dataPointsRef.current[i].push({ x: width, value })
      }
    }

    // Draw baseline
    ctx.strokeStyle = COLORS.baseline
    ctx.lineWidth = 1
    ctx.setLineDash([4, 4])
    ctx.beginPath()
    ctx.moveTo(0, baselineY)
    ctx.lineTo(width, baselineY)
    ctx.stroke()
    ctx.setLineDash([])

    // Determine global value range across all 3 lines
    let allMin = Infinity
    let allMax = -Infinity
    for (let i = 0; i < 3; i++) {
      for (const p of dataPointsRef.current[i]) {
        if (p.value < allMin) allMin = p.value
        if (p.value > allMax) allMax = p.value
      }
    }

    if (!isFinite(allMin) || !isFinite(allMax)) {
      animationFrameRef.current = requestAnimationFrame(animate)
      return
    }

    // Stabilize Y-axis scale to prevent jumping on leverage transitions
    const hasAnyPosition = degenPositionsRef.current.some((p) => p !== null)
    const dataRange = allMax - allMin

    let effectiveRange: number
    if (hasAnyPosition) {
      // Position mode: minimum range proportional to current max absolute value
      const currentMax = Math.max(Math.abs(allMax), Math.abs(allMin), 1)
      const minRange = Math.max(currentMax * 0.3, 5)
      effectiveRange = Math.max(dataRange, minRange)
    } else {
      // Idle mode: gentle scale with minimum floor
      effectiveRange = Math.max(dataRange, 2)
    }

    // Add 10% padding on each side to prevent lines hugging edges
    const midVal = (allMax + allMin) / 2
    const targetMin = midVal - effectiveRange / 2 - effectiveRange * 0.1
    const targetMax = midVal + effectiveRange / 2 + effectiveRange * 0.1

    // Smooth lerp toward target range to prevent frame-to-frame jumps
    if (!displayRangeRef.current) {
      displayRangeRef.current = { min: targetMin, max: targetMax }
    } else {
      const lerpFactor = 0.08 // Smooth over ~12 frames
      displayRangeRef.current.min += (targetMin - displayRangeRef.current.min) * lerpFactor
      displayRangeRef.current.max += (targetMax - displayRangeRef.current.max) * lerpFactor
    }

    const displayMin = displayRangeRef.current.min
    const displayMax = displayRangeRef.current.max
    const displayRange = displayMax - displayMin
    const usableHeight = height * 0.8
    const scale = displayRange > 0 ? usableHeight / displayRange : 1
    const displayMid = (displayMax + displayMin) / 2

    const valueToY = (value: number): number => {
      return baselineY - ((value - displayMid) * scale)
    }

    // Draw each line
    for (let i = 0; i < 3; i++) {
      const points = dataPointsRef.current[i]
      if (points.length < 2) {
        lastScreenYRef.current[i] = baselineY
        continue
      }

      const slot = degenSlots[i]
      const color = getAssetColor(slot.asset, i)
      const isHovered = hoveredLineRef.current === i
      const hasHover = hoveredLineRef.current !== null

      const opacity = hasHover ? (isHovered ? 1.0 : 0.3) : 0.7
      const lineWidth = isHovered ? 3.5 : 2.5

      ctx.globalAlpha = opacity
      ctx.strokeStyle = color
      ctx.lineWidth = lineWidth
      ctx.lineJoin = 'miter'
      ctx.lineCap = 'square'
      ctx.shadowColor = color
      ctx.shadowBlur = isHovered ? 8 : 4

      ctx.beginPath()
      ctx.moveTo(points[0].x, valueToY(points[0].value))

      for (let j = 1; j < points.length; j++) {
        ctx.lineTo(points[j].x, valueToY(points[j].value))
      }
      ctx.stroke()
      ctx.shadowBlur = 0

      const lastY = valueToY(points[points.length - 1].value)
      lastScreenYRef.current[i] = lastY

    }

    ctx.globalAlpha = 1.0

    animationFrameRef.current = requestAnimationFrame(animate)
  }, [canvasRef, degenSlots])

  useEffect(() => {
    animate()

    return () => {
      if (animationFrameRef.current) {
        cancelAnimationFrame(animationFrameRef.current)
      }
    }
  }, [animate])

  useEffect(() => {
    const handleResize = () => {
      dataPointsRef.current = [[], [], []]
      displayRangeRef.current = null
    }
    window.addEventListener('resize', handleResize)
    return () => window.removeEventListener('resize', handleResize)
  }, [])

  // Reset data on slot asset changes
  useEffect(() => {
    dataPointsRef.current = [[], [], []]
    basePricesRef.current = [null, null, null]
    entryPricesRef.current = [null, null, null]
    displayRangeRef.current = null
  }, [degenSlots[0].asset, degenSlots[1].asset, degenSlots[2].asset])
}
