'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import Link from 'next/link'
import type { CartItem } from '../_context/CartContext'
import type { ProductItem } from '../../../data/products'
import { SONG_CATALOG, getSongById } from '../../../data/songs'
import { CustomizerPanel, useIsMobile } from '../_components/CustomizerPanel'
import { useNestedItems } from '../_components/NestedItems/useNestedItems'
import type { QuickAddProduct } from '../_components/QuickAddPanel'
import { ViewInRoom, ViewInRoomButton, ViewInRoomQr, ViewInRoomV2 } from '../_components/ViewInRoom'
import pdp from './ProductDetailPage.module.css'
import styles from './MusicMemoriesCustomizer.module.css'

// ─── Types ──────────────────────────────────────────────────────────────────
type IconCmp = React.ComponentType<{ size?: number; color?: string; className?: string }>

interface CustomizerIcons {
  ChevronIcon: IconCmp
  StarIcon: IconCmp
  [key: string]: IconCmp | undefined
}

interface MusicMemoriesCustomizerProps {
  brand: string
  product: ProductItem
  icons: CustomizerIcons
  nestedItems?: QuickAddProduct[]
  addItem: (item: CartItem) => void
  openCart: (added?: boolean) => void
  onLivePreviewChange?: (image: string | null) => void
  /**
   * Opt-in, for the final live preview only: draw the header (breadcrumbs,
   * title, price, reviews) into this element — above the gallery on mobile.
   * Absent or null, the header stays where it always is.
   */
  headerSlot?: HTMLElement | null
  /**
   * The final flows, where the gallery (V1/V2 sticky, V3 the dock) is the live preview: the
   * two steps (Personalize, Frame Options) sit right on the page from the
   * start, at every width — no "See how it looks" step, no Back, no mobile
   * panel. The gallery keeps the product's photos until the shopper's first
   * change; from then on it leads with the live preview.
   */
  inlineSteps?: boolean
  /**
   * With inline steps: no tabs — every option (Personalize's, then Frame
   * Options') in one longer form, ending in the subtotal and Add to bag.
   */
  singleStep?: boolean
  /** Desktop: goes up each time the gallery's View in Room button is pressed — opens the QR code. */
  viewInRoomRequest?: number
}

type FrameType = 'canvas' | 'metal' | 'acrylic'

// Demo autofill (the final flows): song + artist, occasion, names and date, in turn
const AUTOFILL_SONGS: [string, string][] = [
  ['Yellow', 'Coldplay'], ['Perfect', 'Ed Sheeran'], ['At Last', 'Etta James'],
  ['Golden Hour', 'JVKE'], ['Lover', 'Taylor Swift'], ['Make You Feel My Love', 'Adele'],
]
const AUTOFILL_OCCASIONS = ['Our Wedding Song', 'Our First Dance', 'Our 10th Anniversary', 'Where It All Began']
const AUTOFILL_NAMES_DATES = ['Alex & Max, 10.10.2021', 'Sarah & Daniel, 06.18.2019', 'Mia & Noah, 09.02.2023', 'Emma & Leo, 05.27.2016']
type Phase = 'default' | 'flow' | 'saved'
type Tab = 'personalize' | 'customize'

// ─── Data (ported 1:1 from limeandlou/live-preview.js) ──────────────────────

const SIZE_OPTIONS = [
  { value: '9x12', label: 'XS – 9" x 12"' },
  { value: '12x16', label: 'S – 12" x 16"' },
  { value: '18x24', label: 'M – 18" x 24"' },
  { value: '24x32', label: 'L – 24" x 32"' },
  { value: '30x40', label: 'XL – 30" x 40"' },
] as const

const SIZE_CANVAS_PRICE_CENTS: Record<string, number> = {
  '9x12': 5000, '12x16': 7500, '18x24': 12000, '24x32': 14500, '30x40': 19000,
}

const FRAME_PREMIUM_CENTS: Record<FrameType, number> = { canvas: 0, metal: 7500, acrylic: 11500 }

// Photoreal frame mockups. Canvas swaps by frame color; Metal/Acrylic have their
// own mockup regardless of color.
const FRAME_COLOR_IMAGES: Record<string, string> = {
  white:        '/images/lal/frame-colors/White.jpg',
  black:        '/images/lal/frame-colors/Black.jpg',
  'wood-light': '/images/lal/frame-colors/LightWood.jpg',
  'wood-dark':  '/images/lal/frame-colors/DarkWood.jpg',
}

const FRAME_MATERIAL_IMAGES: Partial<Record<FrameType, string>> = {
  metal:   '/images/lal/frame-colors/Metal.jpg',
  acrylic: '/images/lal/frame-colors/Acrylic.jpg',
}

// Grey canvas window inside the (square) framed mockups, as fractions of the image.
// Measured from the assets so the artwork lands exactly inside the frame opening.
const CANVAS_WINDOW = { x: 0.2065, y: 0.1135, w: 0.584, h: 0.774 }

// Metal / Acrylic are frameless prints — the artwork fills (nearly) the whole panel.
const FRAME_WINDOWS: Partial<Record<FrameType, typeof CANVAS_WINDOW>> = {
  metal:   { x: 0.174, y: 0.059, w: 0.649, h: 0.874 },
  acrylic: { x: 0.174, y: 0.059, w: 0.649, h: 0.874 },
}

const CENTER_COLORS = [
  { value: 'purple', label: 'Purple', hex: '#A46C93', hint: '(Most Popular)' },
  { value: 'orange', label: 'Orange', hex: '#DC7957' },
  { value: 'blue', label: 'Blue', hex: '#57BADD' },
  { value: 'green', label: 'Green', hex: '#91A36B' },
] as const

const FRAME_COLORS: { value: string; label: string; hex: string; light?: boolean }[] = [
  { value: 'white', label: 'White', hex: '#FFFFFF', light: true },
  { value: 'black', label: 'Black', hex: '#1F1F1F' },
  { value: 'wood-light', label: 'Light wood', hex: '#D4A574' },
  { value: 'wood-dark', label: 'Dark wood', hex: '#5C4033' },
]

// `edge`: the panel's edge color on the wall in View in Room (canvas uses its frame color)
const FRAME_TYPES: { value: FrameType; label: string; thumb: string; edge: string }[] = [
  { value: 'canvas', label: 'Canvas', thumb: '/images/lal/music-memories/Canvas.png', edge: '#1F1F1F' },
  { value: 'metal', label: 'Metal', thumb: '/images/lal/music-memories/Metal.png', edge: '#A9A9A9' },
  { value: 'acrylic', label: 'Acrylic', thumb: '/images/lal/music-memories/Acrylic.png', edge: '#F2F2F2' },
]

// View in Room hand-off: the QR link carries the shopper's choices in these params
const VIR_PARAMS = ['vir', 'song', 'artist', 'memory', 'names', 'center', 'size', 'frame', 'color'] as const

function sizeInches(size: string): { w: number; h: number } {
  const [w, h] = size.split('x').map(Number)
  return { w: w || 12, h: h || 16 }
}

const SLIPMAT = {
  name: 'Music Memories Custom Slipmat',
  priceCents: 1500,
  originalCents: 3000,
  image: '/images/lal/music-memories/slipmat-upsell.png',
}

// Placeholder shown on the record groove (no lyrics API). Edit here to change the copy.
const RING_COPY = 'YOUR SONG LYRICS WILL APPEAR HERE'


function formatPrice(cents: number): string {
  return `$${(cents / 100).toFixed(0)}`
}

function defaultFrameForProduct(product: ProductItem): FrameType {
  const n = product.name.toLowerCase()
  if (n.includes('acrylic')) return 'acrylic'
  if (n.includes('metal')) return 'metal'
  return 'canvas'
}

// ─── Spiral groove path ─────────────────────────────────────────────────────
// One continuous spiral (like a record groove) so the placeholder text flows
// without the wedge seam that concentric rings create.
function buildSpiralPath(
  cx: number, cy: number,
  rOuter: number, rInner: number,
  turns: number, stepsPerTurn = 120,
): { d: string; length: number } {
  const totalSteps = Math.round(turns * stepsPerTurn)
  let d = ''
  let length = 0
  let px = 0, py = 0
  for (let i = 0; i <= totalSteps; i++) {
    const t = i / totalSteps
    const angle = turns * 2 * Math.PI * t - Math.PI / 2 // start at 12 o'clock
    const r = rOuter - (rOuter - rInner) * t
    const x = cx + r * Math.cos(angle)
    const y = cy + r * Math.sin(angle)
    d += (i === 0 ? 'M' : 'L') + x.toFixed(2) + ',' + y.toFixed(2)
    if (i > 0) length += Math.hypot(x - px, y - py)
    px = x; py = y
  }
  return { d, length }
}

const SPIRAL_FONT_SIZE = 5

function buildCenterTitleLines(center: string[] | null): string[] {
  const def = ['PICK YOUR', 'SONG TITLE']
  if (!center || !center.length) return def.slice()
  const parts = center.map(s => String(s || '').trim().toUpperCase()).filter(Boolean)
  if (parts.length >= 3) return parts.slice(0, 3)
  if (parts.length === 2) return parts
  if (parts.length === 1) {
    const one = parts[0]
    const maxW = 11
    if (one.length <= maxW) return [one]
    const words = one.split(/\s+/).filter(Boolean)
    if (words.length > 1) {
      const out: string[] = []
      let line = ''
      for (const ww of words) {
        const cand = line ? `${line} ${ww}` : ww
        if (cand.length <= maxW + 2) line = cand
        else { if (line) out.push(line); line = ww }
      }
      if (line) out.push(line)
      if (out.length <= 3) return out
      return [out[0], out[1], out.slice(2).join(' ').slice(0, maxW + 4)]
    }
    const chop: string[] = []
    for (let ch = 0; ch < one.length && chop.length < 3; ch += maxW) chop.push(one.slice(ch, ch + maxW))
    return chop
  }
  return def.slice()
}

// ─── Vinyl artwork SVG (canvas print only — the frame comes from the mockup) ──

interface VinylPreviewProps {
  idSuffix: string
  songTitle: string
  memory: string
  names: string
  centerHex: string
}

function VinylPreviewSvg({ idSuffix, songTitle, memory, names, centerHex }: VinylPreviewProps) {
  const titleLines = buildCenterTitleLines(songTitle.trim() ? [songTitle] : null)

  // Center title layout (ported from layoutPreviewCenterTitle)
  const cy = 232
  const fs = 12
  const lh = 14
  const n = titleLines.length
  const firstY = n === 1 ? cy + fs * 0.32 : n === 2 ? cy - lh / 2 + fs * 0.2 : cy - lh + fs * 0.18

  // One continuous spiral groove matching the old ring band (r 101 → 54, 7 turns).
  const spiralId = `mm-spiral-${idSuffix}`
  const spiral = buildSpiralPath(200, 232, 101, 54, 7)
  const phrase = `${RING_COPY} · `
  const approxCharWidth = SPIRAL_FONT_SIZE * 0.62
  const targetChars = Math.ceil((spiral.length / approxCharWidth) * 1.15) // slight overfill
  let spiralText = ''
  while (spiralText.length < targetChars) spiralText += phrase

  // Explicit width/height (2.5× the viewBox) gives a crisp raster when composited.
  return (
    <svg
      className="mm-preview-svg"
      width="1000"
      height="1350"
      viewBox="0 0 400 540"
      preserveAspectRatio="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-label="Live personalization preview"
    >
      <defs>
        <path id={spiralId} fill="none" d={spiral.d} />
      </defs>
      {/* Printed canvas surface — fills the frame opening */}
      <rect x="0" y="0" width="400" height="540" fill="#FAF9F6" />
      {/* Record scaled up (~1.3×) around its center to match the product artwork size */}
      <g transform="translate(200 238) scale(1.3) translate(-200 -232)">
        <circle cx="200" cy="232" r="112" fill="#0d0d0d" />
        <circle cx="200" cy="232" r="104" fill="#121212" stroke="rgba(255,255,255,0.04)" strokeWidth="0.6" />
        <circle cx="200" cy="232" r="96" fill="none" stroke="rgba(255,255,255,0.05)" strokeWidth="0.5" />
        <circle cx="200" cy="232" r="88" fill="none" stroke="rgba(255,255,255,0.04)" strokeWidth="0.5" />
        <circle cx="200" cy="232" r="80" fill="none" stroke="rgba(255,255,255,0.035)" strokeWidth="0.5" />
        <text fill="#FFFFFF" fontFamily="Georgia,serif" fontSize={SPIRAL_FONT_SIZE} letterSpacing="0.04em">
          <textPath href={`#${spiralId}`}>{spiralText}</textPath>
        </text>
        <circle cx="200" cy="232" r="48" fill={centerHex} />
        <text x="200" y={firstY} textAnchor="middle" fill="#FFFFFF" fontFamily="'EB Garamond', Garamond, serif" fontSize={fs} fontWeight="700" letterSpacing="0.06em">
          {titleLines.map((line, li) => (
            <tspan key={li} x="200" dy={li === 0 ? 0 : lh}>{line}</tspan>
          ))}
        </text>
      </g>
      <text x="200" y="448" textAnchor="middle" fill="#1F1F1F" fontSize="15" fontFamily="'EB Garamond', Garamond, serif" fontWeight="600">
        {memory.trim() || 'Your memory'}
      </text>
      <line x1="113" y1="462" x2="287" y2="462" stroke="#CFCFCF" strokeWidth="1" />
      <text x="200" y="492" textAnchor="middle" fill="#333333" fontSize="18" fontFamily="'Pinyon Script', cursive" fontWeight="400">
        {names.trim() || 'Names or special date'}
      </text>
    </svg>
  )
}

// ─── Framed-mockup compositing ────────────────────────────────────────────────
// Draws the selected frame photo, then lays the artwork SVG into its grey opening.
function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.onload = () => resolve(img)
    img.onerror = reject
    img.src = src
  })
}

async function composeFramedPreview(frameSrc: string, artworkSvg: SVGSVGElement, win = CANVAS_WINDOW): Promise<string | null> {
  const frameImg = await loadImage(frameSrc)
  const artSrc = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(new XMLSerializer().serializeToString(artworkSvg))}`
  const artImg = await loadImage(artSrc)

  const W = 1400
  const H = Math.round((frameImg.naturalHeight / frameImg.naturalWidth) * W) || W
  const canvas = document.createElement('canvas')
  canvas.width = W
  canvas.height = H
  const ctx = canvas.getContext('2d')
  if (!ctx) return null

  // Frame photo first, then the artwork laid into the mockup's print window.
  ctx.drawImage(frameImg, 0, 0, W, H)
  ctx.drawImage(artImg, win.x * W, win.y * H, win.w * W, win.h * H)
  return canvas.toDataURL('image/jpeg', 0.86)
}

// ─── Song combobox ───────────────────────────────────────────────────────────

interface SongComboProps {
  id: string
  songId: string
  onSelect: (id: string) => void
  onClear: () => void
}

function SongCombo({ id, songId, onSelect, onClear }: SongComboProps) {
  const selected = songId ? getSongById(songId) : undefined
  const [query, setQuery] = useState(selected?.label ?? '')
  const [open, setOpen] = useState(false)
  const wrapRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    setQuery(selected?.label ?? '')
  }, [selected?.label])

  useEffect(() => {
    function onDocClick(e: MouseEvent) {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('mousedown', onDocClick)
    return () => document.removeEventListener('mousedown', onDocClick)
  }, [])

  const matches = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q || (selected && q === selected.label.toLowerCase())) return SONG_CATALOG
    return SONG_CATALOG.filter(s => s.label.toLowerCase().includes(q))
  }, [query, selected])

  return (
    <div className={styles.songCombo} ref={wrapRef}>
      <div className={styles.songComboField}>
        <input
          type="text"
          id={id}
          className={styles.input}
          autoComplete="off"
          role="combobox"
          aria-expanded={open}
          aria-controls={`${id}-list`}
          aria-autocomplete="list"
          placeholder="Type to search songs…"
          value={query}
          onFocus={() => setOpen(true)}
          onChange={e => { setQuery(e.target.value); setOpen(true) }}
        />
        {songId && (
          <button
            type="button"
            className={styles.songComboClear}
            aria-label="Clear song selection"
            onClick={() => { onClear(); setQuery(''); setOpen(true) }}
          >×</button>
        )}
        <button
          type="button"
          className={styles.songComboToggle}
          aria-label="Open or close song list"
          tabIndex={-1}
          onClick={() => setOpen(o => !o)}
        >
          <svg
            className={`${styles.songComboChevron} ${open ? styles.songComboChevronOpen : ''}`}
            width="12" height="6" viewBox="0 0 12 8" aria-hidden="true"
          >
            <path fill="currentColor" d="M1.41 0L6 4.58 10.59 0 12 1.41l-6 6-6-6L1.41 0z" />
          </svg>
        </button>
      </div>
      {open && (
        <ul className={styles.songComboList} id={`${id}-list`} role="listbox">
          {matches.length === 0 && <li className={styles.songComboEmpty}>No songs match your search</li>}
          {matches.map(s => (
            <li
              key={s.id}
              role="option"
              aria-selected={s.id === songId}
              className={`${styles.songComboOption} ${s.id === songId ? styles.songComboOptionActive : ''}`}
              onClick={() => { onSelect(s.id); setOpen(false) }}
            >
              {s.label}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

// ─── Main component ──────────────────────────────────────────────────────────

export function MusicMemoriesCustomizer({ brand, product, icons, nestedItems = [], addItem, openCart, onLivePreviewChange, headerSlot, inlineSteps = false, singleStep = false, viewInRoomRequest = 0 }: MusicMemoriesCustomizerProps) {
  // Rating shown beside the price — same numbers the category card and the
  // PDP reviews section read from the product registry.
  const productRating = product.rating ?? 0
  const productReviewCount = product.reviewCount ?? 0

  const { ChevronIcon, StarIcon, XIcon, PersonIcon, ShippingIcon, MapPinIcon, RevisionsIcon, ClipboardCopyIcon, ViewInRoomIcon, ArrowIcon, CameraIcon } = icons
  const RevisionsGlyph = RevisionsIcon ?? ClipboardCopyIcon
  const isMobile = useIsMobile()

  // Nested Items — companion products staged above the Subtotal.
  const nested = useNestedItems(brand, nestedItems)

  const [phase, setPhase] = useState<Phase>(inlineSteps ? 'flow' : 'default')
  const [tab, setTab] = useState<Tab>('personalize')
  const [songTitle, setSongTitle] = useState('')
  const [artist, setArtist] = useState('')
  const [memory, setMemory] = useState('')
  const [names, setNames] = useState('')
  const [centerColor, setCenterColor] = useState<string>('orange')
  const [size, setSize] = useState('12x16')
  const [frameType, setFrameType] = useState<FrameType>(() => defaultFrameForProduct(product))
  const [frameColor, setFrameColor] = useState('black')
  const [frameListOpen, setFrameListOpen] = useState(false)
  const [slipmat, setSlipmat] = useState(false)

  const isCanvas = frameType === 'canvas'

  // Inline steps: the preview waits for the shopper's first change to any
  // field or selection — compared with where the form started, and kept once on
  const startValues = useRef(JSON.stringify([songTitle, artist, memory, names, centerColor, size, frameType, frameColor]))
  const [interacted, setInteracted] = useState(false)
  useEffect(() => {
    if (!interacted && JSON.stringify([songTitle, artist, memory, names, centerColor, size, frameType, frameColor]) !== startValues.current) setInteracted(true)
  }, [interacted, songTitle, artist, memory, names, centerColor, size, frameType, frameColor])
  const centerHex = CENTER_COLORS.find(c => c.value === centerColor)?.hex ?? CENTER_COLORS[0].hex

  // Pricing (ported from getDisplayPrice): canvas price at size + frame premium.
  const priceForFrame = (frame: FrameType, sz: string) =>
    (SIZE_CANVAS_PRICE_CENTS[sz] ?? SIZE_CANVAS_PRICE_CENTS['12x16']) + FRAME_PREMIUM_CENTS[frame]
  const currentPrice = priceForFrame(frameType, size)
  const subtotal = currentPrice + (slipmat ? SLIPMAT.priceCents : 0) + nested.nestedTotal

  // Frame mockup image + print window for the selected material/color.
  const frameSrc = isCanvas
    ? (FRAME_COLOR_IMAGES[frameColor] ?? FRAME_COLOR_IMAGES.white)
    : (FRAME_MATERIAL_IMAGES[frameType] ?? FRAME_COLOR_IMAGES.white)
  const frameWindow = FRAME_WINDOWS[frameType] ?? CANVAS_WINDOW

  // ── Live preview → gallery ─────────────────────────────────────────────────
  // Composite the framed mockup (frame photo + artwork inside the opening) and
  // feed it to the gallery. Kept as state so the inline preview + cart reuse it.
  const serializerRef = useRef<HTMLDivElement>(null)
  const [previewImage, setPreviewImage] = useState<string | null>(null)
  // The artwork alone (no frame photo) — what View in Room hangs on the wall
  const [artworkImage, setArtworkImage] = useState<string | null>(null)

  useEffect(() => {
    // The artwork is always ready, so View in Room works from the PDP's
    // gallery before the shopper has personalized anything
    const svg = serializerRef.current?.querySelector('svg')
    if (svg) setArtworkImage(`data:image/svg+xml;charset=utf-8,${encodeURIComponent(new XMLSerializer().serializeToString(svg))}`)
    if (phase === 'default' || (inlineSteps && !interacted)) {
      setPreviewImage(null)
      onLivePreviewChange?.(null)
      return
    }
    if (!svg) return
    let cancelled = false
    composeFramedPreview(frameSrc, svg as SVGSVGElement, frameWindow)
      .then(img => {
        if (cancelled || !img) return
        setPreviewImage(img)
        onLivePreviewChange?.(img)
      })
      .catch(() => { /* leave the previous preview on failure */ })
    return () => { cancelled = true }
  }, [phase, inlineSteps, interacted, songTitle, memory, names, centerColor, frameSrc, onLivePreviewChange])

  useEffect(() => () => onLivePreviewChange?.(null), [onLivePreviewChange])

  // ── View in Room ───────────────────────────────────────────────────────────
  // Phone: the camera, inside the personalize panel. Desktop: a QR code to the phone.
  const [arOpen, setArOpen] = useState(false)
  const [arFromQr, setArFromQr] = useState(false)
  const [qrOpen, setQrOpen] = useState(false)
  const [qrUrl, setQrUrl] = useState('')

  // Opened from the desktop QR code: take the shopper's choices from the link,
  // open Frame Options, and go straight to View in Room
  useEffect(() => {
    const p = new URLSearchParams(window.location.search)
    if (p.get('vir') !== '1') return
    const pick = <T extends string>(v: string | null, allowed: readonly T[]) => (v && (allowed as readonly string[]).includes(v) ? (v as T) : null)
    setSongTitle(p.get('song') ?? '')
    setArtist(p.get('artist') ?? '')
    setMemory(p.get('memory') ?? '')
    setNames(p.get('names') ?? '')
    const center = pick(p.get('center'), CENTER_COLORS.map((c) => c.value)); if (center) setCenterColor(center)
    const sz = pick(p.get('size'), SIZE_OPTIONS.map((s) => s.value)); if (sz) setSize(sz)
    const frame = pick(p.get('frame'), FRAME_TYPES.map((f) => f.value)); if (frame) setFrameType(frame)
    const color = pick(p.get('color'), FRAME_COLORS.map((c) => c.value)); if (color) setFrameColor(color)
    setPhase('flow')
    setTab('customize')
    setArFromQr(true)
    setArOpen(true)
    // The link has done its job: a reload shouldn't open the camera again
    VIR_PARAMS.forEach((k) => p.delete(k))
    const q = p.toString()
    window.history.replaceState(null, '', `${window.location.pathname}${q ? `?${q}` : ''}${window.location.hash}`)
  }, [])

  // V1: the camera with the floor line. V2 (?ar=v2): Google model-viewer, the phone's own AR.
  const [arVersion, setArVersion] = useState<'v1' | 'v2'>('v1')
  useEffect(() => {
    setArVersion(new URLSearchParams(window.location.search).get('ar') === 'v2' ? 'v2' : 'v1')
  }, [])

  // The gallery's View in Room button: on the phone it opens View in Room;
  // on desktop, the QR code to the phone
  useEffect(() => {
    if (!viewInRoomRequest) return
    if (isMobile) {
      setArFromQr(false)
      setArOpen(true)
      return
    }
    const u = new URL(window.location.href)
    VIR_PARAMS.forEach((k) => u.searchParams.delete(k))
    u.hash = ''
    u.searchParams.set('vir', '1')
    const choices: [string, string][] = [['song', songTitle], ['artist', artist], ['memory', memory], ['names', names],
      ['center', centerColor], ['size', size], ['frame', frameType], ['color', frameColor]]
    choices.forEach(([k, v]) => { if (v.trim()) u.searchParams.set(k, v.trim()) })
    setQrUrl(u.toString())
    setQrOpen(true)
    // Only a new press opens it — not the shopper's later edits
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [viewInRoomRequest])

  const sizeIn = sizeInches(size)
  const wallArt = {
    src: artworkImage,
    widthIn: sizeIn.w,
    heightIn: sizeIn.h,
    material: frameType,
    edgeHex: isCanvas
      ? (FRAME_COLORS.find((c) => c.value === frameColor)?.hex ?? FRAME_COLORS[1].hex)
      : (FRAME_TYPES.find((f) => f.value === frameType)?.edge ?? FRAME_COLORS[0].hex),
  }

  // ── Add to bag ─────────────────────────────────────────────────────────────
  const handleAddToBag = () => {
    // Add to Bag never looks disabled: with the song (the one required
    // field) still empty, it takes the shopper to it instead
    if (!songTitle.trim()) {
      setTab('personalize')
      setTimeout(() => {
        const field = document.getElementById('mm-song-title')
        if (!field) return
        const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
        field.scrollIntoView({ block: 'center', behavior: reduce ? 'auto' : 'smooth' })
        field.focus({ preventScroll: true })
      }, 50)
      return
    }
    setArOpen(false)
    const image = previewImage ?? product.image

    const selectedOptions = [
      { label: 'Song', value: songTitle.trim() || '—' },
      { label: 'Artist', value: artist.trim() || '—' },
      { label: 'Memory', value: memory.trim() || '—' },
      { label: 'Names/Date', value: names.trim() || '—' },
      { label: 'Color', value: CENTER_COLORS.find(c => c.value === centerColor)?.label ?? '—' },
      { label: 'Size', value: SIZE_OPTIONS.find(s => s.value === size)?.label ?? size },
      { label: 'Frame', value: FRAME_TYPES.find(f => f.value === frameType)?.label ?? frameType },
      ...(isCanvas
        ? [{ label: 'Frame color', value: FRAME_COLORS.find(c => c.value === frameColor)?.label ?? frameColor }]
        : []),
    ]

    addItem({
      id: `mm-${product.id}-${Date.now()}`,
      name: product.name,
      price: currentPrice,
      image,
      isPersonalized: true,
      rating: productRating,
      reviewCount: productReviewCount,
      selectedOptions,
    })

    if (slipmat) {
      addItem({
        id: `mm-slipmat-${Date.now()}`,
        name: SLIPMAT.name,
        price: SLIPMAT.priceCents,
        originalPrice: SLIPMAT.originalCents,
        image: SLIPMAT.image,
        isPersonalized: false,
      })
    }

    // Add any staged nested items alongside the main product.
    nested.stagedItems.forEach((it) => addItem(it))
    nested.clear()
    setPhase('saved')
    openCart(true)
  }

  const filledStars = Math.round(productRating)

  const upsellCard = (idSuffix: string) => (
    <div className={styles.upsell}>
      <p className={styles.upsellEyebrow}>Limited time offer</p>
      <label
        className={`${styles.upsellCard} ${slipmat ? styles.upsellCardChecked : ''}`}
        htmlFor={`mm-upsell-${idSuffix}`}
      >
        <input
          type="checkbox"
          id={`mm-upsell-${idSuffix}`}
          className={styles.upsellInput}
          checked={slipmat}
          onChange={e => setSlipmat(e.target.checked)}
        />
        <span className={styles.upsellRow}>
          <span className={styles.upsellThumb}>
            <img src={SLIPMAT.image} alt="Music Memories custom slipmat" />
          </span>
          <span className={styles.upsellBody}>
            <span className={styles.upsellBadge}>50% OFF</span>
            <span className={styles.upsellTitle}>{SLIPMAT.name}</span>
            <span className={styles.upsellPrices}>
              <span className={styles.upsellPriceWas}>{formatPrice(SLIPMAT.originalCents)}</span>
              <span className={styles.upsellPriceNow}>{formatPrice(SLIPMAT.priceCents)}</span>
            </span>
          </span>
        </span>
        <span className={`${styles.upsellCheckbox} ${slipmat ? styles.upsellCheckboxChecked : ''}`} aria-hidden="true" />
      </label>
    </div>
  )

  const subtotalRow = (
    <>
      {/* Nested Items — companion products, directly above the Subtotal */}
      {nested.ui}
      <div className={styles.subtotalRow}>
        <span className={styles.subtotalLabel}>Subtotal:</span>
        <strong className={styles.subtotalPrice}>{formatPrice(subtotal)}</strong>
      </div>
    </>
  )

  // Inline steps: a new step starts at its top — the tabs scrolled back into
  // view (under the sticky gallery: the page's scroll padding keeps them clear)
  const tabsRef = useRef<HTMLDivElement>(null)
  const lastTab = useRef(tab)
  useEffect(() => {
    if (lastTab.current === tab) return
    lastTab.current = tab
    const el = tabsRef.current
    if (!inlineSteps || !el) return
    const padding = parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop) || 0
    if (el.getBoundingClientRect().top < padding) {
      el.scrollIntoView({ block: 'start', behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' })
    }
  }, [tab, inlineSteps])

  // ── Flow pieces shared by the desktop inline card + the mobile slide-in panel ──
  const mmTabs = (
    <div ref={tabsRef} className={`${styles.tabs} ${inlineSteps ? styles.tabsInline : ''}`} role="tablist">
      <button
        type="button" role="tab" aria-selected={tab === 'personalize'}
        className={`${styles.tab} ${tab === 'personalize' ? styles.tabActive : ''}`}
        onClick={() => setTab('personalize')}
      >
        <span className={styles.tabStep}>1</span>
        <span className={styles.tabTitle}>Personalize</span>
        <span className={styles.tabSub}>Song, names &amp; date</span>
      </button>
      <button
        type="button" role="tab" aria-selected={tab === 'customize'}
        className={`${styles.tab} ${tab === 'customize' ? styles.tabActive : ''}`}
        onClick={() => setTab('customize')}
      >
        <span className={styles.tabStep}>2</span>
        <span className={styles.tabTitle}>Frame Options</span>
        <span className={styles.tabSub}>Size, color &amp; material</span>
      </button>
    </div>
  )

  // Autofill — the product page's default state, and the final flows' steps on
  // the page: the Personalize step's text fields, a different song each click
  const autofillRun = useRef(0)
  const autofill = () => {
    const i = autofillRun.current++
    const [song, by] = AUTOFILL_SONGS[i % AUTOFILL_SONGS.length]
    setSongTitle(song)
    setArtist(by)
    setMemory(AUTOFILL_OCCASIONS[i % AUTOFILL_OCCASIONS.length])
    setNames(AUTOFILL_NAMES_DATES[i % AUTOFILL_NAMES_DATES.length])
  }

  // Song title drives the record's center title. (Song combo hidden for now — no lyrics API.)

  const songTitleField = (withAutofill = false) => (
    <div className={styles.field} data-typing-field>
      <div className={styles.labelRow}>
        <label className={styles.label} htmlFor="mm-song-title">Pick your song</label>
        {(withAutofill || inlineSteps) && <button type="button" className={styles.autofillButton} onClick={autofill}>Autofill</button>}
      </div>
      <input type="text" id="mm-song-title" className={styles.input} placeholder="e.g. Yellow"
        value={songTitle} onChange={e => setSongTitle(e.target.value)} />
    </div>
  )

  const artistField = (
    <div className={styles.field} data-typing-field>
      <label className={styles.label} htmlFor="mm-artist">Name the artist</label>
      <input type="text" id="mm-artist" className={styles.input} placeholder="e.g. Coldplay"
        value={artist} onChange={e => setArtist(e.target.value)} />
    </div>
  )

  const centerColorField = (
    <div className={styles.field}>
      <span className={styles.label}>
        Color of the center — <span className={styles.labelValue}>{CENTER_COLORS.find(c => c.value === centerColor)?.label}</span>{' '}
        {centerColor === 'purple' && <span className={styles.labelHint}>(Most Popular)</span>}
      </span>
      <div className={styles.swatches} role="group" aria-label="Center color">
        {CENTER_COLORS.map(c => (
          <button key={c.value} type="button" aria-label={c.label}
            className={`${styles.swatch} ${centerColor === c.value ? styles.swatchSelected : ''}`}
            style={{ ['--swatch-color' as string]: c.hex }} onClick={() => setCenterColor(c.value)} />
        ))}
      </div>
    </div>
  )

  const personalizeFields = (withAutofill: boolean) => (
    <>
      {songTitleField(withAutofill)}
      {artistField}
      <div className={styles.field} data-typing-field>
        <label className={styles.label} htmlFor="mm-memory">What&apos;s the occasion?</label>
        <input type="text" id="mm-memory" className={styles.input} placeholder="e.g. Our Wedding Song"
          value={memory} onChange={e => setMemory(e.target.value)} />
      </div>
      <div className={styles.field} data-typing-field>
        <label className={styles.label} htmlFor="mm-names">Add Names or special date</label>
        <input type="text" id="mm-names" className={styles.input} placeholder="e.g. Alex & Max, 10.10.2021"
          value={names} onChange={e => setNames(e.target.value)} />
      </div>
      {centerColorField}
    </>
  )
  const mmPersonalizeInner = personalizeFields(false)

  // Every Personalize field done on the page: See how it looks skips ahead to Frame Options
  const personalizeComplete = [songTitle, artist, memory, names].every(v => v.trim())

  const mmCustomizeInner = (
    <>
      <div className={styles.frameDropdown}>
        <span className={styles.label}>Material</span>
        <button type="button" className={styles.frameTrigger} aria-expanded={frameListOpen} aria-haspopup="listbox"
          onClick={() => setFrameListOpen(o => !o)}>
          <span className={styles.frameTriggerInner}>
            <img className={styles.frameThumb} src={FRAME_TYPES.find(f => f.value === frameType)?.thumb} alt="" width={40} height={40} />
            <span className={styles.frameValue}>{FRAME_TYPES.find(f => f.value === frameType)?.label}</span>
          </span>
          <svg width="12" height="6" viewBox="0 0 12 8" aria-hidden="true">
            <path fill="currentColor" d="M1.41 0L6 4.58 10.59 0 12 1.41l-6 6-6-6L1.41 0z" />
          </svg>
        </button>
        {frameListOpen && (
          <ul className={styles.frameList} role="listbox">
            {FRAME_TYPES.map(f => {
              return (
                <li key={f.value} role="option" aria-selected={f.value === frameType}
                  className={`${styles.frameOption} ${f.value === frameType ? styles.frameOptionSelected : ''}`}
                  onClick={() => { setFrameType(f.value); setFrameListOpen(false) }}>
                  <img className={styles.frameThumb} src={f.thumb} alt="" width={40} height={40} />
                  <span className={styles.frameOptionMain}>
                    <span className={styles.frameName}>{f.label}</span>
                  </span>
                  <span className={styles.framePrice}>{formatPrice(priceForFrame(f.value, size))}</span>
                </li>
              )
            })}
          </ul>
        )}
      </div>

      {isCanvas && (
        <div className={styles.field}>
          <span className={styles.label}>
            Frame color — <span className={styles.labelValue}>{FRAME_COLORS.find(c => c.value === frameColor)?.label}</span>
          </span>
          <div className={styles.swatches} role="group" aria-label="Frame color">
            {FRAME_COLORS.map(c => (
              <button key={c.value} type="button" aria-label={c.label}
                className={`${styles.swatch} ${c.light ? styles.swatchLight : ''} ${frameColor === c.value ? styles.swatchSelected : ''}`}
                style={{ ['--swatch-color' as string]: c.hex }} onClick={() => setFrameColor(c.value)} />
            ))}
          </div>
        </div>
      )}

      <div className={styles.field}>
        <div className={styles.labelRow}>
          <span className={styles.label}>Choose size</span>
          <button type="button" className={styles.sizeGuideLink}>Size guide</button>
        </div>
        <select className={styles.select} aria-label="Product size" value={size} onChange={e => setSize(e.target.value)}>
          {SIZE_OPTIONS.map(s => (<option key={s.value} value={s.value}>{s.label}</option>))}
        </select>
      </div>
    </>
  )

  const mmActiveInner = tab === 'personalize' ? mmPersonalizeInner : mmCustomizeInner

  const mmFooter = tab === 'personalize' ? (
    <button type="button" className={styles.ctaButton} onClick={() => setTab('customize')}>
      Continue to frame options
    </button>
  ) : (
    <>
      {subtotalRow}
      <button type="button" className={styles.ctaButton} onClick={handleAddToBag}>
        Add to bag
      </button>
    </>
  )

  // The product header: in the form, or portaled into the page's slot above the gallery
  const header = (
    <div className={pdp.productHeader}>
      <nav className={pdp.breadcrumb} aria-label="Breadcrumb">
        <ol className={pdp.breadcrumbList}>
          <li><Link href={`/${brand}`} className={pdp.breadcrumbLink}>Home</Link></li>
          <li aria-hidden="true" className={pdp.breadcrumbSep}><ChevronIcon size={20} /></li>
          <li><Link href={`/${brand}/category`} className={pdp.breadcrumbLink}>Best Sellers</Link></li>
        </ol>
      </nav>

      <div className={pdp.productTitlePriceGroup}>
        <h1 className={pdp.productTitle}>{product.name}</h1>
        <div className={pdp.priceRow}>
          <span className={pdp.priceCurrent} style={{ color: 'var(--colors-text)' }}>{formatPrice(currentPrice)}</span>
        </div>
      </div>

      <div className={pdp.ratingRow}>
        <div className={pdp.stars} aria-label={`${productRating} out of 5 stars`}>
          {[1, 2, 3, 4, 5].map(i => (
            <span key={i} className={i <= filledStars ? pdp.starFilled : pdp.starEmpty}>
              <StarIcon size={20} />
            </span>
          ))}
        </div>
        <span className={pdp.ratingValue}>{productRating}</span>
        <a
          href="#reviews"
          className={pdp.ratingCount}
          onClick={e => { e.preventDefault(); document.getElementById('reviews')?.scrollIntoView({ behavior: 'smooth', block: 'start' }) }}
        >{productReviewCount} Reviews</a>
      </div>
    </div>
  )

  return (
    <section className={pdp.formPanel} aria-label="Product options">
      {/* Offscreen preview instance — the single source for gallery + cart images */}
      <div className={styles.serializerHost} ref={serializerRef} aria-hidden="true">
        <VinylPreviewSvg
          idSuffix="ser"
          songTitle={songTitle}
          memory={memory}
          names={names}
          centerHex={centerHex}
        />
      </div>

      {/* Header — mirrors LalCanvasCustomizer (or, given a slot, drawn there) */}
      {headerSlot ? createPortal(header, headerSlot) : header}

      {/* Header drawn above the gallery: the form keeps the gap it had under the header */}
      <div className={`${styles.customizer} ${headerSlot ? styles.customizerHeaderless : ''}`}>
        {/* ── Default state: the Personalize fields (with Autofill), then See how it looks ── */}
        {phase === 'default' && (
          <>
            {personalizeFields(true)}
            <button type="button" className={styles.ctaButton} onClick={() => { setPhase('flow'); setTab(personalizeComplete ? 'customize' : 'personalize') }}>
              See how it looks
            </button>
          </>
        )}

        {/* ── Flow state — desktop: inline 2-tab card (inline steps: every width, no Back) ── */}
        {phase === 'flow' && (!isMobile || inlineSteps) && (
          <>
            {!inlineSteps && (
              <button type="button" className={styles.flowBack} onClick={() => setPhase('default')}>
                <svg width="8" height="12" viewBox="0 0 8 12" aria-hidden="true" fill="none">
                  <path d="M7 1L2 6l5 5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
                Back
              </button>
            )}
            {/* Single form: every option, no tabs, then the subtotal and Add to bag */}
            {inlineSteps && singleStep ? (
              <div className={`${styles.panel} ${styles.panelSingle}`}>
                {mmPersonalizeInner}
                {mmCustomizeInner}
                {subtotalRow}
                <button type="button" className={styles.ctaButton} onClick={handleAddToBag}>
                  Add to bag
                </button>
              </div>
            ) : isMobile ? (
              /* Mobile (inline steps): laid out as in the slide-in panel — the
                 tabs in their own box, the fields under them, no card */
              <>
                {mmTabs}
                <div className={`${styles.panel} ${styles.panelInline}`} role="tabpanel">{mmActiveInner}{mmFooter}</div>
              </>
            ) : (
              <div className={styles.flowCard}>
                {mmTabs}
                <div className={styles.panel} role="tabpanel">
                  {mmActiveInner}
                  {mmFooter}
                </div>
              </div>
            )}
          </>
        )}

        {/* ── Saved state: summary + upsell + add to bag ── */}
        {phase === 'saved' && (
          <>
            <div className={styles.summary}>
              <div className={styles.summaryHeader}>
                <span className={styles.summaryTitle}>My Personalization</span>
                <button type="button" className={styles.summaryEdit} onClick={() => { setPhase('flow'); setTab('personalize') }}>
                  Edit
                </button>
              </div>
              <dl className={styles.summaryList}>
                {[
                  ['Song', songTitle.trim() || '—'],
                  ['Artist', artist.trim() || '—'],
                  ['Memory', memory.trim() || '—'],
                  ['Names/Date', names.trim() || '—'],
                  ['Color', CENTER_COLORS.find(c => c.value === centerColor)?.label ?? '—'],
                  ['Size', SIZE_OPTIONS.find(s => s.value === size)?.label ?? '—'],
                  ['Frame', FRAME_TYPES.find(f => f.value === frameType)?.label ?? '—'],
                  ...(isCanvas ? [['Frame color', FRAME_COLORS.find(c => c.value === frameColor)?.label ?? '—']] : []),
                ].map(([term, value]) => (
                  <div key={term} className={styles.summaryRow}>
                    <dt className={styles.summaryTerm}>{term}</dt>
                    <dd className={styles.summaryValue}>{value}</dd>
                  </div>
                ))}
              </dl>
            </div>
            {/* Limited time offer — hidden for now */}
            {/* {upsellCard('saved')} */}
            <button type="button" className={styles.ctaButton} onClick={handleAddToBag}>
              Add to bag
            </button>
          </>
        )}
      </div>

      {/* Trust badges */}
      <ul className={styles.trustBadges} aria-label="Trust badges">
        {[
          { Icon: RevisionsGlyph, text: 'Free Unlimited Revisions' },
          { Icon: PersonIcon,     text: 'Made by real artists' },
          { Icon: ShippingIcon,   text: 'Free Shipping On All Orders' },
          { Icon: MapPinIcon,     text: 'American-Made' },
        ].map(({ Icon, text }) => (
          <li key={text} className={styles.trustItem}>
            <span className={styles.trustIcon} aria-hidden="true">{Icon ? <Icon size={24} /> : null}</span>
            <span className={styles.trustText}>{text}</span>
          </li>
        ))}
      </ul>

      {/* ── Flow state — mobile: shared slide-in panel (not with inline steps) ── */}
      {isMobile && !inlineSteps && (
        <CustomizerPanel
          open={phase === 'flow'}
          onClose={() => setPhase('default')}
          ariaLabel="Personalize your canvas"
          closeIcon={XIcon ? <XIcon size={24} /> : undefined}
          closePlain
          scrollResetKey={tab}
          preview={
            <div className={styles.panelPreviewWrap}>
              {previewImage
                ? <img src={previewImage} alt="" className={styles.panelPreviewImg} />
                : <div className={styles.panelPreviewPlaceholder} aria-hidden="true" />}
              {/* Remount on each open, so the label shows again before it slides shut */}
              {phase === 'flow' && <ViewInRoomButton Icon={ViewInRoomIcon} onClick={() => { setArFromQr(false); setArOpen(true) }} />}
            </div>
          }
        >
          {/* While View in Room is up, the tabs live in its sheet instead (one set of fields at a time) */}
          {!arOpen && (
            <>
              {mmTabs}
              {/* CTA flows inline below the last field (not a sticky footer) */}
              <div className={styles.panel} role="tabpanel">{mmActiveInner}{mmFooter}</div>
            </>
          )}
        </CustomizerPanel>
      )}

      {/* View in Room V2 (?ar=v2) — phone: Google model-viewer, the phone's own AR */}
      {isMobile && arVersion === 'v2' && (
        <ViewInRoomV2
          open={arOpen}
          onClose={() => setArOpen(false)}
          art={wallArt}
          icons={{ ArrowIcon, ViewInRoomIcon }}
          fromQr={arFromQr}
          productName={product.name}
          priceLabel={formatPrice(currentPrice)}
          sizes={SIZE_OPTIONS.map((s) => ({ value: s.value, label: s.value.replace('x', '×') + '"' }))}
          size={size}
          onSize={setSize}
          frameColors={isCanvas ? FRAME_COLORS : null}
          frameColor={frameColor}
          onFrameColor={setFrameColor}
          onQuickLookTap={() => setTab('customize')}
          sheetHeader={mmTabs}
          sheetKey={tab}
        >
          <div className={styles.panel} role="tabpanel">{mmActiveInner}{mmFooter}</div>
        </ViewInRoomV2>
      )}

      {/* View in Room — phone: the camera, with the tabs in a sheet below the canvas */}
      {isMobile && arVersion === 'v1' && (
        <ViewInRoom
          open={arOpen}
          onClose={() => setArOpen(false)}
          art={wallArt}
          icons={{ ViewInRoomIcon, ArrowIcon, CameraIcon }}
          fromQr={arFromQr}
          sheetHeader={mmTabs}
          sheetKey={tab}
        >
          <div className={styles.panel} role="tabpanel">{mmActiveInner}{mmFooter}</div>
        </ViewInRoom>
      )}

      {/* View in Room — desktop: a QR code that opens it on the phone */}
      {!isMobile && (
        <ViewInRoomQr
          open={qrOpen}
          onClose={() => setQrOpen(false)}
          url={qrUrl}
          closeIcon={XIcon ? <XIcon size={24} /> : null}
        />
      )}
    </section>
  )
}
