'use client'

import { useEffect, useId, useState } from 'react'
import type React from 'react'
import { Button } from '../../Button'
import { PanelPortal } from '../../PanelPortal'
import type { IconProps } from '@/src/components/icons/Icon'
import {
  formatPrice,
  requiredFieldsMet,
  type CartItem,
  type DesignOption,
  type GiftOption,
  type GiftingIcons,
} from '../GiftingOptions/types'
/* The panel chrome is V1's, imported wholesale: the sheet and its breakpoint,
   the header, the option block, the divider, the fields and the footer. V2 adds
   a step in front of it — it is not a different panel. Only what V2 genuinely
   adds (Back, the item step, the Required badge, the design chips) is styled
   locally. */
import v1 from '../GiftingOptions/GiftingOptions.module.css'
import styles from './GiftingV2.module.css'
import { GiftDetails } from './GiftDetails'
import { ItemPicker } from './ItemPicker'

/**
 * V2 needs a back affordance that V1 has no step to go back from, so it asks
 * for one more icon than V1's set. Extending rather than widening
 * `GiftingIcons` leaves V1's contract exactly as it was.
 */
export interface GiftingV2Icons extends GiftingIcons {
  /** Rotated to read as an "i" — the panel's only informational affordance. */
  WarningIcon: React.ComponentType<IconProps>
  /** V3 only — the inline step's Back. Points right; rotated where used. */
  ArrowIcon?:  React.ComponentType<IconProps>
}

/**
 * A cart line as V2 shows it. Widens V1's `CartItem` with the price, which the
 * item cards display — additive, and a subtype, so it still satisfies every V1
 * helper without V1's own type changing.
 */
export interface GiftItem extends CartItem {
  /** Minor units (cents). Omitted and the card simply shows no price. */
  price?: number
}

/** Last entry is the step on screen; length > 1 is what puts Back in the header. */
export type PanelStep = 'item' | 'config'

/** What the shopper fills in for one item's packaging. */
export interface ItemFields {
  note:   string
  design: string | null
  pname:  string
  photo:  boolean
}

export interface PanelDraft extends ItemFields {
  optionId: string
  itemId:   string | null
  history:  PanelStep[]
  /** Multi-select (V2): every ticked item, in cart order. */
  itemIds?: string[]
  /** Multi-select (V2): each ticked item's own fields. */
  perItem?: Record<string, ItemFields>
}

interface GiftPanelProps {
  icons:   GiftingV2Icons
  /** Settled on the page before the panel opens, and never changeable inside it. */
  option:  GiftOption
  /** The items still open to this packaging — what the item step offers. */
  eligibleItems: GiftItem[]
  /**
   * The chosen item. Passed in rather than looked up: when editing, the item is
   * already wrapped and so is deliberately absent from `eligibleItems`.
   */
  selectedItem?: GiftItem
  /** Names the pieces this packaging cannot go on, when there are any. */
  exclusionNote?: string
  /** Brand-scoped printed designs, shared by every option flagged `designs`. */
  designs: DesignOption[]
  draft:   PanelDraft
  onDraftChange: (next: PanelDraft) => void
  onAddToBag:    () => void
  onClose:       () => void
  onGenerateNote: () => Promise<string>
  /**
   * V3 asks which item on the page, before the panel opens, so the panel's own
   * item step never shows. When given, "Change Item" appears and hands the
   * question back to the page instead of stepping back inside the panel.
   */
  onChangeItem?: () => void
  /**
   * V2: the item step is a multi-select, and the second step has one block of
   * fields per ticked item, so several pieces are wrapped in one pass.
   */
  multi?: boolean
  /** Multi only: fresh fields for an item ticked for the first time. */
  seedItem?: (itemId: string) => ItemFields
}

/**
 * Personalization for one item's packaging, and — only when the answer is
 * genuinely open — the step that asks which item it is for.
 *
 * Packaging is never chosen here. All three ways in settle it on the page
 * first, so the panel only ever collects: which item, then the fields.
 */
export function GiftPanel({
  icons, option, eligibleItems, selectedItem, exclusionNote, designs,
  draft, onDraftChange, onAddToBag, onClose, onGenerateNote, onChangeItem,
  multi = false, seedItem,
}: GiftPanelProps) {
  const { XIcon, CheckmarkIcon, WarningIcon } = icons

  // State, not a ref: PanelPortal returns null on its first render, so a
  // `[]`-keyed effect would run before the node exists and bail. Keying on the
  // node itself is what makes the trap and the per-step focus actually arm.
  const [panelEl, setPanelEl] = useState<HTMLDivElement | null>(null)
  const titleId       = useId()

  const [open, setOpen]                     = useState(false)

  const step      = draft.history[draft.history.length - 1]
  const canGoBack = draft.history.length > 1

  const patch = (next: Partial<PanelDraft>) => onDraftChange({ ...draft, ...next })

  // Double rAF: the portal must commit with the closed transform before we flip,
  // otherwise the panel renders already-open and the slide-in never plays.
  useEffect(() => {
    let inner = 0
    const outer = requestAnimationFrame(() => { inner = requestAnimationFrame(() => setOpen(true)) })
    return () => { cancelAnimationFrame(outer); cancelAnimationFrame(inner) }
  }, [])

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [onClose])

  // ── Focus trap ──────────────────────────────────────────────────────────────
  useEffect(() => {
    if (!panelEl) return

    const focusables = () => Array.from(
      panelEl.querySelectorAll<HTMLElement>(
        'a[href], button:not([disabled]), textarea, input, select, [tabindex]:not([tabindex="-1"])',
      ),
    ).filter(el => el.offsetParent !== null)

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Tab') return
      const list = focusables()
      if (list.length === 0) return
      const first = list[0]
      const last  = list[list.length - 1]
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus() }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus() }
    }

    panelEl.addEventListener('keydown', onKeyDown)
    return () => panelEl.removeEventListener('keydown', onKeyDown)
  }, [panelEl])

  // Each step is a new screen, so focus goes to the top of its content — the
  // body, not the header. Landing on Back the instant you press Next reads as
  // having gone nowhere.
  useEffect(() => {
    if (!panelEl) return
    const body = panelEl.querySelector<HTMLElement>(`.${v1.drawerBody}`) ?? panelEl

    // The radiogroup's tab stop is the point of the item step, and the tooltip
    // beside the question is not: it precedes the cards in the DOM, and focusing
    // it would pop its bubble open every time the step appeared.
    const first =
      body.querySelector<HTMLElement>('[role="radio"][tabindex="0"]') ??
      Array.from(
        body.querySelectorAll<HTMLElement>(
          'button:not([disabled]):not([data-info-tip]), textarea, input, [tabindex="0"]',
        ),
      ).filter(el => el.offsetParent !== null)[0]

    first?.focus()
  }, [step, panelEl])

  // ── Multi-select (V2) ───────────────────────────────────────────────────────
  const selectedIds = draft.itemIds ?? []
  const selectedItems = eligibleItems.filter(i => selectedIds.includes(i.id))

  /** Ticks or unticks one item; a ticked item keeps anything already typed. */
  const toggleItem = (itemId: string) => {
    const on = selectedIds.includes(itemId)
    const ids = on
      ? selectedIds.filter(id => id !== itemId)
      : eligibleItems.map(i => i.id).filter(id => id === itemId || selectedIds.includes(id))
    const perItem = { ...(draft.perItem ?? {}) }
    if (!on && !perItem[itemId] && seedItem) perItem[itemId] = seedItem(itemId)
    patch({ itemIds: ids, perItem })
  }

  /** The box this item will arrive in — follows the design picked for it. */
  const boxImageFor = (fields: ItemFields) =>
    (option.designs && designs.find(d => d.key === fields.design)?.image) || option.imageUrl

  // ── Step: which item ────────────────────────────────────────────────────────
  const itemStep = (
    <div className={v1.stepArea}>
      <ItemPicker
        items={eligibleItems}
        selectedItemId={draft.itemId}
        selectedItemIds={selectedIds}
        exclusionNote={exclusionNote}
        icons={{ CheckmarkIcon, WarningIcon }}
        mode={multi ? 'checkbox' : 'radio'}
        onSelect={multi ? toggleItem : itemId => patch({ itemId })}
      />
    </div>
  )

  // ── Step: configuration, multi — the box once, then one block per item ─────
  const goBackToItems = canGoBack
    ? () => patch({ history: draft.history.slice(0, -1) })
    : undefined

  const multiConfigStep = (
    <>
      <div className={v1.optionBlock}>
        <span className={v1.optionBlockThumb}>
          <img src={option.imageUrl} alt="" aria-hidden="true" className={v1.optionBlockImage} />
        </span>
        <div className={v1.optionBlockText}>
          <p className={v1.optionBlockName}>{option.name}</p>
          {option.description && (
            <p className={v1.optionBlockDescription}>{option.description}</p>
          )}
          <p className={v1.optionBlockPrice}>
            {formatPrice(option.price)}
            {selectedItems.length > 1 && (
              <span className={v1.inlinePanelPriceEach}>
                {` each · ${formatPrice(option.price * selectedItems.length)} for ${selectedItems.length} items`}
              </span>
            )}
          </p>
          {goBackToItems && (
            <button type="button" className={styles.giftForChange} onClick={goBackToItems}>
              Change items
            </button>
          )}
        </div>
      </div>

      {selectedItems.map((item, index) => {
        const fields = draft.perItem?.[item.id]
        if (!fields) return null
        return (
          <section key={item.id} className={v1.inlineItemBlock} aria-label={`Gift for ${item.name}`}>
            <hr className={v1.drawerDivider} />
            {/* Item on the left, the box it gets on the right, so it is always
                clear which box is for which item. */}
            <div className={v1.inlineItemHeader}>
              <span className={v1.inlineItemThumb}>
                <img src={item.imageUrl} alt="" aria-hidden="true" className={v1.inlineItemThumbImage} />
              </span>
              <span className={v1.inlineItemText}>
                {selectedItems.length > 1 && (
                  <span className={v1.inlineItemCount}>Item {index + 1} of {selectedItems.length}</span>
                )}
                <span className={v1.inlineItemName}>{item.name}</span>
                {item.details && <span className={v1.itemDetails}>{item.details}</span>}
                <span className={v1.inlineItemBox}>Gets: {option.name}</span>
              </span>
              <span className={v1.inlineItemBoxThumb} aria-hidden="true">
                <img src={boxImageFor(fields)} alt="" className={v1.inlineItemThumbImage} />
              </span>
            </div>
            <GiftDetails
              option={option}
              designs={designs}
              draft={{ ...draft, ...fields }}
              onDraftChange={next => patch({
                perItem: {
                  ...(draft.perItem ?? {}),
                  [item.id]: { note: next.note, design: next.design, pname: next.pname, photo: next.photo },
                },
              })}
              onGenerateNote={onGenerateNote}
              fieldsOnly
            />
          </section>
        )
      })}
    </>
  )

  // ── Step: configuration ─────────────────────────────────────────────────────
  const configStep = multi && draft.itemIds ? multiConfigStep : (
    <GiftDetails
      option={option}
      selectedItem={selectedItem}
      designs={designs}
      draft={draft}
      onDraftChange={onDraftChange}
      onGenerateNote={onGenerateNote}
      /* Only when a picker was actually shown — in the panel (a step back) or,
         in V3, on the page. Going back keeps the draft, so anything already
         typed survives the change. */
      onChangeItem={onChangeItem ?? (canGoBack
        ? () => patch({ history: draft.history.slice(0, -1) })
        : undefined)}
    />
  )

  // The note is optional by design and must never gate the primary action; only
  // the fields the option marks required can.
  const isMultiConfig = multi && !!draft.itemIds
  const addDisabled = isMultiConfig
    ? selectedItems.length === 0 || selectedItems.some(i => {
        const f = draft.perItem?.[i.id]
        return !f || !requiredFieldsMet(option, { pname: f.pname, photo: f.photo })
      })
    : !requiredFieldsMet(option, { pname: draft.pname, photo: draft.photo })

  return (
    <PanelPortal>
      <div
        className={`${v1.drawerOverlay} ${open ? v1.drawerOverlayVisible : ''}`}
        aria-hidden="true"
        onClick={onClose}
      />

      <div
        ref={setPanelEl}
        className={`${v1.drawer} ${open ? v1.drawerOpen : ''}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
      >
        <header className={v1.drawerHeader}>
          {/* No back arrow: "Change Item" in the form below is the same action
              under the same condition, and it sits where the mistake is
              noticed. Two controls for one step was one too many. */}
          <span className={v1.drawerTitleGroup}>
            <h2 id={titleId} className={v1.drawerTitle}>Add {option.name}</h2>
          </span>

          <button
            type="button"
            className={v1.drawerClose}
            aria-label="Close gifting options"
            onClick={onClose}
          >
            <XIcon size={24} />
          </button>
        </header>

        {/* Announces the move, not the heading — the visible h3 already carries
            that, and repeating it makes the step read twice. */}
        <p className={styles.srOnly} aria-live="polite">
          {step === 'item'
            ? (multi ? 'Step 1 of 2: choose items' : 'Step 1 of 2: choose an item')
            : canGoBack ? 'Step 2 of 2: personalize your gift' : 'Personalize your gift'}
        </p>

        <div className={v1.drawerBody}>
          {step === 'item' ? itemStep : configStep}
        </div>

        <footer className={v1.drawerFooter}>
          <button type="button" className={v1.drawerCancel} onClick={onClose}>Cancel</button>
          {step === 'item' ? (
            <Button
              variant="primary"
              disabled={multi ? selectedIds.length === 0 : !draft.itemId}
              onClick={() => patch({ history: [...draft.history, 'config'] })}
            >
              Next
            </Button>
          ) : (
            <Button variant="primary" disabled={addDisabled} onClick={onAddToBag}>
              {isMultiConfig && selectedItems.length > 1 ? `Add to bag (${selectedItems.length})` : 'Add to bag'}
            </Button>
          )}
        </footer>
      </div>
    </PanelPortal>
  )
}
