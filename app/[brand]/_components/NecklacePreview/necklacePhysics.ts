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
  // A light, yellow gold — the gold vermeil product photos' shade
  gold: { light: '#fdf4c8', mid: '#e9d064', dark: '#c4a43a', link: '#e2c955', edge: '#c9aa3c' },
  silver: { light: '#ffffff', mid: '#c4c7cc', dark: '#7d8289', link: '#b4b8be', edge: '#7a7f86' },
  rose: { light: '#f8d9cc', mid: '#d39a85', dark: '#9a5e4b', link: '#c98d78', edge: '#94594a' },
}

export const LOGICAL = 390
/** The necklace's entrance: how long it takes to settle in (ms), and how far above its place it starts (logical units) */
const INTRO_MS = 1400
const INTRO_DROP = 36
/** How hard the always-on float pushes each link (logical units per frame²): a slow drift, never still */
const FLOAT = 0.035
/** A choice made: how much further it leans (a push per link, logical units per frame²) and over how long it swells and fades */
const NUDGE = 0.07
const NUDGE_MS = 1600

/**
 * One piece on the pendant, left to right: a letter (in the engraving font),
 * a stone set in the chain (a drawn diamond cut, or a gem picture), an enamel
 * heart or a zodiac coin. Without pieces the pendant is the name, as before.
 */
export type NecklacePiece =
  | { kind: 'letter'; char: string }
  | { kind: 'stone'; cut?: 'round' | 'oval' | 'emerald'; image?: string; scale?: number }
  | { kind: 'heart'; color: string }
  | { kind: 'coin'; glyph: string }

/** A piece laid out along the chain: its centre as a distance along the chain from the necklace's middle, and its size, in logical units. */
type Placed = { piece: NecklacePiece; s: number; w: number }
/** Where a piece is drawn this frame (logical units) — for anything placed over it, as Phase 2's hotspots */
export type PieceSpot = { piece: NecklacePiece; x: number; y: number; angle: number }

/**
 * The pieces' sizes and spacing, logical units (the scene is 390 across), as
 * in the product photo: small pieces spread along the curve of the chain.
 */
const PIECE = {
  letter: 28,  // font size: a capital about 20 tall
  charm: 19,   // the heart's width
  coin: 23,    // the zodiac coin's diameter — a little larger than the heart, as in the photo
  stone: 13,   // a round diamond's diameter at scale 1
  spacing: 62, // centre to centre, along the chain
  span: 240,   // the whole row at most this long (5 initials and 4 stones)
  pendant: 8,  // the short rigid link at the bottom of the chain
}
/** How low the chain hangs at its middle when it carries pieces (the photo's: about two thirds down) */
const CHAIN_BOTTOM = 262
/** Hung from the sides (the full screen): the ends come in at the left and right edges at this height, the chain a half circle under them */
const SIDES_Y = 110
const SIDES_BOTTOM = 290

/** Where the chain is hung from: the frame's top corners (the gallery), or its left and right edges (the full screen) */
export type NecklaceHang = 'top' | 'sides'

// A diamond drawn on the canvas — as the gallery preview draws it (necklaceStudio's DIAMOND)
const DIAMOND = { light: '#FFFFFF', body: '#E4E9EF', facet: '#B9C2CC' }
/** A heart in a 100×100 box, its top centre at (50, 8) — the gallery preview's */
const HEART_PATH = 'M50 88 C 18 66, 6 48, 6 32 C 6 18, 17 8, 30 8 C 40 8, 47 14, 50 21 C 53 14, 60 8, 70 8 C 83 8, 94 18, 94 32 C 94 48, 82 66, 50 88 Z'

export class NecklaceSim {
  pts: Pt[] = []
  cons: Con[] = []
  pend!: Con
  iL = 0
  iR = 0
  pw = 120
  fs = 66
  name = ''
  /** The pieces on the pendant (none: the name), laid out by measure() */
  pieces: NecklacePiece[] | null = null
  placed: Placed[] = []
  private images = new Map<string, HTMLImageElement>()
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
      /** The pieces on the pendant, left to right; without them the pendant is the name */
      pieces?: NecklacePiece[] | null
      pulseText: string
      ink: string // label background, e.g. var(--text)
      inkInverse: string // label text, e.g. var(--text-inverse)
      bodyFont: string // resolved var(--font-family-body)
      reduceMotion: boolean
      /** Where the chain is hung from (default: the top corners) */
      hang?: NecklaceHang
    },
  ) {
    this.hintStart = performance.now()
    this.introStart = this.hintStart
    this.pieces = opts.pieces?.length ? opts.pieces : null
    this.loadImages()
    this.build()
  }

  /** Gem pictures, loaded once; a stone draws as soon as its picture is in. */
  private loadImages() {
    for (const p of this.pieces ?? []) {
      if (p.kind !== 'stone' || !p.image || this.images.has(p.image)) continue
      const img = new Image()
      img.src = p.image
      this.images.set(p.image, img)
    }
  }

  private font() {
    return `${this.fs}px ${this.opts.fontFamily}`
  }

  /** A piece's width along the chain. */
  private pieceWidth(p: NecklacePiece) {
    if (p.kind === 'letter') { this.ctx.font = `${PIECE.letter}px ${this.opts.fontFamily}`; return this.ctx.measureText(p.char).width }
    if (p.kind === 'heart') return PIECE.charm
    if (p.kind === 'coin') return PIECE.coin
    return this.stoneD(p) * (p.cut && p.cut !== 'round' ? 1.3 : 1)
  }

  private stoneD(p: Extract<NecklacePiece, { kind: 'stone' }>) {
    return PIECE.stone * (p.scale ?? 1)
  }

  /**
   * Spreads the pieces along the chain, centred on its middle, evenly spaced
   * (closer when there are many). The pendant is then only a short link: the
   * chain itself carries the pieces and curves under them.
   */
  private measurePieces(pieces: NecklacePiece[]) {
    this.fs = PIECE.letter
    const n = pieces.length
    const step = n > 1 ? Math.min(PIECE.spacing, PIECE.span / (n - 1)) : 0
    this.placed = pieces.map((p, i) => ({ piece: p, s: (i - (n - 1) / 2) * step, w: this.pieceWidth(p) }))
    this.name = pieces.filter((p) => p.kind === 'letter').map((p) => (p as { char: string }).char).join('') || ' '
    return PIECE.pendant
  }

  private measure() {
    if (this.pieces) return this.measurePieces(this.pieces)
    this.placed = []
    const name = this.opts.name.trim() || ' '
    this.name = name
    this.fs = name.length <= 6 ? 66 : Math.max(40, Math.round((66 * 6) / name.length))
    this.ctx.font = this.font()
    return Math.max(36, Math.min(260, this.ctx.measureText(name).width * 0.9))
  }

  build() {
    const pw = this.measure()
    this.pw = pw
    // Pieces: a short, light link and a slacker chain, so the chain hangs in a
    // curve under the pieces; the name: a heavy pendant pulling the chain straight
    // (from the frame's top corners, as the product photo's chain runs, and
    // laid out in a curve rather than a V — see the strands below)
    const strung = !!this.pieces
    const cx = 195, py = strung ? 200 : 228, n = 22
    const slack = strung ? 1.15 : 1.05, pim = strung ? 1 : 0.3
    // From the sides: the ends just past the left and right edges, a half circle between
    const sides = this.opts.hang === 'sides'
    const bottom = sides ? SIDES_BOTTOM : CHAIN_BOTTOM
    const AL = sides ? { x: -14, y: SIDES_Y } : strung ? { x: 12, y: -30 } : { x: 26, y: -30 }
    const AR = sides ? { x: LOGICAL + 14, y: SIDES_Y } : strung ? { x: 378, y: -30 } : { x: 364, y: -30 }
    const pL = { x: cx - pw / 2, y: strung ? bottom : py }, pR = { x: cx + pw / 2, y: strung ? bottom : py }
    this.pts = []
    this.cons = []
    const add = (x: number, y: number, im: number) => {
      this.pts.push({ x, y, px: x, py: y, im })
      return this.pts.length - 1
    }
    // Pieces: the chain laid out already hanging in its curve (a parabola down
    // to BOTTOM at the middle), each link its own length — started straight,
    // a light chain keeps a V for a long while before it settles
    const curveY = (x: number) => bottom + ((AL.y - bottom) * (x - cx) ** 2) / (AL.x - cx) ** 2
    const strand = (A: { x: number; y: number }, B: { x: number; y: number }, start: number) => {
      const len = (Math.hypot(B.x - A.x, B.y - A.y) * slack) / n
      let prev = start
      for (let i = 1; i < n; i++) {
        const t = i / n
        const x = A.x + (B.x - A.x) * t
        const idx = add(x, strung ? curveY(x) : A.y + (B.y - A.y) * t, 1)
        const p = this.pts[prev], q = this.pts[idx]
        this.cons.push([prev, idx, strung ? Math.hypot(q.x - p.x, q.y - p.y) * 1.01 : len, true])
        prev = idx
      }
      const p = this.pts[prev]
      return { prev, len: strung ? Math.hypot(B.x - p.x, curveY(B.x) - p.y) * 1.01 : len }
    }
    const a0 = add(AL.x, AL.y, 0)
    let s = strand(AL, pL, a0)
    this.iL = add(pL.x, pL.y, pim)
    this.cons.push([s.prev, this.iL, s.len, true])
    this.iR = add(pR.x, pR.y, pim)
    this.pend = [this.iL, this.iR, pw, false]
    this.cons.push(this.pend)
    s = strand(pR, AR, this.iR)
    const a1 = add(AR.x, AR.y, 0)
    this.cons.push([s.prev, a1, s.len, true])
  }

  /** When the necklace first appeared: it fades in and settles down from a little higher */
  introStart = 0

  /** Swap the metal (a material picked) — only the colors: the chain hangs on as it is. */
  setMetal(metal: Metal) {
    if (metal === this.opts.metal) return
    this.opts.metal = metal
    this.nudge()
  }

  /** Which way the next nudge swings: each choice the other way, so it reads as alive, not mechanical */
  private nudgeSide = 1

  /** When the last choice's lean began (ms), and which way it leans */
  private nudgeAt = -Infinity
  private nudgeDir = 1

  /**
   * A choice was made (a material, a letter, the heart, the diamond, the
   * sign): the necklace leans a little further, gently — a soft push that
   * eases in and out over NUDGE_MS — then drifts back into its usual float.
   * None with reduced motion.
   */
  nudge() {
    if (this.opts.reduceMotion || this.userDrag) return
    this.nudgeAt = performance.now()
    this.nudgeDir = this.nudgeSide
    this.nudgeSide = -this.nudgeSide
  }

  /** Swap the engraving without resetting the chain. */
  rename(name: string) {
    if (name === this.opts.name) return
    this.opts.name = name
    this.resize()
    // (With pieces, the letter's change comes through setPieces, which nudges)
    if (!this.pieces) this.nudge()
  }

  /** Swap the pieces (a stone picked, the heart's color…) without resetting the chain. */
  setPieces(pieces: NecklacePiece[] | null | undefined) {
    const was = !!this.pieces
    const changed = JSON.stringify(pieces?.length ? pieces : null) !== JSON.stringify(this.pieces)
    this.pieces = pieces?.length ? pieces : null
    this.loadImages()
    // Name ↔ pieces hang differently: the chain is built again
    if (was !== !!this.pieces) this.build()
    else {
      this.resize()
      // A piece changed (a letter, the heart, the diamond, the sign): a little extra sway
      if (changed) this.nudge()
    }
  }

  /** The pendant re-measured about its middle, the chain left as it hangs */
  private resize() {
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

  /**
   * Always floating: a slow, never-quite-repeating drift (two slow waves) and
   * a faint rise and fall, on every link — so the necklace is never still,
   * before it's touched and after. None while it's held, none with reduced motion.
   */
  private floatForce(now: number) {
    if (this.drag || this.opts.reduceMotion || this.opts.hint === 'ghost') return { fx: 0, fy: 0 }
    const t = (now - this.introStart) / 1000
    const amp = this.opts.hint === 'sway' ? FLOAT * 3 : FLOAT
    // A choice's lean: a smooth swell and fade (half a sine), nothing sudden
    const k = (now - this.nudgeAt) / NUDGE_MS
    const lean = k >= 0 && k < 1 ? Math.sin(Math.PI * k) * NUDGE * this.nudgeDir : 0
    return {
      fx: (Math.sin(t * 0.5) * 0.65 + Math.sin(t * 0.83 + 1.7) * 0.35) * amp + lean,
      fy: Math.sin(t * 0.37 + 0.6) * amp * 0.4,
    }
  }

  frame(now: number) {
    this.ghostStep(now)
    this.step(now)
  }

  private step(now: number) {
    const g = 0.45, damp = 0.985
    const { fx, fy } = this.floatForce(now)
    this.pts.forEach((p) => {
      if (p.im === 0) return
      const vx = Math.max(-40, Math.min(40, (p.x - p.px) * damp))
      const vy = Math.max(-40, Math.min(40, (p.y - p.py) * damp))
      p.px = p.x; p.py = p.y
      p.x += vx + fx
      p.y += vy + g + fy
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

  /** The canvas's pixels per logical unit, this frame (the coins are drawn at it) */
  private scale = 1
  /** Each coin drawn once — a sign, a metal, a size — then stamped each frame */
  private coins = new Map<string, HTMLCanvasElement>()

  /**
   * A zodiac coin as in the product photo: a polished disc, the sign cut
   * clean through it (the ground shows through), two holes at the top for its
   * rings. Drawn on its own canvas, so the cut-outs don't cut the chain.
   * Returns the canvas and the size it's drawn at (logical units across).
   */
  private coinImage(glyph: string, pal: (typeof PALETTES)[Metal], r: number) {
    const px = Math.max(1, Math.round(r * 2 * this.scale))
    const key = `${glyph}|${this.opts.metal}|${px}`
    let cv = this.coins.get(key)
    if (!cv) {
      cv = document.createElement('canvas')
      cv.width = cv.height = px
      const g = cv.getContext('2d')!
      const R = px / 2
      // The polished disc: light at the top left, deeper at the bottom right, a crisp rim
      const fill = g.createLinearGradient(0, 0, px, px)
      fill.addColorStop(0, pal.light); fill.addColorStop(0.45, pal.mid); fill.addColorStop(1, pal.dark)
      g.beginPath(); g.arc(R, R, R * 0.97, 0, Math.PI * 2); g.fillStyle = fill; g.fill()
      g.lineWidth = Math.max(1, R * 0.06); g.strokeStyle = pal.dark; g.globalAlpha = 0.55; g.stroke()
      g.globalAlpha = 1
      // Cut through: the two holes, and the sign — bold, a touch below the middle
      g.globalCompositeOperation = 'destination-out'
      for (const side of [-1, 1]) { g.beginPath(); g.arc(R + side * R * 0.5, R * 0.36, R * 0.12, 0, Math.PI * 2); g.fill() }
      g.font = `600 ${R * 1.05}px ${this.opts.bodyFont}`
      g.textAlign = 'center'
      g.textBaseline = 'middle'
      g.fillText(`${glyph}\uFE0E`, R, R * 1.12)
      this.coins.set(key, cv)
    }
    return cv
  }

  draw(now: number, scale: number) {
    const c = this.ctx
    this.scale = scale
    const pal = PALETTES[this.opts.metal]
    c.setTransform(scale, 0, 0, scale, 0, 0)
    c.clearRect(0, 0, LOGICAL, LOGICAL)
    // Coming in: fades up and drifts down into place, slowly (ease-out over INTRO_MS)
    const k = this.opts.reduceMotion ? 1 : Math.min(1, (now - this.introStart) / INTRO_MS)
    const ease = 1 - (1 - k) ** 3
    c.globalAlpha = ease
    c.setTransform(scale, 0, 0, scale, 0, -(1 - ease) * INTRO_DROP * scale)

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

    const a = this.pts[this.iL], b = this.pts[this.iR]
    const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2
    if (this.pieces) {
      this.drawPieces(pal)
      if (this.opts.hint === 'pulse' && !this.interacted) this.drawPulse(now, mx, my)
      if (this.ghost) this.drawGhost()
      c.globalAlpha = 1
      return
    }

    // Name pendant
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
    c.globalAlpha = 1
  }

  /** Where each piece was drawn last frame */
  spots: PieceSpot[] = []

  /** The point `d` along the chain from its middle (the short link's centre), and the chain's direction there. */
  along(d: number) {
    const pts = this.pts
    const cum = [0]
    for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y))
    const target = Math.max(0, Math.min(cum[cum.length - 1], (cum[this.iL] + cum[this.iR]) / 2 + d))
    let i = 1
    while (i < cum.length - 1 && cum[i] < target) i++
    const a = pts[i - 1], b = pts[i]
    const t = (target - cum[i - 1]) / ((cum[i] - cum[i - 1]) || 1)
    return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, angle: Math.atan2(b.y - a.y, b.x - a.x) }
  }

  /**
   * The pieces strung along the hanging chain, each turned with the chain
   * where it sits: letters, the heart and the coin hang from it; a stone is
   * set in it. (The short link at the bottom is drawn as chain.)
   */
  private drawPieces(pal: (typeof PALETTES)[Metal]) {
    const c = this.ctx
    // The short link at the bottom, as chain
    const a = this.pts[this.iL], b = this.pts[this.iR]
    c.save()
    c.translate((a.x + b.x) / 2, (a.y + b.y) / 2)
    c.rotate(Math.atan2(b.y - a.y, b.x - a.x))
    c.beginPath(); c.ellipse(0, 0, 3.7, 1.9, 0, 0, Math.PI * 2); c.strokeStyle = pal.link; c.lineWidth = 1.1; c.stroke()
    c.restore()

    c.textAlign = 'center'
    this.spots = []
    for (const { piece: p, s, w } of this.placed) {
      const at = this.along(s)
      this.spots.push({ piece: p, ...at })
      c.save()
      c.translate(at.x, at.y)
      // A stone is set in the chain and turns with it; a hanging piece swings
      // back toward upright under its own weight
      c.rotate(p.kind === 'stone' ? at.angle : at.angle * 0.45)
      c.shadowColor = 'rgba(40,30,10,.25)'; c.shadowBlur = 4; c.shadowOffsetY = 2.5
      if (p.kind === 'letter') {
        // Hung by its top from the chain
        const S = PIECE.letter
        const lg = c.createLinearGradient(0, 0, 0, S * 0.72)
        lg.addColorStop(0, pal.light); lg.addColorStop(0.5, pal.mid); lg.addColorStop(1, pal.dark)
        c.font = `${S}px ${this.opts.fontFamily}`
        c.textBaseline = 'alphabetic'
        c.fillStyle = lg
        c.fillText(p.char, 0, S * 0.7)
        c.shadowColor = 'transparent'
        c.lineWidth = 0.4; c.strokeStyle = pal.dark
        c.strokeText(p.char, 0, S * 0.7)
      } else if (p.kind === 'heart') {
        // Enamel in a thin metal edge, its lobes on the chain
        const k = w / 100
        c.translate(-w / 2, -w * 0.1)
        c.scale(k, k)
        const heart = new Path2D(HEART_PATH)
        c.fillStyle = p.color; c.fill(heart)
        c.shadowColor = 'transparent'
        c.lineWidth = 7; c.strokeStyle = pal.mid; c.stroke(heart)
      } else if (p.kind === 'coin') {
        // Hung by two rings through the holes at its top, as the photo's coins are
        const r = w / 2, top = r * 0.3
        c.drawImage(this.coinImage(p.glyph, pal, r), -r, top, r * 2, r * 2)
        c.shadowColor = 'transparent'
        c.lineWidth = 0.9; c.strokeStyle = pal.mid
        for (const side of [-1, 1]) {
          // Each ring through its hole and up over the chain
          c.beginPath(); c.ellipse(side * r * 0.5, top * 0.55 + r * 0.18, r * 0.16, r * 0.3, side * 0.35, 0, Math.PI * 2); c.stroke()
        }
      } else {
        this.drawStone(p, pal)
      }
      c.restore()
    }
  }

  /** A stone set in the chain: a diamond cut drawn in a thin metal setting, or the gem's picture in a bezel. */
  private drawStone(p: Extract<NecklacePiece, { kind: 'stone' }>, pal: (typeof PALETTES)[Metal]) {
    const c = this.ctx
    const d = this.stoneD(p), r = d / 2
    const img = p.image ? this.images.get(p.image) : undefined
    if (img) {
      c.beginPath(); c.arc(0, 0, r * 1.24, 0, Math.PI * 2); c.fillStyle = pal.mid; c.fill()
      c.shadowColor = 'transparent'
      if (img.complete && img.naturalWidth) {
        c.save(); c.beginPath(); c.arc(0, 0, r, 0, Math.PI * 2); c.clip()
        c.drawImage(img, -r, -r, d, d)
        c.restore()
      }
      return
    }
    const g = c.createRadialGradient(-r * 0.2, -r * 0.3, 0, 0, 0, r * 1.4)
    g.addColorStop(0, DIAMOND.light); g.addColorStop(1, DIAMOND.body)
    const facet = () => { c.strokeStyle = DIAMOND.facet; c.lineWidth = 0.6; c.stroke() }
    c.beginPath()
    if (p.cut === 'oval') c.ellipse(0, 0, r * 1.25, r * 0.85, 0, 0, Math.PI * 2)
    else if (p.cut === 'emerald') this.octagon(r * 1.3, r * 0.9, r * 0.26)
    else c.arc(0, 0, r, 0, Math.PI * 2)
    c.fillStyle = g; c.fill()
    c.shadowColor = 'transparent'
    c.lineWidth = Math.max(0.8, d * 0.08); c.strokeStyle = pal.mid; c.stroke()
    // Facets
    c.beginPath()
    if (p.cut === 'oval') c.ellipse(0, 0, r * 0.62, r * 0.42, 0, 0, Math.PI * 2)
    else if (p.cut === 'emerald') this.octagon(r * 0.8, r * 0.45, r * 0.13)
    else {
      c.arc(0, 0, r * 0.45, 0, Math.PI * 2)
      for (let i = 0; i < 8; i++) {
        const a = (i * Math.PI) / 4
        c.moveTo(Math.cos(a) * r * 0.45, Math.sin(a) * r * 0.45)
        c.lineTo(Math.cos(a + Math.PI / 8) * r * 0.92, Math.sin(a + Math.PI / 8) * r * 0.92)
      }
    }
    facet()
  }

  private octagon(hw: number, hh: number, cc: number) {
    const c = this.ctx
    const pts = [[-hw + cc, -hh], [hw - cc, -hh], [hw, -hh + cc], [hw, hh - cc], [hw - cc, hh], [-hw + cc, hh], [-hw, hh - cc], [-hw, -hh + cc]]
    pts.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)))
    c.closePath()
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
