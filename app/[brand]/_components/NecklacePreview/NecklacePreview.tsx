'use client'

import { useEffect, useRef } from 'react'
import { NecklaceSim, LOGICAL, type Metal, type CanvasHint } from './necklacePhysics'
import styles from './NecklacePreview.module.css'

// The frame the name is kept inside (logical units): this far from the sides
// and bottom, and clear of the ribbons at the top ("15% off")
const SIDE = 20
const TOP = 64
const BOTTOM = 20

/** How far the name reaches past each end of the pendant — its first and last letters' swashes */
const overhang = (sim: NecklaceSim) => 0.08 * sim.pw + 0.25 * sim.fs

/**
 * Keeps the name in the frame — as it's dragged and as it swings after it's
 * let go: an end that would leave is held at the edge and stops moving that
 * way. (Outside the physics: the sim is left as it is.)
 */
function containPendant(sim: NecklaceSim) {
  const half = sim.fs / 2
  const over = overhang(sim)
  for (const i of [sim.iL, sim.iR]) {
    const p = sim.pts[i]
    const x = Math.min(LOGICAL - SIDE - over, Math.max(SIDE + over, p.x))
    const y = Math.min(LOGICAL - BOTTOM - half, Math.max(TOP + half, p.y))
    if (x !== p.x) { p.x = x; p.px = x }
    if (y !== p.y) { p.y = y; p.py = y }
  }
}

/** Where a drag may lead the pendant: the point held, so the whole name stays in the frame */
function clampDrag(sim: NecklaceSim, x: number, y: number) {
  const d = sim.userDrag
  if (!d) return { x, y }
  const half = sim.fs / 2
  const over = overhang(sim)
  // On the pendant, the point held is u of the way along it: the rest reaches past it each side
  const left = d.kind === 'pend' ? d.u * sim.pw : 0
  const right = d.kind === 'pend' ? (1 - d.u) * sim.pw : 0
  const tx = x + d.ox, ty = y + d.oy
  const cx = Math.min(LOGICAL - SIDE - over - right, Math.max(SIDE + over + left, tx))
  const cy = Math.min(LOGICAL - BOTTOM - half, Math.max(TOP + half, ty))
  return { x: cx - d.ox, y: cy - d.oy }
}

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
      containPendant(sim)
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
      const q = clampDrag(sim, p.x, p.y)
      sim.moveDrag(q.x, q.y)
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
