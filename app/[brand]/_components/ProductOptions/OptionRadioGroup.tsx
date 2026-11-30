'use client'

import { useId, useState } from 'react'
import type { ChoiceGroup } from './types'
import { GroupLabel } from './GroupLabel'
import { OptionTile } from './OptionTile'
import { ScrollRow } from './ScrollRow'
import { useRovingFocus } from './useRovingFocus'
import styles from './ProductOptions.module.css'

/**
 * `carousel` and `grid` — every value visible, as a radio group: one tab
 * stop, arrow keys move and select (skipping disabled values).
 */
export function OptionRadioGroup({ group, value, onChange }: { group: ChoiceGroup; value: string; onChange: (id: string) => void }) {
  const id = useId()
  const labelId = `${id}-label`
  const tile = group.tile ?? 'text'
  const isCarousel = group.display === 'carousel'
  const selectedIndex = Math.max(0, group.values.findIndex((v) => v.id === value))

  const roving = useRovingFocus({
    count: group.values.length,
    initialIndex: selectedIndex,
    orientation: isCarousel ? 'horizontal' : 'grid',
    isDisabled: (i) => Boolean(group.values[i]?.disabled),
    onMove: (i) => onChange(group.values[i].id),
  })

  // Image-only tiles carry no names: hovering one (a mouse) names it beside the label
  const [hoverId, setHoverId] = useState<string | null>(null)
  const nameOnHover = tile === 'image-only'

  const tiles = group.values.map((v, i) => (
    <div
      key={v.id}
      className={styles.slot}
      onMouseEnter={nameOnHover ? () => setHoverId(v.id) : undefined}
      onMouseLeave={nameOnHover ? () => setHoverId((h) => (h === v.id ? null : h)) : undefined}
    >
      <OptionTile
        ref={roving.register(i)}
        value={v}
        tile={tile}
        role="radio"
        selected={v.id === value}
        tabIndex={i === roving.focusIndex ? 0 : -1}
        size={group.size}
        imageShape={group.imageShape}
        textShape={group.textShape}
        onSelect={() => {
          roving.setFocusIndex(i)
          onChange(v.id)
        }}
        onKeyDown={(e) => roving.onKeyDown(e, i)}
      />
      {tile === 'image-only' && group.priceBelow && v.priceLabel && (
        <span className={`${styles.slotPrice} ${v.id === value ? styles.slotPriceSelected : ''}`} aria-hidden="true">{v.priceLabel}</span>
      )}
    </div>
  ))

  const hovered = hoverId ? group.values.find((v) => v.id === hoverId) : undefined
  // Nothing picked yet (no initial chosen): the label names nothing, rather than the first tile
  const picked = group.values.find((v) => v.id === value)
  const placement = group.labelPlacement ?? 'above'
  const shown = <GroupLabel id={labelId} group={group} valueLabel={(hovered ?? picked)?.label} />
  // Only for screen readers: the row still has its name
  const label = placement === 'none' ? <span className={styles.visuallyHidden}>{shown}</span> : shown
  const rowProps = { role: 'radiogroup', 'aria-labelledby': labelId }
  const sizeClass = tile === 'image-only' ? styles[`tiles_image-only_${group.size ?? 'sm'}`] : styles[`tiles_${tile}`]

  if (isCarousel) {
    return (
      <ScrollRow
        label={label}
        labelBelow={placement !== 'above'}
        centerIndex={group.centerSelected && picked ? group.values.indexOf(picked) : undefined}
        rowProps={rowProps}
        rowClassName={`${styles.carousel} ${sizeClass} ${group.textShape === 'square' ? styles.letterRow : ''} ${group.centerSelected ? styles.centerRow : ''}`}
      >
        {tiles}
      </ScrollRow>
    )
  }

  return (
    <div className={styles.group}>
      {placement === 'above' && label}
      <div {...rowProps} className={`${styles.grid} ${styles[`grid_${tile}`]} ${sizeClass} ${group.textShape === 'square' ? styles.letterRow : ''}`}>
        {tiles}
      </div>
      {placement !== 'above' && label}
    </div>
  )
}
