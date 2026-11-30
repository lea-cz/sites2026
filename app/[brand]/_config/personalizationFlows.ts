import type { BrandKey } from './brands'

/**
 * The personalization flows. Each one lives on one URL per theme (switching
 * theme in the header swaps the product along).
 *
 * The earlier two, listed on /[brand]/flows:
 *   simple   /[brand]/product/simple-personalization — the single-name necklace:
 *            the live preview's V2 (gallery preview + new layout), the gallery
 *            first on mobile
 *   custom   /[brand]/product/custom-personalization — jewelry with several
 *            options driving the preview (initials and stones, names and
 *            diamonds) and LAL's Music Memories; everything on the page
 *
 * The final three, listed on /[brand]/final-flows. Every theme, and each one
 * takes simple and complex products alike: however many options a product
 * has, the flow stays the same.
 *   v1       /[brand]/product/final-flow/v1 — Simple Personalization's layout:
 *            gallery first, sticky on mobile while the shopper fills the form
 *   v2       /[brand]/product/final-flow/v2 — V1 with the breadcrumbs, name,
 *            price and reviews above the gallery on mobile (the live preview's V2)
 *   v3       /[brand]/product/final-flow/v3 — Custom Personalization's Option 1
 *            as OAL had it: the gallery scrolls away and the preview docks at the
 *            top once the shopper's own design comes in
 *   poc      /[brand]/product/final-flow/poc — Final-Poc: V2 with its switch
 *            fixed to B2, restyled (the choice in view filled black; Gallery
 *            with an image icon)
 *   phase2   Final-Poc, duplicated as the base for Phase 2 (the personalized
 *            preview in full screen, each part of the necklace customizable).
 *            One URL per product, not under final-flow — OAL only for now:
 *              /oal/product/inez-initial     — Inez Initial Necklace
 *              /oal/product/inez-with-heart  — Inez Initial Heart Necklace
 *
 * Only the themes a flow has been built for appear in the header's theme
 * dropdown on its pages.
 */
export type PersonalizationFlow = 'simple' | 'custom' | FinalFlow
export type FinalFlow = 'v1' | 'v2' | 'v3' | 'poc' | 'phase2'

export const FINAL_FLOWS: FinalFlow[] = ['v1', 'v2', 'v3', 'poc', 'phase2']
/** V2 and the Final-Poc built on it: the header above the gallery, the preview / photos switch */
export const isV2Flow = (flow: string | undefined) => flow === 'v2' || isPocFlow(flow)
/** Final-Poc and Phase 2 (a duplicate of it, the base for the full-screen preview) */
export const isPocFlow = (flow: string | undefined) => flow === 'poc' || flow === 'phase2'
export const isFinalFlow = (flow: string | undefined): flow is FinalFlow => FINAL_FLOWS.includes(flow as FinalFlow)

const ALL_BRANDS: BrandKey[] = ['oal', 'tgr', 'lal', 'ib', 'mnn']

export const PERSONALIZATION_FLOWS: Record<PersonalizationFlow, { segment: string; label: string; brands: BrandKey[] }> = {
  simple: { segment: 'simple-personalization', label: 'Simple Personalization', brands: ['oal', 'tgr', 'ib', 'mnn'] },
  custom: { segment: 'custom-personalization', label: 'Custom Personalization', brands: ['oal', 'tgr', 'lal'] },
  v1: { segment: 'final-flow/v1', label: 'Flow V1', brands: ALL_BRANDS },
  v2: { segment: 'final-flow/v2', label: 'Flow V2', brands: ALL_BRANDS },
  v3: { segment: 'final-flow/v3', label: 'Flow V3', brands: ALL_BRANDS },
  poc: { segment: 'final-flow/poc', label: 'Final-Poc', brands: ALL_BRANDS },
  // Its products each have a URL of their own (PHASE2_PRODUCTS); the segment is the first's
  phase2: { segment: 'inez-initial', label: 'Phase 2', brands: ['oal'] },
}

/** Phase 2's products: URL slug → product id (OAL Inez Initial, Inez Initial Heart). Any change to Phase 2 applies to all of them. */
export const PHASE2_PRODUCTS: Record<string, number> = { 'inez-initial': 9, 'inez-with-heart': 27 }
const phase2SlugFor = (productId: number) => Object.keys(PHASE2_PRODUCTS).find((slug) => PHASE2_PRODUCTS[slug] === productId)

/**
 * A flow page's URL: the theme's flow product, or (custom, the final flows)
 * any product under it. Phase 2: the product's own URL; a product not in
 * Phase 2 (a Best Sellers link) opens in Final-Poc.
 */
export const flowPath = (brand: BrandKey, flow: PersonalizationFlow, productId?: number): string => {
  if (flow === 'phase2') {
    if (productId === undefined) return `/${brand}/product/${PERSONALIZATION_FLOWS.phase2.segment}`
    const slug = phase2SlugFor(productId)
    return slug ? `/${brand}/product/${slug}` : flowPath(brand, 'poc', productId)
  }
  return `/${brand}/product/${PERSONALIZATION_FLOWS[flow].segment}${productId !== undefined ? `/${productId}` : ''}`
}

/** Which flow a path is on, and the product id when the URL names one. */
export function personalizationFlowOf(pathname: string): { flow: PersonalizationFlow; productId?: number } | undefined {
  const p2 = /\/product\/([a-z-]+)\/?$/.exec(pathname)
  if (p2 && Object.hasOwn(PHASE2_PRODUCTS, p2[1])) return { flow: 'phase2', productId: PHASE2_PRODUCTS[p2[1]] }
  const m = /\/product\/(simple-personalization|custom-personalization|final-flow\/(?:v[123]|poc))(?:\/(\d+))?\/?$/.exec(pathname)
  if (!m) return undefined
  const flow = (Object.keys(PERSONALIZATION_FLOWS) as PersonalizationFlow[]).find((f) => PERSONALIZATION_FLOWS[f].segment === m[1])!
  return { flow, productId: m[2] ? Number(m[2]) : undefined }
}
