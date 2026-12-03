'use client'

import { useId, useRef, useState } from 'react'
import type React from 'react'
import type { IconProps } from '@/src/components/icons/Icon'
import { formatPrice } from '../GiftingOptions/types'
import type { GiftItem } from './GiftPanel'
import styles from './GiftingV2.module.css'

interface ItemPickerProps {
  items:          GiftItem[]
  selectedItemId: string | null
  /** `checkbox` mode: every ticked item. */
  selectedItemIds?: string[]
  /** Names the pieces this packaging cannot go on, when there are any. */
  exclusionNote?: string
  icons: {
    CheckmarkIcon: React.ComponentType<IconProps>
    WarningIcon:   React.ComponentType<IconProps>
  }
  /**
   * `radio` — the panel's step: a tap chooses, and Next moves on.
   * `action` — V3's inline step: a tap is the move itself (it opens the panel),
   * so the cards are plain buttons rather than a radiogroup that would promise
   * a choice still to be confirmed.
   * `checkbox` — V2's panel step: several items can be ticked; `onSelect`
   * toggles one.
   */
  mode:     'radio' | 'action' | 'checkbox'
  onSelect: (itemId: string) => void
  /** Extra class for the card grid, e.g. the page's narrower measure. */
  gridClassName?: string
  /**
   * Checkbox mode only — how the items are laid out (demo alternatives):
   * `cards` the scrolling product cards; `rows` a compact list like the order
   * summary; `tiles` three square photos across; `all` a one-tap "wrap all"
   * line above the rows.
   */
  layout?: PickerLayout
  /** `all` layout: tick every item, or untick them all. */
  onSelectAll?: (ids: string[]) => void
}

export type PickerLayout = 'cards' | 'rows' | 'tiles' | 'all'

/** The piece without its material ("… — Gold Vermeil"), for narrow spaces. */
const shortName = (name: string) => name.split(' — ')[0]

/**
 * "Which item is this gift for?" — the question, the exclusion tooltip beside
 * it, and the item cards. Shared by the V2 panel's first step and V3's inline
 * step so the two are the same picture, card for card.
 */
export function ItemPicker({
  items, selectedItemId, selectedItemIds, exclusionNote, icons, mode, onSelect, gridClassName,
  layout = 'cards', onSelectAll,
}: ItemPickerProps) {
  const { CheckmarkIcon, WarningIcon } = icons
  const tipId   = useId()
  const groupRef = useRef<HTMLDivElement>(null)
  const [tipOpen, setTipOpen] = useState(false)
  const isRadio = mode === 'radio'
  const isCheckbox = mode === 'checkbox'
  const question = isCheckbox ? 'Which items are these gifts for?' : 'Which item is this gift for?'

  /** Radio mode only: arrows move the selection and the focus together. */
  const onKeyDown = (e: React.KeyboardEvent, index: number) => {
    const isNext = e.key === 'ArrowRight' || e.key === 'ArrowDown'
    const isPrev = e.key === 'ArrowLeft'  || e.key === 'ArrowUp'
    if (!isNext && !isPrev) return
    e.preventDefault()
    const next = (index + (isNext ? 1 : -1) + items.length) % items.length
    onSelect(items[next].id)
    groupRef.current?.querySelectorAll<HTMLElement>('[data-item-choice]')[next]?.focus()
  }

  return (
    <>
      <div className={styles.stepHeadingRow}>
        <h3 className={styles.stepHeading}>{question}</h3>

        {/* The exclusion is a footnote to the question, so it hangs off the
            question rather than sitting under the grid where it reads as a
            caption for the last card. */}
        {exclusionNote && (
          <span
            className={styles.infoWrap}
            onMouseEnter={() => setTipOpen(true)}
            onMouseLeave={() => setTipOpen(false)}
          >
            <button
              type="button"
              data-info-tip
              className={styles.infoButton}
              aria-label="Why some items are missing"
              aria-describedby={tipId}
              aria-expanded={tipOpen}
              onFocus={() => setTipOpen(true)}
              onBlur={() => setTipOpen(false)}
              onClick={() => setTipOpen(open => !open)}
            >
              {/* Upside down, so the warning glyph reads as an information "i". */}
              <span className={styles.infoIcon} aria-hidden="true">
                <WarningIcon size={24} />
              </span>
            </button>

            {/* Always in the DOM so aria-describedby resolves; only its
                visibility turns on and off. */}
            <span
              id={tipId}
              role="tooltip"
              className={`${styles.tooltip} ${tipOpen ? styles.tooltipVisible : ''}`}
            >
              {exclusionNote}
            </span>
          </span>
        )}
      </div>

      {isCheckbox && layout !== 'cards' ? (
        <AltLayout
          items={items}
          selectedIds={selectedItemIds ?? []}
          layout={layout}
          question={question}
          CheckmarkIcon={CheckmarkIcon}
          onToggle={onSelect}
          onSelectAll={onSelectAll}
        />
      ) : (
      <div
        ref={groupRef}
        className={`${styles.itemChoiceGroup} ${gridClassName ?? ''}`}
        role={isRadio ? 'radiogroup' : 'group'}
        aria-label={question}
      >
        {items.map((item, index) => {
          const checked = isCheckbox
            ? (selectedItemIds ?? []).includes(item.id)
            : item.id === selectedItemId
          return (
            <button
              key={item.id}
              data-item-choice
              type="button"
              role={isRadio ? 'radio' : isCheckbox ? 'checkbox' : undefined}
              aria-checked={isRadio || isCheckbox ? checked : undefined}
              aria-haspopup={isRadio || isCheckbox ? undefined : 'dialog'}
              /* Nothing is chosen on open, so the first card carries the tab
                 stop until one is — otherwise the group would be unreachable.
                 Action cards are ordinary buttons, each its own tab stop. */
              tabIndex={isRadio
                ? (checked || (selectedItemId === null && index === 0) ? 0 : -1)
                : undefined}
              className={`${styles.itemChoice} ${checked ? styles.itemChoiceSelected : ''}`}
              onClick={() => onSelect(item.id)}
              onKeyDown={isRadio ? e => onKeyDown(e, index) : undefined}
            >
              <span className={styles.itemChoiceThumbWrap}>
                <img src={item.imageUrl} alt="" aria-hidden="true" className={styles.itemChoiceThumb} />
              </span>
              <span className={styles.itemChoiceName}>
                {item.name}
                {item.details && <span className={styles.itemDetails}>{item.details}</span>}
              </span>
              {item.price != null && (
                <span className={styles.itemChoicePrice}>{formatPrice(item.price)}</span>
              )}
              {/* Top right, out of the reading path: the card is read downward
                  and the state is confirmed at its corner. */}
              <span
                className={`${styles.itemChoiceMark} ${checked ? styles.itemChoiceMarkSelected : ''}`}
                aria-hidden="true"
              >
                {checked && <CheckmarkIcon size={14} />}
              </span>
            </button>
          )
        })}
      </div>
      )}
    </>
  )
}

interface AltLayoutProps {
  items:       GiftItem[]
  selectedIds: string[]
  layout:      Exclude<PickerLayout, 'cards'>
  question:    string
  CheckmarkIcon: React.ComponentType<IconProps>
  onToggle:    (itemId: string) => void
  onSelectAll?: (ids: string[]) => void
}

/**
 * The demo alternatives to the scrolling cards, all sized so a three-item bag
 * fits on one phone screen. Every item is a native checkbox under its own
 * label, so the whole row or tile is the hit area and keyboard/screen readers
 * get real checkbox semantics.
 */
function AltLayout({ items, selectedIds, layout, question, CheckmarkIcon, onToggle, onSelectAll }: AltLayoutProps) {
  const isOn = (id: string) => selectedIds.includes(id)

  /** The round check, the same mark the cards use, drawn inline here. */
  const mark = (on: boolean) => (
    <span className={`${styles.altMark} ${on ? styles.altMarkOn : ''}`} aria-hidden="true">
      {on && <CheckmarkIcon size={12} />}
    </span>
  )

  // ── Tiles: three square photos across, the short name under each ──────────
  if (layout === 'tiles') {
    return (
      <div className={styles.altTiles} role="group" aria-label={question}>
        {items.map(item => (
          <label key={item.id} className={`${styles.altTile} ${isOn(item.id) ? styles.altSelected : ''}`}>
            <input type="checkbox" className={styles.altInput} checked={isOn(item.id)} onChange={() => onToggle(item.id)} />
            <span className={styles.altTileMedia}>
              <img src={item.imageUrl} alt="" aria-hidden="true" className={styles.altImage} />
              <span className={styles.altTileMark}>{mark(isOn(item.id))}</span>
            </span>
            <span className={styles.altTileName}>
              {shortName(item.name)}
              {item.details && <span className={styles.itemDetails}>{item.details}</span>}
            </span>
          </label>
        ))}
      </div>
    )
  }

  // ── Rows (and the rows under "wrap all"): a compact list, order-summary style
  const rows = (
    <div className={styles.altRows} role="group" aria-label={question}>
      {items.map(item => (
        <label key={item.id} className={`${styles.altRow} ${isOn(item.id) ? styles.altSelected : ''}`}>
          <input type="checkbox" className={styles.altInput} checked={isOn(item.id)} onChange={() => onToggle(item.id)} />
          {mark(isOn(item.id))}
          <span className={styles.altRowThumb}>
            <img src={item.imageUrl} alt="" aria-hidden="true" className={styles.altImage} />
          </span>
          <span className={styles.altRowName}>
            {shortName(item.name)}
            {item.details && <span className={styles.itemDetails}>{item.details}</span>}
          </span>
          {item.price != null && <span className={styles.altRowPrice}>{formatPrice(item.price)}</span>}
        </label>
      ))}
    </div>
  )

  if (layout === 'rows') return rows

  // ── Select all: one tap wraps the whole bag; the rows beneath fine-tune it ──
  const allOn = items.length > 0 && items.every(i => isOn(i.id))
  return (
    <div className={styles.altAllWrap}>
      <label className={`${styles.altAll} ${allOn ? styles.altSelected : ''}`}>
        <input
          type="checkbox"
          className={styles.altInput}
          checked={allOn}
          onChange={() => onSelectAll?.(allOn ? [] : items.map(i => i.id))}
        />
        {mark(allOn)}
        <span className={styles.altAllText}>Gift wrap all {items.length} items</span>
        {/* The bag at a glance, overlapping like a stack of boxes. */}
        <span className={styles.altAllStack} aria-hidden="true">
          {items.map(item => (
            <span key={item.id} className={styles.altAllStackItem}>
              <img src={item.imageUrl} alt="" className={styles.altImage} />
            </span>
          ))}
        </span>
      </label>
      <p className={styles.altAllOr}>Or choose items:</p>
      {rows}
    </div>
  )
}
