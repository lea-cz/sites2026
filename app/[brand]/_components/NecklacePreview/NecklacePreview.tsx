'use client'

import { useEffect, useRef } from 'react'
import { NecklaceSim, LOGICAL, type Metal, type CanvasHint } from './necklacePhysics'
import styles from './NecklacePreview.module.css'

export type NecklacePreviewProps = {
  /** The engraving, e.g. the value of the name input. Updates live as the user types. */
  name: string
  /** Matches the metal swatch the user picked. */
  metal?: Metal
  /** CSS font-family string for the engraving, e.g. greatVibes.style.fontFamily from next/font. */
  fontFamily?: string
  /** 'none' = just the gravity physics with a subtle idle sway (default). */
  hint?: CanvasHint
  /** Called once, the first time the shopper grabs the necklace (for analytics). */
  onFirstInteract?: () => void
  className?: string
}

export function NecklacePreview({
  name,
  metal = 'gold',
  fontFamily = '"Great Vibes", cursive',
  hint = 'none',
  onFirstInteract,
  className,
}: NecklacePreviewProps) {
  const wrapRef = useRef<HTMLDivElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const simRef = useRef<NecklaceSim | null>(null)
  const nameRef = useRef(name)
  const cbRef = useRef(onFirstInteract)
  nameRef.current = name
  cbRef.current = onFirstInteract

  useEffect(() => {
    const wrap = wrapRef.current
    const canvas = canvasRef.current
    const ctx = canvas?.getContext('2d')
    if (!wrap || !canvas || !ctx) return

    const cs = getComputedStyle(wrap)
    const sim = new NecklaceSim(ctx, {
      name: nameRef.current,
      metal,
      hint,
      fontFamily,
      pulseText: 'Drag to move',
      ink: cs.getPropertyValue('--colors-text').trim() || '#111111',
      inkInverse: cs.getPropertyValue('--colors-text-inverse').trim() || '#ffffff',
      bodyFont: cs.getPropertyValue('--font-family-main-regular').trim() || 'sans-serif',
      reduceMotion: window.matchMedia('(prefers-reduced-motion: reduce)').matches,
    })
    simRef.current = sim

    // Scale the 390×390 logical scene to the real (responsive, square) size
    let scale = 1
    const resize = () => {
      const w = wrap.getBoundingClientRect().width
      const dpr = Math.min(2, window.devicePixelRatio || 1)
      canvas.width = Math.round(w * dpr)
      canvas.height = Math.round(w * dpr)
      scale = (w / LOGICAL) * dpr
    }
    resize()
    const ro = new ResizeObserver(resize)
    ro.observe(wrap)

    // Only animate while on screen
    let visible = true
    const io = new IntersectionObserver(([entry]) => { visible = entry.isIntersecting })
    io.observe(wrap)

    let raf = 0
    const loop = (now: number) => {
      raf = requestAnimationFrame(loop)
      if (!visible) return
      sim.frame(now)
      sim.draw(now, scale)
    }
    raf = requestAnimationFrame(loop)

    const toLogical = (p: { clientX: number; clientY: number }) => {
      const r = canvas.getBoundingClientRect()
      return { x: ((p.clientX - r.left) * LOGICAL) / r.width, y: ((p.clientY - r.top) * LOGICAL) / r.height }
    }

    // Only touches ON the necklace are captured; touches on the background
    // fall through so the gallery can still be swiped and the page scrolled.
    const onDown = (e: PointerEvent) => {
      const p = toLogical(e)
      const h = sim.hitTest(p.x, p.y)
      if (!h) return
      e.preventDefault()
      e.stopPropagation()
      canvas.setPointerCapture(e.pointerId)
      canvas.style.cursor = 'grabbing'
      if (sim.startDrag(h)) cbRef.current?.()
    }
    const onMove = (e: PointerEvent) => {
      const p = toLogical(e)
      if (!sim.userDrag) {
        if (e.pointerType === 'mouse') canvas.style.cursor = sim.hitTest(p.x, p.y) ? 'grab' : ''
        return
      }
      e.stopPropagation()
      sim.moveDrag(p.x, p.y)
    }
    const onUp = (e: PointerEvent) => {
      if (!sim.userDrag) return
      try { canvas.releasePointerCapture(e.pointerId) } catch {}
      sim.endDrag()
      canvas.style.cursor = 'grab'
    }
    const onTouchStart = (e: TouchEvent) => {
      const t = e.touches[0]
      if (!t) return
      const p = toLogical(t)
      if (sim.hitTest(p.x, p.y)) { e.preventDefault(); e.stopPropagation() }
    }

    canvas.addEventListener('pointerdown', onDown)
    canvas.addEventListener('pointermove', onMove)
    canvas.addEventListener('pointerup', onUp)
    canvas.addEventListener('pointercancel', onUp)
    canvas.addEventListener('touchstart', onTouchStart, { passive: false })

    // Re-measure once the engraving font has loaded
    document.fonts?.load(`64px ${fontFamily}`).then(() => sim.rename(nameRef.current)).catch(() => {})

    return () => {
      cancelAnimationFrame(raf)
      ro.disconnect()
      io.disconnect()
      canvas.removeEventListener('pointerdown', onDown)
      canvas.removeEventListener('pointermove', onMove)
      canvas.removeEventListener('pointerup', onUp)
      canvas.removeEventListener('pointercancel', onUp)
      canvas.removeEventListener('touchstart', onTouchStart)
      simRef.current = null
    }
  }, [metal, fontFamily, hint])

  // Live engraving updates without resetting the chain
  useEffect(() => {
    simRef.current?.rename(name)
  }, [name])

  return (
    <div ref={wrapRef} className={[styles.wrap, className].filter(Boolean).join(' ')}>
      <canvas
        ref={canvasRef}
        className={styles.canvas}
        role="img"
        aria-label={`Live preview of your "${name}" name necklace. Drag the necklace to move it.`}
      />
    </div>
  )
}
