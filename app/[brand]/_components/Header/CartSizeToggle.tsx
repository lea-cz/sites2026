'use client'

import { useCallback, useEffect, useId, useRef, useState } from 'react'
import type React from 'react'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'

import { PanelPortal } from '../PanelPortal'
import { useCart } from '../../_context/CartContext'
import { useDemoCartSync } from '../../_context/useDemoCartSync'
import { getBrandFromPathname } from '../../_config/brands'
import { getDemoCartItems, ERROR_PREVIEW_CART_SIZE } from '../../_config/demoCart'
import { getFlowConfig } from '../../_config/flow'
import {
  CART_SIZE_PARAM,
  DEMO_CART_SIZES,
  GIFTING_VARIANTS,
  GIFTING_VARIANT_PARAM,
  STATE_PARAM,
  readCartSize,
  readFlow,
  readGiftingVariant,
  readIsErrorState,
  readIsOosState,
  readIsOutdatedState,
  readOosScenario,
  OOS_SCENARIOS,
  OOS_SCENARIO_LABELS,
  OOS_SCENARIO_PARAM,
  DEFAULT_OOS_SCENARIO,
  oosScenarioSize,
  type OosScenario,
  readIsSaleState,
  PICKER_LAYOUTS,
  PICKER_LAYOUT_LABELS,
  PICKER_LAYOUT_PARAM,
  readPickerLayout,
  giftingVariantsFor,
  giftingButtonFor,
  resolveGiftingVariant,
} from '../../_config/demoParams'
import {
  OUTDATED_SCENARIOS,
  OUTDATED_SCENARIO_LABELS,
  OUTDATED_SCENARIO_PARAM,
  DEFAULT_OUTDATED_SCENARIO,
  outdatedScenarioSize,
  readOutdatedScenario,
  type OutdatedScenario,
} from '../../_config/outdatedPreview'
import styles from './Header.module.css'

interface DropdownProps {
  /** What the closed control reads — the value, so the header states it. */
  label: string
  /** Names the control for anyone who cannot see which value it holds. */
  title: string
  className?: string
  /** Given a way to close, so choosing a value can dismiss the panel. */
  children: (close: () => void) => React.ReactNode
}

/**
 * One scenario control: a pill that opens a small panel.
 *
 * Portalled and pinned in viewport coordinates — the checkout bar's switcher
 * carries a transform, which makes a stacking context that would otherwise bury
 * this panel under the page's sticky chrome however high its z-index.
 */
export function Dropdown({ label, title, className, children }: DropdownProps) {
  const [open, setOpen] = useState(false)
  // Desktop: the panel's right edge under the trigger's (the chips sit at the
  // bar's right). Mobile: centred under it — the chips are centred there.
  const [anchor, setAnchor] = useState<{ top: number; right?: number; centre?: number } | null>(null)
  const panelRef   = useRef<HTMLDivElement>(null)
  const triggerRef = useRef<HTMLButtonElement>(null)
  // Mobile: centred under the trigger, but kept inside the page's side
  // margins — the first chip sits near the left edge, and a centred panel
  // would run off the screen there
  // (Measured as the panel mounts: it renders through a portal, so it isn't
  // there yet when the trigger's own effects run)
  const [left, setLeft] = useState<number | null>(null)
  const centre = anchor?.centre
  const setPanel = useCallback((panel: HTMLDivElement | null) => {
    panelRef.current = panel
    if (!panel || centre === undefined) { setLeft(null); return }
    const margin = parseFloat(getComputedStyle(panel).getPropertyValue('--layout-page-margin')) || 16
    const width = panel.offsetWidth
    setLeft(Math.min(Math.max(centre - width / 2, margin), window.innerWidth - margin - width))
  }, [centre])

  const measure = useCallback(() => {
    const r = triggerRef.current?.getBoundingClientRect()
    if (!r) return
    setAnchor(window.innerWidth < 1024
      ? { top: r.bottom + 8, centre: r.left + r.width / 2 }
      : { top: r.bottom + 8, right: window.innerWidth - r.right })
  }, [])

  useEffect(() => {
    if (!open) return
    measure()

    const onPointerDown = (e: MouseEvent) => {
      const t = e.target as Node
      if (panelRef.current?.contains(t) || triggerRef.current?.contains(t)) return
      setOpen(false)
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      setOpen(false)
      triggerRef.current?.focus()
    }

    document.addEventListener('mousedown', onPointerDown)
    document.addEventListener('keydown', onKeyDown)
    window.addEventListener('resize', measure)
    window.addEventListener('scroll', measure, true)
    return () => {
      document.removeEventListener('mousedown', onPointerDown)
      document.removeEventListener('keydown', onKeyDown)
      window.removeEventListener('resize', measure)
      window.removeEventListener('scroll', measure, true)
    }
  }, [open, measure])

  return (
    <div className={styles.scenarioMenu}>
      <div className={className}>
        <button
          ref={triggerRef}
          type="button"
          aria-haspopup="true"
          aria-expanded={open}
          aria-label={title}
          onClick={() => setOpen(o => !o)}
        >
          {label}
          <span className={styles.scenarioCaret} aria-hidden="true" />
        </button>
      </div>

      {open && anchor && (
        <PanelPortal>
          <div
            ref={setPanel}
            className={styles.scenarioPanel}
            style={anchor.centre !== undefined
              ? left !== null
                ? { top: anchor.top, left }
                : { top: anchor.top, left: anchor.centre, transform: 'translateX(-50%)' }
              : { top: anchor.top, right: anchor.right }}
            role="group"
            aria-label={title}
          >
            {children(() => setOpen(false))}
          </div>
        </PanelPortal>
      )}
    </div>
  )
}

/**
 * Demo controls, checkout only. Three, each owning one thing:
 *
 *  · Gifting — the design being compared, so it stays open as a segmented
 *    control. Absent in the flows that gift on the cart page instead.
 *  · Items — how many lines are in the bag.
 *  · Page state — normal, or one of the checkout's previews (sale, error,
 *    outdated items).
 *
 * All of it lives in the URL (`?gifting=v2&items=3&state=error`) so a
 * configuration can be linked rather than described, and each control writes
 * only its own keys — the floating cart's flow and warranty survive untouched.
 */
/** Hover notes for the gifting switcher, shown when the bag has several items. */
const GIFTING_VARIANT_NOTES: Record<string, string> = {
  v1: 'Product displayed first + inline form',
  v2: 'Gift box displayed first + inline form',
  v3: 'Gift box displayed first + panel',
  v4: 'Multiple items cannot be selected',
}

/** Lime and Lou's own notes: its V1 and V2 share a flow, and its options are notes. */
const LAL_GIFTING_VARIANT_NOTES: Record<string, string> = {
  v1: 'Gift note displayed first + inline form',
  v2: 'Gift note displayed first + inline form',
  v3: 'Gift note displayed first + panel',
}

export function CartSizeToggle({ className }: { className?: string }) {
  const { items, replaceItems } = useCart()
  const router       = useRouter()
  const pathname     = usePathname()
  const searchParams = useSearchParams()

  const brand   = getBrandFromPathname(pathname)
  const variant = readGiftingVariant(searchParams)
  // The header renders this control twice (desktop and mobile), so tooltip ids
  // are made unique per instance.
  const tipIdBase = useId()
  // Phases 1 and 2 put gifting on the cart page, so this control has nothing to
  // switch here — it is hidden rather than left sitting inert.
  const giftingInCheckout = getFlowConfig(readFlow(searchParams)).gifting === 'checkout'
  const isError = readIsErrorState(searchParams)
  const isSale  = readIsSaleState(searchParams)
  const isOutdated = readIsOutdatedState(searchParams)
  const isOos      = readIsOosState(searchParams)
  const oosScenario = readOosScenario(searchParams)
  const outdatedScenario = readOutdatedScenario(searchParams)
  const urlSize = readCartSize(searchParams)

  // The bag is the brand's own, so the gifting section sees that brand's items
  // — and, where the brand has them, that item's gift options.
  const demoItems = getDemoCartItems(brand)

  useDemoCartSync()

  /** Rewrites only the keys given; anything else already on the URL survives. */
  const setParams = (next: Record<string, string | null>) => {
    const params = new URLSearchParams(searchParams.toString())
    for (const [key, value] of Object.entries(next)) {
      if (value === null) params.delete(key)
      else params.set(key, value)
    }
    const query = params.toString()
    router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false })
  }

  const count = urlSize ?? items.length

  const showSize = (n: number) => setParams({ [CART_SIZE_PARAM]: String(n) })

  // Pin the bag alongside the flag so the error preview always renders the same
  // checkout, whoever opens the link.
  const showError = () => setParams({
    [CART_SIZE_PARAM]: String(ERROR_PREVIEW_CART_SIZE),
    [STATE_PARAM]:     'error',
    [OUTDATED_SCENARIO_PARAM]: null,
    [OOS_SCENARIO_PARAM]: null,
  })

  // Each outdated scenario pins the bag to the lines it describes.
  const showOutdated = (scenario: OutdatedScenario = DEFAULT_OUTDATED_SCENARIO) => setParams({
    [CART_SIZE_PARAM]:         String(outdatedScenarioSize(scenario)),
    [STATE_PARAM]:             'outdated',
    [OUTDATED_SCENARIO_PARAM]: scenario,
    [OOS_SCENARIO_PARAM]:      null,
  })

  // Likewise each OOS scenario: its unavailable lines plus one in stock.
  const showOos = (scenario: OosScenario = DEFAULT_OOS_SCENARIO) => setParams({
    [CART_SIZE_PARAM]:         String(oosScenarioSize(scenario)),
    [STATE_PARAM]:             'oos',
    [OOS_SCENARIO_PARAM]:      scenario,
    [OUTDATED_SCENARIO_PARAM]: null,
  })

  return (
    <div className={styles.demoControls}>
      {/* ── Gifting variant — only where there is a gifting section to vary ── */}
      {giftingInCheckout && (
        <div className={className} role="group" aria-label="Gifting variant">
          <span aria-hidden="true">Gifting</span>
          {giftingVariantsFor(brand).map(key => {
            // What each version does differently, on hover — only with several
            // items in the bag, which is when the versions actually differ.
            const tip = count > 1 ? (brand === 'lal' ? LAL_GIFTING_VARIANT_NOTES : GIFTING_VARIANT_NOTES)[key] : undefined
            const tipId = `${tipIdBase}-${key}`
            return (
              <button
                key={key}
                type="button"
                aria-label={`Show gifting variant ${key.toUpperCase()}`}
                aria-describedby={tip ? tipId : undefined}
                aria-pressed={giftingButtonFor(brand, variant) === key}
                onClick={() => setParams({ [GIFTING_VARIANT_PARAM]: key })}
              >
                {key.toUpperCase()}
                {tip && (
                  <span id={tipId} role="tooltip" className={styles.variantTip}>{tip}</span>
                )}
              </button>
            )
          })}
        </div>
      )}

      {/* ── V2 only, with several items: how "Which items" lays them out ── */}
      {giftingInCheckout && resolveGiftingVariant(brand, variant) === 'v2' && count > 1 && (
        <Dropdown
          label={`Layout: ${PICKER_LAYOUT_LABELS[readPickerLayout(searchParams)]}`}
          title="Item picker layout"
          className={className}
        >
          {close => (
            <div className={styles.scenarioRow}>
              {PICKER_LAYOUTS.map(key => (
                <button
                  key={key}
                  type="button"
                  aria-pressed={readPickerLayout(searchParams) === key}
                  onClick={() => { setParams({ [PICKER_LAYOUT_PARAM]: key }); close() }}
                >
                  {PICKER_LAYOUT_LABELS[key]}
                </button>
              ))}
            </div>
          )}
        </Dropdown>
      )}

      {/* ── How many lines are in the bag ── */}
      <Dropdown label={`Items ${count}`} title="Items in cart" className={className}>
        {close => (
          <div className={styles.scenarioRow}>
            {DEMO_CART_SIZES.map(n => (
              <button
                key={n}
                type="button"
                aria-label={`Set cart to ${n} ${n === 1 ? 'item' : 'items'}`}
                aria-pressed={count === n}
                onClick={() => { showSize(n); close() }}
              >
                {n}
              </button>
            ))}
          </div>
        )}
      </Dropdown>

      {/* ── Normal, the error preview, or a line marked down ── */}
      <Dropdown
        label={isError ? 'Error' : isSale ? 'Sale' : isOutdated ? 'Outdated' : isOos ? 'OOS' : 'Normal'}
        title="Page state"
        className={className}
      >
        {close => (
          <div className={styles.scenarioRow}>
            <button
              type="button"
              aria-pressed={!isError && !isSale && !isOutdated && !isOos}
              onClick={() => { setParams({ [STATE_PARAM]: null, [OUTDATED_SCENARIO_PARAM]: null, [OOS_SCENARIO_PARAM]: null }); close() }}
            >
              Normal
            </button>
            <button
              type="button"
              aria-label="Preview the cart with an item on sale"
              aria-pressed={isSale}
              onClick={() => { setParams({ [STATE_PARAM]: 'sale', [OUTDATED_SCENARIO_PARAM]: null, [OOS_SCENARIO_PARAM]: null }); close() }}
            >
              Sale
            </button>
            <button
              type="button"
              aria-label="Preview the checkout error state"
              aria-pressed={isError}
              onClick={() => { showError(); close() }}
            >
              Error
            </button>
            <button
              type="button"
              aria-label="Preview the checkout with outdated items"
              aria-pressed={isOutdated}
              onClick={() => { showOutdated(); close() }}
            >
              Outdated
            </button>
            <button
              type="button"
              aria-label="Preview the checkout with an out-of-stock item"
              aria-pressed={isOos}
              onClick={() => { showOos(); close() }}
            >
              OOS
            </button>
          </div>
        )}
      </Dropdown>

      {/* ── Outdated only: which lines are out of date ── */}
      {isOutdated && (
        <Dropdown label={OUTDATED_SCENARIO_LABELS[outdatedScenario]} title="Outdated scenario" className={className}>
          {close => (
            <div className={`${styles.scenarioRow} ${styles.scenarioList}`}>
              {OUTDATED_SCENARIOS.map(scenario => (
                <button
                  key={scenario}
                  type="button"
                  aria-pressed={outdatedScenario === scenario}
                  onClick={() => { showOutdated(scenario); close() }}
                >
                  {OUTDATED_SCENARIO_LABELS[scenario]}
                </button>
              ))}
            </div>
          )}
        </Dropdown>
      )}

      {/* ── OOS only: how many lines are out of stock ── */}
      {isOos && (
        <Dropdown label={OOS_SCENARIO_LABELS[oosScenario]} title="Out-of-stock scenario" className={className}>
          {close => (
            <div className={`${styles.scenarioRow} ${styles.scenarioList}`}>
              {OOS_SCENARIOS.map(scenario => (
                <button
                  key={scenario}
                  type="button"
                  aria-pressed={oosScenario === scenario}
                  onClick={() => { showOos(scenario); close() }}
                >
                  {OOS_SCENARIO_LABELS[scenario]}
                </button>
              ))}
            </div>
          )}
        </Dropdown>
      )}
    </div>
  )
}
