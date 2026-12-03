import type { WallArt } from './ViewInRoom'
import { DEPTH_IN, IN, bodyFaces, frontTexture } from './buildWallArtGlb'

/**
 * View in Room V2, iPhone: the same flat canvas as buildWallArtGlb, written as
 * Apple's USDZ for AR Quick Look — with the anchoring model-viewer leaves out
 * for wall art. "Anchor to a vertical plane" makes Quick Look wait for a wall
 * and hang the art flat on it.
 *
 * In-AR editor: Quick Look takes no buttons of ours, but it plays Apple's
 * tap behaviors (Preliminary_Behavior). So the file holds every size × frame
 * combination, each with a row of size chips and a row of frame chips hung on
 * the wall under the art (drawn like the brand's own buttons and swatches); tapping a chip hides this combination and shows the
 * one it names. Only one is visible at a time.
 *
 * A USDZ is an uncompressed zip: the scene as USDA text first, then the
 * textures, each file's data starting on a 64-byte boundary.
 */

/** Which local axis points out of the wall in Quick Look: +Y (what Quick Look expects, tested on iPhone); 'z' is the old test switch (?qlface=z) */
export type QuickLookFacing = 'z' | 'y'

/** The in-AR editor's choices: every size we sell, and the frame colors (canvas only) */
export interface UsdzEditor {
  sizes: { label: string; widthIn: number; heightIn: number }[]
  sizeIndex: number
  frames: { label: string; hex: string }[] | null
  frameIndex: number
}

const n = (v: number) => (Math.abs(v) < 1e-9 ? 0 : +v.toFixed(5))
const vec = (p: number[]) => `(${p.map(n).join(', ')})`
const list = (ps: number[][]) => `[${ps.map(vec).join(', ')}]`
const rgbOf = (hex: string) => {
  const h = hex.replace('#', '')
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255)
}

// Chips, in meters on the wall: a fixed real size, whatever the art's size
const SIZE_W = 0.085, SIZE_H = 0.036, SWATCH = 0.036, CHIP_GAP = 0.008, ROW_GAP = 0.014, BELOW_ART = 0.045, CHIP_Z = 0.004
// Texture pixels per meter on the wall: sharp from arm's length
const PX_PER_M = 6000

/** The brand's own buttons, colors and font, read off the page, to draw the chips with */
function chipTheme() {
  const el = document.querySelector('[data-theme]') ?? document.body
  const css = getComputedStyle(el)
  const token = (name: string, fallback: string) => css.getPropertyValue(name).trim() || fallback
  return {
    onFill: token('--buttons-primary-background', 'black'),
    onText: token('--buttons-primary-text', 'white'),
    offFill: token('--buttons-secondary-background', 'white'),
    offText: token('--buttons-secondary-text', 'black'),
    border: token('--border-color', 'lightgrey'),
    ring: token('--colors-text', 'black'),
    radius: parseFloat(token('--buttons-secondary-border-radius', '0')) || 0,
    font: token('--font-family-main-regular', css.fontFamily || 'sans-serif'),
  }
}

async function toPng(c: HTMLCanvasElement): Promise<Uint8Array> {
  const blob: Blob | null = await new Promise((r) => c.toBlob(r, 'image/png'))
  if (!blob) throw new Error('texture encode failed')
  return new Uint8Array(await blob.arrayBuffer())
}

function canvas2d(w: number, h: number) {
  const c = document.createElement('canvas')
  c.width = Math.round(w); c.height = Math.round(h)
  const ctx = c.getContext('2d')
  if (!ctx) throw new Error('no 2d context')
  return { c, ctx }
}

/** A size chip, cut like the brand's buttons: filled when it's the current choice, a fine outline when not */
async function sizeChipTexture(label: string, on: boolean): Promise<Uint8Array> {
  const t = chipTheme()
  const w = SIZE_W * PX_PER_M, h = SIZE_H * PX_PER_M
  const { c, ctx } = canvas2d(w, h)
  await document.fonts?.load(`${h * 0.36}px ${t.font}`).catch(() => {})
  const line = h * 0.04
  ctx.fillStyle = on ? t.onFill : t.offFill
  ctx.strokeStyle = on ? t.onFill : t.border
  ctx.lineWidth = line
  ctx.beginPath()
  ctx.roundRect(line / 2, line / 2, w - line, h - line, t.radius * (PX_PER_M / 3780))
  ctx.fill(); ctx.stroke()
  ctx.fillStyle = on ? t.onText : t.offText
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.font = `${h * 0.36}px ${t.font}`
  ctx.fillText(label, w / 2, h / 2 + h * 0.02, w * 0.85)
  return toPng(c)
}

/** A frame swatch, like the page's: a color dot, ringed when it's the current choice. Transparent round it */
async function swatchTexture(hex: string, on: boolean): Promise<Uint8Array> {
  const t = chipTheme()
  const px = SWATCH * PX_PER_M
  const { c, ctx } = canvas2d(px, px)
  const r = px / 2, ring = px * 0.045
  if (on) {
    ctx.strokeStyle = t.ring
    ctx.lineWidth = ring
    ctx.beginPath(); ctx.arc(r, r, r - ring / 2, 0, Math.PI * 2); ctx.stroke()
  }
  ctx.fillStyle = hex
  ctx.beginPath(); ctx.arc(r, r, r - ring * 2.2, 0, Math.PI * 2); ctx.fill()
  // A light color still needs an edge to read on a light wall
  ctx.strokeStyle = t.border
  ctx.lineWidth = px * 0.02
  ctx.stroke()
  return toPng(c)
}

function quadMesh(name: string, x0: number, x1: number, y0: number, y1: number, z: number, material: string): string {
  const pts = [[x0, y0, z], [x1, y0, z], [x1, y1, z], [x0, y1, z]]
  return `
        def Mesh "${name}" (
            prepend apiSchemas = ["MaterialBindingAPI"]
        )
        {
            int[] faceVertexCounts = [4]
            int[] faceVertexIndices = [0, 1, 2, 3]
            normal3f[] normals = ${list(pts.map(() => [0, 0, 1]))} (
                interpolation = "vertex"
            )
            point3f[] points = ${list(pts)}
            texCoord2f[] primvars:st = [(0, 0), (1, 0), (1, 1), (0, 1)] (
                interpolation = "vertex"
            )
            uniform token subdivisionScheme = "none"
            rel material:binding = </Root/Materials/${material}>
        }`
}

function artMeshes(widthIn: number, heightIn: number, material: WallArt['material'], print: string, edge: string): string {
  const W = widthIn * IN, H = heightIn * IN, D = DEPTH_IN[material] * IN
  const x0 = -W / 2, x1 = W / 2, y0 = 0, y1 = H, z0 = 0, z1 = D
  const faces = bodyFaces(x0, x1, y0, y1, z0, z1)
  const bodyPts = faces.flatMap(([corners]) => corners)
  const bodyNor = faces.flatMap(([corners, nrm]) => corners.map(() => nrm))
  return `${quadMesh('Front', x0, x1, y0, y1, z1, print)}

        def Mesh "Body" (
            prepend apiSchemas = ["MaterialBindingAPI"]
        )
        {
            int[] faceVertexCounts = [${faces.map(() => 4).join(', ')}]
            int[] faceVertexIndices = [${bodyPts.map((_, i) => i).join(', ')}]
            normal3f[] normals = ${list(bodyNor)} (
                interpolation = "vertex"
            )
            point3f[] points = ${list(bodyPts)}
            uniform token subdivisionScheme = "none"
            rel material:binding = </Root/Materials/${edge}>
        }`
}

/** Left edges of a centered row of chips */
const rowXs = (count: number, width: number) => {
  const total = count * width + (count - 1) * CHIP_GAP
  return Array.from({ length: count }, (_, i) => -total / 2 + i * (width + CHIP_GAP))
}

function texturedMaterial(name: string, file: string, roughness: number, cutout = false): string {
  return `
        def Material "${name}"
        {
            token outputs:surface.connect = </Root/Materials/${name}/Surface.outputs:surface>

            def Shader "Surface"
            {
                uniform token info:id = "UsdPreviewSurface"
                color3f inputs:diffuseColor.connect = </Root/Materials/${name}/Tex.outputs:rgb>${cutout ? `
                float inputs:opacity.connect = </Root/Materials/${name}/Tex.outputs:a>
                float inputs:opacityThreshold = 0.5` : ''}
                float inputs:roughness = ${roughness}
                float inputs:metallic = 0
                int inputs:useSpecularWorkflow = 0
                token outputs:surface
            }

            def Shader "St"
            {
                uniform token info:id = "UsdPrimvarReader_float2"
                float2 inputs:fallback = (0, 0)
                string inputs:varname = "st"
                float2 outputs:result
            }

            def Shader "Tex"
            {
                uniform token info:id = "UsdUVTexture"
                asset inputs:file = @${file}@
                float2 inputs:st.connect = </Root/Materials/${name}/St.outputs:result>
                token inputs:sourceColorSpace = "sRGB"
                token inputs:wrapS = "clamp"
                token inputs:wrapT = "clamp"
                float3 outputs:rgb${cutout ? `
                float outputs:a` : ''}
            }
        }`
}

function edgeMaterial(name: string, hex: string, metal: boolean): string {
  return `
        def Material "${name}"
        {
            token outputs:surface.connect = </Root/Materials/${name}/Surface.outputs:surface>

            def Shader "Surface"
            {
                uniform token info:id = "UsdPreviewSurface"
                color3f inputs:diffuseColor = ${vec(rgbOf(hex))}
                float inputs:roughness = ${metal ? 0.35 : 0.7}
                float inputs:metallic = ${metal ? 0.6 : 0}
                int inputs:useSpecularWorkflow = 0
                token outputs:surface
            }
        }`
}

const visibility = (name: string, type: 'show' | 'hide', paths: string[]) => `
                def Preliminary_Action "${name}"
                {
                    rel affectedObjects = [${paths.map((p) => `<${p}>`).join(', ')}]
                    double duration = 0
                    token easeType = "none"
                    token info:id = "Visibility"
                    token motionType = "none"
                    double moveDistance = 0
                    token style = "basic"
                    token type = "${type}"
                }`

export async function buildWallArtUsdz(art: WallArt, facing: QuickLookFacing = 'y', editor?: UsdzEditor | null): Promise<Uint8Array> {
  // Without an editor: one combination, the shopper's current one
  const sizes = editor?.sizes.length ? editor.sizes : [{ label: '', widthIn: art.widthIn, heightIn: art.heightIn }]
  const frames = editor?.frames?.length ? editor.frames : [{ label: '', hex: art.edgeHex }]
  const showSizes = !!editor && sizes.length > 1
  const showFrames = !!editor && frames.length > 1
  const curS = showSizes ? editor.sizeIndex : 0
  const curF = showFrames ? editor.frameIndex : 0
  const metal = art.material === 'metal'
  const enc = new TextEncoder()
  const textures: { name: string; data: Uint8Array }[] = []
  const materials: string[] = []

  // The print's texture carries the canvas frame color, so one per frame (all sizes share the 3:4 aspect)
  for (let f = 0; f < frames.length; f++) {
    const file = `textures/print_${f}.png`
    textures.push({ name: file, data: await frontTexture({ ...art, edgeHex: frames[f].hex }) })
    materials.push(texturedMaterial(`Print_${f}`, file, 0.9), edgeMaterial(`Edge_${f}`, frames[f].hex, metal))
  }
  for (const [kind, items, show] of [['Size', sizes, showSizes], ['Frame', frames, showFrames]] as const) {
    if (!show) continue
    for (let i = 0; i < items.length; i++) {
      for (const on of [false, true]) {
        const name = `${kind}${i}_${on ? 'on' : 'off'}`
        const file = `textures/${name}.png`
        const data = kind === 'Frame' ? await swatchTexture((items[i] as { hex: string }).hex, on) : await sizeChipTexture(items[i].label, on)
        textures.push({ name: file, data })
        materials.push(texturedMaterial(name, file, 1, kind === 'Frame'))
      }
    }
  }

  const base = '/Root/Scenes/Scene/WallArt'
  const behaviorsPath = '/Root/Scenes/Scene/Behaviors'
  const statePath = (s: number, f: number) => `${base}/S${s}_F${f}`
  const states: string[] = []
  const behaviors: string[] = []
  const hidden: string[] = []
  let id = 0

  for (let s = 0; s < sizes.length; s++) {
    for (let f = 0; f < frames.length; f++) {
      const path = statePath(s, f)
      if (s !== curS || f !== curF) hidden.push(path)
      const chips: string[] = []
      // Tapping a chip: hide this combination, show the one it names
      const onTap = (chip: string, toS: number, toF: number) => {
        const b = `${behaviorsPath}/Tap_${id++}`
        behaviors.push(`
            def Preliminary_Behavior "${b.split('/').pop()}"
            {
                rel triggers = [<${b}/Trigger>]
                rel actions = [<${b}/Swap>]
                uniform bool exclusive = 0

                def Preliminary_Trigger "Trigger"
                {
                    rel affectedObjects = [<${path}/${chip}>]
                    token info:id = "TapGesture"
                }

                def Preliminary_Action "Swap"
                {
                    rel actions = [<${b}/Hide>, <${b}/Show>]
                    token info:id = "Group"
                    bool loops = 0
                    int performCount = 1
                    token type = "parallel"
                }
${visibility('Hide', 'hide', [path])}
${visibility('Show', 'show', [statePath(toS, toF)])}
            }`)
      }
      let rowTop = -BELOW_ART
      if (showSizes) {
        rowXs(sizes.length, SIZE_W).forEach((x, i) => {
          chips.push(quadMesh(`Size${i}`, x, x + SIZE_W, rowTop - SIZE_H, rowTop, CHIP_Z, `Size${i}_${i === s ? 'on' : 'off'}`))
          if (i !== s) onTap(`Size${i}`, i, f)
        })
        rowTop -= SIZE_H + ROW_GAP
      }
      if (showFrames) {
        rowXs(frames.length, SWATCH).forEach((x, i) => {
          chips.push(quadMesh(`Frame${i}`, x, x + SWATCH, rowTop - SWATCH, rowTop, CHIP_Z, `Frame${i}_${i === f ? 'on' : 'off'}`))
          if (i !== f) onTap(`Frame${i}`, s, i)
        })
      }
      states.push(`
        def Xform "S${s}_F${f}"
        {${artMeshes(sizes[s].widthIn, sizes[s].heightIn, art.material, `Print_${f}`, `Edge_${f}`)}
${chips.join('\n')}
        }`)
    }
  }

  // Every combination but the current one starts hidden
  if (hidden.length) {
    behaviors.unshift(`
            def Preliminary_Behavior "HideOnStart"
            {
                rel triggers = [<${behaviorsPath}/HideOnStart/Trigger>]
                rel actions = [<${behaviorsPath}/HideOnStart/Hide>]
                uniform bool exclusive = 0

                def Preliminary_Trigger "Trigger"
                {
                    token info:id = "SceneTransition"
                    token type = "enter"
                }
${visibility('Hide', 'hide', hidden)}
            }`)
  }

  // Front out of +Y instead of +Z: turn -90° about X (USD matrices are row-vector)
  const turn = facing === 'y'
    ? `
            matrix4d xformOp:transform = ((1, 0, 0, 0), (0, 0, -1, 0), (0, 1, 0, 0), (0, 0, 0, 1))
            uniform token[] xformOpOrder = ["xformOp:transform"]`
    : ''

  const usda = `#usda 1.0
(
    customLayerData = {
        string creator = "Tenengroup View in Room"
    }
    defaultPrim = "Root"
    metersPerUnit = 1
    upAxis = "Y"
)

def Xform "Root"
{
    def Scope "Scenes" (
        kind = "sceneLibrary"
    )
    {
        def Xform "Scene" (
            prepend apiSchemas = ["Preliminary_AnchoringAPI"]
            customData = {
                bool preliminary_collidesWithEnvironment = 0
                string sceneName = "Scene"
            }
            sceneName = "Scene"
        )
        {
            token preliminary:anchoring:type = "plane"
            token preliminary:planeAnchoring:alignment = "vertical"

            def Xform "WallArt"
            {${turn}
${states.join('\n')}
            }

            def Scope "Behaviors"
            {${behaviors.join('\n')}
            }
        }
    }

    def Scope "Materials"
    {${materials.join('\n')}
    }
}
`

  return zipUsdz([{ name: 'scene.usda', data: enc.encode(usda) }, ...textures])
}

// ── A stored (uncompressed) zip, each file's data aligned to 64 bytes, as USDZ requires ──

const CRC_TABLE = (() => {
  const t = new Uint32Array(256)
  for (let i = 0; i < 256; i++) {
    let c = i
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    t[i] = c >>> 0
  }
  return t
})()

function crc32(data: Uint8Array): number {
  let c = 0xffffffff
  for (let i = 0; i < data.length; i++) c = CRC_TABLE[(c ^ data[i]) & 255] ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}

function zipUsdz(files: { name: string; data: Uint8Array }[]): Uint8Array {
  const enc = new TextEncoder()
  const parts: Uint8Array[] = []
  const central: Uint8Array[] = []
  let offset = 0

  for (const f of files) {
    const name = enc.encode(f.name)
    const crc = crc32(f.data)
    // Pad the extra field so the data starts on a 64-byte boundary (an extra field is at least 4 bytes)
    let pad = (64 - ((offset + 30 + name.length) % 64)) % 64
    if (pad > 0 && pad < 4) pad += 64

    const local = new Uint8Array(30 + name.length + pad)
    const lv = new DataView(local.buffer)
    lv.setUint32(0, 0x04034b50, true)
    lv.setUint16(4, 20, true)
    lv.setUint16(12, 0x21, true) // date: 1980-01-01
    lv.setUint32(14, crc, true)
    lv.setUint32(18, f.data.length, true)
    lv.setUint32(22, f.data.length, true)
    lv.setUint16(26, name.length, true)
    lv.setUint16(28, pad, true)
    local.set(name, 30)
    if (pad > 0) {
      lv.setUint16(30 + name.length, 0x1986, true) // padding block id
      lv.setUint16(32 + name.length, pad - 4, true)
    }

    const cd = new Uint8Array(46 + name.length)
    const cv = new DataView(cd.buffer)
    cv.setUint32(0, 0x02014b50, true)
    cv.setUint16(4, 20, true)
    cv.setUint16(6, 20, true)
    cv.setUint16(14, 0x21, true)
    cv.setUint32(16, crc, true)
    cv.setUint32(20, f.data.length, true)
    cv.setUint32(24, f.data.length, true)
    cv.setUint16(28, name.length, true)
    cv.setUint32(42, offset, true)
    cd.set(name, 46)

    parts.push(local, f.data)
    central.push(cd)
    offset += local.length + f.data.length
  }

  const cdSize = central.reduce((s, c) => s + c.length, 0)
  const end = new Uint8Array(22)
  const ev = new DataView(end.buffer)
  ev.setUint32(0, 0x06054b50, true)
  ev.setUint16(8, files.length, true)
  ev.setUint16(10, files.length, true)
  ev.setUint32(12, cdSize, true)
  ev.setUint32(16, offset, true)

  const out = new Uint8Array(offset + cdSize + end.length)
  let at = 0
  for (const p of [...parts, ...central, end]) { out.set(p, at); at += p.length }
  return out
}
