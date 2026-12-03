'use client'

import { useEffect, useId, useRef } from 'react'
import { Button } from '../../Button'
import { GiftItemFields, type GiftDraft } from './GiftItemFields'
import {
  formatPrice,
  requiredFieldsMet,
  type CartItem,
  type DesignOption,
  type GiftOption,
  type GiftingIcons,
} from './types'
import styles from './GiftingOptions.module.css'

interface GiftingInlinePanelProps {
  icons:   GiftingIcons
  designs: DesignOption[]
  /** One packaging, chosen once for every item in the panel. */
  option:  GiftOption
  /** The items being wrapped, in cart order. */
  items:   CartItem[]
  drafts:  Record<string, GiftDraft>
  /** Labels each item's block. Off only for a one-item bag, where it is obvious. */
  showItemNames: boolean
  onDraftChange:  (itemId: string, partial: Partial<GiftDraft>) => void
  onAddToBag:     () => void
  onClose:        () => void
  onGenerateNote: () => Promise<string>
}

/**
 * The gifting configuration expanded in place in the step (an inline panel),
 * instead of a side / bottom sheet over the page.
 *
 * The packaging is chosen once; every selected item then gets its own block —
 * its own design, name and note — so wrapping several pieces never means going
 * back to the start. Each block is headed by the item and the box it will
 * arrive in, side by side, so it is always clear which box is for which item.
 */
export function GiftingInlinePanel({
  icons, designs, option, items, drafts, showItemNames,
  onDraftChange, onAddToBag, onClose, onGenerateNote,
}: GiftingInlinePanelProps) {
  const { XIcon } = icons
  const panelRef = useRef<HTMLDivElement>(null)
  const titleId  = useId()

  // The panel replaces what was clicked, so focus moves to it and the page
  // brings it into view. Nothing else is covered, so nothing is trapped.
  useEffect(() => {
    const panel = panelRef.current
    if (!panel) return
    panel.focus({ preventScroll: true })
    panel.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
  }, [])

  const count = items.length
  const allReady = items.every(i => requiredFieldsMet(option, drafts[i.id] ?? { pname: '', photo: false }))

  /** The box this item will arrive in — follows the design picked for it. */
  const boxImageFor = (itemId: string) => {
    const key = drafts[itemId]?.design
    return (option.designs && designs.find(d => d.key === key)?.image) || option.imageUrl
  }

  return (
    <div
      ref={panelRef}
      className={styles.inlinePanel}
      role="group"
      aria-labelledby={titleId}
      tabIndex={-1}
    >
      {/* Closes the panel without saving and brings the options back. */}
      <button
        type="button"
        className={styles.inlinePanelClose}
        aria-label="Close gift packaging"
        onClick={onClose}
      >
        <XIcon size={24} />
      </button>

      <div className={styles.inlinePanelBody}>
        {/* The chosen packaging, once, above every item it applies to. */}
        <div className={styles.optionBlock}>
          <span className={styles.optionBlockThumb}>
            <img
              src={count === 1 ? boxImageFor(items[0].id) : option.imageUrl}
              alt=""
              aria-hidden="true"
              className={styles.optionBlockImage}
            />
          </span>
          <div className={styles.optionBlockText}>
            <p id={titleId} className={styles.optionBlockName}>{option.name}</p>
            {option.description && (
              <p className={styles.optionBlockDescription}>{option.description}</p>
            )}
            <p className={styles.optionBlockPrice}>
              {formatPrice(option.price)}
              {count > 1 && (
                <span className={styles.inlinePanelPriceEach}>
                  {` each · ${formatPrice(option.price * count)} for ${count} items`}
                </span>
              )}
            </p>
          </div>
        </div>

        {items.map((item, index) => {
          const draft = drafts[item.id]
          if (!draft) return null
          const headingId = `${titleId}-${item.id}`
          return (
            <section
              key={item.id}
              className={styles.inlineItemBlock}
              aria-labelledby={showItemNames ? headingId : undefined}
            >
              <hr className={styles.drawerDivider} />

              {showItemNames && (
                /* Item on the left, the box it gets on the right: the pairing is
                   read at a glance, and the box updates as its design changes. */
                <div className={styles.inlineItemHeader}>
                  <span className={styles.inlineItemThumb}>
                    <img src={item.imageUrl} alt="" aria-hidden="true" className={styles.inlineItemThumbImage} />
                  </span>
                  <span className={styles.inlineItemText}>
                    {count > 1 && (
                      <span className={styles.inlineItemCount}>Item {index + 1} of {count}</span>
                    )}
                    <span id={headingId} className={styles.inlineItemName}>{item.name}</span>
                    {item.details && <span className={styles.itemDetails}>{item.details}</span>}
                    <span className={styles.inlineItemBox}>Gets: {option.name}</span>
                  </span>
                  <span className={styles.inlineItemBoxThumb} aria-hidden="true">
                    <img src={boxImageFor(item.id)} alt="" className={styles.inlineItemThumbImage} />
                  </span>
                </div>
              )}

              <GiftItemFields
                option={option}
                designs={designs}
                value={draft}
                onChange={p => onDraftChange(item.id, p)}
                onGenerateNote={onGenerateNote}
                itemName={showItemNames ? item.name : undefined}
              />
            </section>
          )
        })}
      </div>

      <footer className={styles.inlinePanelFooter}>
        <Button variant="primary" onClick={onAddToBag} disabled={!allReady}>
          {count > 1 ? `Add to bag (${count})` : 'Add to bag'}
        </Button>
      </footer>
    </div>
  )
}
