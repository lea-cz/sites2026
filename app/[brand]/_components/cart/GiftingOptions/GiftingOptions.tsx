'use client'

import { useCallback, useRef, useState } from 'react'
import type React from 'react'
import { AssignedItemRow } from './AssignedItemRow'
import { GiftItemList } from './GiftItemList'
import { GiftOptionCard } from './GiftOptionCard'
import { GiftingInlinePanel } from './GiftingInlinePanel'
import { RemoveGiftDialog } from './RemoveGiftDialog'
import type { GiftDraft } from './GiftItemFields'
import {
  areOptionsItemBound,
  areOptionsShared,
  availabilityNote,
  effectiveOptions,
  findOptionForItem,
  optionsForItem,
  upsertAssignment,
  type CartItem,
  type DesignOption,
  type GiftAssignment,
  type GiftOption,
  type GiftingIcons,
} from './types'
import styles from './GiftingOptions.module.css'

interface GiftingOptionsProps {
  /**
   * Where this step falls in the flow being shown. Defaults to 3, the
   * place it has always held in the full checkout.
   */
  stepNumber?: number
  /** The brand's shared catalog. An item carrying its own options overrides it. */
  options:     GiftOption[]
  items:       CartItem[]
  assignments: GiftAssignment[]
  icons:       GiftingIcons
  /** Brand-scoped printed designs, shared by every option flagged `designs`. */
  designs:     DesignOption[]
  onChange:    (assignments: GiftAssignment[]) => void
  onGenerateNote: () => Promise<string>
  /** Rendered last inside the section, above its closing divider — the step's Continue. */
  footer?: React.ReactNode
}

/**
 * Every entry path settles the items and the packaging before the panel opens,
 * so the panel never has to ask — it goes straight to configuration, with one
 * draft per item.
 */
interface PanelState {
  optionId: string
  /** Cart order. */
  itemIds:  string[]
  drafts:   Record<string, GiftDraft>
}

export function GiftingOptions({
  options: brandOptions, items, assignments, icons, designs, onChange, onGenerateNote, stepNumber, footer,
}: GiftingOptionsProps) {
  // Two lines of the same product offer the same notes: run the shared flow over them.
  const options = effectiveOptions(items, brandOptions)
  const { GiftIcon, CheckmarkIcon } = icons

  const [panel, setPanel] = useState<PanelState | null>(null)
  // Items ticked in the multi-item list. Lives here so Cancel returns to them.
  const [selectedIds, setSelectedIds] = useState<string[]>([])
  // Removal is confirmed rather than immediate whenever a note would be lost.
  const [pendingRemoveId, setPendingRemoveId] = useState<string | null>(null)
  // Restores focus to whatever opened the panel.
  const triggerRef = useRef<HTMLElement | null>(null)

  // A one-item bag has no item to choose, so packaging leads. Two or more and
  // the bag leads instead: the shopper says which pieces before anything else.
  const isMultiItem = items.length > 1

  // Every item brings its own options, so each card already stands for one item
  // and there is never a choice of item left to make — at any cart size. The
  // section reads this off the data; it never asks which brand it is rendering.
  // Flow: every card stands for one item — not when the items share their options.
  const optionsAreItemBound = areOptionsItemBound(items) && !areOptionsShared(items)
  // Wording: notes whenever the options come from the items, shared or not.
  const isNote = areOptionsItemBound(items)
  const step = stepNumber ?? 3

  /** The options that actually apply to an item. */
  const optionsFor = (item: CartItem) => optionsForItem(item, options)

  const findOption = (itemId: string, optionId: string) =>
    findOptionForItem(items, options, itemId, optionId)

  /** Designs are cosmetic, so the first one is a safe default and saves a click. */
  const defaultDesign = (option: GiftOption | null | undefined) =>
    option?.designs ? designs[0]?.key ?? null : null

  /** What the panel starts with for an item: its saved gift when it is the same
   *  packaging, otherwise a fresh draft that still keeps any note written. */
  const draftFor = (itemId: string, optionId: string): GiftDraft => {
    const option   = findOption(itemId, optionId)
    const existing = assignments.find(a => a.itemId === itemId)
    const same     = existing?.optionId === optionId
    return {
      note:   existing?.note ?? '',
      design: same ? existing!.design : defaultDesign(option),
      pname:  same ? existing!.pname  : '',
      photo:  same ? existing!.photo  : false,
    }
  }

  const closePanel = useCallback(() => {
    setPanel(null)
    triggerRef.current?.focus()
    triggerRef.current = null
  }, [])

  const openPanel = (itemIds: string[], optionId: string, trigger: HTMLElement | null) => {
    if (trigger) triggerRef.current = trigger
    const ordered = items.map(i => i.id).filter(id => itemIds.includes(id))
    setPanel({
      optionId,
      itemIds: ordered,
      drafts: Object.fromEntries(ordered.map(id => [id, draftFor(id, optionId)])),
    })
  }

  /** Single-item flow: packaging is picked first, and the item is the only one. */
  const handleSelectOption = (option: GiftOption, trigger: HTMLElement | null) => {
    const only = items[0]
    if (!only) return
    openPanel([only.id], option.id, trigger)
  }

  const handleEdit = (assignment: GiftAssignment) => {
    triggerRef.current = document.activeElement as HTMLElement | null
    setPanel({
      optionId: assignment.optionId,
      itemIds:  [assignment.itemId],
      drafts:   { [assignment.itemId]: {
        note:   assignment.note,
        design: assignment.design,
        pname:  assignment.pname,
        photo:  assignment.photo,
      } },
    })
  }

  const updateDraft = (itemId: string, partial: Partial<GiftDraft>) =>
    setPanel(prev => prev && ({
      ...prev,
      drafts: { ...prev.drafts, [itemId]: { ...prev.drafts[itemId], ...partial } },
    }))

  const handleAddToBag = () => {
    if (!panel) return
    // Lifted state must be updated from the handler, never inside a setState
    // updater — React runs updaters during render.
    let next = assignments
    for (const itemId of panel.itemIds) {
      const d = panel.drafts[itemId]
      next = upsertAssignment(next, { itemId, optionId: panel.optionId, ...d })
    }
    onChange(next)
    setSelectedIds(prev => prev.filter(id => !panel.itemIds.includes(id)))
    // Adding closes the panel; the list is where the result is seen, and Edit
    // reopens it for changes.
    closePanel()
  }

  const removeAssignment = (itemId: string) =>
    onChange(assignments.filter(a => a.itemId !== itemId))

  /**
   * A written note is real work, so it is never discarded without asking. An
   * empty note has nothing to lose, so that path stays a single click.
   */
  const handleRequestRemove = (itemId: string) => {
    const assignment = assignments.find(a => a.itemId === itemId)
    if (assignment && assignment.note.trim().length > 0) setPendingRemoveId(itemId)
    else removeAssignment(itemId)
  }

  const panelItems  = panel ? items.filter(i => panel.itemIds.includes(i.id)) : []
  const panelOption = panel && panelItems[0] ? findOption(panelItems[0].id, panel.optionId) : null

  const wrappedCount = items.filter(i => assignments.some(a => a.itemId === i.id)).length

  const pendingRemoveItem = pendingRemoveId
    ? items.find(i => i.id === pendingRemoveId) ?? null
    : null

  // ── Single-item body: packaging cards, or the wrapped row once assigned ────
  const soleItem       = items[0] ?? null
  const soleAssignment = soleItem
    ? assignments.find(a => a.itemId === soleItem.id) ?? null
    : null
  const soleOption = soleAssignment
    ? findOption(soleAssignment.itemId, soleAssignment.optionId)
    : null


  return (
    <section className={styles.section} aria-labelledby="gifting-options-heading">
      {/* Heading and count are one block, so the section's own gap sets the
          distance to the content rather than sitting between the two. */}
      <div className={styles.sectionHeader}>
        <h2 id="gifting-options-heading" className={styles.heading}>
          {/* What is on offer, read off the options themselves: item-bound
              options are a note card cut to that product, not packaging the
              brand stocks. */}
          {`${step}. ${isNote ? 'Add Gift Note' : 'Add Gift Packaging'}`}
          <span className={styles.headingIcon} aria-hidden="true"><GiftIcon size={32} /></span>
        </h2>

        {/* Only once something is actually added — a tick against zero would be
            a lie, and the prompt below already covers the empty state. */}
        {wrappedCount > 0 && (
          <p className={styles.wrapCount} aria-live="polite">
            <span className={styles.wrapCountCheck} aria-hidden="true">
              <CheckmarkIcon size={16} />
            </span>
            {isNote
              ? (isMultiItem
                  ? `Gift note added to ${wrappedCount} of ${items.length} items`
                  : 'Gift note added')
              : (isMultiItem
                  ? `Gift packaging added to ${wrappedCount} of ${items.length} items`
                  : 'Gift packaging added')}
          </p>
        )}
      </div>

      {panel && panelOption ? (
        /* Inline panel: the chosen packaging and one block per item take the
           place of the options in the step itself. Cancel brings the options
           back; Add to bag shows the results in the list. */
        <GiftingInlinePanel
          icons={icons}
          designs={designs}
          option={panelOption}
          items={panelItems}
          drafts={panel.drafts}
          showItemNames={isMultiItem || optionsAreItemBound}
          onDraftChange={updateDraft}
          onAddToBag={handleAddToBag}
          onClose={closePanel}
          onGenerateNote={onGenerateNote}
        />
      ) : optionsAreItemBound ? (
        /* One card per cart item, in cart order — each card is its item, so
           there is nothing to pick between and no item step to render. */
        <ul className={styles.itemStateList}>
          {items.map(item => {
            const assignment = assignments.find(a => a.itemId === item.id)
            const assigned   = assignment
              ? findOption(item.id, assignment.optionId)
              : null

            if (assignment && assigned) {
              return (
                <AssignedItemRow
                  key={item.id}
                  item={item}
                  option={assigned}
                  assignment={assignment}
                  icons={icons}
                  designs={designs}
                  onEdit={handleEdit}
                  onRemove={handleRequestRemove}
                />
              )
            }

            return optionsFor(item).map(option => (
              <li key={`${item.id}-${option.id}`} className={styles.itemStateGroup}>
                <GiftOptionCard
                  option={option}
                  itemName={item.name}
                  icons={icons}
                  onSelect={o => openPanel(
                    [item.id], o.id, document.activeElement as HTMLElement | null)}
                />
              </li>
            ))
          })}
        </ul>
      ) : isMultiItem ? (
        <GiftItemList
          items={items}
          options={options}
          assignments={assignments}
          icons={icons}
          designs={designs}
          selectedIds={selectedIds}
          onSelectedChange={setSelectedIds}
          onAdd={openPanel}
          onEdit={handleEdit}
          onRemove={handleRequestRemove}
        />
      ) : soleItem && soleAssignment && soleOption ? (
        <ul className={styles.itemStateList}>
          <AssignedItemRow
            item={soleItem}
            option={soleOption}
            assignment={soleAssignment}
            icons={icons}
            designs={designs}
            onEdit={handleEdit}
            onRemove={handleRequestRemove}
          />
        </ul>
      ) : (
        <div className={options.length > 1 ? styles.optionRow : styles.optionList}>
          {options.map(option => (
            <GiftOptionCard
              key={option.id}
              option={option}
              icons={icons}
              availability={availabilityNote(option, items, options)}
              onSelect={o => handleSelectOption(o, document.activeElement as HTMLElement | null)}
            />
          ))}
        </div>
      )}

      {footer}

      {pendingRemoveItem && (
        <RemoveGiftDialog
          itemName={pendingRemoveItem.name}
          onKeep={() => setPendingRemoveId(null)}
          onRemove={() => { removeAssignment(pendingRemoveItem.id); setPendingRemoveId(null) }}
        />
      )}
    </section>
  )
}
