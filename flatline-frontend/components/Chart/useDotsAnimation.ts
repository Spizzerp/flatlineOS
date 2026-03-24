'use client'

import { useCallback, useRef, useEffect, useState } from 'react'
import { useStore } from '@/lib/store'
import { createDitherPattern } from './chartUtils'
import type { SocialFeedEvent } from '@/types'

const MAX_DOTS = 50
const FADE_IN_MS = 500
const COLLISION_RADIUS = 20
const SPIKE_GROW_FRAMES = 40
const SPIKE_FADE_FRAMES = 40
const TRAIL_LENGTH = 8           // number of ghost positions to remember
const STEM_FADE_DISTANCE = 0.15  // stem fully gone when dot is this fraction of canvas height from center

const COLORS = {
  neutral: '#FFFFFF',
  profit: '#1BE6B3',
  loss: '#ED6265',
}

interface TrailPoint {
  x: number
  y: number
}

interface LiveDot {
  id: string
  wallet: string
  nonce: number
  side: 'long' | 'short'
  leverage: number
  sizeUsd: string
  entryPriceUsd: number
  signature: string
  xPct: number
  pnlPercent: number
  radius: number
  pulsePhase: number
  opacity: number
  spawnTime: number
  pnlState: 'neutral' | 'profit' | 'loss'
  trailHistory: TrailPoint[]
}

interface Particle {
  x: number
  y: number
  vx: number
  vy: number
  radius: number
  opacity: number
  color: string
  lifetime: number
  maxLifetime: number
}

interface LiquidationSpike {
  xPct: number
  spawnTime: number
  phase: 'growing' | 'fading'
  progress: number
}

function dotKey(wallet: string, nonce: number | undefined): string {
  return `${wallet}:${nonce ?? 'x'}`
}

function sizeToRadius(sizeUsd: string): number {
  const usd = Number(sizeUsd) / 1_000_000
  if (usd >= 10) return 7
  if (usd >= 5) return 6
  return 5
}

/** Map PnL% to vertical position (0=top, 1=bottom). Center (0.5) = 0% PnL. */
function pnlToYPct(pnlPct: number): number {
  let yPct: number
  if (pnlPct <= 0) {
    // Loss: linear mapping, center→bottom
    yPct = 0.5 + (Math.abs(pnlPct) / 100) * 0.5
  } else {
    // Profit: exponential deceleration, center→top
    yPct = 0.05 + 0.45 * Math.exp(-pnlPct / 100)
  }
  return Math.max(0.05, Math.min(1.0, yPct))
}

export function useDotsAnimation(
  canvasRef: React.RefObject<HTMLCanvasElement | null>,
  containerRef: React.RefObject<HTMLDivElement | null>
) {
  const animFrameRef = useRef<number | null>(null)
  const dotsRef = useRef<LiveDot[]>([])
  const particlesRef = useRef<Particle[]>([])
  const spikesRef = useRef<LiquidationSpike[]>([])
  const processedCountRef = useRef(0)
  const ditherPatternRef = useRef<CanvasPattern | null>(null)
  const hoveredDotIdRef = useRef<string | null>(null)

  const [selectedDotId, setSelectedDotId] = useState<string | null>(null)
  const [tooltipPosition, setTooltipPosition] = useState<{ x: number; y: number } | null>(null)

  const socialFeedEvents = useStore((state) => state.socialFeedEvents)
  const currentPrice = useStore((state) => state.currentPrice)
  const walletAddress = useStore((state) => state.walletAddress)

  // Stable refs for values used in animation loop
  const eventsRef = useRef<SocialFeedEvent[]>(socialFeedEvents)
  const currentPriceRef = useRef(currentPrice)
  const walletAddressRef = useRef(walletAddress)
  useEffect(() => { eventsRef.current = socialFeedEvents }, [socialFeedEvents])
  useEffect(() => { currentPriceRef.current = currentPrice }, [currentPrice])
  useEffect(() => { walletAddressRef.current = walletAddress }, [walletAddress])

  // Find random X position with collision avoidance (X-axis only)
  const findXPosition = useCallback((dots: LiveDot[], canvasW: number): number => {
    for (let attempt = 0; attempt < 10; attempt++) {
      const xPct = 0.1 + Math.random() * 0.8
      const x = xPct * canvasW
      const collision = dots.some((d) => {
        const dx = d.xPct * canvasW - x
        return Math.abs(dx) < COLLISION_RADIUS
      })
      if (!collision) return xPct
    }
    return 0.1 + Math.random() * 0.8
  }, [])

  // Spawn particles at a specific canvas position
  const spawnParticles = useCallback((x: number, y: number, isProfit: boolean) => {
    const color = isProfit ? COLORS.profit : COLORS.loss
    const count = 8 + Math.floor(Math.random() * 5)

    for (let i = 0; i < count; i++) {
      const lifetime = 60 + Math.floor(Math.random() * 31)
      particlesRef.current.push({
        x, y,
        vx: (Math.random() - 0.5) * 4,
        vy: (Math.random() - 0.5) * 3,
        radius: 0.5 + Math.random() * 1.5,
        opacity: 0.8,
        color,
        lifetime,
        maxLifetime: lifetime,
      })
    }
  }, [])

  // Process new events into dots/particles/spikes
  const processEvents = useCallback((canvasW: number, _canvasH: number) => {
    const events = eventsRef.current
    const newCount = events.length
    const processed = processedCountRef.current

    if (newCount <= processed) return

    const newEvents = events.slice(processed)
    processedCountRef.current = newCount

    const ownWallet = walletAddressRef.current
    for (const event of newEvents) {
      // Skip events from the user's own wallet
      if (ownWallet && event.wallet === ownWallet) continue

      if (event.type === 'position_opened') {
        const id = dotKey(event.wallet, event.nonce)
        if (dotsRef.current.some((d) => d.id === id)) continue

        const xPct = findXPosition(dotsRef.current, canvasW)
        const entryPriceUsd = event.entryPrice
          ? Number(event.entryPrice) / 1e8
          : currentPriceRef.current

        const dot: LiveDot = {
          id,
          wallet: event.wallet,
          nonce: event.nonce ?? 0,
          side: event.side,
          leverage: event.leverage,
          sizeUsd: event.sizeUsd,
          entryPriceUsd,
          signature: event.signature,
          xPct,
          pnlPercent: 0,
          radius: sizeToRadius(event.sizeUsd),
          pulsePhase: Math.random() * Math.PI * 2,
          opacity: 0,
          spawnTime: Date.now(),
          pnlState: 'neutral',
          trailHistory: [],
        }

        dotsRef.current.push(dot)

        while (dotsRef.current.length > MAX_DOTS) {
          dotsRef.current.shift()
        }
      } else if (event.type === 'position_closed') {
        const id = dotKey(event.wallet, event.nonce)
        const idx = dotsRef.current.findIndex((d) => d.id === id)
        if (idx !== -1) {
          const dot = dotsRef.current[idx]
          const isProfit = event.pnlPercent != null ? event.pnlPercent >= 0 : false
          const yPct = pnlToYPct(dot.pnlPercent)
          spawnParticles(dot.xPct * canvasW, yPct * _canvasH, isProfit)
          dotsRef.current.splice(idx, 1)

          if (selectedDotId === id) {
            setSelectedDotId(null)
            setTooltipPosition(null)
          }
        }
      } else if (event.type === 'liquidation') {
        const id = dotKey(event.wallet, event.nonce)
        const idx = dotsRef.current.findIndex((d) => d.id === id)
        if (idx !== -1) {
          const dot = dotsRef.current[idx]
          // Spawn liquidation spike instead of particles
          spikesRef.current.push({
            xPct: dot.xPct,
            spawnTime: Date.now(),
            phase: 'growing',
            progress: 0,
          })
          dotsRef.current.splice(idx, 1)

          if (selectedDotId === id) {
            setSelectedDotId(null)
            setTooltipPosition(null)
          }
        }
      }
    }
  }, [findXPosition, spawnParticles, selectedDotId])

  // Main animation loop
  const animate = useCallback(() => {
    const canvas = canvasRef.current
    const container = containerRef.current
    if (!canvas || !container) {
      animFrameRef.current = requestAnimationFrame(animate)
      return
    }

    const ctx = canvas.getContext('2d')
    if (!ctx) {
      animFrameRef.current = requestAnimationFrame(animate)
      return
    }

    const dpr = window.devicePixelRatio || 1
    const width = container.clientWidth
    const height = container.clientHeight

    canvas.width = width * dpr
    canvas.height = height * dpr
    ctx.scale(dpr, dpr)

    if (!ditherPatternRef.current) {
      ditherPatternRef.current = createDitherPattern(ctx)
    }

    ctx.clearRect(0, 0, width, height)

    // Process new events
    processEvents(width, height)

    const now = Date.now()
    const price = currentPriceRef.current
    const centerY = 0.5 * height

    // Update and draw dots
    for (const dot of dotsRef.current) {
      // Fade in
      const age = now - dot.spawnTime
      dot.opacity = Math.min(1, age / FADE_IN_MS)

      // Advance pulse
      dot.pulsePhase += 0.05

      // Compute PnL per frame
      if (price > 0 && dot.entryPriceUsd > 0) {
        const direction = dot.side === 'long' ? 1 : -1
        dot.pnlPercent = ((price - dot.entryPriceUsd) / dot.entryPriceUsd) * direction * dot.leverage * 100
      }

      // Update PnL state
      if (age > FADE_IN_MS) {
        dot.pnlState = dot.pnlPercent > 0.01 ? 'profit' : dot.pnlPercent < -0.01 ? 'loss' : 'neutral'
      }

      // Compute Y position from PnL
      const yPct = pnlToYPct(dot.pnlPercent)

      // Check for liquidation (hit bottom)
      if (yPct >= 1.0 && age > FADE_IN_MS) {
        spikesRef.current.push({
          xPct: dot.xPct,
          spawnTime: Date.now(),
          phase: 'growing',
          progress: 0,
        })
        const idx = dotsRef.current.indexOf(dot)
        if (idx !== -1) dotsRef.current.splice(idx, 1)
        if (selectedDotId === dot.id) {
          setSelectedDotId(null)
          setTooltipPosition(null)
        }
        continue
      }

      const x = dot.xPct * width
      const y = yPct * height
      const isHovered = hoveredDotIdRef.current === dot.id
      const pulseScale = 1 + Math.sin(dot.pulsePhase) * 0.15
      const r = dot.radius * pulseScale * (isHovered ? 1.4 : 1)

      // Update trail history (push current position, keep last N)
      dot.trailHistory.push({ x, y })
      if (dot.trailHistory.length > TRAIL_LENGTH) {
        dot.trailHistory.shift()
      }

      // Pick color
      let color: string
      if (age < FADE_IN_MS) {
        color = COLORS.neutral
      } else {
        color = dot.pnlState === 'profit' ? COLORS.profit
          : dot.pnlState === 'loss' ? COLORS.loss
          : COLORS.neutral
      }

      // Draw organic teardrop stem — fades as orb moves away from EKG line
      const stemLen = Math.abs(y - centerY)
      const stemFadeThreshold = height * STEM_FADE_DISTANCE
      const stemOpacity = Math.max(0, 1 - stemLen / stemFadeThreshold)

      if (stemLen > 4 && stemOpacity > 0) {
        ctx.save()
        ctx.globalAlpha = dot.opacity * 0.35 * stemOpacity

        // Direction: -1 if dot is above center (profit), +1 if below (loss)
        const dir = y < centerY ? -1 : 1
        const stemTop = centerY + dir * 2  // slight offset from center line
        const stemEnd = y - dir * (r + 3)  // gap before the droplet

        // Tapered triangle with curved sides — wide at base, narrows toward dot
        const baseHalf = Math.min(6, stemLen * 0.12)
        const tipNarrow = 0.5

        const gradient = ctx.createLinearGradient(x, stemTop, x, stemEnd)
        gradient.addColorStop(0, `${color}88`)
        gradient.addColorStop(0.6, `${color}55`)
        gradient.addColorStop(1, `${color}00`)

        ctx.beginPath()
        ctx.moveTo(x - baseHalf, stemTop)
        ctx.bezierCurveTo(
          x - baseHalf * 1.2, stemTop + (stemEnd - stemTop) * 0.3,
          x - tipNarrow * 2, stemTop + (stemEnd - stemTop) * 0.7,
          x - tipNarrow, stemEnd
        )
        ctx.lineTo(x + tipNarrow, stemEnd)
        ctx.bezierCurveTo(
          x + tipNarrow * 2, stemTop + (stemEnd - stemTop) * 0.7,
          x + baseHalf * 1.2, stemTop + (stemEnd - stemTop) * 0.3,
          x + baseHalf, stemTop
        )
        ctx.closePath()

        ctx.fillStyle = gradient
        ctx.fill()
        ctx.restore()
      }

      // Draw motion trail (ghost orbs trailing behind the dot)
      if (dot.trailHistory.length > 1) {
        for (let t = 0; t < dot.trailHistory.length - 1; t++) {
          const tp = dot.trailHistory[t]
          // Oldest = index 0, newest = length-2 (current pos is length-1)
          const trailProgress = (t + 1) / dot.trailHistory.length  // 0→1
          const trailOpacity = trailProgress * 0.25 * dot.opacity
          const trailRadius = r * (0.3 + trailProgress * 0.4)

          ctx.save()
          ctx.globalAlpha = trailOpacity
          ctx.fillStyle = color
          ctx.beginPath()
          ctx.arc(tp.x, tp.y, trailRadius, 0, Math.PI * 2)
          ctx.fill()
          ctx.restore()
        }
      }

      // Glow + dot
      ctx.save()
      ctx.shadowColor = color
      ctx.shadowBlur = isHovered ? 12 : 8
      ctx.globalAlpha = dot.opacity

      const grad = ctx.createRadialGradient(x, y, 0, x, y, r)
      grad.addColorStop(0, color)
      grad.addColorStop(0.6, color)
      grad.addColorStop(1, `${color}00`)

      ctx.beginPath()
      ctx.arc(x, y, r, 0, Math.PI * 2)
      ctx.fillStyle = grad
      ctx.fill()

      // Dither mask for retro look
      if (ditherPatternRef.current) {
        ctx.globalCompositeOperation = 'destination-out'
        ctx.globalAlpha = dot.opacity * 0.3
        ctx.fillStyle = ditherPatternRef.current
        ctx.fill()
      }

      ctx.restore()
    }

    // Draw liquidation spikes
    const aliveSpikes: LiquidationSpike[] = []
    for (const spike of spikesRef.current) {
      const step = 1 / (spike.phase === 'growing' ? SPIKE_GROW_FRAMES : SPIKE_FADE_FRAMES)
      spike.progress += step

      if (spike.progress >= 1) {
        if (spike.phase === 'growing') {
          spike.phase = 'fading'
          spike.progress = 0
          aliveSpikes.push(spike)
          // Draw at full height this frame
          drawSpike(ctx, spike.xPct * width, height, 1.0, 1.0)
          continue
        } else {
          // Fading complete, remove
          continue
        }
      }

      aliveSpikes.push(spike)

      if (spike.phase === 'growing') {
        // Ease-out growth
        const easedProgress = 1 - Math.pow(1 - spike.progress, 3)
        drawSpike(ctx, spike.xPct * width, height, easedProgress, 1.0)
      } else {
        const opacity = 1 - spike.progress
        drawSpike(ctx, spike.xPct * width, height, 1.0, opacity)
      }
    }
    spikesRef.current = aliveSpikes

    // Update and draw particles
    const aliveParticles: Particle[] = []
    for (const p of particlesRef.current) {
      p.x += p.vx
      p.y += p.vy
      p.vy += 0.015
      p.vx *= 0.98
      p.lifetime--
      p.opacity = (p.lifetime / p.maxLifetime) * 0.8

      if (p.lifetime <= 0) continue
      aliveParticles.push(p)

      ctx.save()
      ctx.globalAlpha = p.opacity
      ctx.fillStyle = p.color
      ctx.beginPath()
      ctx.arc(p.x, p.y, p.radius, 0, Math.PI * 2)
      ctx.fill()
      ctx.restore()
    }
    particlesRef.current = aliveParticles

    animFrameRef.current = requestAnimationFrame(animate)
  }, [canvasRef, containerRef, processEvents, selectedDotId])

  // Start/stop animation loop
  useEffect(() => {
    animFrameRef.current = requestAnimationFrame(animate)
    return () => {
      if (animFrameRef.current) cancelAnimationFrame(animFrameRef.current)
    }
  }, [animate])

  // Click + hover detection
  useEffect(() => {
    const canvas = canvasRef.current
    const container = containerRef.current
    if (!canvas || !container) return

    const hitTest = (clientX: number, clientY: number): LiveDot | null => {
      const rect = canvas.getBoundingClientRect()
      const mx = clientX - rect.left
      const my = clientY - rect.top
      const w = container.clientWidth
      const h = container.clientHeight

      for (let i = dotsRef.current.length - 1; i >= 0; i--) {
        const dot = dotsRef.current[i]
        const yPct = pnlToYPct(dot.pnlPercent)
        const dx = dot.xPct * w - mx
        const dy = yPct * h - my
        if (Math.sqrt(dx * dx + dy * dy) < dot.radius * 3) {
          return dot
        }
      }
      return null
    }

    const getTooltipPos = (dot: LiveDot, w: number, h: number) => {
      const yPct = pnlToYPct(dot.pnlPercent)
      return { x: dot.xPct * w, y: yPct * h }
    }

    const handleClick = (e: MouseEvent) => {
      const dot = hitTest(e.clientX, e.clientY)
      if (dot) {
        setSelectedDotId(dot.id)
        setTooltipPosition(getTooltipPos(dot, container.clientWidth, container.clientHeight))
      } else {
        setSelectedDotId(null)
        setTooltipPosition(null)
      }
    }

    const handleTouchStart = (e: TouchEvent) => {
      const touch = e.touches[0]
      if (!touch) return
      const dot = hitTest(touch.clientX, touch.clientY)
      if (dot) {
        setSelectedDotId(dot.id)
        setTooltipPosition(getTooltipPos(dot, container.clientWidth, container.clientHeight))
      }
    }

    const handleMouseMove = (e: MouseEvent) => {
      const dot = hitTest(e.clientX, e.clientY)
      hoveredDotIdRef.current = dot?.id ?? null
      canvas.style.cursor = dot ? 'pointer' : 'default'
    }

    canvas.addEventListener('mousedown', handleClick)
    canvas.addEventListener('touchstart', handleTouchStart, { passive: true })
    canvas.addEventListener('mousemove', handleMouseMove)

    return () => {
      canvas.removeEventListener('mousedown', handleClick)
      canvas.removeEventListener('touchstart', handleTouchStart)
      canvas.removeEventListener('mousemove', handleMouseMove)
    }
  }, [canvasRef, containerRef])

  // Reset processed count when events are replaced
  useEffect(() => {
    if (socialFeedEvents.length === 0) {
      processedCountRef.current = 0
      dotsRef.current = []
    }
  }, [socialFeedEvents.length])

  // Find the selected dot object
  const selectedDot = selectedDotId
    ? dotsRef.current.find((d) => d.id === selectedDotId) ?? null
    : null

  return {
    selectedDot,
    tooltipPosition,
    clearSelection: () => {
      setSelectedDotId(null)
      setTooltipPosition(null)
    },
  }
}

/** Draw a tapered red spike from the bottom edge upward */
function drawSpike(
  ctx: CanvasRenderingContext2D,
  x: number,
  canvasH: number,
  growProgress: number,
  opacity: number,
) {
  const maxHeight = canvasH * 0.6
  const spikeHeight = maxHeight * growProgress
  const halfWidth = 6
  const tipY = canvasH - spikeHeight

  ctx.save()
  ctx.globalAlpha = opacity

  // Red glow
  ctx.shadowColor = COLORS.loss
  ctx.shadowBlur = 16

  // Gradient from solid red at base to transparent at tip
  const gradient = ctx.createLinearGradient(x, canvasH, x, tipY)
  gradient.addColorStop(0, COLORS.loss)
  gradient.addColorStop(0.7, `${COLORS.loss}AA`)
  gradient.addColorStop(1, `${COLORS.loss}00`)

  // Tapered column shape with bezier curves
  ctx.beginPath()
  ctx.moveTo(x - halfWidth, canvasH)
  ctx.quadraticCurveTo(x - halfWidth * 0.3, tipY + 20, x, tipY)
  ctx.quadraticCurveTo(x + halfWidth * 0.3, tipY + 20, x + halfWidth, canvasH)
  ctx.closePath()

  ctx.fillStyle = gradient
  ctx.fill()

  ctx.restore()
}
