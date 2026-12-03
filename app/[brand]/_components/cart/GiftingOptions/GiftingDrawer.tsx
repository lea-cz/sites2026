'use client'

import { useEffect, useId, useRef, useState } from 'react'
import { Button } from '../../Button'
import { PanelPortal } from '../../PanelPortal'
import { GiftItemFields } from './GiftItemFields'
import {
  formatPrice,
  requiredFieldsMet,
  type CartItem,
  type DesignOption,
  type GiftOption,
  type GiftingIcons,
} from './types'
import styles from './GiftingOptions.module.css'

interface GiftingDrawerProps {
  icons:   GiftingIcons
  designs: DesignOption[]
  /** Settled before the panel opens and never swappable from inside it. */
  option:  GiftOption
  item:    CartItem | null
  note:    string
  design:  string | null
  pname:   string
  photo:   boolean
  onNoteChange:   (note: string) => void
  onDesignChange: (design: string) => void
  onNameChange:   (pname: string) => void
  onPhotoChange:  (photo: boolean) => void
  onAddToBag:     () => void
  onClose:        () => void
  onGenerateNote: () => Promise<string>
}

/**
 * Configuration for one item's packaging, as a side sheet (desktop) / bottom
 * sheet (mobile). Both entry paths settle the item and the option first, so
 * this panel only ever collects fields — to use different packaging the
 * shopper closes it and picks again.
 */
export function GiftingDrawer({
  icons, designs, option, item, note, design, pname, photo,
  onNoteChange, onDesignChange, onNameChange, onPhotoChange,
  onAddToBag, onClose, onGenerateNote,
}: GiftingDrawerProps) {
  const { XIcon } = icons

  const panelRef = useRef<HTMLDivElement>(null)
  const titleId  = useId()

  const [open, setOpen] = useState(false)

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
    const panel = panelRef.current
    if (!panel) return

    const focusables = () => Array.from(
      panel.querySelectorAll<HTMLElement>(
        'a[href], button:not([disabled]), textarea, input, select, [tabindex]:not([tabindex="-1"])',
      ),
    ).filter(el => el.offsetParent !== null)

    focusables()[0]?.focus()

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Tab') return
      const list = focusables()
      if (list.length === 0) return
      const first = list[0]
      const last  = list[list.length - 1]
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus() }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus() }
    }

    panel.addEventListener('keydown', onKeyDown)
    return () => panel.removeEventListener('keydown', onKeyDown)
  }, [])

  // The note is optional by design and must never gate the primary action; only
  // the fields the option marks required can.
  const primaryDisabled = !requiredFieldsMet(option, { pname, photo })

  // The preview follows the chosen design so the shopper sees what ships.
  const previewImage = designs.find(d => d.key === design)?.image ?? option.imageUrl

  return (
    <PanelPortal>
      <div
        className={`${styles.drawerOverlay} ${open ? styles.drawerOverlayVisible : ''}`}
        aria-hidden="true"
        onClick={onClose}
      />

      <div
        ref={panelRef}
        className={`${styles.drawer} ${open ? styles.drawerOpen : ''}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
      >
        {/* Title row — option name, item name beneath, close button right */}
        <header className={styles.drawerHeader}>
          <span className={styles.drawerTitleGroup}>
            <h2 id={titleId} className={styles.drawerTitle}>Add {option.name}</h2>
            {item && <span className={styles.drawerCaption}>{item.name}</span>}
          </span>
          <button
            type="button"
            className={styles.drawerClose}
            aria-label="Close gifting options"
            onClick={onClose}
          >
            <XIcon size={24} />
          </button>
        </header>

        <div className={styles.drawerBody}>
          <div className={styles.optionBlock}>
            <span className={styles.optionBlockThumb}>
              <img src={previewImage} alt="" aria-hidden="true" className={styles.optionBlockImage} />
            </span>
            <div className={styles.optionBlockText}>
              {/* Name + short description, matching how the option reads in the
                  list — not the long single-sentence form. */}
              <p className={styles.optionBlockName}>{option.name}</p>
              {option.description && (
                <p className={styles.optionBlockDescription}>{option.description}</p>
              )}
              <p className={styles.optionBlockPrice}>{formatPrice(option.price)}</p>
            </div>
          </div>

          <hr className={styles.drawerDivider} />

          <GiftItemFields
            option={option}
            designs={designs}
            value={{ note, design, pname, photo }}
            onChange={p => {
              if (p.note   !== undefined) onNoteChange(p.note)
              if (p.design !== undefined && p.design !== null) onDesignChange(p.design)
              if (p.pname  !== undefined) onNameChange(p.pname)
              if (p.photo  !== undefined) onPhotoChange(p.photo)
            }}
            onGenerateNote={onGenerateNote}
          />
        </div>

        <footer className={styles.drawerFooter}>
          <button type="button" className={styles.drawerCancel} onClick={onClose}>Cancel</button>
          <Button variant="primary" onClick={onAddToBag} disabled={primaryDisabled}>
            Add to bag
          </Button>
        </footer>
      </div>
    </PanelPortal>
  )
}
