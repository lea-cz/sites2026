// Name-necklace physics: Verlet chain + rigid name pendant, drawn on a 2D canvas.
// All coordinates use a 390×390 logical space; the component scales it to the real size.

export type Metal = 'gold' | 'silver' | 'rose'
export type CanvasHint = 'ghost' | 'pulse' | 'sway' | 'none'

type Pt = { x: number; y: number; px: number; py: number; im: number }
type Con = [number, number, number, boolean] // a, b, rest length, isRope
type Drag =
  | { kind: 'pt'; i: number; x: number; y: number; ox: number; oy: number }
  | { kind: 'pend'; u: number; x: number; y: number; ox: number; oy: number }

const PALETTES: Record<Metal, { light: string; mid: string; dark: string; link: string; edge: string }> = {
  gold: { light: '#f6e2a6', mid: '#c9a24a', dark: '#8a6420', link: '#c29a45', edge: '#8f6b26' },
  silver: { light: '#ffffff', mid: '#c4c7cc', dark: '#7d8289', link: '#b4b8be', edge: '#7a7f86' },
  rose: { light: '#f8d9cc', mid: '#d39a85', dark: '#9a5e4b', link: '#c98d78', edge: '#94594a' },
}

export const LOGICAL = 390

export class NecklaceSim {
  pts: Pt[] = []
  cons: Con[] = []
  pend!: Con
  iL = 0
  iR = 0
  pw = 120
  fs = 66
  name = ''
  drag: Drag | null = null
  userDrag: Drag | null = null
  interacted = false
  hintStart = 0
  ghost: { x: number; y: number; alpha: number; press: number } | null = null
  private gd: { x: number; y: number } | null = null
  private gx = 0
  private gy = 0

  constructor(
    private ctx: CanvasRenderingContext2D,
    public opts: {
      name: string
      metal: Metal
      hint: CanvasHint
      fontFamily: string
      pulseText: string
      ink: string // label background, e.g. var(--text)
      inkInverse: string // label text, e.g. var(--text-inverse)
      bodyFont: string // resolved var(--font-family-body)
      reduceMotion: boolean
    },
  ) {
    this.hintStart = performance.now()
    this.build()
  }

  private font() {
    return `${this.fs}px ${this.opts.fontFamily}`
  }

  private measure() {
    const name = this.opts.name.trim() || ' '
    this.name = name
    this.fs = name.length <= 6 ? 66 : Math.max(40, Math.round((66 * 6) / name.length))
    this.ctx.font = this.font()
    return Math.max(36, Math.min(260, this.ctx.measureText(name).width * 0.9))
  }

  build() {
    const pw = this.measure()
    this.pw = pw
    const cx = 195, py = 228, n = 22
    const AL = { x: 26, y: -30 }, AR = { x: 364, y: -30 }
    const pL = { x: cx - pw / 2, y: py }, pR = { x: cx + pw / 2, y: py }
    this.pts = []
    this.cons = []
    const add = (x: number, y: number, im: number) => {
      this.pts.push({ x, y, px: x, py: y, im })
      return this.pts.length - 1
    }
    const strand = (A: { x: number; y: number }, B: { x: number; y: number }, start: number) => {
      const len = (Math.hypot(B.x - A.x, B.y - A.y) * 1.05) / n
      let prev = start
      for (let i = 1; i < n; i++) {
        const t = i / n
        const idx = add(A.x + (B.x - A.x) * t, A.y + (B.y - A.y) * t, 1)
        this.cons.push([prev, idx, len, true])
        prev = idx
      }
      return { prev, len }
    }
    const a0 = add(AL.x, AL.y, 0)
    let s = strand(AL, pL, a0)
    this.iL = add(pL.x, pL.y, 0.3)
    this.cons.push([s.prev, this.iL, s.len, true])
    this.iR = add(pR.x, pR.y, 0.3)
    this.pend = [this.iL, this.iR, pw, false]
    this.cons.push(this.pend)
    s = strand(pR, AR, this.iR)
    const a1 = add(AR.x, AR.y, 0)
    this.cons.push([s.prev, a1, s.len, true])
  }

  /** Swap the engraving without resetting the chain. */
  rename(name: string) {
    this.opts.name = name
    const pw = this.measure()
    const a = this.pts[this.iL], b = this.pts[this.iR]
    const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2
    const ang = Math.atan2(b.y - a.y, b.x - a.x)
    const cx = (Math.cos(ang) * pw) / 2, cy = (Math.sin(ang) * pw) / 2
    a.x = a.px = mx - cx; a.y = a.py = my - cy
    b.x = b.px = mx + cx; b.y = b.py = my + cy
    this.pend[2] = pw
    this.pw = pw
  }

  replayHint() {
    this.interacted = false
    this.drag = this.userDrag = null
    this.gd = null
    this.hintStart = performance.now()
  }

  private imOf(i: number) {
    const d = this.drag
    if (d?.kind === 'pt' && d.i === i) return 0
    if (d?.kind === 'pend' && (i === this.iL || i === this.iR)) return 0.03
    return this.pts[i].im
  }

  private swayAmp() {
    const h = this.opts.hint
    if (h === 'ghost') return 0
    return h === 'sway' ? 0.045 : 0.016
  }

  frame(now: number) {
    this.ghostStep(now)
    this.step(now)
  }

  private step(now: number) {
    const g = 0.45, damp = 0.985
    const t = (now - this.hintStart) / 1000
    const sway = !this.drag && !this.interacted && !this.opts.reduceMotion && t > 1.2
    const fx = sway ? Math.sin((t - 1.2) * 1.7) * this.swayAmp() : 0
    this.pts.forEach((p, i) => {
      if (p.im === 0) return
      const vx = Math.max(-40, Math.min(40, (p.x - p.px) * damp))
      const vy = Math.max(-40, Math.min(40, (p.y - p.py) * damp))
      p.px = p.x; p.py = p.y
      p.x += vx + (i === this.iL || i === this.iR ? fx : 0)
      p.y += vy + g
    })
    for (let k = 0; k < 14; k++) {
      for (const c of this.cons) {
        const a = this.pts[c[0]], b = this.pts[c[1]]
        const wa = this.imOf(c[0]), wb = this.imOf(c[1]), w = wa + wb
        if (!w) continue
        const dx = b.x - a.x, dy = b.y - a.y
        const d = Math.hypot(dx, dy) || 0.0001
        if (c[3] && d < c[2]) continue // rope: never pushes
        const diff = (d - c[2]) / d / w
        a.x += dx * diff * wa; a.y += dy * diff * wa
        b.x -= dx * diff * wb; b.y -= dy * diff * wb
      }
      this.applyDrag()
    }
  }

  private applyDrag() {
    const d = this.drag
    if (!d) return
    if (d.kind === 'pt') {
      const p = this.pts[d.i]
      p.x = d.x; p.y = d.y
      return
    }
    const a = this.pts[this.iL], b = this.pts[this.iR], u = d.u
    const qx = a.x + (b.x - a.x) * u, qy = a.y + (b.y - a.y) * u
    const dx = d.x - qx, dy = d.y - qy
    const s = 1 / ((1 - u) * (1 - u) + u * u)
    a.x += dx * (1 - u) * s; a.y += dy * (1 - u) * s
    b.x += dx * u * s; b.y += dy * u * s
  }

  /** Scripted "ghost finger" that drags the pendant once every few seconds until the user touches. */
  private ghostStep(now: number) {
    if (this.userDrag) { this.drag = this.userDrag; this.ghost = null; return }
    if (this.opts.hint !== 'ghost' || this.interacted || this.opts.reduceMotion) {
      this.ghost = null; this.drag = null; return
    }
    let t = (now - this.hintStart) / 1000
    if (t < 0.9) { this.ghost = null; return }
    t = (t - 0.9) % 3.8
    const a = this.pts[this.iL], b = this.pts[this.iR]
    const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2
    if (t < 0.45) { this.gd = null; this.drag = null; this.ghost = { x: mx, y: my + 6, alpha: t / 0.45, press: 0 }; return }
    if (!this.gd) this.gd = { x: mx, y: my }
    const { x: sx, y: sy } = this.gd
    if (t < 0.65) {
      this.drag = { kind: 'pend', u: 0.5, x: sx, y: sy, ox: 0, oy: 0 }
      this.ghost = { x: sx, y: sy + 6, alpha: 1, press: (t - 0.45) / 0.2 }
      return
    }
    if (t < 1.75) {
      const k = (t - 0.65) / 1.1, e = 0.5 - 0.5 * Math.cos(k * Math.PI)
      const x = sx + 86 * e, y = sy - 34 * e
      this.drag = { kind: 'pend', u: 0.5, x, y, ox: 0, oy: 0 }
      this.ghost = { x, y: y + 6, alpha: 1, press: 1 }
      this.gx = x; this.gy = y
      return
    }
    this.drag = null // release → the chain swings back on its own
    const f = Math.max(0, 1 - (t - 1.75) / 0.45)
    this.ghost = f > 0 ? { x: this.gx, y: this.gy + 6 - (1 - f) * 10, alpha: f, press: f } : null
  }

  /** Returns a drag handle if (x, y) is on the pendant or chain, else null (so the carousel can take the gesture). */
  hitTest(x: number, y: number): Drag | null {
    const a = this.pts[this.iL], b = this.pts[this.iR]
    const abx = b.x - a.x, aby = b.y - a.y, L2 = abx * abx + aby * aby || 1
    const u = Math.max(0, Math.min(1, ((x - a.x) * abx + (y - a.y) * aby) / L2))
    const qx = a.x + abx * u, qy = a.y + aby * u
    if (Math.hypot(x - qx, y - qy) < 46) return { kind: 'pend', u, x: qx, y: qy, ox: qx - x, oy: qy - y }
    let bi = -1, bd = 32
    this.pts.forEach((p, i) => {
      if (p.im === 0) return
      const dd = Math.hypot(p.x - x, p.y - y)
      if (dd < bd) { bd = dd; bi = i }
    })
    if (bi < 0) return null
    const p = this.pts[bi]
    return { kind: 'pt', i: bi, x: p.x, y: p.y, ox: p.x - x, oy: p.y - y }
  }

  startDrag(h: Drag) {
    this.userDrag = h
    this.drag = h
    this.ghost = null
    const first = !this.interacted
    this.interacted = true
    return first
  }

  moveDrag(x: number, y: number) {
    if (!this.userDrag) return
    this.userDrag.x = x + this.userDrag.ox
    this.userDrag.y = y + this.userDrag.oy
  }

  endDrag() {
    this.userDrag = null
    this.drag = null
  }

  draw(now: number, scale: number) {
    const c = this.ctx
    const pal = PALETTES[this.opts.metal]
    c.setTransform(scale, 0, 0, scale, 0, 0)
    c.clearRect(0, 0, LOGICAL, LOGICAL)

    // Chain: alternating face/edge links
    let link = 0
    for (const con of this.cons) {
      if (!con[3]) continue
      const a = this.pts[con[0]], b = this.pts[con[1]]
      const dx = b.x - a.x, dy = b.y - a.y
      const len = Math.hypot(dx, dy), ang = Math.atan2(dy, dx)
      const m = Math.max(1, Math.round(len / 5))
      for (let j = 0; j < m; j++) {
        const t = (j + 0.5) / m
        c.save()
        c.translate(a.x + dx * t, a.y + dy * t)
        c.rotate(ang)
        c.beginPath()
        if (link++ % 2 === 0) { c.ellipse(0, 0, 3.7, 1.9, 0, 0, Math.PI * 2); c.strokeStyle = pal.link; c.lineWidth = 1.1 }
        else { c.moveTo(-3.5, 0); c.lineTo(3.5, 0); c.strokeStyle = pal.edge; c.lineWidth = 1.5 }
        c.stroke()
        c.restore()
      }
    }

    // Name pendant
    const a = this.pts[this.iL], b = this.pts[this.iR]
    const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2
    const ang = Math.atan2(b.y - a.y, b.x - a.x)
    const fs = this.fs
    c.save()
    c.translate(mx, my)
    c.rotate(ang)
    c.font = this.font()
    c.textAlign = 'center'
    c.textBaseline = 'middle'
    const lg = c.createLinearGradient(0, -fs / 2, 0, fs / 2)
    lg.addColorStop(0, pal.light); lg.addColorStop(0.5, pal.mid); lg.addColorStop(1, pal.dark)
    c.shadowColor = 'rgba(40,30,10,.28)'; c.shadowBlur = 7; c.shadowOffsetY = 5
    c.fillStyle = lg
    c.fillText(this.name, 0, fs * 0.14)
    c.shadowColor = 'transparent'
    c.lineWidth = 0.5; c.strokeStyle = pal.dark
    c.strokeText(this.name, 0, fs * 0.14)
    c.restore()
    for (const p of [a, b]) { c.beginPath(); c.arc(p.x, p.y, 3, 0, Math.PI * 2); c.strokeStyle = pal.dark; c.lineWidth = 1.4; c.stroke() }

    if (this.opts.hint === 'pulse' && !this.interacted) this.drawPulse(now, mx, my)
    if (this.ghost) this.drawGhost()
  }

  private drawPulse(now: number, mx: number, my: number) {
    const c = this.ctx
    const t = (now - this.hintStart) / 1000
    if (t < 0.6) return
    if (!this.opts.reduceMotion) {
      for (let k = 0; k < 2; k++) {
        const ph = ((t + k * 0.8) % 1.6) / 1.6
        c.beginPath(); c.arc(mx, my + 4, 34 + ph * 30, 0, Math.PI * 2)
        c.globalAlpha = 0.35 * (1 - ph); c.strokeStyle = this.opts.ink; c.lineWidth = 1.5; c.stroke()
        c.globalAlpha = 1
      }
    }
    const txt = this.opts.pulseText
    c.font = `600 12px ${this.opts.bodyFont}`
    const w = c.measureText(txt).width + 28, h = 28, x = mx - w / 2, y = my + 44
    c.globalAlpha = 0.88; c.fillStyle = this.opts.ink
    c.beginPath()
    if (c.roundRect) c.roundRect(x, y, w, h, 14); else c.rect(x, y, w, h)
    c.fill()
    c.beginPath(); c.moveTo(mx - 6, y); c.lineTo(mx, y - 6); c.lineTo(mx + 6, y); c.fill()
    c.globalAlpha = 1
    c.fillStyle = this.opts.inkInverse; c.textAlign = 'center'; c.textBaseline = 'middle'
    c.fillText(txt, mx, y + h / 2 + 0.5)
  }

  private drawGhost() {
    const c = this.ctx, g = this.ghost!
    const r = 22 * (1 - 0.14 * g.press)
    if (g.press > 0 && g.press < 1) {
      c.beginPath(); c.arc(g.x, g.y, 22 + g.press * 16, 0, Math.PI * 2)
      c.globalAlpha = 0.4 * (1 - g.press); c.strokeStyle = this.opts.ink; c.lineWidth = 2; c.stroke()
    }
    c.beginPath(); c.arc(g.x, g.y, r, 0, Math.PI * 2)
    c.globalAlpha = 0.24 * g.alpha; c.fillStyle = this.opts.ink; c.fill()
    c.globalAlpha = 0.95 * g.alpha; c.lineWidth = 2; c.strokeStyle = this.opts.inkInverse; c.stroke()
    c.globalAlpha = 1
  }
}
