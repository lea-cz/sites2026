'use client'

import { createElement, useCallback, useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { PanelPortal } from '../PanelPortal'
import type { WallArt } from './ViewInRoom'
import { buildWallArtGlb } from './buildWallArtGlb'
import { buildWallArtUsdz } from './buildWallArtUsdz'
import type { UsdzEditor } from './buildWallArtUsdz'
import styles from './ViewInRoomV2.module.css'

type IconCmp = React.ComponentType<{ size?: number; color?: string; className?: string }>

// Google model-viewer, from Google's CDN (the build Lauren Marttila runs)
const MODEL_VIEWER_SRC = 'https://ajax.googleapis.com/ajax/libs/model-viewer/4.0.0/model-viewer.min.js'
let modelViewerLoading: Promise<void> | null = null
function loadModelViewer(): Promise<void> {
  if (typeof window === 'undefined' || customElements.get('model-viewer')) return Promise.resolve()
  if (!modelViewerLoading) {
    modelViewerLoading = new Promise<void>((resolve, reject) => {
      const s = document.createElement('script')
      s.type = 'module'
      s.src = MODEL_VIEWER_SRC
      s.onload = () => customElements.whenDefined('model-viewer').then(() => resolve())
      s.onerror = () => { modelViewerLoading = null; reject(new Error('model-viewer failed to load')) }
      document.head.appendChild(s)
    })
  }
  return modelViewerLoading
}

interface XrHit { getPose: (space: unknown) => { transform: { matrix: Float32Array } } | null }
interface ArRendererLike {
  placeOnWall: boolean
  goalYaw: number
  threeRenderer: { xr: { getReferenceSpace: () => unknown } }
  getHitPoint: (hit: XrHit) => unknown
  wallPatched?: boolean
}

// How far a surface may lean and still count as a wall: the y of its normal (0 = upright, 0.25 ≈ 15°)
const WALL_MAX_NORMAL_Y = 0.25

/**
 * Android (WebXR): keep the art flat on the wall while it's dragged.
 * model-viewer 4.0.0 turns the art to face every surface the finger passes
 * over — the floor or a bed too — before it checks that it's a wall, so a drag
 * across a bed leaves the art at an angle to the wall; and it takes anything up
 * to ~40° off upright for a wall. Here only a true wall may move or turn it.
 */
function keepArtFlatOnWall(el: HTMLElement) {
  // model-viewer keeps its renderer behind a private symbol, on the element's prototype chain
  let ar: ArRendererLike | undefined
  for (let o: object | null = el; o && !ar; o = Object.getPrototypeOf(o)) {
    const key = Object.getOwnPropertySymbols(o).find((k) => k.description === 'renderer')
    if (key) ar = (el as unknown as Record<symbol, { arRenderer?: ArRendererLike }>)[key]?.arRenderer
  }
  if (!ar || ar.wallPatched || typeof ar.getHitPoint !== 'function') return
  const original = ar.getHitPoint
  ar.getHitPoint = function (this: ArRendererLike, hit: XrHit) {
    if (!this.placeOnWall) return original.call(this, hit)
    const yaw = this.goalYaw
    const pose = hit.getPose(this.threeRenderer.xr.getReferenceSpace())
    const upright = !!pose && Math.abs(pose.transform.matrix[5]) < WALL_MAX_NORMAL_Y
    const point = upright ? original.call(this, hit) : null
    // Not a wall: the art keeps the angle of the wall it's on
    if (point == null) this.goalYaw = yaw
    return point
  }
  ar.wallPatched = true
}

interface ModelViewerEl extends HTMLElement {
  activateAR: () => Promise<void>
  canActivateAR: boolean
}

export interface ArChoice { value: string; label: string; hex?: string }

interface ViewInRoomV2Props {
  open: boolean
  onClose: () => void
  art: WallArt
  icons: { ArrowIcon?: IconCmp; ViewInRoomIcon?: IconCmp }
  fromQr?: boolean
  productName: string
  priceLabel: string
  /** In AR (Android, WebXR): the sizes we sell, and the frame colors (canvas only) */
  sizes: ArChoice[]
  size: string
  onSize: (v: string) => void
  frameColors?: ArChoice[] | null
  frameColor?: string
  onFrameColor?: (v: string) => void
  /** iPhone: the "Edit size & design" button on Apple's AR banner was tapped */
  onQuickLookTap?: () => void
  sheetHeader: ReactNode
  children: ReactNode
  sheetKey?: string
}

type ArStatus = 'not-presenting' | 'session-started' | 'object-placed' | 'failed'

/**
 * View in Room V2 — Google model-viewer, the phone's own AR:
 * Android → WebXR in Chrome (ARCore), our controls on top of the camera;
 * iPhone → Apple AR Quick Look (ARKit), Apple's own screen, opened by us with
 * our own USDZ anchored to a wall (model-viewer's own file isn't).
 * The art is a flat 3D model built in the browser at its real size; on the
 * page it faces the shopper and doesn't turn (no 3D rotation, no free resize).
 */
export function ViewInRoomV2({
  open, onClose, art, icons, fromQr, productName, priceLabel,
  sizes, size, onSize, frameColors, frameColor, onFrameColor, onQuickLookTap,
  sheetHeader, children, sheetKey,
}: ViewInRoomV2Props) {
  const { ArrowIcon, ViewInRoomIcon } = icons
  const [ready, setReady] = useState(false)
  const [loadError, setLoadError] = useState(false)
  const [src, setSrc] = useState<string | null>(null)
  const [building, setBuilding] = useState(false)
  const [mvEl, setMvEl] = useState<ModelViewerEl | null>(null)
  const [canAr, setCanAr] = useState<boolean | null>(null)
  const [arStatus, setArStatus] = useState<ArStatus>('not-presenting')
  const scrollRef = useRef<HTMLDivElement>(null)
  // iPhone: Safari opens rel="ar" links in AR Quick Look
  const [quickLook, setQuickLook] = useState(false)
  const [usdzUrl, setUsdzUrl] = useState<string | null>(null)
  const [editHint, setEditHint] = useState(false)
  const qlAnchor = useRef<HTMLAnchorElement | null>(null)
  const onQuickLookTapRef = useRef(onQuickLookTap)
  onQuickLookTapRef.current = onQuickLookTap

  useEffect(() => { setQuickLook(!!document.createElement('a').relList?.supports?.('ar')) }, [])

  // Load model-viewer the first time View in Room opens
  useEffect(() => {
    if (!open) return
    loadModelViewer().then(() => setReady(true)).catch(() => setLoadError(true))
  }, [open])

  // Lock the page behind
  useEffect(() => {
    if (!open) return
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => { document.body.style.overflow = prev }
  }, [open])

  // (Re)build the model whenever the art changes: artwork, size, frame
  useEffect(() => {
    if (!open) return
    let cancelled = false
    setBuilding(true)
    const t = setTimeout(() => {
      buildWallArtGlb(art)
        .then((glb) => {
          if (cancelled) return
          const url = URL.createObjectURL(new Blob([glb as BlobPart], { type: 'model/gltf-binary' }))
          setSrc((prev) => { if (prev) setTimeout(() => URL.revokeObjectURL(prev.split('#')[0]), 4000); return url })
        })
        .catch(() => { /* keep the last model */ })
        .finally(() => { if (!cancelled) setBuilding(false) })
    }, 150)
    return () => { cancelled = true; clearTimeout(t) }
  }, [open, art.src, art.widthIn, art.heightIn, art.material, art.edgeHex]) // eslint-disable-line react-hooks/exhaustive-deps

  // iPhone: the in-AR editor — every size we sell, and the frame colors, as tappable chips under the art
  const qlEditor: UsdzEditor = {
    sizes: sizes.map((s) => {
      const [w, h] = s.value.split('x').map(Number)
      return { label: s.label, widthIn: w, heightIn: h }
    }),
    sizeIndex: Math.max(0, sizes.findIndex((s) => s.value === size)),
    frames: frameColors?.length ? frameColors.map((c) => ({ label: c.label, hex: c.hex ?? art.edgeHex })) : null,
    frameIndex: Math.max(0, frameColors?.findIndex((c) => c.value === frameColor) ?? 0),
  }
  const qlEditorKey = `${sizes.map((s) => s.value).join()}|${frameColors?.map((c) => c.value).join() ?? ''}`

  // iPhone: the wall-anchored USDZ, built ahead so the tap opens AR straight away
  useEffect(() => {
    if (!open || !quickLook) return
    let cancelled = false
    const params = new URLSearchParams(window.location.search)
    // Quick Look hangs wall content with its +Y out of the wall (tested on iPhone); ?qlface=z for the old way
    const facing = params.get('qlface') === 'z' ? 'z' : 'y'
    const t = setTimeout(() => {
      buildWallArtUsdz(art, facing, params.get('qleditor') === '0' ? null : qlEditor)
        .then((usdz) => {
          if (cancelled) return
          const url = URL.createObjectURL(new Blob([usdz as BlobPart], { type: 'model/vnd.usdz+zip' }))
          setUsdzUrl((prev) => { if (prev) setTimeout(() => URL.revokeObjectURL(prev), 4000); return url })
        })
        .catch(() => { /* keep the last model */ })
    }, 150)
    return () => { cancelled = true; clearTimeout(t) }
  }, [open, quickLook, art.src, art.widthIn, art.heightIn, art.material, art.edgeHex, qlEditorKey]) // eslint-disable-line react-hooks/exhaustive-deps

  // The hidden rel="ar" link Quick Look opens from. It stays in the page while
  // AR is up, because Apple's banner button sends its tap back through it.
  useEffect(() => {
    if (!quickLook) return
    const a = document.createElement('a')
    a.rel = 'ar'
    a.style.display = 'none'
    a.appendChild(document.createElement('img'))
    a.addEventListener('message', (e) => {
      if ((e as MessageEvent).data === '_apple_ar_quicklook_button_tapped') onQuickLookTapRef.current?.()
    })
    document.body.appendChild(a)
    qlAnchor.current = a
    return () => { a.remove(); qlAnchor.current = null }
  }, [quickLook])

  // model-viewer's events: AR available here?, AR status, the iPhone banner button
  useEffect(() => {
    if (!mvEl) return
    keepArtFlatOnWall(mvEl)
    const onLoad = () => setCanAr(!!mvEl.canActivateAR)
    const onStatus = (e: Event) => setArStatus((e as CustomEvent<{ status: ArStatus }>).detail.status)
    const onQl = () => onQuickLookTap?.()
    mvEl.addEventListener('load', onLoad)
    mvEl.addEventListener('ar-status', onStatus)
    mvEl.addEventListener('quick-look-button-tapped', onQl)
    return () => {
      mvEl.removeEventListener('load', onLoad)
      mvEl.removeEventListener('ar-status', onStatus)
      mvEl.removeEventListener('quick-look-button-tapped', onQl)
    }
  }, [mvEl, onQuickLookTap])

  useEffect(() => { if (!open) { setArStatus('not-presenting'); setCanAr(null); setEditHint(false) } }, [open])
  useEffect(() => { scrollRef.current?.scrollTo({ top: 0 }) }, [sheetKey])

  // iPhone: Apple's AR banner — the product and a button back to the editor. It can't follow the
  // chips tapped in AR, so it points at them instead of naming a size and price.
  // Pinch-resize off (only the sizes we sell).
  const banner = new URLSearchParams({
    callToAction: 'Edit design',
    checkoutTitle: productName,
    checkoutSubtitle: 'Tap a size or frame under the art',
    allowsContentScaling: '0',
  }).toString().replace(/\+/g, '%20')

  const startAr = useCallback(() => {
    const a = qlAnchor.current
    if (quickLook && a && usdzUrl) {
      a.href = `${usdzUrl}#${banner}`
      a.click()
      // Back from AR: point the shopper at the editor and the way back in
      setEditHint(true)
      return
    }
    mvEl?.activateAR()
  }, [mvEl, quickLook, usdzUrl, banner])

  if (!open) return null

  const modelSrc = src ?? undefined

  const inAr = arStatus === 'session-started' || arStatus === 'object-placed'

  const viewer = ready && modelSrc ? createElement('model-viewer', {
    ref: (el: ModelViewerEl | null) => setMvEl(el),
    className: styles.viewer,
    src: modelSrc,
    alt: `${productName} on your wall`,
    ar: true,
    'ar-modes': 'webxr scene-viewer quick-look',
    'ar-placement': 'wall',
    // Only the sizes we sell: no pinch to 120%
    'ar-scale': 'fixed',
    // No 3D rotation on the page: no camera-controls, the art faces the shopper
    'camera-orbit': '0deg 90deg auto',
    'interaction-prompt': 'none',
    'shadow-intensity': '0.8',
    exposure: '1',
    'environment-image': 'neutral',
  },
    // Our own button below starts AR, so model-viewer's corner button is hidden
    <span slot="ar-button" className={styles.hiddenSlot} />,
    // Android (WebXR): the controls on top of the camera, while AR is on
    <div className={styles.arControls}>
      <div className={styles.arRow}>
        <span className={styles.arLabel}>Size</span>
        <div className={styles.arChips}>
          {sizes.map((s) => (
            <button key={s.value} type="button" className={`${styles.arChip} ${s.value === size ? styles.arChipOn : ''}`} onClick={() => onSize(s.value)}>{s.label}</button>
          ))}
        </div>
      </div>
      {frameColors && frameColors.length > 0 && onFrameColor && (
        <div className={styles.arRow}>
          <span className={styles.arLabel}>Frame</span>
          <div className={styles.arChips}>
            {frameColors.map((c) => (
              <button key={c.value} type="button" aria-label={c.label} aria-pressed={c.value === frameColor}
                className={`${styles.arSwatch} ${c.value === frameColor ? styles.arSwatchOn : ''}`}
                style={{ ['--swatch' as string]: c.hex }} onClick={() => onFrameColor(c.value)} />
            ))}
          </div>
        </div>
      )}
      <div className={styles.arPrice}>{art.widthIn} × {art.heightIn} in · {priceLabel}{building ? ' · updating…' : ''}</div>
    </div>,
  ) : null

  return (
    <PanelPortal>
      <div className={styles.root} role="dialog" aria-modal="true" aria-label="View in Room">
        <div className={styles.topBar}>
          <button type="button" className={styles.back} onClick={onClose}>
            {ArrowIcon && <ArrowIcon size={20} className={styles.backIcon} />}
            Back
          </button>
          <span className={styles.badge}>V2 · model-viewer</span>
        </div>

        {fromQr && <p className={styles.note}>Opened from your computer. Your song, size and frame came with you.</p>}

        <div className={styles.stage}>
          {viewer}
          {(!ready || !modelSrc) && !loadError && <div className={styles.loading}>Preparing your canvas…</div>}
          {loadError && <div className={styles.loading}>Couldn&apos;t load the 3D viewer. Check your connection and try again.</div>}
          <span className={styles.realSize}>{art.widthIn} × {art.heightIn} in · real size</span>
        </div>

        <div className={styles.ctaWrap}>
          <button type="button" className={styles.primary} onClick={startAr}
            disabled={quickLook ? !usdzUrl || building : (!mvEl || canAr === false || inAr)}>
            {ViewInRoomIcon && <ViewInRoomIcon size={22} />}
            {editHint ? 'View on your wall again' : 'View on your wall'}
          </button>
          {editHint && <p className={styles.small}>Change the size, frame or design below, then view it on your wall again.</p>}
          {canAr === false && <p className={styles.small}>AR isn&apos;t available on this device. Open this page on your phone.</p>}
          {arStatus === 'failed' && <p className={styles.small}>AR couldn&apos;t start. Point at a wall with some detail and try again.</p>}
        </div>

        {/* The customizer: change the song, size and frame before (iPhone) or during (Android) AR */}
        <div className={styles.sheet}>
          <div className={styles.sheetHeader}>{sheetHeader}</div>
          <div ref={scrollRef} className={styles.sheetScroll}>{children}</div>
        </div>
      </div>
    </PanelPortal>
  )
}
