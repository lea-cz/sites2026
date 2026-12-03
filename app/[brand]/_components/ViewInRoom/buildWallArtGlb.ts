import { Document, WebIO } from '@gltf-transform/core'
import type { WallArt } from './ViewInRoom'

/**
 * View in Room V2: the shopper's canvas as a flat 3D model (GLB), built in
 * the browser at its real size, for Google model-viewer.
 *
 * One box, in meters: the print on the front face (with the frame drawn round
 * it in the texture), the frame / edge color on the sides and back. The back
 * sits at z = 0 and the front faces +Z, the way model-viewer hangs a model
 * with ar-placement="wall".
 */

export const IN = 0.0254
// How far the piece stands off the wall, in inches
export const DEPTH_IN: Record<WallArt['material'], number> = { canvas: 1.5, metal: 0.75, acrylic: 0.75 }
// Long side of the texture, in pixels
const TEX_PX = 1024

/** sRGB hex → linear RGBA, as glTF wants a base color factor */
function linearRgba(hex: string): [number, number, number, number] {
  const n = parseInt(hex.replace('#', ''), 16)
  const c = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => {
    const s = v / 255
    return s <= 0.04045 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4)
  })
  return [c[0], c[1], c[2], 1]
}

/** The front face: the frame (canvas) or a hairline edge, then the artwork inside it */
export async function frontTexture(art: WallArt): Promise<Uint8Array> {
  const aspect = art.widthIn / art.heightIn
  const w = aspect >= 1 ? TEX_PX : Math.round(TEX_PX * aspect)
  const h = aspect >= 1 ? Math.round(TEX_PX / aspect) : TEX_PX
  const c = document.createElement('canvas')
  c.width = w; c.height = h
  const ctx = c.getContext('2d')
  if (!ctx) throw new Error('no 2d context')
  ctx.fillStyle = art.edgeHex
  ctx.fillRect(0, 0, w, h)
  // Same proportions as View in Room V1: a canvas's frame is 6% of its width
  const edge = art.material === 'canvas' ? Math.max(2, w * 0.06) : 2
  if (art.src) {
    const img = new Image()
    img.src = art.src
    await img.decode()
    ctx.drawImage(img, edge, edge, w - edge * 2, h - edge * 2)
  }
  const blob: Blob | null = await new Promise((r) => c.toBlob(r, 'image/png'))
  if (!blob) throw new Error('texture encode failed')
  return new Uint8Array(await blob.arrayBuffer())
}

/** Sides and back: the frame / edge color. Each face: 4 corners (counter-clockwise from outside) + normal */
export function bodyFaces(x0: number, x1: number, y0: number, y1: number, z0: number, z1: number): [number[][], number[]][] {
  return [
    [[[x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1]], [1, 0, 0]],   // right
    [[[x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]], [-1, 0, 0]],  // left
    [[[x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0]], [0, 1, 0]],   // top
    [[[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]], [0, -1, 0]],  // bottom
    [[[x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0]], [0, 0, -1]],  // back
  ]
}

export async function buildWallArtGlb(art: WallArt): Promise<Uint8Array> {
  const W = art.widthIn * IN, H = art.heightIn * IN, D = DEPTH_IN[art.material] * IN
  const x0 = -W / 2, x1 = W / 2, y0 = 0, y1 = H, z0 = 0, z1 = D

  const doc = new Document()
  const buffer = doc.createBuffer()
  const f32 = (type: 'VEC2' | 'VEC3', a: number[]) => doc.createAccessor().setType(type).setArray(new Float32Array(a)).setBuffer(buffer)
  const u16 = (a: number[]) => doc.createAccessor().setType('SCALAR').setArray(new Uint16Array(a)).setBuffer(buffer)

  // Front face: textured
  const front = doc.createPrimitive()
    .setAttribute('POSITION', f32('VEC3', [x0, y0, z1, x1, y0, z1, x1, y1, z1, x0, y1, z1]))
    .setAttribute('NORMAL', f32('VEC3', [0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1]))
    .setAttribute('TEXCOORD_0', f32('VEC2', [0, 1, 1, 1, 1, 0, 0, 0]))
    .setIndices(u16([0, 1, 2, 0, 2, 3]))

  const faces = bodyFaces(x0, x1, y0, y1, z0, z1)
  const pos: number[] = [], nor: number[] = [], idx: number[] = []
  faces.forEach(([corners, n], i) => {
    corners.forEach((p) => { pos.push(...p); nor.push(...n) })
    const b = i * 4
    idx.push(b, b + 1, b + 2, b, b + 2, b + 3)
  })
  const body = doc.createPrimitive()
    .setAttribute('POSITION', f32('VEC3', pos))
    .setAttribute('NORMAL', f32('VEC3', nor))
    .setIndices(u16(idx))

  const texture = doc.createTexture('artwork').setImage(await frontTexture(art)).setMimeType('image/png')
  front.setMaterial(doc.createMaterial('print').setBaseColorTexture(texture).setRoughnessFactor(0.9).setMetallicFactor(0))
  body.setMaterial(doc.createMaterial('edge').setBaseColorFactor(linearRgba(art.edgeHex))
    .setRoughnessFactor(art.material === 'metal' ? 0.35 : 0.7).setMetallicFactor(art.material === 'metal' ? 0.6 : 0))

  const mesh = doc.createMesh('wall-art').addPrimitive(front).addPrimitive(body)
  doc.createScene('scene').addChild(doc.createNode('wall-art').setMesh(mesh))
  return new WebIO().writeBinary(doc)
}
