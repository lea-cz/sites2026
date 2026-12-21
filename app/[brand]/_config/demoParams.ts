/**
 * Query parameters that describe a checkout demo configuration.
 *
 * The prototype's scenario switches live in the URL rather than in component
 * state so a specific configuration can be sent to a reviewer as a link —
 * and so the variant survives the page refresh that the error state's own
 * call to action asks for.
 *
 *   ?gifting=v2&items=3&state=error
 */

import { FLOWS, DEFAULT_FLOW, type Flow } from './flow'

export const GIFTING_VARIANTS = ['v1', 'v2', 'v3', 'v4'] as const

export type GiftingVariant = (typeof GIFTING_VARIANTS)[number]

/** The flow that shipped first; absent parameter means this one. */
export const DEFAULT_GIFTING_VARIANT: GiftingVariant = 'v1'

export const FLOW_PARAM            = 'flow'
export const WARRANTY_PARAM        = 'warranty'
export const GIFTING_VARIANT_PARAM = 'gifting'
export const CART_SIZE_PARAM       = 'items'
export const STATE_PARAM           = 'state'

/** Cart sizes the demo can be switched between. */
export const DEMO_CART_SIZES = [1, 2, 3] as const

/**
 * Lime and Lou offers three gifting versions, not four: its V1 and V2 both run
 * the shared V2 flow (gift note first, on-page panel) and its V3 the shared V3
 * flow (gift note first, side panel). The URL keeps the button's number; this
 * maps it to the flow that number means on the brand.
 */
const GIFTING_VARIANT_MAP: Record<string, Partial<Record<GiftingVariant, GiftingVariant>>> = {
  lal: { v1: 'v2', v2: 'v2', v3: 'v3', v4: 'v3' },
}

/** The switcher's buttons on a brand. */
export function giftingVariantsFor(brand: string): readonly GiftingVariant[] {
  return brand === 'lal' ? (['v1', 'v2', 'v3'] as const) : GIFTING_VARIANTS
}

/** The button a URL variant highlights on a brand (LAL has no V4: it shows as V3). */
export function giftingButtonFor(brand: string, variant: GiftingVariant): GiftingVariant {
  return giftingVariantsFor(brand).includes(variant) ? variant : 'v3'
}

/** The flow a URL variant runs on a brand. */
export function resolveGiftingVariant(brand: string, variant: GiftingVariant): GiftingVariant {
  return GIFTING_VARIANT_MAP[brand]?.[variant] ?? variant
}

/** Gifting V2's "Which items" step: layout alternatives for comparison. */
export const PICKER_LAYOUT_PARAM = 'picker'
export const PICKER_LAYOUTS = ['cards', 'rows', 'tiles', 'all'] as const
export type PickerLayoutKey = (typeof PICKER_LAYOUTS)[number]
export const PICKER_LAYOUT_LABELS: Record<PickerLayoutKey, string> = {
  cards: 'Cards (scroll)',
  rows:  'Rows',
  tiles: 'Tiles',
  all:   'Select all',
}

export function readPickerLayout(params: { get(key: string): string | null }): PickerLayoutKey {
  const raw = params.get(PICKER_LAYOUT_PARAM)?.toLowerCase()
  return PICKER_LAYOUTS.includes(raw as PickerLayoutKey) ? (raw as PickerLayoutKey) : 'rows'
}

/** The warranty add-on — hidden, or one of its two designs — owned by the floating cart's control. */
export const WARRANTY_VARIANTS = ['hidden', 'v1', 'v2'] as const

export type WarrantyVariant = (typeof WARRANTY_VARIANTS)[number]

export const DEFAULT_WARRANTY_VARIANT: WarrantyVariant = 'hidden'

interface ReadableParams {
  get(name: string): string | null
}

export function readFlow(params: ReadableParams): Flow {
  const raw = Number(params.get(FLOW_PARAM))
  return FLOWS.includes(raw as Flow) ? (raw as Flow) : DEFAULT_FLOW
}

export function readWarrantyVariant(params: ReadableParams): WarrantyVariant {
  const raw = params.get(WARRANTY_PARAM)?.toLowerCase()
  return WARRANTY_VARIANTS.includes(raw as WarrantyVariant)
    ? (raw as WarrantyVariant)
    : DEFAULT_WARRANTY_VARIANT
}

export function readGiftingVariant(params: ReadableParams): GiftingVariant {
  const raw = params.get(GIFTING_VARIANT_PARAM)?.toLowerCase()
  return GIFTING_VARIANTS.includes(raw as GiftingVariant)
    ? (raw as GiftingVariant)
    : DEFAULT_GIFTING_VARIANT
}

/**
 * The cart size the URL asks for, or null when it says nothing — in which case
 * whatever is already in the bag stands, as it did before the parameter existed.
 */
export function readCartSize(params: ReadableParams): number | null {
  const raw = Number(params.get(CART_SIZE_PARAM))
  return DEMO_CART_SIZES.includes(raw as (typeof DEMO_CART_SIZES)[number]) ? raw : null
}

export function readIsErrorState(params: ReadableParams): boolean {
  return params.get(STATE_PARAM) === 'error'
}

/**
 * The sale preview: one line in the bag marked down, and the saving carried
 * into every order summary. Shares the `state` key with the error preview —
 * both answer "show me this page in a particular state" — and the two are
 * mutually exclusive by construction, since one key holds one value.
 */
export function readIsSaleState(params: ReadableParams): boolean {
  return params.get(STATE_PARAM) === 'sale'
}

/**
 * The outdated-items preview: some bag lines no longer match their product,
 * so checkout opens the popup and blocks payment until each is fixed or
 * removed. Same `state` key, so it excludes the error and sale previews.
 */
export function readIsOutdatedState(params: ReadableParams): boolean {
  return params.get(STATE_PARAM) === 'outdated'
}

/**
 * The out-of-stock preview: one line in the bag is no longer available, so
 * checkout leads with the unavailable-items alert and payment waits until it
 * is removed. Same `state` key as the other previews.
 */
export function readIsOosState(params: ReadableParams): boolean {
  return params.get(STATE_PARAM) === 'oos'
}

/**
 * How many lines are out of stock (`?oos=two`), read alongside `?state=oos`.
 * The bag always keeps one line in stock past them, so there is still
 * something to pay for once they are removed.
 */
export const OOS_SCENARIO_PARAM = 'oos'
export const OOS_SCENARIOS = ['one', 'two'] as const
export type OosScenario = (typeof OOS_SCENARIOS)[number]
export const DEFAULT_OOS_SCENARIO: OosScenario = 'one'

export const OOS_SCENARIO_LABELS: Record<OosScenario, string> = {
  one: '1 unavailable',
  two: '2 unavailable',
}

/** Out-of-stock lines per scenario — always the first ones in the bag. */
export function oosScenarioCount(scenario: OosScenario): number {
  return scenario === 'two' ? 2 : 1
}

/** The bag a scenario pins: its out-of-stock lines, plus one in stock. */
export function oosScenarioSize(scenario: OosScenario): number {
  return oosScenarioCount(scenario) + 1
}

export function readOosScenario(params: ReadableParams): OosScenario {
  const raw = params.get(OOS_SCENARIO_PARAM)
  return OOS_SCENARIOS.includes(raw as OosScenario) ? (raw as OosScenario) : DEFAULT_OOS_SCENARIO
}

/**
 * Track My Order previews three outcomes rather than two, so it reads the
 * same key for a value rather than a flag. `readIsErrorState` stays as it is
 * for checkout, which only knows "error" — a `duplicate` there reads as no
 * error at all, which is the right answer for a page with no such state.
 */
export const TRACK_ORDER_STATES = ['default', 'error', 'duplicate'] as const

export type TrackOrderState = (typeof TRACK_ORDER_STATES)[number]

export function readTrackOrderState(params: ReadableParams): TrackOrderState {
  const value = params.get(STATE_PARAM)
  return value === 'error' || value === 'duplicate' ? value : 'default'
}

/**
 * The nested items Drawer demo: the products that show it — product 15 on
 * every brand, and product 18 on OAL — and how many companion products its
 * drawer holds (`?charms=6`).
 */
export function isNestedDrawerProduct(brand: string, productId: number): boolean {
  return productId === 15 || (brand === 'oal' && productId === 18)
}

/**
 * The PDP's personalize-flow demos — TGR products only, while the flows are
 * being finalised. "Price-setting choices" are the metal, and the diamond
 * shape on products that have one: they stay on the page, since they move the
 * price; the panels hold only the personalisation.
 */
export type PersonalizeFlow =
  /** The page keeps the price-setting choices; a sticky Add to Bag opens the
   *  personalisation, and a second necklace at 50% off, in the Quick Add panel. */
  | { kind: 'two-step'; fields: PersonalizeFields; diamondShape?: DiamondSetting }
  /** The full form stays on the page; the sticky Add to Bag opens just the
   *  personalisation, mirrored with the page. */
  | { kind: 'shortcut' }
  /** The page keeps the price-setting choices; "Add Personalization" (above
   *  Add to Bag, which adds without it) opens the personalisation to save. */
  | { kind: 'save'; fields: PersonalizeFields; diamondShape?: DiamondSetting }
  /** The page keeps only the metal, as a standard-image carousel; "Personalize
   *  Now" opens the rest — diamond shape, personalisation, the 50% offer — in
   *  the Quick Add panel, its gallery included. */
  | {
      kind: 'personalize-now'
      fields: PersonalizeFields
      diamondShape?: DiamondSetting
      /** The page's CTA (and sticky bars). Defaults to "Personalize Now". */
      cta?: string
      /** The panel's Add to Bag carries the bag total after an em dash. Defaults to true. */
      panelTotal?: boolean
    }

/** `names`: a number-of-names selector and a field per name. `inscription`: one engraving field. */
export type PersonalizeFields = 'names' | 'inscription'

/** A diamond shape to pick: `true` — one of the shapes; `'optional'` — the shapes, then "None", the default. */
export type DiamondSetting = boolean | 'optional'

export function personalizeFlowFor(brand: string, productId: number): PersonalizeFlow | undefined {
  if (brand !== 'tgr') return undefined
  switch (productId) {
    case 4:  return { kind: 'personalize-now', fields: 'names', diamondShape: 'optional', cta: 'Personalize & Add to Bag', panelTotal: false }
    case 5:  return { kind: 'shortcut' }
    case 9:  return { kind: 'personalize-now', fields: 'inscription', diamondShape: true }
    case 10: return { kind: 'save', fields: 'inscription', diamondShape: true }
    default: return undefined
  }
}

export const NESTED_DRAWER_PARAM = 'charms'
export const NESTED_DRAWER_COUNTS = [2, 3, 4, 5, 6, 7, 8, 9, 10] as const
export const DEFAULT_NESTED_DRAWER_COUNT = 3

export function readNestedDrawerCount(params: ReadableParams): number {
  const raw = Number(params.get(NESTED_DRAWER_PARAM))
  return NESTED_DRAWER_COUNTS.includes(raw as (typeof NESTED_DRAWER_COUNTS)[number])
    ? raw
    : DEFAULT_NESTED_DRAWER_COUNT
}

/**
 * Whether the drawer's PDP trigger shows its optional description line under
 * the heading (`?desc=hide`).
 */
export const NESTED_DESCRIPTION_PARAM = 'desc'
export const NESTED_DESCRIPTION_STATES = ['show', 'hide'] as const

export type NestedDescriptionState = (typeof NESTED_DESCRIPTION_STATES)[number]

export const DEFAULT_NESTED_DESCRIPTION_STATE: NestedDescriptionState = 'show'

export function readNestedDescriptionState(params: ReadableParams): NestedDescriptionState {
  const raw = params.get(NESTED_DESCRIPTION_PARAM)
  return NESTED_DESCRIPTION_STATES.includes(raw as NestedDescriptionState)
    ? (raw as NestedDescriptionState)
    : DEFAULT_NESTED_DESCRIPTION_STATE
}

/**
 * A path with the current demo configuration attached.
 *
 * Every internal step has to carry these forward: the whole point is that one
 * link is one configuration, and losing them mid-journey silently resets the
 * prototype to its defaults.
 */
export function withDemoParams(path: string, params: ReadableParams & { toString(): string }): string {
  const query = params.toString()
  return query ? `${path}?${query}` : path
}

// ─── Live-preview gallery layout ──────────────────────────────────────────────

/**
 * Demo control for template PDPs: which desktop gallery the page draws
 * (`?gallery=overlay`). Without it, the page uses its template's
 * `gallery.desktop`. Mobile is always the carousel.
 */
export const GALLERY_PARAM = 'gallery'

export const GALLERY_LAYOUTS = [
  { value: 'thumbnails', display: 'sideScroll',    label: 'Side thumbnails' },
  { value: 'hero-grid-photo', display: 'heroGridPhotoFirst', label: 'Hero + grid (photo first)' },
  { value: 'overlay',    display: 'overlayThumbs', label: 'Overlay thumbnails' },
] as const

export type GalleryLayout = (typeof GALLERY_LAYOUTS)[number]

export function readGalleryLayout(params: ReadableParams): GalleryLayout | undefined {
  const raw = params.get(GALLERY_PARAM)
  return GALLERY_LAYOUTS.find((l) => l.value === raw)
}

// ─── Live-preview personalization placement ───────────────────────────────────

/**
 * Demo control for template PDPs: personalize on the page, or behind a
 * "Personalize" row that opens a panel (`?personalize=panel`) — a bottom sheet
 * on mobile, a drawer from the right on desktop. Unset, the page follows its
 * template's own flow.
 */
/**
 * Template PDPs: the nested item — a second of the same necklace at 50% off,
 * shown just above Add to Bag (`?nested=on`). Off by default.
 */
export const NESTED_ITEM_PARAM = 'nested'
export const NESTED_ITEM_STATES = [
  { value: 'off', label: 'Off' },
  { value: 'on',  label: 'On' },
] as const

/** Off unless the link turns it on — or, where `defaultOn` (the final live preview), on unless it turns it off. */
export function readNestedItemOn(params: ReadableParams, defaultOn = false): boolean {
  const v = params.get(NESTED_ITEM_PARAM)
  return v === 'on' || (defaultOn && v !== 'off')
}

/**
 * Template PDPs: how the material picker draws — the standard carousel tiles
 * (swatch, name, price) or the carousel's standard image-only tiles (swatches
 * alone, the picked one named beside the label) (`?material=image`).
 */
export const MATERIAL_DISPLAY_PARAM = 'material'
export const MATERIAL_DISPLAYS = [
  { value: 'carousel', label: 'Carousel' },
  { value: 'image',    label: 'Carousel – Standard image only' },
] as const
export type MaterialDisplay = (typeof MATERIAL_DISPLAYS)[number]['value']

/** OAL opens on the image-only tiles; every other brand on the carousel. */
export const defaultMaterialDisplay = (brand: string): MaterialDisplay => (brand === 'oal' ? 'image' : 'carousel')

export function readMaterialDisplay(params: ReadableParams, brand = ''): MaterialDisplay {
  const raw = params.get(MATERIAL_DISPLAY_PARAM)
  return MATERIAL_DISPLAYS.find((d) => d.value === raw)?.value ?? defaultMaterialDisplay(brand)
}

/**
 * The final flows, LAL (Music Memories): the options in two tabs —
 * Personalize, then Frame Options — or all in one longer form (`?steps=single`).
 * Tabs by default.
 */
export const STEPS_LAYOUT_PARAM = 'steps'
export const STEPS_LAYOUTS = [
  { value: 'tabs',   label: 'Tabs – Personalize, then Frame Options' },
  { value: 'single', label: 'Single – every option in one form' },
] as const
export type StepsLayout = (typeof STEPS_LAYOUTS)[number]['value']

export function readStepsLayout(params: ReadableParams): StepsLayout {
  const raw = params.get(STEPS_LAYOUT_PARAM)
  return STEPS_LAYOUTS.find((l) => l.value === raw)?.value ?? 'tabs'
}

/**
 * The final flows: the promo topline — the marketing bar under the header —
 * shown, sticky at the top of the screen (`?topline=sticky`), or hidden
 * (`?topline=hide`). Shown by default.
 */
export const TOPLINE_PARAM = 'topline'
export const TOPLINE_PROMO = '20% Off Everything with code WINTER20'

/** `show`: scrolls away with the header; `sticky`: stays at the top of the
 *  screen (the sticky gallery below it); `hide`: not there. */
export const TOPLINE_MODES = [
  { value: 'show',   label: 'On – scrolls away' },
  { value: 'sticky', label: 'Sticky – stays at the top' },
  { value: 'hide',   label: 'Off' },
] as const
export type ToplineMode = (typeof TOPLINE_MODES)[number]['value']

export function readToplineMode(params: ReadableParams): ToplineMode {
  const raw = params.get(TOPLINE_PARAM)
  return TOPLINE_MODES.find((m) => m.value === raw)?.value ?? 'show'
}

/**
 * Final-Poc and V3 on desktop: the gallery's layout (`?dgallery=hero`).
 * `grid`: the photos two across, the preview growing in above them once the
 * shopper types; `hero`: the first image in focus, full width, the rest two
 * across below it (the preview takes the first image's place).
 */
export const DESKTOP_GALLERY_PARAM = 'dgallery'

export const DESKTOP_GALLERY_MODES = [
  { value: 'grid', label: '2-column grid – the preview grows in on top' },
  { value: 'hero', label: 'First image in focus – the rest below' },
] as const
export type DesktopGalleryMode = (typeof DESKTOP_GALLERY_MODES)[number]['value']

export function readDesktopGallery(params: ReadableParams): DesktopGalleryMode {
  const raw = params.get(DESKTOP_GALLERY_PARAM)
  return DESKTOP_GALLERY_MODES.find((m) => m.value === raw)?.value ?? 'grid'
}

/**
 * The final flow V2 on mobile: how the shopper switches between their
 * personalization (the preview, which doesn't swipe) and the product's photos
 * (`?switch=text`). `pill` (A): a full-width switch under the image; `text`
 * (B): the pagination row itself — "Your Personalization | Photos", the word
 * Photos opening into the dots; `stack` (B2): B's switch always holding both
 * choices, on the image's bottom edge, the dots above it; `link` (D): the pagination row folds into
 * one "View Photos" link on the preview, and opens back into the dots with a
 * wand first, to go back; `thumbs` (E): no swipe — the preview (the sample
 * name until the shopper types) as the main image, thumbnails under it to
 * tap between it and the photos. Pill by default.
 */
export const GALLERY_SWITCH_PARAM = 'switch'
export const GALLERY_SWITCHES = [
  { value: 'pill', label: 'A – Full-width switch under the image' },
  { value: 'text', label: 'B – Text in the pagination row' },
  { value: 'stack', label: 'B2 – Switch always both, dots above it' },
  { value: 'link', label: 'D – View Photos link; wand back' },
  { value: 'thumbs', label: 'E – Preview first, thumbnails to switch' },
] as const
export type GallerySwitch = (typeof GALLERY_SWITCHES)[number]['value']

export function readGallerySwitch(params: ReadableParams): GallerySwitch {
  const raw = params.get(GALLERY_SWITCH_PARAM)
  return GALLERY_SWITCHES.find((s) => s.value === raw)?.value ?? 'pill'
}

export const PERSONALIZE_PARAM = 'personalize'

export const PERSONALIZE_PLACEMENTS = [
  // V1: personalization behind the Personalize row; the panel saves it into the gallery
  { value: 'panel',    label: 'V1', description: 'Current layout', desktopNote: undefined },
  // V2: every field on the page, the preview in the gallery; on mobile the
  // breadcrumbs, title, price and reviews sit above the gallery (the new layout)
  // On desktop V2 and V3 are one layout (every field inline) — the menu says so there
  { value: 'page',     label: 'V2', description: 'Gallery Preview + New Layout', desktopNote: 'Desktop: same as V3' },
  // V3 (mobile): the fields stay on the page; tapping the name opens the panel, already typing
  { value: 'panel-v3', label: 'V3', description: 'Text field opens panel', desktopNote: 'Desktop: same as V2' },
  // V4: one CTA on the page (Personalize Now); the panel adds to bag itself — no Save step
  { value: 'panel-c',  label: 'V4', description: 'Personalize Now', desktopNote: undefined },
  // V5: the Music Memories two-step flow for jewelry — Personalize (the name),
  // then Customize (material, chain, add-ons) and Add to bag; a sheet on
  // mobile, the same tabs inline on desktop
  { value: 'jewelry',  label: 'V5', description: 'Jewelry', desktopNote: undefined },
  // V6: V5 with the steps already open on desktop — no entry card, no Back;
  // the gallery takes the live preview at the first pick. Mobile as V5.
  { value: 'jewelry-open', label: 'V6', description: 'Jewelry – steps open on desktop', desktopNote: 'Mobile: same as V5' },
] as const

export type PersonalizePlacement = (typeof PERSONALIZE_PLACEMENTS)[number]['value']

/** Template PDPs open on V1 unless the link names another version (or the template its own). */
export const DEFAULT_PERSONALIZE_PLACEMENT: PersonalizePlacement = 'panel'

export function readPersonalizePlacement(params: ReadableParams, templateDefault?: PersonalizePlacement): PersonalizePlacement {
  const raw = params.get(PERSONALIZE_PARAM)
  return PERSONALIZE_PLACEMENTS.find((f) => f.value === raw)?.value ?? templateDefault ?? DEFAULT_PERSONALIZE_PLACEMENT
}

// ─── Free-preview cart note ───────────────────────────────────────────────────

/**
 * LAL products whose preview arrives by email (Royal Romance, 7). Their
 * revisions card is the free-preview strip, their CTA adds straight to the bag,
 * and their bag line carries the note below.
 */
export const FREE_PREVIEW_PRODUCT_IDS = new Set([7])
export const FREE_PREVIEW_CART_NOTE = 'Free preview in 24 hours'

/** A cart note as shown today — free-preview notes saved under older copy
 *  (e.g. "FREE PREVIEW IN 24 HOURS") show the current wording. */
export const displayCartNote = (note: string): string =>
  /free preview/i.test(note) ? FREE_PREVIEW_CART_NOTE : note

export const isFreePreviewProduct = (brand: string, productId: number): boolean =>
  brand === 'lal' && FREE_PREVIEW_PRODUCT_IDS.has(productId)

/**
 * How a bag line's note shows in the floating cart and on the bag page
 * (`?cartnote=v2`): V1 a beige eye tag below the product name, V2 a theme
 * ribbon over the item's image, V3 the tag above the product name. V1 by default.
 */
export const CART_NOTE_PARAM = 'cartnote'
export const CART_NOTE_VARIANTS = [
  { value: 'v1', label: 'V1 – Tag below product name' },
  { value: 'v2', label: 'V2 – Ribbon on image' },
  { value: 'v3', label: 'V3 – Tag above product name' },
] as const
export type CartNoteVariant = (typeof CART_NOTE_VARIANTS)[number]['value']

export function readCartNoteVariant(params: ReadableParams): CartNoteVariant {
  const raw = params.get(CART_NOTE_PARAM)?.toLowerCase()
  return CART_NOTE_VARIANTS.find(v => v.value === raw)?.value ?? 'v1'
}

// ─── Free-preview USP strip ───────────────────────────────────────────────────

/**
 * How the free-preview product shows its three promises (`?usp=marquee`):
 * the original static strip image, one message at a time rotating every 3s,
 * or a slow scrolling marquee. Rotating by default.
 */
export const USP_STRIP_PARAM = 'usp'
export const USP_STRIP_STYLES = [
  { value: 'rotate',  label: 'Rotating (3s)' },
  { value: 'marquee', label: 'Scrolling marquee' },
  { value: 'static',  label: 'Static strip' },
] as const
export type UspStripStyle = (typeof USP_STRIP_STYLES)[number]['value']

export function readUspStripStyle(params: ReadableParams): UspStripStyle {
  const raw = params.get(USP_STRIP_PARAM)?.toLowerCase()
  return USP_STRIP_STYLES.find(s => s.value === raw)?.value ?? 'rotate'
}

/**
 * Coupon in the floating cart (RES-15838):
 *  • kept — the shopper came back through an email link (`?c=`) with a second
 *           coupon, and Coupon 1 stays because it is the higher discount: the
 *           cart says so under the coupon row
 * `?fccoupon=off` (the default) leaves the cart without a coupon block.
 */
export const FC_COUPON_PARAM = 'fccoupon'
export const FC_COUPON_VARIANTS = [
  { value: 'off',     label: 'Off',                    short: 'Off' },
  { value: 'kept',    label: 'Higher discount kept',   short: 'Kept' },
] as const
export type FcCouponVariant = (typeof FC_COUPON_VARIANTS)[number]['value']

export function readFcCoupon(params: ReadableParams): FcCouponVariant {
  const raw = params.get(FC_COUPON_PARAM)?.toLowerCase()
  return FC_COUPON_VARIANTS.find(v => v.value === raw)?.value ?? 'off'
}
