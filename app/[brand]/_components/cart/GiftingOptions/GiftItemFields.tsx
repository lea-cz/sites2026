'use client'

import { useEffect, useId, useRef, useState } from 'react'
import type React from 'react'
import {
  MAX_NAME_LENGTH,
  MAX_NOTE_LENGTH,
  type DesignOption,
  type GiftOption,
} from './types'
import styles from './GiftingOptions.module.css'

const COUNTER_ANNOUNCE_DELAY = 900

/** What the shopper fills in for one item's packaging. */
export interface GiftDraft {
  note:   string
  design: string | null
  pname:  string
  photo:  boolean
}

interface GiftItemFieldsProps {
  option:  GiftOption
  designs: DesignOption[]
  value:   GiftDraft
  onChange: (partial: Partial<GiftDraft>) => void
  onGenerateNote: () => Promise<string>
  /** Names the item in the field labels when several share one panel, so a
   *  screen reader hears which item each note belongs to. */
  itemName?: string
}

/**
 * The fields for one item's packaging — design, name on the box, photo, gift
 * note — in the order the drawer has always shown them. Shared by the drawer
 * (one item) and the inline panel (one set per selected item).
 */
export function GiftItemFields({ option, designs, value, onChange, onGenerateNote, itemName }: GiftItemFieldsProps) {
  const { note, design, pname, photo } = value

  const rootRef   = useRef<HTMLDivElement>(null)
  const fileRef   = useRef<HTMLInputElement>(null)
  const baseId    = useId()
  const counterId = useId()
  const nameCounterId = useId()

  const [generating, setGenerating]         = useState(false)
  const [announcedCount, setAnnouncedCount] = useState(note.length)

  // Counter announces on a delay, not on every keystroke.
  useEffect(() => {
    const t = setTimeout(() => setAnnouncedCount(note.length), COUNTER_ANNOUNCE_DELAY)
    return () => clearTimeout(t)
  }, [note])

  const handleGenerate = async () => {
    setGenerating(true)
    try {
      const generated = await onGenerateNote()
      onChange({ note: generated.slice(0, MAX_NOTE_LENGTH) })
    } finally {
      setGenerating(false)
    }
  }

  const forItem = itemName ? ` for ${itemName}` : ''

  // ── Design tiles: roving tabindex across the grid ───────────────────────────
  const onDesignKeyDown = (e: React.KeyboardEvent, index: number) => {
    const isNext = e.key === 'ArrowRight' || e.key === 'ArrowDown'
    const isPrev = e.key === 'ArrowLeft'  || e.key === 'ArrowUp'
    if (!isNext && !isPrev) return
    e.preventDefault()
    const next = (index + (isNext ? 1 : -1) + designs.length) % designs.length
    onChange({ design: designs[next].key })
    rootRef.current?.querySelectorAll<HTMLElement>('[data-design-tile]')[next]?.focus()
  }

  const selectedDesign = designs.find(d => d.key === design) ?? null

  return (
    <div ref={rootRef} className={styles.stepArea}>
      {option.designs && designs.length > 0 && (
        <div className={styles.fieldBlock}>
          <span className={styles.fieldLabel}>Choose a design</span>
          <div className={styles.designGrid} role="radiogroup" aria-label={`Choose a design${forItem}`}>
            {designs.map((d, index) => (
              <button
                key={d.key}
                data-design-tile
                type="button"
                role="radio"
                aria-checked={d.key === design}
                tabIndex={d.key === design || (!selectedDesign && index === 0) ? 0 : -1}
                className={`${styles.designTile} ${d.key === design ? styles.designTileSelected : ''}`}
                onClick={() => onChange({ design: d.key })}
                onKeyDown={e => onDesignKeyDown(e, index)}
              >
                {d.image ? (
                  <span className={styles.designTileImageWrap}>
                    <img src={d.image} alt="" aria-hidden="true" className={styles.designTileImage} />
                  </span>
                ) : (
                  <span className={styles.designTilePlaceholder} aria-hidden="true" />
                )}
                <span className={styles.designTileLabel}>{d.label}</span>
              </button>
            ))}
          </div>
        </div>
      )}

      {option.wantsName && (
        <div className={styles.fieldBlock}>
          <label className={styles.fieldLabel} htmlFor={`${baseId}-name`}>
            Name on the box
            {itemName && <span className="sr-only">{forItem}</span>}
          </label>
          <div className={styles.nameFieldWrap}>
            <input
              id={`${baseId}-name`}
              type="text"
              className={styles.nameInput}
              placeholder="Enter name"
              value={pname}
              autoComplete="off"
              /* No visible badge, but the field is still announced as required. */
              required
              aria-required="true"
              aria-describedby={pname ? nameCounterId : undefined}
              onChange={e => onChange({ pname: e.target.value.slice(0, MAX_NAME_LENGTH) })}
            />
            {/* Only once there is something to count. */}
            {pname.length > 0 && (
              <span id={nameCounterId} className={styles.nameCounter} aria-live="polite">
                {pname.length}/{MAX_NAME_LENGTH}
              </span>
            )}
          </div>
        </div>
      )}

      {option.wantsPhoto && (
        <div className={styles.fieldBlock}>
          <span className={styles.fieldLabel}>Upload a photo</span>
          {/* The button below is the real control, so the input stays out of the
              tab order rather than making the shopper tab past a hidden field. */}
          <input
            ref={fileRef}
            type="file"
            accept="image/*"
            className={styles.photoInput}
            tabIndex={-1}
            aria-hidden="true"
            onChange={e => onChange({ photo: Boolean(e.target.files?.length) })}
          />
          <button
            type="button"
            className={styles.photoButton}
            onClick={() => fileRef.current?.click()}
          >
            {photo ? 'Photo added · Replace' : 'Add photo'}
          </button>
        </div>
      )}

      <div className={styles.noteBlock}>
        <div className={styles.noteLabelRow}>
          <span className={styles.noteLabel}>Your Gift Note:</span>
          <button
            type="button"
            className={styles.noteAssist}
            onClick={handleGenerate}
            disabled={generating}
          >
            {generating ? 'Generating' : 'Create Gift Note'}
          </button>
        </div>

        <div className={styles.noteFieldWrap}>
          <textarea
            className={styles.noteTextarea}
            aria-label={`Gift note${forItem}`}
            aria-describedby={counterId}
            placeholder="Write your message or generate one with our AI gift note assistant"
            value={note}
            rows={5}
            onChange={e => onChange({ note: e.target.value.slice(0, MAX_NOTE_LENGTH) })}
          />
          <span id={counterId} className={styles.noteCounter} aria-live="polite">
            {announcedCount}/{MAX_NOTE_LENGTH}
          </span>
        </div>
      </div>
    </div>
  )
}
