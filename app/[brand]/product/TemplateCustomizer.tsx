'use client'

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { createPortal, flushSync } from 'react-dom'
import Link from 'next/link'
import { useCart, type CartItem } from '../_context/CartContext'
import type { ProductItem } from '../../../data/products'
import { Button } from '../_components/Button'
import { CustomizerPanel, useIsMobile } from '../_components/CustomizerPanel'
import { ProductOptions, useProductOptions } from '../_components/ProductOptions'
import type { OptionGroup, ProductOptionsController } from '../_components/ProductOptions'
import { StickyCustomizeBar } from '../_components/StickyCustomizeBar'
import { useNestedItems } from '../_components/NestedItems/useNestedItems'
import { secondItemOffer, secondItemPreviewInput, secondItemTitle } from './_templates/secondItem'
import type { PersonalizePlacement } from '../_config/demoParams'
import { materialLabel, startingAtPricing } from '../_config/brands'
import { fieldById, stepFields, type Field, type FieldDisplayType, type PdpTemplate, type PresentationStep } from './_templates'
import {
  allGroups, cartOptions, derivedText, startingPrice, groupId, groupsForField, isVisible, offeredValues, repeatCount, setLength, shortOfSetLength, tooShort, missingRequired, parsePriceLabel, previewInput, previewKey, summaryLines, templatePrice, textValues, type PreviewInput,
} from './_templates/fieldState'
import { blankPreview, debounceFor, isRemote, movingNecklacePieces, placeholderSpecOf, readPreviewColors, renderPreview } from './_templates/previewEngine'
import { NecklacePreview, metalForMaterial } from '../_components/NecklacePreview'
import { PersonalizeFullscreen, type FullscreenStepView } from '../_components/PersonalizeFullscreen'
import pdp from './ProductDetailPage.module.css'
// The subtotal row matches Music Memories', so it reuses MM's styles
import mm from './MusicMemoriesCustomizer.module.css'
import styles from './TemplateCustomizer.module.css'

type IconCmp = React.ComponentType<{ size?: number; color?: string; className?: string }>

interface TemplateCustomizerIcons {
  AiMagicIcon: IconCmp
  ArrowIcon: IconCmp
  CheckmarkIcon: IconCmp
  ChevronIcon: IconCmp
  StarIcon: IconCmp
  XIcon: IconCmp
  TooltipIcon: IconCmp
}

export interface TemplateCustomizerProps {
  brand: string
  template: PdpTemplate
  product: ProductItem
  icons: TemplateCustomizerIcons
  addItem: (item: CartItem) => void
  openCart: (added?: boolean) => void
  /** The composited preview, for the gallery (null clears it). */
  onLivePreviewChange: (image: string | null) => void
  /** True while an engine render is in flight (external engine). */
  onLivePreviewLoadingChange: (loading: boolean) => void
  /** True once the preview shows the shopper's own text rather than the template's sample. */
  onPersonalizedChange?: (personalized: boolean) => void
  /** Whether the shopper's own text is in (not the sample's) — the final flows' badge waits for it */
  onOwnTextChange?: (hasText: boolean) => void
  /** The shopper's own text (the name) and the material picked — for a preview drawn on the page (the moving name necklace) */
  /** The name as typed, the material's label, and what the preview is drawn from (the moving necklace's stones and charms) */
  onEngravingChange?: (engraving: { text: string; material: string | null; input?: PreviewInput }) => void
  /** The first text field's title, saying what typing brings (V3: "Your name, in our signature script – see it as you type") */
  previewLabel?: string
  /** Drawn right under the page's main CTA — Personalize or Add to Bag (the USPs). */
  belowCta?: React.ReactNode
  /**
   * Demo override: `page` puts every field on the page; `panel` puts the
   * personalization behind a "Personalize" row that opens the panel (a bottom
   * sheet on mobile, a drawer from the right on desktop). `panel-v3` keeps
   * every field on the page, and on mobile tapping a name field opens the
   * panel with that field already focused. Unset: the template's own.
   */
  placement?: PersonalizePlacement
  /** V1: the shopper saved their personalization (the page brings the gallery into view). */
  onSaved?: () => void
  /** Demo: the material picker as image-only carousel tiles instead of the standard carousel. */
  materialImageOnly?: boolean
  /**
   * The final live preview: a name left empty is drawn with the next sample
   * name even once others are typed (2 names, "Talia" typed: Talia + Julie),
   * so the preview always shows as many names as were chosen.
   */
  fillEmptyFromSample?: boolean
  /** The final live preview: the page shows the regular live price, never "Starting at". */
  regularPrice?: boolean
  /**
   * The final live preview: with every field on the page (V2), the live
   * preview — and its badge — come in with the shopper's own personalization:
   * an initial picked (OAL Inez) or a name typed (TGR Heritage), or a pick in
   * one of the template's `finalPreviewEntryFieldIds` (Inez: stone, size,
   * shape). Any other pick (a material, a count) only changes the price.
   */
  previewOnFirstPick?: boolean
  /** Desktop: the column stays pinned beside the gallery when the preview comes in (V3, as Final-Poc) */
  keepPinned?: boolean
  /**
   * Phase 2: the design in full screen, its parts customized step by step
   * (the template's `fullscreenSteps`). The page opens and closes it.
   */
  fullscreen?: { open: boolean; onClose: () => void }
  /** Demo: offer a second of this product at 50% off, just above Add to Bag. */
  nestedOffer?: boolean
  /**
   * Demo (the final flows): an "Autofill" link beside the first text field's
   * label fills every text field on show — names, or letters for initials —
   * with different picks on each click.
   */
  autofill?: boolean
  /**
   * The final flows: the sticky bar (every field on the page) is Add to Bag.
   * With every required text field filled it adds straight to the bag, the
   * live preview as the item's image; until then it scrolls back up to the
   * form, as Continue customization does.
   */
  stickyAddToBag?: boolean
  /** Demo (`?name=Jessica` on the final flows): typed into the first text field on load. */
  prefillText?: string
  /** True while the "Added to your bag" state stands in for the form. */
  onAddedChange?: (added: boolean) => void
  /** "Personalize Another": the page starts the customizer over from scratch. */
  onPersonalizeAnother?: () => void
  /** When set, the header (breadcrumbs, title, price, reviews) is drawn here instead — above the gallery (V2). */
  headerSlot?: HTMLElement | null
}

/** V5, OAL: the diamond accent's price, in cents (placeholder until the catalog carries it). */
const DIAMOND_ACCENT_CENTS = 4000

function formatPrice(cents: number): string {
  return `$${(cents / 100).toFixed(0)}`
}

// ─── Preview note — shared by the gallery slot and the mobile panel ─────────

/** "Preview is approximate", and an updating state while the engine renders. */
export function LivePreviewNote({ disclaimer, loading }: { disclaimer?: string; loading?: boolean }) {
  if (!disclaimer && !loading) return null
  return (
    <>
      {loading && (
        <span className={styles.previewLoading} role="status">
          <span className={styles.spinner} aria-hidden="true" />
          Updating preview…
        </span>
      )}
      {disclaimer && <span className={styles.previewDisclaimer}>{disclaimer}</span>}
    </>
  )
}

// ─── Field decorations ──────────────────────────────────────────────────────

function FieldTooltip({ text, Icon }: { text: string; Icon: IconCmp }) {
  const [open, setOpen] = useState(false)
  return (
    <span className={styles.tooltipWrap}>
      <button
        type="button"
        className={styles.tooltipButton}
        aria-label="More information"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        onBlur={() => setOpen(false)}
      >
        <Icon size={16} />
      </button>
      {open && <span role="tooltip" className={styles.tooltip}>{text}</span>}
    </span>
  )
}

// ─── Customizer ─────────────────────────────────────────────────────────────

/**
 * Renders any PDP template: one component for single-step and multi-step
 * pages. `flow.container` decides where the steps live — on the page
 * (`inline`), as tabs in a card (`card`), or in the slide-in CustomizerPanel
 * (`panel`, mobile). Fields render through ProductOptions; the price and the
 * live preview read back from the same option state.
 */
/** Demo autofill's names, in turn. */
const AUTOFILL_NAMES = ['Olivia', 'Noah', 'Emma', 'Sophia', 'Liam', 'Ava', 'Mia', 'Lucas', 'Grace', 'Leo', 'Isla', 'Ruby', 'Theo', 'Maya', 'Ella', 'Zoe', 'Jack', 'Lily']

export function TemplateCustomizer({
  brand, template, product, icons, addItem, openCart, onLivePreviewChange, onLivePreviewLoadingChange, onPersonalizedChange, onOwnTextChange, onEngravingChange, previewLabel, belowCta, placement, headerSlot, onSaved, onAddedChange, onPersonalizeAnother, nestedOffer, autofill = false, stickyAddToBag = false, prefillText, materialImageOnly, fillEmptyFromSample = false, regularPrice = false, previewOnFirstPick = false, keepPinned = false, fullscreen,
}: TemplateCustomizerProps) {
  const { AiMagicIcon, ArrowIcon, CheckmarkIcon, ChevronIcon, StarIcon, XIcon, TooltipIcon } = icons
  const isMobile = useIsMobile()
  const rootRef = useRef<HTMLElement>(null)
  const ctaRef = useRef<HTMLDivElement>(null)

  // ── Option state: every group the template could show, seeded once ─────────
  const groups = useMemo(() => allGroups(template), [template])
  const base = useProductOptions(groups, 0)
  const { state } = base
  // A choice that's no longer offered (1 initial once a stone is picked) moves to the first that is
  const offerKey = template.fields.map((f) => offeredValues(f, state).map((v) => v.id).join(',')).join('|')
  const chooseBase = base.choose
  useEffect(() => {
    for (const f of template.fields) {
      if (!f.values?.some((v) => v.visibleWhen)) continue
      const offered = offeredValues(f, state)
      const picked = state.choices[groupId(f.fieldId)]
      if (offered.length && !offered.some((v) => v.id === picked)) chooseBase(groupId(f.fieldId), offered[0].id)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only a change in what's offered drives it
  }, [offerKey])
  // A smaller count trims the text to fit (3 initials typed, then 2 chosen: "LBD" → "LB")
  const lengthKey = template.fields.map((f) => setLength(template, f, state) ?? '').join('|')
  const setTextBase = base.setText
  useEffect(() => {
    for (const f of template.fields) {
      const n = setLength(template, f, state)
      const id = groupId(f.fieldId)
      const text = state.text[id] ?? ''
      if (n && text.length > n) setTextBase(id, text.slice(0, n))
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only a change of count drives it
  }, [lengthKey])
  const [errors, setErrors] = useState<string[]>([])
  // The bag item being edited (Edit on "Added to your bag"), until Update Item
  const [editingId, setEditingId] = useState<string | null>(null)
  const { items: cartItems, replaceItems } = useCart()
  // The preview starts with the shopper's first selection and stays from then
  // on — on a stepped page, once they open the steps (as MM does): picking a
  // material on the page beforehand only moves the price. Until then the
  // gallery leads with the product's own first image.
  const [started, setStarted] = useState(false)
  const [entered, setEntered] = useState(false)
  // Typing into a field clears its error
  const options: ProductOptionsController = {
    ...base,
    // (Final live preview: only text enters the preview — or a pick in one of
    // the template's entry fields, as Inez's stone, size and shape)
    choose: (id, valueId) => {
      base.choose(id, valueId)
      const fieldId = Number(/^f(\d+)/.exec(id)?.[1])
      if (!previewOnFirstPick || template.finalPreviewEntryFieldIds?.includes(fieldId)) setInteracted(true)
      if (entered || inline) setStarted(true)
    },
    setText: (id, raw) => {
      // Initials-style fields keep letters only, in capitals
      const field = fieldById(template, Number(/^f(\d+)/.exec(id)?.[1]))
      let value = raw
      if (field?.lettersOnly) value = value.replace(/[^\p{L}]/gu, '')
      if (field?.uppercase) value = value.toUpperCase()
      base.setText(id, value)
      setInteracted(true)
      if (value.trim()) setStarted(true)
      setErrors((e) => (e.includes(id) ? e.filter((x) => x !== id) : e))
    },
  }

  // ── Demo autofill: every text field on show, filled in one click ──────────
  const autofillRun = useRef(0)
  // Demo: a name already typed on load (the switch comparison page's frames)
  const prefilled = useRef(false)
  useEffect(() => {
    if (!prefillText || prefilled.current) return
    const f = template.fields.find((x) => x.type === 'text' && !x.derivedFrom && isVisible(x, state))
    if (!f) return
    prefilled.current = true
    options.setText(groupId(f.fieldId, f.repeat ? 1 : undefined), prefillText)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, on load
  }, [prefillText])
  const firstTextFieldId = autofill
    ? template.fields.find((f) => f.type === 'text' && !f.derivedFrom && isVisible(f, state))?.fieldId
    : undefined
  // The field that takes the preview title: the first text field the shopper sees
  const previewLabelFieldId = previewLabel
    ? template.fields.find((f) => f.type === 'text' && !f.derivedFrom && isVisible(f, state))?.fieldId
    : undefined
  const autofillText = () => {
    // Each click starts further along the list: a different set of names
    let next = autofillRun.current++ * 3
    const name = (max: number) => {
      for (let k = 0; k < AUTOFILL_NAMES.length; k++) {
        const n = AUTOFILL_NAMES[next++ % AUTOFILL_NAMES.length]
        if (n.length <= max) return n
      }
      return AUTOFILL_NAMES[0].slice(0, max)
    }
    const letter = (choices?: string[]) => {
      const letters = (choices ?? [...'ABCDEFGHIJKLMNOPRSTW']).filter((c) => /\p{L}/u.test(c))
      return letters[Math.floor(Math.random() * letters.length)]
    }
    for (const f of template.fields) {
      if (f.type !== 'text' || f.derivedFrom || !isVisible(f, state)) continue
      const max = f.textMaxLength ?? 20
      const n = setLength(template, f, state)
      // A set length (Inez's initials): that many letters; a one- or two-character box: a letter; else a name
      const value = () => (n ? Array.from({ length: n }, () => letter(f.letterChoices)).join('') : max < 3 ? letter(f.letterChoices) : name(max))
      if (f.repeat) {
        for (let i = 1; i <= repeatCount(template, f, state); i++) options.setText(groupId(f.fieldId, i), value())
      } else {
        options.setText(groupId(f.fieldId), value())
      }
    }
  }

  // A product-wide sale: what's charged is the material's price less the sale
  const salePercent = template.sale?.percent ?? 0
  const onSale = (cents: number) => Math.round(cents * (1 - salePercent / 100))
  const fullPrice = templatePrice(template, state, product.priceInCents ?? 0)
  const price = salePercent ? onSale(fullPrice) : fullPrice

  // ── V5, OAL only: an optional diamond accent ──
  const [diamondAccent, setDiamondAccent] = useState(false)
  // …unless the product asks for its stones itself (Inez)
  const accentOffered = (placement === 'jewelry' || placement === 'panel-c' || placement === 'jewelry-open') && brand === 'oal' && !template.fields.some((f) => /stone|diamond/i.test(f.cartName))

  // ── Nested item (demo toggle): a second necklace at 50% off, above Add to Bag ──
  // Its panel's image becomes the necklace with the name typed there, in its material
  const [secondChoices, setSecondChoices] = useState<Record<string, string> | null>(null)
  const [secondPreview, setSecondPreview] = useState<string | null>(null)
  const offer = useMemo(() => (nestedOffer ? secondItemOffer(template, product, secondPreview) : null), [nestedOffer, template, product, secondPreview])
  const nested = useNestedItems(brand, offer ? [offer] : [], secondItemTitle(template), {
    onPanelChange: (_item, values) => setSecondChoices(values.selectedOptions),
    // Unchecked: back to the product photo, the typed name forgotten
    onUnstage: () => { setSecondChoices(null); setSecondPreview(null) },
  })
  // Turning the offer off drops a second necklace already picked, and its preview
  const clearNested = nested.clear
  useEffect(() => {
    if (nestedOffer) return
    clearNested()
    setSecondChoices(null)
    setSecondPreview(null)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only the toggle drives it
  }, [nestedOffer])
  const secondKey = secondChoices ? JSON.stringify(secondItemPreviewInput(template, secondChoices)) : ''
  useEffect(() => {
    if (!secondKey) return
    const input = JSON.parse(secondKey) as { choices: Record<number, string>; texts: Record<number, string[]> }
    if (!Object.values(input.texts).some((t) => t.some((v) => v.trim()))) { setSecondPreview(null); return }
    let live = true
    const timer = setTimeout(() => {
      renderPreview(template, template.livePreview.engine, input, readPreviewColors(rootRef.current))
        .then((img) => { if (live && img) setSecondPreview(img) })
        .catch(() => {})
    }, debounceFor(template.livePreview.engine))
    return () => { live = false; clearTimeout(timer) }
  }, [secondKey, template])

  // ── Flow ────────────────────────────────────────────────────────────────────
  const { flow, livePreview } = template
  // The Personalize toggle: "panel" puts the personalization behind a row that
  // opens the panel at every width; "page" puts every field on the page
  // V1 puts the personalization behind the Personalize row (and its panel)
  const rowMode = placement === 'panel'
  // V4: the page's one CTA — Personalize Now / Continue Personalizing — opens
  // the same two steps as V5; only that entry differs
  const buyInPanel = placement === 'panel-c'
  // V5 (Jewelry), and V4: Music Memories' two-step flow — Personalize, then
  // Customize and Add to bag — in a sheet on mobile, inline tabs on desktop
  const jewelry = placement === 'jewelry' || placement === 'jewelry-open' || buyInPanel
  // V5's own entry: the "Personalize yours" card (V4 has its CTA instead)
  const jewelryCard = placement === 'jewelry' || placement === 'jewelry-open'
  // V6, desktop: the steps sit open on the page from the start (no entry card,
  // no Back); the live preview comes in with the shopper's first pick
  const openOnPage = placement === 'jewelry-open' && !isMobile
  const [interacted, setInteracted] = useState(false)
  // v3: the page as "On page"; on mobile, typing happens in the panel
  const tapPanel = placement === 'panel-v3'
  const tapMode = tapPanel && isMobile
  // V1 / V4 on desktop start as on mobile (the Personalize row, Personalize
  // Now); opening them swaps that for the fields inline — no sheet, no Save —
  // with the preview live in the gallery beside them
  const container = rowMode ? 'panel' : jewelry ? (isMobile ? 'panel' : 'card') : placement === 'page' || tapPanel ? 'inline' : flow.container[isMobile ? 'mobile' : 'desktop']
  const inline = container === 'inline'
  // The panel is a mobile sheet; on desktop a template's own `panel` container draws as a card
  const usePanel = container === 'panel' && isMobile
  const [stepIdx, setStepIdx] = useState(0)
  // Entry fields sit on the page before the steps open. One that a step also
  // holds (TGR's material) is the same state in both places, so they stay in sync.
  // A page moved into the panel by the toggle keeps its price-setting fields
  // (the material) on the page, unless the template names its own.
  // V5: the material on the page, above the Personalize yours card (and out of Customize)
  const entryIdList = jewelry ? template.fields.filter((f) => f.pricing === 'base').map((f) => f.fieldId) : (rowMode || tapMode) && !flow.entryFieldIds
    ? template.fields.filter((f) => f.pricing === 'base').map((f) => f.fieldId)
    : flow.entryFieldIds ?? []
  const entryFields = inline ? [] : entryIdList.map((id) => fieldById(template, id)).filter((f): f is Field => !!f)
  // …and its panel holds only the rest: the personalization fields
  // V5's two steps: the name (and a count that repeats it), then everything else
  const jewelrySteps = useMemo(() => {
    // A template can lay V5's tabs out itself (Inez: Customize, then Personalize)
    if (template.flow.jewelrySteps) return template.flow.jewelrySteps
    const byOrder = [...template.fields].sort((a, b) => a.order - b.order)
    const countIds = new Set(byOrder.filter((f) => f.repeat).map((f) => f.repeat!.countFieldId))
    const first = byOrder.filter((f) => f.type === 'text' || countIds.has(f.fieldId)).map((f) => f.fieldId)
    const rest = byOrder.filter((f) => !first.includes(f.fieldId)).map((f) => f.fieldId)
    const two: PresentationStep[] = [{ label: 'Personalize', fieldIds: first }, { label: 'Customize', fieldIds: rest }]
    return two
  }, [template])
  const steps = (jewelry ? jewelrySteps : template.steps)
    .map((s) => ((rowMode || jewelry) && !inline ? { ...s, fieldIds: s.fieldIds.filter((id) => !entryIdList.includes(id)) } : s))
    .filter((s) => s.fieldIds.length > 0)
  // v3's panel: only the text (the name), with Save
  const tapFields = tapMode
    ? template.steps.flatMap((s) => stepFields(template, s)).filter((f) => f.type === 'text' && !entryIdList.includes(f.fieldId))
    : []
  const tapPanelRef = useRef<HTMLDivElement>(null)
  /**
   * v3: a tap on a text field on the page opens the panel and moves the focus
   * to the same input there — synchronously, inside the tap, so the phone's
   * keyboard stays up and the shopper keeps typing without a second tap.
   */
  const handlePageFocus = (e: React.FocusEvent<HTMLElement>) => {
    // Once saved, the page's field is a plain field; the Preview button opens the panel
    if (!tapMode || entered || saved) return
    const input = e.target
    if (!(input instanceof HTMLInputElement || input instanceof HTMLTextAreaElement)) return
    const fieldEl = input.closest<HTMLElement>('[data-field-id]')
    const field = fieldEl && fieldById(template, Number(fieldEl.dataset.fieldId))
    if (!fieldEl || field?.type !== 'text') return
    const index = Array.from(fieldEl.querySelectorAll('input, textarea')).indexOf(input)
    flushSync(() => { setEntered(true); setStarted(true) })
    const target = tapPanelRef.current
      ?.querySelector(`[data-field-id="${field.fieldId}"]`)
      ?.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>('input, textarea')[index]
    if (!target) return
    target.focus({ preventScroll: true })
    const end = target.value.length
    target.setSelectionRange(end, end)
  }
  const entryCta = flow.entryCta ?? 'Personalize'
  // "In panel" with a single step: the compact sheet (as v3's) — preview, fields, Save
  const compactPanel = rowMode && steps.length === 1
  const rowCopy = flow.personalizeRow ?? { title: 'Personalize Yours', description: 'See your name in our signature script' }
  const lastStep = stepIdx === steps.length - 1
  const inSomeStep = (f: Field) => steps.some((s) => s.fieldIds.includes(f.fieldId))
  // While the desktop card is open it shows those shared fields itself
  const cardOpen = (entered || openOnPage) && !usePanel && !inline
  const pageEntryFields = cardOpen ? entryFields.filter((f) => !inSomeStep(f)) : entryFields
  const hidesEntryFields = cardOpen && pageEntryFields.length < entryFields.length

  // Desktop V1 / V4: the opened section animates open from the button and
  // back down to it; the button fades back in after a close
  const inlineOpenRef = useRef<HTMLDivElement>(null)
  const [closingInline, setClosingInline] = useState(false)
  const [returnedToCta, setReturnedToCta] = useState(false)
  useLayoutEffect(() => {
    // The open animation runs to the section's real height, so its pace is even
    const el = inlineOpenRef.current
    if (cardOpen && el) el.style.setProperty('--open-h', `${el.scrollHeight}px`)
  }, [cardOpen])

  // Opens on step 1 the first time; reopening resumes where the shopper was
  // Desktop: opening the steps from further down the page goes back up to the
  // top, where the gallery (pinned to its first image, the live preview) and
  // the steps start side by side
  const scrollUpOnOpen = useRef(false)
  const enter = () => {
    setEntered(true)
    setStarted(true)
    scrollUpOnOpen.current = !isMobile
  }
  // …once the page has re-laid itself out for the open steps: a smooth
  // scroll started in the same frame as that change is cancelled by it
  useEffect(() => {
    if (!cardOpen || !scrollUpOnOpen.current) return
    scrollUpOnOpen.current = false
    if (window.scrollY <= 0) return
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    window.scrollTo({ top: 0, behavior: reduce ? 'auto' : 'smooth' })
  }, [cardOpen])

  // "From $X" until the steps open, when a later choice can still add to the price
  const entryIds = new Set(entryFields.map((f) => f.fieldId))
  const canAddCost = template.fields.some((f) => !entryIds.has(f.fieldId) && f.values?.some((v) => (v.priceDelta ?? 0) > 0))
  const shownFull = fullPrice
  // OAL keeps prices off its finish swatches. Off sale its page price is one
  // "Starting at" that never moves (the cheapest finish, no add-ons; the
  // running total is on Add to bag); on sale it's the actual price — crossed
  // out, the selling price and "Save N%" — following the choices
  const hideFinishPrices = startingAtPricing(brand)
  const startingAt = hideFinishPrices && !salePercent && !regularPrice
  const pricePrefix = !inline && !started && canAddCost && !hideFinishPrices ? 'From ' : ''
  const startFull = startingPrice(template, product.priceInCents ?? 0)
  const priceLabel = startingAt
    ? `Starting at ${formatPrice(salePercent ? onSale(startFull) : startFull)}`
    : `${pricePrefix}${formatPrice(salePercent ? onSale(shownFull) : shownFull)}`

  // ── Live preview ────────────────────────────────────────────────────────────
  const shopperInput = previewInput(template, state)
  const hasTextFields = template.fields.some((f) => f.type === 'text' && f.affectsPreview !== false)
  const hasText = Object.values(shopperInput.texts).some((values) => values.some((t) => t.trim()))
  const sample = livePreview.sampleText
  // With a sample, the preview is the main image from page load and draws the
  // sample until the shopper types (and again if they clear it). Without one,
  // it shows only once there's text: clearing hands the slot back to the photo.
  const byCount = livePreview.sampleByCount
  // Names typed so far, with the next sample name in each empty one (final live preview)
  const partlyFilled = fillEmptyFromSample && hasText && !!sample
  const input = partlyFilled
    ? {
        ...shopperInput,
        texts: Object.fromEntries(
          Object.entries(shopperInput.texts).map(([id, values]) => {
            const names = sample?.[Number(id)] ?? []
            let next = 0
            return [id, names.length ? values.map((v) => (v.trim() ? v : names[next++ % names.length])) : values]
          }),
        ),
      }
    : (sample || byCount) && !hasText
    ? {
        ...shopperInput,
        texts: Object.fromEntries(
          Object.entries(shopperInput.texts).map(([id, values]) => {
            // A repeated one-character field: the sample for the count, a character per unit
            const counted = byCount?.[Number(id)]
            if (counted?.length && values.length) return [id, [...counted[Math.min(values.length, counted.length) - 1]]]
            const names = sample?.[Number(id)] ?? []
            // A field sized by a count takes the sample for that count (Inez: A, OL, OAL…)
            const field = fieldById(template, Number(id))
            const n = field ? setLength(template, field, state) : null
            if (n && names.length) return [id, [names[Math.min(n, names.length) - 1]]]
            return [id, names.length ? values.map((_, i) => names[i % names.length]) : values]
          }),
        ),
      }
    : shopperInput
  const inputKey = previewKey(input)
  const previewOn = livePreview.enabled && (sample || byCount ? true : started && (!hasTextFields || hasText))
  // The badge goes up once the preview shows the shopper's own text
  // ── Behind the row: the personalization counts once saved ──────────────────
  const [saved, setSaved] = useState(false)
  const panelFields = tapMode ? tapFields : steps.flatMap((s) => stepFields(template, s))
  const isSaved = (rowMode || tapMode) && saved && missingRequired(template, panelFields, state).length === 0
  // What the saved row shows: each answer in the panel — "Your name  Talia", "Chain length  16""
  // …shown as the bag card shows it: the name in quotes, then the other
  // choices (the chain; the material is on the page already)
  const savedName = panelFields
    .filter((f) => f.type === 'text' && isVisible(f, state))
    .flatMap((f) => textValues(template, f, state))
    .map((t) => t.trim())
    .filter(Boolean)
    .map((t) => `“${t}”`)
    .join(', ')
  const savedDetails = summaryLines(template, panelFields.filter((f) => f.type !== 'text' && !f.fixed), state).map((l) => l.value).join(' · ')
  // The gallery and badge follow the shopper's text — or, behind the row, the save
  // V1/V3: while the panel is open the gallery behind it keeps the saved
  // necklace — the panel's own preview follows the typing, the gallery (and
  // its badge) take the new one when the panel closes (Save)
  const galleryFrozen = (rowMode || tapMode || jewelry) && entered && isMobile
  // V4 has no Save: the shopper's own name counts as soon as the panel closes on it
  // Desktop, while the card is open: the gallery beside it is the preview, so it follows the typing
  const live = buyInPanel || !isMobile || !(rowMode || tapMode)
  // Desktop, steps open (the live preview mode): the gallery leads with the
  // preview from the start — the sample (Inez: "A") until the shopper types
  // V6 (steps open from the start): the photo leads until the first pick
  const hasSample = !!(livePreview.sampleText || livePreview.sampleByCount)
  const sampleShown = hasSample && ((cardOpen && (!openOnPage || interacted)) || (previewOnFirstPick && inline && interacted))
  const previewEntered = live ? hasText || sampleShown : isSaved
  useEffect(() => {
    if (galleryFrozen) return
    onPersonalizedChange?.(previewEntered)
  }, [previewEntered, onPersonalizedChange, galleryFrozen])
  useEffect(() => { onOwnTextChange?.(hasText) }, [hasText, onOwnTextChange])
  // The name as typed, and the material by its label ("Sterling Silver"): the
  // material is the selection drawn as swatches
  const engravingText = Object.values(shopperInput.texts).flat().map((t) => t.trim()).filter(Boolean).join(' ')
  const materialField = template.fields.find((f) => f.type === 'selection' && f.values?.some((v) => v.swatchColor))
  const materialId = materialField ? shopperInput.choices[materialField.fieldId] : undefined
  const pickedMaterial = materialField?.values?.find((v) => v.id === materialId)?.label ?? null
  const shopperInputKey = previewKey(shopperInput)
  useEffect(() => {
    onEngravingChange?.({ text: engravingText, material: pickedMaterial, input: JSON.parse(shopperInputKey) as PreviewInput })
  }, [engravingText, pickedMaterial, shopperInputKey, onEngravingChange])

  // Desktop, the steps open — or, on the final live preview, the preview
  // entered with every field on the page: the column stops being pinned and
  // scrolls with the page (a long form stays reachable), while the gallery
  // pins its first image, the preview, beside it
  const unpinned = cardOpen || (!keepPinned && previewOnFirstPick && inline && !isMobile && previewEntered)
  // …the page's layout learning the column's height (--steps-height), which
  // holds the preview pinned for as long as the column runs. It keeps the
  // tallest the column has been while open: switching to a shorter step
  // (Customize after Personalize) mustn't shrink the row under a scrolled
  // page — the preview would let go and slide up, its top cut off.
  useEffect(() => {
    const el = rootRef.current
    const layout = el?.parentElement
    if (!unpinned || !el || !layout) return
    let tallest = 0
    const sync = () => {
      tallest = Math.max(tallest, el.offsetHeight)
      layout.style.setProperty('--steps-height', `${tallest}px`)
    }
    sync()
    const ro = new ResizeObserver(sync)
    ro.observe(el)
    return () => { ro.disconnect(); layout.style.removeProperty('--steps-height') }
  }, [unpinned])
  const engine = livePreview.engine

  const [preview, setPreview] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const previewRef = useRef<string | null>(null)
  const requestRef = useRef(0)
  const galleryFrozenRef = useRef(galleryFrozen)
  galleryFrozenRef.current = galleryFrozen
  useEffect(() => {
    if (!galleryFrozen) onLivePreviewChange(previewRef.current)
  }, [galleryFrozen, onLivePreviewChange])

  useEffect(() => {
    const publish = (img: string | null) => {
      previewRef.current = img
      setPreview(img)
      if (!galleryFrozenRef.current || img === null) onLivePreviewChange(img)
    }
    const setBusy = (busy: boolean) => { setLoading(busy); onLivePreviewLoadingChange(busy) }

    if (!previewOn) { publish(null); setBusy(false); return }

    const id = ++requestRef.current
    const colors = readPreviewColors(rootRef.current)
    if (isRemote(engine)) {
      // The studio renders fast enough to swap in place: no "Updating preview"
      // loader for it — only the simulated external engine shows one
      if (engine.kind === 'external') setBusy(true)
      // First request: hold the gallery slot with a blank frame
      if (!previewRef.current) publish(blankPreview(colors))
    }
    const timer = setTimeout(() => {
      renderPreview(template, engine, JSON.parse(inputKey), colors)
        .then((img) => {
          if (id !== requestRef.current) return // a newer request superseded this one
          if (img) publish(img)
          setBusy(false)
        })
        .catch(() => { if (id === requestRef.current) setBusy(false) })
    }, debounceFor(engine))
    return () => clearTimeout(timer)
  }, [previewOn, inputKey, engine, template, onLivePreviewChange, onLivePreviewLoadingChange])

  // Leaving the page clears the gallery slot
  useEffect(() => () => { onLivePreviewChange(null); onLivePreviewLoadingChange(false) }, [onLivePreviewChange, onLivePreviewLoadingChange])

  // ── Validation + add to bag ─────────────────────────────────────────────────
  /** Flags empty required inputs in the given steps; returns the first step that has one. */
  const validate = (stepIndexes: number[], opts?: { conditional?: boolean }): number | null => {
    const missing = stepIndexes.flatMap((i) => missingRequired(template, stepFields(template, steps[i]), state, opts))
    setErrors(missing)
    if (missing.length === 0) return null
    return stepIndexes.find((i) => missingRequired(template, stepFields(template, steps[i]), state, opts).length > 0) ?? null
  }

  // The final flows' sticky Add to Bag: ready once the shopper has started and
  // every required text field is filled (checked quietly — no errors shown)
  const readyToAdd = interacted && steps.every((_, i) => missingRequired(template, stepFields(template, steps[i]), state).length === 0)

  const handleNext = () => {
    // A minimum that hangs on a later choice (2 initials for a stone) waits for Add to bag
    if (validate([stepIdx], { conditional: false }) !== null) return
    setStepIdx((i) => Math.min(steps.length - 1, i + 1))
  }

  /** Behind the row: checks the panel's fields, keeps them, closes the panel. */
  const handleSave = () => {
    const bad = validate(steps.map((_, i) => i))
    if (bad !== null) { setStepIdx(bad); return }
    setSaved(true)
    setEntered(false)
    onSaved?.()
  }

  /** v3: checks the name, keeps it, closes the panel — the gallery then leads with the preview. */
  // v3: the name as last saved — editing it on the page afterwards is what brings Preview up
  const tapTextKey = JSON.stringify(tapFields.map((f) => textValues(template, f, state).map((t) => t.trim())))
  const [savedTextKey, setSavedTextKey] = useState<string | null>(null)
  const handleSaveName = () => {
    const missing = missingRequired(template, tapFields, state)
    setErrors(missing)
    if (missing.length > 0) return
    setSaved(true)
    setSavedTextKey(tapTextKey)
    setEntered(false)
  }

  /** Desktop V1 / V4: closing the inline fields keeps them — V1 shows them as saved. */
  const finishCloseInline = () => {
    if (rowMode && missingRequired(template, panelFields, state).length === 0) setSaved(true)
    setClosingInline(false)
    setEntered(false)
    setReturnedToCta(true)
  }
  /** Desktop: the opened section folds back down to the button's height, then the button returns */
  const closeInline = () => {
    const el = inlineOpenRef.current
    if (!el || window.matchMedia('(prefers-reduced-motion: reduce)').matches) { finishCloseInline(); return }
    el.style.setProperty('--open-h', `${el.scrollHeight}px`)
    setClosingInline(true)
  }

  const handleAddToBag = () => {
    const bad = validate(steps.map((_, i) => i))
    if (bad !== null) {
      setStepIdx(bad)
      if (!inline) setEntered(true)
      return
    }
    const accent = accentOffered && diamondAccent
    const selectedOptions = [...cartOptions(template, state), ...(accent ? [{ label: 'Diamond accent', value: 'Yes' }] : [])]
    const item: CartItem = {
      id: `${product.id}-${Date.now()}`,
      name: product.name,
      price: price + (accent ? DIAMOND_ACCENT_CENTS : 0),
      originalPrice: salePercent ? fullPrice + (accent ? DIAMOND_ACCENT_CENTS : 0) : undefined,
      image: (!loading && preview) || product.image,
      isPersonalized: Object.values(state.text).some((t) => t.trim()),
      rating: product.rating,
      reviewCount: product.reviewCount,
      selectedOptions,
    }
    // Editing the design just added (Edit → Update Item): it replaces that bag
    // item in place — same id and spot, its gift packaging and protection kept.
    // If it has left the bag meanwhile, it goes back in as a new item.
    const editing = editingId ? cartItems.find((it) => it.id === editingId) : undefined
    if (editing) {
      Object.assign(item, { ...editing, ...item, id: editing.id })
      replaceItems(cartItems.map((it) => (it.id === editing.id ? item : it)))
    } else {
      addItem(item)
    }
    setEditingId(null)
    // The nested item, staged in its Quick Add panel, goes in with it
    nested.stagedItems.forEach((it) => addItem(it))
    nested.clear()
    setEntered(false)
    // As Music Memories: the form gives way to "Added to your bag" and Personalize Another
    const texts = template.fields
      .filter((f) => f.type === 'text' && isVisible(f, state))
      .flatMap((f) => textValues(template, f, state))
      .map((t) => t.trim())
      .filter(Boolean)
    const textLabels = new Set(template.fields.filter((f) => f.type === 'text').map((f) => f.cartName))
    setAddedItem({
      id: item.id,
      image: (!loading && preview) || product.image,
      title: texts.length ? texts.map((t) => `“${t}”`).join(', ') : product.name,
      subtitle: selectedOptions
        .filter((o) => !textLabels.has(o.label.replace(/ \d+$/, '')))
        .map((o) => o.value)
        .join(' · '),
      rows: selectedOptions.map((o) => ({ k: o.label, v: o.value })),
    })
    setAddedOpen(false)
    // An update isn't a new add, so the bag opens without "Successfully added"
    openCart(!editing)
  }

  // ── Added to your bag (as Music Memories) ───────────────────────────────────
  const [addedItem, setAddedItem] = useState<{ id: string; image: string; title: string; subtitle: string; rows: { k: string; v: string }[] } | null>(null)
  const [addedOpen, setAddedOpen] = useState(false)
  useEffect(() => { onAddedChange?.(!!addedItem) }, [addedItem, onAddedChange])
  useEffect(() => () => onAddedChange?.(false), [onAddedChange])
  /** Edit: back to the form with this design's answers (behind the row: the panel opens). */
  const editAdded = () => {
    if (addedItem) setEditingId(addedItem.id)
    setAddedItem(null)
    if (rowMode || container === 'panel') enter()
  }

  // ── Rendering ───────────────────────────────────────────────────────────────
  // v3: right after saving there's nothing new to preview. Once the shopper
  // edits the saved name on the page, a Preview button beside it opens the
  // panel again (saving there hides it). Clearing the name hides it too.
  const previewButtonFor = (field: Field) => tapMode && isSaved && tapTextKey !== savedTextKey && tapFields.includes(field)

  /**
   * Phase 2's full-screen steps, whatever the page uses. Every row keeps its
   * pick in the middle, named under it:
   * - pictures or colors (a material, a heart, a cut): circles, the picked
   *   value's name below ("18K Gold Vermeil", "Round")
   * - text (letters, a carat size, "♋ Cancer"): boxes — square for a single
   *   character, wider for words — that show their own value: nothing below
   * No field titles inside a step: the step's title names it.
   */
  const fullscreenGroup = (field: Field, g: OptionGroup): OptionGroup => {
    const centred = { centerSelected: true, labelShowsValue: true }
    if (g.kind === 'text-input') {
      if (!g.letters) return g
      return { ...g, ...centred, keyboard: false, lettersLayout: 'row' as const, valueOnlyLabel: false, labelPlacement: 'none' as const }
    }
    if (g.kind === 'addon') return g
    if (g.values.some((v) => v.image || v.swatchColor)) {
      return {
        ...g, ...centred, display: 'carousel' as const, tile: 'image-only' as const, size: 'sm' as const,
        valueOnlyLabel: true, labelPlacement: 'below' as const,
        priceBelow: g.priceBelow ?? field.pricing === 'base',
      }
    }
    const single = g.values.every((v) => v.label.replace(/\uFE0E/g, '').length <= 2)
    return {
      ...g, ...centred, display: 'carousel' as const, tile: 'text' as const, textShape: single ? 'square' as const : 'pill' as const,
      valueOnlyLabel: false, labelPlacement: 'none' as const,
    }
  }

  const renderField = (fieldIn: Field, displayType?: FieldDisplayType, opts?: { inPanel?: boolean; centered?: boolean; fullscreen?: boolean }) => {
    let field = fieldIn
    if (!isVisible(field, state)) return null
    // No help link in a panel or on v3's name; Preview only on the page
    const showHelpLink = !!field.helpLink && !opts?.inPanel && !(tapMode && tapFields.includes(field))
    const showPreview = previewButtonFor(field) && !opts?.inPanel
    // The name on a v3 page keeps one wrapper whether or not Preview shows,
    // so the input never remounts (and the keyboard stays up) as it comes and goes
    const previewSlot = tapMode && tapFields.includes(field) && !opts?.inPanel

    // A fixed answer, stated rather than asked: the field's label over a box
    // that looks like the other fields but can't be changed ("One Size")
    if (field.fixed) {
      return (
        <div key={field.fieldId} className={styles.fixedField}>
          <p className={styles.fixedLabel}>{field.name}</p>
          <p className={styles.fixedValue} aria-readonly="true">{field.values?.[0]?.label}</p>
        </div>
      )
    }

    if (field.derivedFrom) {
      return (
        <div key={field.fieldId} className={styles.derived}>
          <p className={styles.derivedLabel}>{field.name}</p>
          <p className={styles.derivedValue}>{derivedText(template, field, state)}</p>
        </div>
      )
    }

    // V5's copy: "Material" over the material, a helper under the name
    // (The image-only tiles name the picked one beside the label themselves: "Material — Gold Vermeil")
    if (jewelry && field.pricing === 'base') {
      // Just "Material" (OAL: "Finish"): the carousel's tiles name the picked one
      // themselves, and the image-only swatches name it beside the label
      field = { ...field, name: materialLabel(brand) }
    }
    // (Its error keeps the plain name: "Please fill in your name")
    const plainName = field.name
    if (field.fieldId === previewLabelFieldId && previewLabel) {
      field = { ...field, name: previewLabel }
    }
    if (jewelry && field.type === 'text' && !field.note && field.textMaxLength && !field.keyboard && !field.lengthFrom && !field.letterChoices) {
      field = { ...field, note: { text: `Letters only, up to ${field.textMaxLength} characters` } }
    }
    // Demo toggle: the material as the carousel's standard image-only tiles
    const fieldGroups = groupsForField(template, field, state, displayType).map((g) =>
      materialImageOnly && field.pricing === 'base' && g.kind === 'choice'
        // Every theme, OAL included, prices each swatch under it, as TGR does
        ? { ...g, display: 'carousel' as const, tile: 'image-only' as const, size: 'sm' as const, priceBelow: true }
        : g,
    ).map((g) =>
      // OAL: no prices on the finishes — the page says "Starting at", Add to bag the total
      // (Not on the image-only swatches: they show each price, as TGR's)
      hideFinishPrices && !materialImageOnly && field.pricing === 'base' && g.kind === 'choice'
        ? { ...g, values: g.values.map((v) => ({ ...v, priceLabel: undefined })) }
        : g,
    ).map((g) =>
      // OAL: no "Select finish" title over the swatches — just the picked one, "18K Gold Vermeil"
      brand === 'oal' && field.pricing === 'base' && g.kind === 'choice'
        ? { ...g, valueOnlyLabel: true }
        : g,
    ).map((g) => (opts?.fullscreen ? fullscreenGroup(field, g) : g))
    const slots = Object.fromEntries(
      fieldGroups.filter((g) => errors.includes(g.id)).map((g) => {
        // Filled in but short of a conditional minimum: say why (a stone needs two initials)
        const text = (state.text[g.id] ?? '').trim()
        const n = setLength(template, field, state)
        const message = text && n && shortOfSetLength(template, field, text, state)
          ? `Please enter ${n} letters` // 3 initials chosen, 2 typed
          : text && field.minLengthWhen && tooShort(field, text, state) ? field.minLengthWhen.message : `Please fill in ${(g.label === previewLabel ? plainName : g.label).toLowerCase()}`
        return [g.id, <p key="err" className={styles.error} role="alert">{message}</p>]
      }),
    )
    return (
      <div key={field.fieldId} className={styles.field} data-field-id={field.fieldId}>
        {(showHelpLink || field.tooltip || field.fieldId === firstTextFieldId) && (
          <div className={styles.fieldAside}>
            {field.fieldId === firstTextFieldId && (
              <button type="button" className={styles.autofillButton} onClick={autofillText}>Autofill</button>
            )}
            {field.tooltip && <FieldTooltip text={field.tooltip} Icon={TooltipIcon} />}
            {showHelpLink && (
              <a href="#" className={styles.helpLink} onClick={(e) => e.preventDefault()}>{field.helpLink}</a>
            )}
          </div>
        )}
        {previewSlot ? (
          <div className={styles.previewRow}>
            <div className={styles.previewRowField}>
              <ProductOptions groups={fieldGroups} options={options} basePrice={price} slots={slots} />
            </div>
            {showPreview && (
              <Button variant="secondary" className={styles.previewButton} onClick={() => setEntered(true)} aria-haspopup="dialog">Preview</Button>
            )}
          </div>
        ) : (
          <ProductOptions groups={fieldGroups} options={options} basePrice={price} slots={slots} align={opts?.centered ? 'center' : 'start'} />
        )}
        {field.note && (
          <p className={`${styles.note} ${field.note.tone === 'warning' ? styles.noteWarning : ''}`}>{field.note.text}</p>
        )}
        {/* This choice raises another field's minimum and that field is short:
            say so here (a stone needs a second initial to sit between) */}
        {template.fields
          .filter((t) => t.minLengthWhen && (Array.isArray(t.minLengthWhen.when) ? t.minLengthWhen.when : [t.minLengthWhen.when]).some((c) => c.fieldId === field.fieldId))
          .filter((t) => textValues(template, t, state).some((v) => v.trim() && tooShort(t, v.trim(), state)))
          .map((t) => <p key={t.fieldId} className={`${styles.note} ${styles.noteWarning}`}>{t.minLengthWhen!.message}</p>)}
      </div>
    )
  }

  const renderStep = (i: number) => (
    <div className={styles.stepFields}>
      {stepFields(template, steps[i]).map((f) => renderField(f, steps[i].display?.[f.fieldId]))}
      {/* V5's Customize: the OAL diamond accent, then the upsell (where MM has its slipmat) */}
      {jewelry && i === steps.length - 1 && accentOffered && (
        <label className={styles.accentRow}>
          <input type="checkbox" checked={diamondAccent} onChange={(e) => setDiamondAccent(e.target.checked)} />
          <span className={styles.accentLabel}>Add a diamond accent</span>
          <span className={styles.accentPrice}>+{formatPrice(DIAMOND_ACCENT_CENTS)}</span>
        </label>
      )}
      {jewelry && i === steps.length - 1 && nested.ui}
    </div>
  )

  const personalizeNowLabel = hasText ? 'Continue Personalizing' : 'Personalize Now'
  const nextLabel = (flow.nextCta ?? 'Continue to {next}').replace('{next}', steps[stepIdx + 1]?.label ?? '')
  // Back from "Added to your bag" through Edit: the button updates that item
  const addLabel = editingId ? 'Update Item' : `Add to Bag – ${formatPrice(price + nested.nestedTotal)}`
  // V5: "Add to bag · $199", with its add-ons in the total
  const jewelryTotal = price + nested.nestedTotal + (diamondAccent ? DIAMOND_ACCENT_CENTS : 0)

  // Last step: MM's subtotal row above a plain Add to Bag — or, behind the
  // row, Save (Add to Bag stays on the page)
  const stepCta = jewelry ? (
    lastStep ? (
      /* Back to step 1 (a square arrow), then Add to bag with the running total */
      <div className={styles.jewelryFooter}>
        <button type="button" className={styles.stepBackSquare} onClick={() => setStepIdx(0)} aria-label="Back to Personalize">
          <span className={styles.stepBackIcon} aria-hidden="true"><ArrowIcon size={24} /></span>
        </button>
        <Button variant="add-to-cart" className={styles.cta} onClick={handleAddToBag}>Add to bag · {formatPrice(jewelryTotal)}</Button>
      </div>
    ) : (
      <Button variant="primary" className={styles.cta} onClick={handleNext}>Next: {steps[stepIdx + 1]?.label}</Button>
    )
  ) : lastStep && rowMode ? (
    <Button variant="primary" className={styles.cta} onClick={handleSave}>Save</Button>
  ) : lastStep ? (
    <div className={styles.finalCta}>
      {nested.ui}
      <div className={mm.subtotalRow}>
        <span className={mm.subtotalLabel}>Subtotal:</span>
        <strong className={mm.subtotalPrice}>{formatPrice(price)}</strong>
      </div>
      <Button variant="add-to-cart" className={styles.cta} onClick={handleAddToBag}>Add to Bag</Button>
    </div>
  ) : <Button variant="primary" className={styles.cta} onClick={handleNext}>{nextLabel}</Button>

  // Several steps: numbered tabs. One step: its label and hint as the header.
  const stepHeader = steps.length === 1 ? (
    <div className={styles.stepHeader}>
      <span className={styles.tabTitle}>{steps[0].label}</span>
      {steps[0].hint && <span className={styles.tabSub}>{steps[0].hint}</span>}
    </div>
  ) : steps.length > 1 && (
    <div className={styles.tabs} role="tablist" style={{ gridTemplateColumns: `repeat(${steps.length}, 1fr)` }}>
      {steps.map((s, i) => (
        <button
          key={s.label}
          type="button"
          role="tab"
          aria-selected={i === stepIdx}
          className={`${styles.tab} ${i === stepIdx ? styles.tabActive : ''}`}
          onClick={() => setStepIdx(i)}
        >
          <span className={styles.tabStep}>{i + 1}</span>
          <span className={styles.tabTitle}>{s.label}</span>
          {s.hint && <span className={styles.tabSub}>{s.hint}</span>}
        </button>
      ))}
    </div>
  )

  const rating = product.rating ?? 0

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
            {/* On sale: the full price crossed out, the selling price, "Save N%" */}
            {salePercent > 0 && <span className={pdp.priceOriginal}>{formatPrice(startingAt ? startFull : shownFull)}</span>}
            <span className={`${pdp.priceCurrent} ${salePercent > 0 ? pdp.priceOnSale : ''}`} aria-live="polite">{priceLabel}</span>
            {salePercent > 0 && <span className={pdp.priceSave}>Save {salePercent}%</span>}
          </div>
        </div>
        <div className={pdp.ratingRow}>
          <div className={pdp.stars} aria-label={`${rating} out of 5 stars`}>
            {[1, 2, 3, 4, 5].map((i) => (
              <span key={i} className={i <= Math.round(rating) ? pdp.starFilled : pdp.starEmpty}><StarIcon size={20} /></span>
            ))}
          </div>
          <span className={pdp.ratingValue}>{rating}</span>
          <a
            href="#reviews"
            className={pdp.ratingCount}
            onClick={(e) => { e.preventDefault(); document.getElementById('reviews')?.scrollIntoView({ behavior: 'smooth', block: 'start' }) }}
          >{(product.reviewCount ?? 0).toLocaleString()} Reviews</a>
        </div>
      </div>
  )

  // Desktop: while the steps are open the column is no longer pinned, so a
  // tall Customize step scrolls with the page instead of running off the window
  // ── Phase 2: the design in full screen, a step per part of the necklace ──
  // Into the theme's root, not the body: the theme's tokens are scoped to [data-theme]
  const [portalRoot, setPortalRoot] = useState<Element | null>(null)
  useEffect(() => setPortalRoot(rootRef.current?.closest('[data-theme]') ?? document.body), [])
  const fsSteps = template.fullscreenSteps
  const fsPieces = fsSteps ? movingNecklacePieces(placeholderSpecOf(template), shopperInput) : null
  const fullscreenView = fullscreen && fsSteps && portalRoot ? createPortal(
    <PersonalizeFullscreen
      open={fullscreen.open}
      onClose={fullscreen.onClose}
      title={product.name}
      price={formatPrice(price)}
      icons={{ ArrowIcon, XIcon, TitleIcon: AiMagicIcon, CheckmarkIcon }}
      steps={fsSteps.map((st, i): FullscreenStepView => {
        const fields = st.fieldIds.map((id) => fieldById(template, id)).filter((f): f is Field => !!f)
        // One field: titled as the page names it (the material: "Material"); several: the step's own name
        const single = fields.length === 1 ? fields[0] : undefined
        const title = single ? (single.pricing === 'base' ? 'Material' : single.name) : st.label
        return {
          id: `${i}-${st.label}`,
          label: title,
          summary: summaryLines(template, fields, state).map((l) => l.value).join(', '),
          content: (
            <div className={styles.stepFields}>
              {fields.map((f) => renderField(f, undefined, { inPanel: true, centered: true, fullscreen: true }))}
            </div>
          ),
        }
      })}
      stage={
        <NecklacePreview
          name={engravingText}
          pieces={fsPieces?.pieces}
          fontFamily={fsPieces?.font}
          metal={metalForMaterial(pickedMaterial)}
          hang="sides"
        />
      }
    />,
    portalRoot,
  ) : null

  return (
    <section ref={rootRef} id="buy-box" className={`${pdp.formPanel} ${unpinned ? pdp.formPanelUnpinned : ''}`} aria-label="Product options">
      {/* Header — title, live price, rating; above the gallery when given a slot (V2) */}
      {headerSlot ? createPortal(header, headerSlot) : header}

      <div className={`${styles.customizer} ${headerSlot ? styles.customizerHeaderless : ''}`}>
        {addedItem ? (
          /* ── Added to your bag: the design in the bag, then Personalize Another ── */
          <>
            <div className={styles.addedCard}>
              <div className={styles.addedHeader}>
                <span className={styles.addedCheck} aria-hidden="true"><CheckmarkIcon size={14} /></span>
                <span className={styles.addedTitle}>Added to your bag</span>
              </div>
              <button
                type="button"
                className={styles.addedItem}
                onClick={() => setAddedOpen((o) => !o)}
                aria-expanded={addedOpen}
                aria-label="Show design details"
              >
                <span className={styles.addedThumb}><img src={addedItem.image} alt="" /></span>
                <span className={styles.addedText}>
                  <span className={styles.addedName}>{addedItem.title}</span>
                  {addedItem.subtitle && <span className={styles.addedSub}>{addedItem.subtitle}</span>}
                </span>
                <span className={`${styles.addedChevron} ${addedOpen ? styles.addedChevronOpen : ''}`} aria-hidden="true">
                  <ChevronIcon size={20} />
                </span>
              </button>
              {addedOpen && (
                <div className={styles.addedDetails}>
                  <dl className={styles.addedRows}>
                    {addedItem.rows.map((r) => (
                      <div key={r.k} className={styles.addedRow}>
                        <dt className={styles.addedKey}>{r.k}:</dt>
                        <dd className={styles.addedValue}>{r.v}</dd>
                      </div>
                    ))}
                  </dl>
                  <button type="button" className={styles.addedEdit} onClick={editAdded} aria-label="Edit this design">Edit</button>
                </div>
              )}
            </div>
            <Button variant="add-to-cart" className={styles.cta} onClick={onPersonalizeAnother} leadingIcon={<AiMagicIcon size={24} />}>Personalize Another</Button>
            {belowCta}
          </>
        ) : inline ? (
          /* ── Inline: every step's fields on the page, then Add to Bag ── */
          <>
            {steps.map((s, i) => (
              <div key={s.label} className={styles.inlineStep} onFocus={handlePageFocus}>
                {steps.length > 1 && <h2 className={styles.inlineStepTitle}>{s.label}</h2>}
                {renderStep(i)}
              </div>
            ))}
            {nested.ui}
            {/* data-main-cta: the page's sticky mobile gallery (V2) lets go here */}
            <div ref={ctaRef} data-main-cta="">
              <Button variant="add-to-cart" className={styles.cta} onClick={handleAddToBag}>{addLabel}</Button>
            </div>
            {belowCta}
          </>
        ) : (
          /* ── Stepped: entry fields on the page; the CTA opens the steps ── */
          <>
            {hidesEntryFields && (
              /* MM's Back: returns to the page state, input kept */
              <button type="button" className={styles.back} onClick={() => setEntered(false)}>
                <span className={styles.backIcon} aria-hidden="true"><ChevronIcon size={16} /></span>
                Back
              </button>
            )}
            {pageEntryFields.map((f) => renderField(f))}
            {jewelryCard && !cardOpen ? (
              /* V5: the entry card — no section title; the card or the sticky CTA opens the flow */
              <div ref={ctaRef}>
                <button type="button" className={styles.personalizeRow} onClick={enter} aria-haspopup="dialog">
                  <span className={styles.rowIcon} aria-hidden="true"><AiMagicIcon size={32} /></span>
                  <span className={styles.rowText}>
                    {/* Back out of the steps with something personalized: it's kept,
                        and the card picks up where the shopper left off */}
                    <span className={styles.rowTitle}>{hasText ? 'Continue Personalizing' : 'Personalize yours'}</span>
                    <span className={styles.rowSub}>{hasText ? [savedName, savedDetails].filter(Boolean).join(' · ') : rowCopy.description}</span>
                  </span>
                  <span className={styles.rowChevron} aria-hidden="true"><ArrowIcon size={24} /></span>
                </button>
              </div>
            ) : rowMode && cardOpen ? (
              /* V1 on desktop, opened: a card with the fields, then the page's
                 Add to Bag. It opens out of the row it replaces rather than jumping in */
              <div
                ref={inlineOpenRef}
                className={closingInline ? styles.inlineOpenExit : styles.inlineOpenEnter}
                onAnimationEnd={(e) => { if (closingInline && e.target === e.currentTarget) finishCloseInline() }}
              >
                <div className={styles.rowGroup}>
                <div className={styles.card}>
                  {/* Tabs for several steps; one step gets a title strip with the wand
                      ("Add Personalization") and an X that closes back to the page */}
                  {steps.length > 1 ? stepHeader : (
                    <div className={`${styles.stepHeader} ${styles.inlineOpenHeader} ${styles.inlineOpenHeaderTinted}`}>
                      <span className={styles.inlineOpenTitle}>
                        <AiMagicIcon size={24} />
                        Add Personalization
                      </span>
                      {/* Closes back to the row / Personalize Now, entries kept */}
                      <button type="button" className={styles.inlineOpenClose} onClick={closeInline} aria-label="Close personalization">
                        <XIcon size={20} />
                      </button>
                    </div>
                  )}
                  <div className={`${styles.cardBody} ${styles.inlineOpenBody}`}>
                    {stepFields(template, steps[stepIdx]).map((f) => renderField(f, steps[stepIdx].display?.[f.fieldId], { inPanel: true }))}
                  </div>
                </div>
                </div>
                {!lastStep ? stepCta : (
                  <>
                    {nested.ui}
                    <div ref={ctaRef}>
                      <Button variant="add-to-cart" className={styles.cta} onClick={handleAddToBag}>{addLabel}</Button>
                    </div>
                  </>
                )}
              </div>
            ) : buyInPanel && !cardOpen ? (
              /* V4: one CTA opens V5's two steps (a sheet on mobile, tabs on
                 desktop). Closed with a name in it, it picks up where the shopper left off. */
              <>
                <div ref={ctaRef} className={returnedToCta ? styles.ctaReturn : undefined}>
                  <Button variant="add-to-cart" className={styles.cta} onClick={enter} aria-haspopup="dialog" leadingIcon={<AiMagicIcon size={24} />}>{personalizeNowLabel}</Button>
                </div>
              </>
            ) : rowMode ? (
              /* Behind the row: the Personalize row opens the panel; Add to Bag stays here */
              <>
                {/* Titled like the page's other sections ("Select material") */}
                <div className={`${styles.rowGroup} ${returnedToCta ? styles.ctaReturn : ''}`}>
                <p className={styles.rowGroupLabel}>Add Personalization</p>
                <button type="button" className={styles.personalizeRow} onClick={enter} aria-haspopup="dialog">
                  <span className={styles.rowIcon} aria-hidden="true"><AiMagicIcon size={32} /></span>
                  <span className={styles.rowText}>
                    {/* Unsaved: just the description (the section title says "Add Personalization").
                        Saved: as the bag card — the name, then the chain */}
                    {isSaved ? (
                      <>
                        <span className={styles.addedName}>{savedName}</span>
                        {savedDetails && <span className={styles.addedSub}>{savedDetails}</span>}
                      </>
                    ) : (
                      <span className={styles.rowSub}>{rowCopy.description}</span>
                    )}
                  </span>
                  {isSaved
                    ? <span className={styles.rowModify}>Modify</span>
                    : <span className={styles.rowChevron} aria-hidden="true"><ArrowIcon size={24} /></span>}
                </button>
                </div>
                {nested.ui}
                <div ref={ctaRef}>
                  <Button variant="add-to-cart" className={styles.cta} onClick={handleAddToBag}>{addLabel}</Button>
                </div>
              </>
            ) : cardOpen ? (
              /* Card: the CTA gives way to the steps, in a card on the page.
                 V5, as Music Memories: a rule, then Back, above the tabs */
              <>
                {jewelry && !openOnPage && (
                  <div className={styles.backRule}>
                    <button type="button" className={styles.back} onClick={() => setEntered(false)}>
                      <span className={styles.backIcon} aria-hidden="true"><ChevronIcon size={16} /></span>
                      Back
                    </button>
                  </div>
                )}
                {/* No frame: the tabs in their own box, the fields full width under them (as LAL) */}
                <div className={`${styles.card} ${styles.cardOpen}`}>
                  {stepHeader}
                  <div className={styles.cardBody} role="tabpanel">
                    {renderStep(stepIdx)}
                    {stepCta}
                  </div>
                </div>
              </>
            ) : (
              <div ref={ctaRef}>
                <Button variant="primary" className={styles.cta} onClick={enter}>{entryCta}</Button>
              </div>
            )}
            {belowCta}
          </>
        )}
      </div>

      {flow.stickyBar && !addedItem && (
        <StickyCustomizeBar
          watch={ctaRef}
          target={rootRef}
          onClick={inline ? (stickyAddToBag && readyToAdd ? handleAddToBag : undefined) : buyInPanel || jewelry ? enter : rowMode ? handleAddToBag : enter}
          label={inline ? (stickyAddToBag ? addLabel : undefined) : jewelry ? personalizeNowLabel : rowMode ? addLabel : entryCta}
        />
      )}

      {/* ── v3 (mobile): the name in a sheet, preview on top, Save — opened by a tap on the name, then by Preview ── */}
      {tapMode && (
        <CustomizerPanel
          open={entered}
          onClose={() => setEntered(false)}
          ariaLabel={rowCopy.title}
          // Hugs the preview, the name and Save — not a full-screen sheet
          fitContent
          previewFullBleed
          closeIcon={<XIcon size={20} />}
          preview={livePreview.enabled ? (
            <div className={styles.panelPreview}>
              {/* The sample name ("Carrie") until the shopper types, then theirs — full width, square */}
              <img src={preview ?? product.image} alt={preview ? 'Live preview' : product.name} className={styles.panelPreviewFull} />
              {preview && (
                <span className={styles.panelPreviewNote}>
                  <LivePreviewNote disclaimer={livePreview.disclaimer} loading={loading} />
                </span>
              )}
            </div>
          ) : undefined}
        >
          {/* The name, Save right under it */}
          <div ref={tapPanelRef} className={`${styles.stepFields} ${styles.tapPanelBody}`}>
            {tapFields.map((f) => renderField(f, undefined, { inPanel: true }))}
            <Button variant="primary" className={styles.cta} onClick={handleSaveName}>Save</Button>
          </div>
        </CustomizerPanel>
      )}

      {/* ── Panel: steps in the slide-in sheet, preview on top (mobile) ── */}
      {container === 'panel' && (
        <CustomizerPanel
          open={usePanel && entered}
          onClose={() => setEntered(false)}
          ariaLabel={rowMode ? rowCopy.title : jewelryCard ? 'Personalize yours' : buyInPanel ? 'Personalize' : entryCta}
          desktop="hidden"
          closeIcon={<XIcon size={20} />}
          // V5: no title bar — the preview runs to the top, a 44px X over its corner
          closeSize={jewelry ? 'large' : 'default'}
          scrollResetKey={stepIdx}
          fitContent={compactPanel || jewelry}
          previewFullBleed={compactPanel || jewelry}
          preview={livePreview.enabled ? (
            <div className={`${styles.panelPreview} ${jewelry ? styles.panelPreviewStack : ''}`}>
              {/* The product's own image until the shopper types, then the preview */}
              <img src={preview ?? product.image} alt={preview ? 'Live preview' : product.name} className={compactPanel || jewelry ? styles.panelPreviewFull : styles.panelPreviewImg} />
              {preview && (
                <span className={styles.panelPreviewNote}>
                  <LivePreviewNote disclaimer={livePreview.disclaimer} loading={loading} />
                </span>
              )}
            </div>
          ) : undefined}
          footer={compactPanel ? undefined : stepCta}
        >
          {compactPanel ? (
            /* As v3's: the fields, Save right under them */
            <div className={`${styles.stepFields} ${styles.tapPanelBody}`}>
              {stepFields(template, steps[0]).map((f) => renderField(f, steps[0].display?.[f.fieldId], { inPanel: true }))}
              {stepCta}
            </div>
          ) : (
            <>
              {/* In the sheet the tabs stand on their own, so they get a frame of their own */}
              <div className={styles.panelTabs}>{stepHeader}</div>
              <div className={styles.panelBody} role="tabpanel">{renderStep(stepIdx)}</div>
            </>
          )}
        </CustomizerPanel>
      )}
      {/* Phase 2: the design in full screen (in the theme's root, over the whole page) */}
      {fullscreenView}
    </section>
  )
}
