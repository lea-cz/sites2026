'use client'

import { useEffect, useId } from 'react'
import { AssignedItemRow } from './AssignedItemRow'
import { GiftOptionCard } from './GiftOptionCard'
import {
  formatPrice,
  areOptionsItemBound,
  isItemEligible,
  type CartItem,
  type DesignOption,
  type GiftAssignment,
  type GiftOption,
  type GiftingIcons,
} from './types'
import styles from './GiftingOptions.module.css'

interface GiftItemListProps {
  items:       CartItem[]
  options:     GiftOption[]
  assignments: GiftAssignment[]
  icons:       GiftingIcons
  designs:     DesignOption[]
  /** Items and packaging are both settled here, so the panel opens ready to
   *  configure — one block per item, all with this packaging. */
  onAdd:       (itemIds: string[], optionId: string, trigger: HTMLElement | null) => void
  onEdit:      (assignment: GiftAssignment) => void
  onRemove:    (itemId: string) => void
  /** Ticked items. Held by the section so Cancel in the panel comes back to them. */
  selectedIds: string[]
  onSelectedChange: (ids: string[]) => void
}

/**
 * Multi-item flow: the bag leads, not the packaging. Every cart line shows in
 * cart order with its own state — wrapped, wrappable, or ineligible — so mixed
 * states read naturally and nothing is hidden behind a picker.
 *
 * Items are a multi-select: the shopper ticks every piece they want wrapped,
 * then picks one packaging for all of them, and fills in each item's details
 * in one panel instead of starting over per item.
 */
export function GiftItemList({
  items, options, assignments, icons, designs, onAdd, onEdit, onRemove,
  selectedIds, onSelectedChange,
}: GiftItemListProps) {
  const { CheckmarkIcon } = icons

  // A wrapped item leaves the selection: its row becomes the assigned card.
  useEffect(() => {
    const next = selectedIds.filter(id => !assignments.some(a => a.itemId === id))
    if (next.length !== selectedIds.length) onSelectedChange(next)
  }, [assignments, selectedIds, onSelectedChange])
  const listId = useId()
  // Notes when the options come from the items themselves (e.g. LAL), else packaging.
  const noun = areOptionsItemBound(items) ? 'a gift note' : 'gift packaging'

  const toggle = (itemId: string) =>
    onSelectedChange(selectedIds.includes(itemId)
      ? selectedIds.filter(id => id !== itemId)
      : [...selectedIds, itemId])

  /** A wrapped line keeps its full-width row: it is a receipt, not a choice. */
  const renderAssigned = (item: CartItem) => {
    const assignment = assignments.find(a => a.itemId === item.id)!
    const assigned   = options.find(o => o.id === assignment.optionId)!
    return (
      <AssignedItemRow
        key={item.id}
        item={item}
        option={assigned}
        assignment={assignment}
        icons={icons}
        designs={designs}
        onEdit={onEdit}
        onRemove={onRemove}
      />
    )
  }

  /**
   * A still-to-wrap line, as a card: image on top with the selector over its
   * top-right corner, name and price beneath. Cards sit side by side so three
   * and a half fit the column and the rest scroll, which keeps a three-item bag
   * on one screen instead of a stack the shopper has to scroll past.
   */
  const optionsPanelId = `${listId}-options`

  const renderCard = (item: CartItem) => {
    const eligible = options.filter(o => isItemEligible(o, item.id))

    // Nothing to offer: the card still shows, so the shopper can see the piece
    // was considered rather than silently missing.
    if (eligible.length === 0) {
      return (
        <li key={item.id} className={styles.itemCardCell}>
          <div className={styles.itemCard}>
            <div className={styles.itemCardMedia}>
              <img src={item.imageUrl} alt="" aria-hidden="true" className={styles.itemCardImage} />
            </div>
            <div className={styles.itemCardBody}>
              <span className={styles.itemStateName}>{item.name}</span>
              <span className={styles.itemStateMuted}>Gift packaging not available.</span>
            </div>
          </div>
        </li>
      )
    }

    const cheapest = Math.min(...eligible.map(o => o.price))
    const selected = selectedIds.includes(item.id)
    const activate = () => toggle(item.id)

    return (
      <li key={item.id} className={styles.itemCardCell}>
        {/* The whole card stays clickable for mouse users, but keyboard focus
            lives on the selector, so the card is not a tab stop and never draws
            a focus ring of its own. */}
        <div
          className={[
            styles.itemCard,
            styles.itemCardClickable,
            selected ? styles.itemCardSelected : '',
          ].filter(Boolean).join(' ')}
          onClick={activate}
        >
          <div className={styles.itemCardMedia}>
            <img src={item.imageUrl} alt="" aria-hidden="true" className={styles.itemCardImage} />
            <button
              type="button"
              role="checkbox"
              aria-checked={selected}
              aria-controls={optionsPanelId}
              aria-label={`Gift wrap ${item.name}`}
              className={styles.itemCardCheckbox}
              onClick={e => { e.stopPropagation(); activate() }}
            >
              <span
                className={`${styles.itemStateCheckboxCircle} ${selected ? styles.itemStateCheckboxChecked : ''}`}
                aria-hidden="true"
              >
                {selected && <CheckmarkIcon size={12} />}
              </span>
            </button>
          </div>

          <div className={styles.itemCardBody}>
            {/* The product name without its material ("… — Gold Vermeil"):
                the narrow card has room for what the piece is, not what it is
                made of. The full name is on hover, the checkbox and the panel. */}
            <span className={styles.itemStateName} title={item.name}>{item.name.split(' — ')[0]}</span>
            {item.details && <span className={styles.itemDetails}>{item.details}</span>}
            {/* What is eligible differs per item, so this is that item's own
                cheapest — and "From" only when there is actually a range. */}
            <span className={styles.itemStatePrice}>
              {eligible.length > 1 ? `From ${formatPrice(cheapest)}` : formatPrice(cheapest)}
            </span>
          </div>
        </div>
      </li>
    )
  }

  // Wrapped items rise above the rule; what is still to do sits below it. Cart
  // order is preserved inside each group.
  const wrapped   = items.filter(i => assignments.some(a => a.itemId === i.id))
  const unwrapped = items.filter(i => !assignments.some(a => a.itemId === i.id))

  /** The ticked items, in cart order, and the packaging every one of them can take. */
  const selectedItems = unwrapped.filter(i => selectedIds.includes(i.id))
  const sharedOptions = options.filter(o => selectedItems.every(i => isItemEligible(o, i.id)))
  const selectedLabel = selectedItems.length === 1
    ? selectedItems[0].name
    : `${selectedItems.length} items`

  return (
    // Owns its own spacing so the rule between the groups can breathe wider
    // than the gap between rows inside them.
    <div className={styles.itemGroups}>
      {wrapped.length > 0 && (
        <ul className={styles.itemStateList}>{wrapped.map(renderAssigned)}</ul>
      )}

      {/* Only earns its place once there is something on both sides. */}
      {wrapped.length > 0 && unwrapped.length > 0 && (
        <hr className={styles.groupDivider} />
      )}

      {/* The prompt sits with the unwrapped group, so once some items are
          wrapped it travels below the rule with the ones still to do. */}
      {unwrapped.length > 0 && (
        <div className={styles.itemGroup}>
          <h3 className={styles.itemGroupTitle}>{noun === 'a gift note' ? 'Select the items to add a gift note to' : "Select the items you'd like to gift wrap"}</h3>
          <ul className={styles.itemCardRow}>{unwrapped.map(renderCard)}</ul>

          {/* One packaging for everything ticked. A card in a scroller has no
              room beneath it, so the options open across the full width under
              the whole row, where they can be read without scrolling. */}
          {selectedItems.length > 0 && (
            <div id={optionsPanelId} className={styles.optionsForItem} aria-live="polite">
              {/* Same scale as the prompt above the item cards: the two are
                  the same instruction, one step apart. */}
              <p className={styles.itemGroupTitle}>
                Select {noun} for {selectedLabel}
              </p>
              {sharedOptions.length === 0 ? (
                <p className={styles.itemStateMuted}>
                  No {noun} fits all of the selected items. Untick one to see its options.
                </p>
              ) : (
                <div className={sharedOptions.length > 1 ? styles.optionRow : styles.optionList}>
                  {sharedOptions.map(option => (
                    <GiftOptionCard
                      key={option.id}
                      option={option}
                      icons={icons}
                      onSelect={o => onAdd(
                        selectedItems.map(i => i.id), o.id, document.activeElement as HTMLElement | null)}
                    />
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  )
}
