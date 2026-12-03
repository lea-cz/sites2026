import { lalProducts } from '../../../data/products'
import type { BrandKey } from './brands'
import type { CartItem } from '../_context/CartContext'
import type { BrandGiftOption } from './giftOptions'

/**
 * Stand-in bag for the demo checkout. Shared by the header's cart-size control
 * and the `?state=error` preview, so a shared preview link lands on the same
 * checkout the toggle produces rather than an empty one.
 */

const CDN = 'https://cdn.oakandluna.com/digital-asset/product/'

export const DEMO_CART_ITEMS: CartItem[] = [
  {
    id: 'demo-willow-tag',
    name: 'Willow Tag Initial Necklace with Diamond — Gold Vermeil',
    price: 13000,
    image: `${CDN}lock-luna-charm-with-round-cut-moissanite-gold-vermeil-6.jpg`,
    isPersonalized: true,
  },
  {
    id: 'demo-engraved-compass',
    name: 'Engraved Compass Necklace with Diamond — Gold Vermeil',
    price: 15000,
    image: `${CDN}engraved-comprass-necklace-gold-vermeil-1.jpg`,
    isPersonalized: true,
  },
  {
    id: 'demo-singapore-chain',
    name: 'Singapore Chain Name Necklace — Gold Vermeil',
    price: 11000,
    image: `${CDN}singapore-chain-name-necklace-gold-vermeil-8.jpg`,
    isPersonalized: true,
  },
]

// ── LAL — Lime and Lou ───────────────────────────────────────────────────────
// LAL stocks no shared packaging catalog. Each product has one gift note card
// whose design mirrors that product's own artwork, so the note travels with the
// item rather than with the brand: it is written onto the cart line here, and
// the gifting section resolves `item.giftOptions ?? brandGiftOptions`.

const LAL_NOTE_CDN = 'https://cdn.limeandlou.com/digital-asset/product/'

/** $5 flat, and the card is the image, the name and the price — no description. */
const LAL_GIFT_NOTE_PRICE = 500

/** Keyed by the product id it belongs to in `lalProducts`. */
const LAL_GIFT_NOTES: Record<number, BrandGiftOption> = {
  17: {
    id:    'lal-note-music-memory',
    name:  'Custom Music Memory Gift Note',
    price: LAL_GIFT_NOTE_PRICE,
    image: `${LAL_NOTE_CDN}custom-music-memory-gift-note-2.jpg`,
  },
  3: {
    id:    'lal-note-watercolor',
    name:  'Custom Watercolor Gift Note',
    price: LAL_GIFT_NOTE_PRICE,
    image: `${LAL_NOTE_CDN}custom-watercolor-gift-note-1.jpg`,
  },
  2: {
    id:    'lal-note-pop',
    name:  'Custom Pop Gift Note',
    price: LAL_GIFT_NOTE_PRICE,
    image: `${LAL_NOTE_CDN}custom-pop-squad-gift-note-1.jpg`,
  },
}

/**
 * Cart order for the 1/2/3-item toggle. Prices and imagery come from the LAL
 * product fixture, so the bag and the catalog can never disagree.
 */
const LAL_CART_PRODUCT_IDS = [17, 3, 2]

const LAL_DEMO_CART_ITEMS: CartItem[] = LAL_CART_PRODUCT_IDS.map(id => {
  const product = lalProducts.find(p => p.id === id)
  if (!product) throw new Error(`LAL demo cart: no product ${id} in the LAL fixture`)

  return {
    id:             `demo-lal-${id}`,
    name:           product.name,
    price:          product.priceInCents ?? 0,
    image:          product.image,
    isPersonalized: true,
    giftOptions:    [LAL_GIFT_NOTES[id]],
  }
})

/**
 * LAL's 2-item bag: the same product twice — same name, same SKU — personalised
 * differently. It is the case the per-item note can't settle on its own (both
 * lines offer the same note), so gifting falls back to the jewelry-style flow
 * and each line has to be told apart by its personalization.
 *
 * Labels are the Music Memories customizer's own, in its order, so the order
 * summary's View Details reads exactly as a real line would.
 */
const LAL_MUSIC_MEMORIES = lalProducts.find(p => p.id === 17)!

const lalMusicMemoriesLine = (
  suffix: string,
  options: { song: string; artist: string; memory: string; names: string; color: string },
): CartItem => ({
  id:             `demo-lal-17-${suffix}`,
  name:           LAL_MUSIC_MEMORIES.name,
  price:          LAL_MUSIC_MEMORIES.priceInCents ?? 0,
  image:          LAL_MUSIC_MEMORIES.image,
  isPersonalized: true,
  giftOptions:    [LAL_GIFT_NOTES[17]],
  selectedOptions: [
    { label: 'Song',       value: options.song },
    { label: 'Artist',     value: options.artist },
    { label: 'Memory',     value: options.memory },
    { label: 'Names/Date', value: options.names },
    { label: 'Color',      value: options.color },
    { label: 'Size',       value: 'S – 12" x 16"' },
    { label: 'Frame',      value: 'Metal' },
  ],
})

const LAL_DUPLICATE_PAIR: CartItem[] = [
  lalMusicMemoriesLine('a', {
    song: 'Perfect', artist: 'Ed Sheeran', memory: 'Our first dance',
    names: 'Emma & Noah · 06.14.2019', color: 'Purple',
  }),
  lalMusicMemoriesLine('b', {
    song: 'A Thousand Years', artist: 'Christina Perri', memory: 'Our wedding song',
    names: 'Mom & Dad · 09.02.1995', color: 'Blue',
  }),
]

const DEMO_CART_BY_BRAND: Partial<Record<BrandKey, CartItem[]>> = {
  lal: LAL_DEMO_CART_ITEMS,
}

/** Bags that differ by size rather than being the first N of the list. */
const DEMO_CART_BY_BRAND_AND_SIZE: Partial<Record<BrandKey, Record<number, CartItem[]>>> = {
  lal: { 2: LAL_DUPLICATE_PAIR },
}

/** The demo bag for a brand. Brands without one of their own share the default. */
export function getDemoCartItems(brand: BrandKey): CartItem[] {
  return DEMO_CART_BY_BRAND[brand] ?? DEMO_CART_ITEMS
}

/** The demo bag of a given size: a size-specific bag if the brand has one, else the first N. */
export function getDemoBag(brand: BrandKey, size: number): CartItem[] {
  return DEMO_CART_BY_BRAND_AND_SIZE[brand]?.[size] ?? getDemoCartItems(brand).slice(0, size)
}

const ALL_DEMO_ITEM_IDS = new Set(
  [...DEMO_CART_ITEMS, ...LAL_DEMO_CART_ITEMS, ...LAL_DUPLICATE_PAIR].map(item => item.id),
)

/**
 * Whether this bag is a demo bag — any brand's.
 *
 * Lets a brand switch re-point the bag at the new brand's equivalent without
 * touching a cart the shopper actually built, which has ids of its own.
 */
export function isDemoCart(items: { id: string }[]): boolean {
  return items.length > 0 && items.every(item => ALL_DEMO_ITEM_IDS.has(item.id))
}

/** Cart size the error preview is pinned to, so the shared link is deterministic. */
export const ERROR_PREVIEW_CART_SIZE = 2

/**
 * The sale preview marks the first line down by this much.
 *
 * The first line rather than a named product, so the preview works at any cart
 * size — including one item, where a sale on the second would never be seen.
 */
const SALE_FRACTION = 0.3

/**
 * One line marked down, with its old price kept as `originalPrice`.
 *
 * Price stays the amount charged and `originalPrice` is what it was, which is
 * the shape the cart page and the floating cart already draw a crossed-out
 * price from — so no surface needs to learn a new field.
 */
export function withSalePreview(items: CartItem[]): CartItem[] {
  if (items.length === 0) return items
  const [first, ...rest] = items
  const original = first.price
  return [
    { ...first, originalPrice: original, price: Math.round(original * (1 - SALE_FRACTION)) },
    ...rest,
  ]
}
