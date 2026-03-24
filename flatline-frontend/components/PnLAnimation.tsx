'use client'

import { useRef, useEffect, useCallback, useState } from 'react'
import { useStore } from '@/lib/store'
import parseAPNG from 'apng-js'
import type { APNG } from 'apng-js'

interface APNGPlayerProps {
  src: string
  active: boolean
  loopFrame: number // 0-indexed frame to loop back to after last frame
  vAlign: 'top' | 'bottom'
}

interface PNGSequencePlayerProps {
  frames: string[]       // Array of image URLs
  active: boolean
  loopFrame: number      // 0-indexed frame to loop back to
  vAlign: 'top' | 'bottom'
  fps: number            // Playback frame rate
}

function PNGSequencePlayer({ frames, active, loopFrame, vAlign, fps }: PNGSequencePlayerProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const compCanvasRef = useRef<HTMLCanvasElement | null>(null)
  const imagesRef = useRef<HTMLImageElement[]>([])
  const frameIdxRef = useRef(0)
  const rafRef = useRef(0)
  const lastTimeRef = useRef(0)
  const wasActiveRef = useRef(false)
  const [loaded, setLoaded] = useState(false)

  // Preload all PNG frames
  useEffect(() => {
    let cancelled = false
    async function load() {
      // Load images individually, skipping any that fail
      const results = await Promise.allSettled(
        frames.map(
          (src) =>
            new Promise<HTMLImageElement>((resolve, reject) => {
              const img = new Image()
              img.onload = () => resolve(img)
              img.onerror = () => reject(new Error(`Failed to load: ${src}`))
              img.src = src
            })
        )
      )
      if (cancelled) return
      const images = results
        .filter((r): r is PromiseFulfilledResult<HTMLImageElement> => r.status === 'fulfilled')
        .map((r) => r.value)
      const failed = results.filter((r) => r.status === 'rejected').length
      if (failed > 0) {
        console.warn(`[PNGSequencePlayer] ${failed}/${frames.length} frames failed to load`)
      }
      if (images.length === 0) {
        console.error('[PNGSequencePlayer] No frames loaded, animation disabled')
        return
      }
      imagesRef.current = images
      // Offscreen compositing canvas at native frame resolution
      const c = document.createElement('canvas')
      c.width = images[0].naturalWidth
      c.height = images[0].naturalHeight
      compCanvasRef.current = c
      console.log(`[PNGSequencePlayer] Loaded ${images.length} frames (${c.width}x${c.height})`)
      setLoaded(true)
    }
    load().catch((err) => console.error('[PNGSequencePlayer] Preload error:', err))
    return () => { cancelled = true }
  }, [frames])

  // Copy compositing canvas → display canvas with object-cover scaling
  const drawToDisplay = useCallback(() => {
    const canvas = canvasRef.current
    const comp = compCanvasRef.current
    if (!canvas || !comp) return

    const parent = canvas.parentElement
    if (!parent) return

    const dpr = window.devicePixelRatio || 1
    const w = parent.clientWidth
    const h = parent.clientHeight

    if (canvas.width !== w * dpr || canvas.height !== h * dpr) {
      canvas.width = w * dpr
      canvas.height = h * dpr
    }

    const ctx = canvas.getContext('2d')
    if (!ctx) return

    ctx.save()
    ctx.scale(dpr, dpr)
    ctx.clearRect(0, 0, w, h)

    const scale = Math.max(w / comp.width, h / comp.height)
    const drawW = comp.width * scale
    const drawH = comp.height * scale
    const dx = (w - drawW) / 2
    const dy = vAlign === 'top' ? 0 : h - drawH

    ctx.drawImage(comp, dx, dy, drawW, drawH)
    ctx.restore()
  }, [vAlign])

  // Animation loop
  useEffect(() => {
    if (!loaded) return

    if (!active) {
      if (rafRef.current) {
        cancelAnimationFrame(rafRef.current)
        rafRef.current = 0
      }
      wasActiveRef.current = false
      return
    }

    const images = imagesRef.current
    const comp = compCanvasRef.current!
    const compCtx = comp.getContext('2d')!
    const frameDelay = 1000 / fps

    // Reset on activation
    if (!wasActiveRef.current) {
      frameIdxRef.current = 0
      lastTimeRef.current = 0
      compCtx.clearRect(0, 0, comp.width, comp.height)
      wasActiveRef.current = true
      console.log(`[PNGSequencePlayer] Animation started (${images.length} frames, ${fps}fps)`)
    }

    function tick(timestamp: number) {
      const idx = frameIdxRef.current
      const img = images[idx]
      if (!img) {
        // Reset to loopFrame instead of killing the animation
        frameIdxRef.current = Math.min(loopFrame, images.length - 1)
        rafRef.current = requestAnimationFrame(tick)
        return
      }

      if (lastTimeRef.current === 0) {
        lastTimeRef.current = timestamp
        compCtx.clearRect(0, 0, comp.width, comp.height)
        compCtx.drawImage(img, 0, 0)
        drawToDisplay()
      }

      if (timestamp - lastTimeRef.current >= frameDelay) {
        lastTimeRef.current = timestamp
        frameIdxRef.current++

        if (frameIdxRef.current >= images.length) {
          frameIdxRef.current = Math.min(loopFrame, images.length - 1)
        }

        const next = images[frameIdxRef.current]
        if (next) {
          compCtx.clearRect(0, 0, comp.width, comp.height)
          compCtx.drawImage(next, 0, 0)
          drawToDisplay()
        }
      }

      rafRef.current = requestAnimationFrame(tick)
    }

    rafRef.current = requestAnimationFrame(tick)
    return () => {
      if (rafRef.current) {
        cancelAnimationFrame(rafRef.current)
        rafRef.current = 0
      }
    }
  }, [active, loaded, loopFrame, fps, drawToDisplay])

  return (
    <canvas
      ref={canvasRef}
      className="absolute inset-0 w-full h-full"
      style={{
        opacity: active ? 0.7 : 0,
        transition: 'opacity 500ms ease',
      }}
    />
  )
}

function APNGPlayer({ src, active, loopFrame, vAlign }: APNGPlayerProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const compCanvasRef = useRef<HTMLCanvasElement | null>(null)
  const apngRef = useRef<APNG | null>(null)
  const frameIdxRef = useRef(0)
  const rafRef = useRef(0)
  const lastTimeRef = useRef(0)
  const wasActiveRef = useRef(false)
  const [loaded, setLoaded] = useState(false)

  // Parse APNG and pre-create all frame images
  useEffect(() => {
    let cancelled = false
    async function load() {
      const res = await fetch(src)
      const buf = await res.arrayBuffer()
      const result = parseAPNG(buf)
      if (cancelled || result instanceof Error) return
      await result.createImages()
      if (cancelled) return
      apngRef.current = result
      // Offscreen compositing canvas at native APNG resolution
      const c = document.createElement('canvas')
      c.width = result.width
      c.height = result.height
      compCanvasRef.current = c
      setLoaded(true)
    }
    load()
    return () => { cancelled = true }
  }, [src])

  // Copy compositing canvas → display canvas with object-cover scaling
  const drawToDisplay = useCallback(() => {
    const canvas = canvasRef.current
    const comp = compCanvasRef.current
    if (!canvas || !comp) return

    const parent = canvas.parentElement
    if (!parent) return

    const dpr = window.devicePixelRatio || 1
    const w = parent.clientWidth
    const h = parent.clientHeight

    if (canvas.width !== w * dpr || canvas.height !== h * dpr) {
      canvas.width = w * dpr
      canvas.height = h * dpr
    }

    const ctx = canvas.getContext('2d')
    if (!ctx) return

    ctx.save()
    ctx.scale(dpr, dpr)
    ctx.clearRect(0, 0, w, h)

    // object-cover: scale to fill, crop overflow
    const scale = Math.max(w / comp.width, h / comp.height)
    const drawW = comp.width * scale
    const drawH = comp.height * scale
    const dx = (w - drawW) / 2
    const dy = vAlign === 'top' ? 0 : h - drawH

    ctx.drawImage(comp, dx, dy, drawW, drawH)
    ctx.restore()
  }, [vAlign])

  // Animation loop
  useEffect(() => {
    if (!loaded) return

    if (!active) {
      // Stop animation but keep last frame visible for fade-out
      if (rafRef.current) {
        cancelAnimationFrame(rafRef.current)
        rafRef.current = 0
      }
      wasActiveRef.current = false
      return
    }

    const apng = apngRef.current!
    const comp = compCanvasRef.current!
    const compCtx = comp.getContext('2d')!

    // Reset on activation: play intro from frame 0
    if (!wasActiveRef.current) {
      frameIdxRef.current = 0
      lastTimeRef.current = 0
      compCtx.clearRect(0, 0, comp.width, comp.height)
      wasActiveRef.current = true
    }

    function tick(timestamp: number) {
      const idx = frameIdxRef.current
      const frame = apng.frames[idx]
      if (!frame || !frame.imageElement) return

      // First frame: render immediately
      if (lastTimeRef.current === 0) {
        lastTimeRef.current = timestamp
        compCtx.clearRect(0, 0, comp.width, comp.height)
        compCtx.drawImage(frame.imageElement, frame.left, frame.top)
        drawToDisplay()
      }

      // Advance when delay elapsed
      if (timestamp - lastTimeRef.current >= frame.delay) {
        lastTimeRef.current = timestamp
        frameIdxRef.current++

        // Loop back to loopFrame after last frame
        if (frameIdxRef.current >= apng.frames.length) {
          frameIdxRef.current = loopFrame
        }

        const next = apng.frames[frameIdxRef.current]
        if (next?.imageElement) {
          compCtx.clearRect(0, 0, comp.width, comp.height)
          compCtx.drawImage(next.imageElement, next.left, next.top)
          drawToDisplay()
        }
      }

      rafRef.current = requestAnimationFrame(tick)
    }

    rafRef.current = requestAnimationFrame(tick)
    return () => {
      if (rafRef.current) {
        cancelAnimationFrame(rafRef.current)
        rafRef.current = 0
      }
    }
  }, [active, loaded, loopFrame, drawToDisplay])

  return (
    <canvas
      ref={canvasRef}
      className="absolute inset-0 w-full h-full"
      style={{
        opacity: active ? 0.7 : 0,
        transition: 'opacity 500ms ease',
      }}
    />
  )
}

const moneyFrames = Array.from({ length: 82 }, (_, i) =>
  `/money-animation/money_png_seq${String(i).padStart(2, '0')}.png`
)

export function PnLAnimation() {
  const currentPnLPercent = useStore((s) => s.currentPnLPercent)
  const position = useStore((s) => s.position)

  const showMoney = !!(position && currentPnLPercent >= 50)
  const showFire = !!(position && currentPnLPercent <= -50)

  useEffect(() => {
    if (position && (showMoney || showFire)) {
      console.log(`[PnLAnimation] PnL=${currentPnLPercent.toFixed(1)}% showMoney=${showMoney} showFire=${showFire}`)
    }
  }, [showMoney, showFire])

  return (
    <div className="absolute inset-0 z-[5] pointer-events-none overflow-hidden">
      <PNGSequencePlayer
        frames={moneyFrames}
        active={showMoney}
        loopFrame={63}
        vAlign="top"
        fps={24}
      />
      <APNGPlayer
        src="/fire-animation.png"
        active={showFire}
        loopFrame={9} // 0-indexed: loop from frame 10 onward
        vAlign="bottom"
      />
    </div>
  )
}
