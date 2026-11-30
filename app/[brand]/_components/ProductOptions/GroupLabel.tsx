import type { ChoiceGroup } from './types'
import styles from './ProductOptions.module.css'

/**
 * The group's visible label. Image-only swatches have no text of their own,
 * so the selected value is named here: "Birthstone — January - Garnet" — or,
 * with `valueOnlyLabel`, only the value: "18K Gold Vermeil".
 */
export function GroupLabel({ id, group, valueLabel }: { id: string; group: ChoiceGroup; valueLabel?: string }) {
  // Image-only tiles name the picked value here; others when asked (letter tiles in full screen)
  const named = group.tile === 'image-only' || !!group.labelShowsValue
  // Just the picked value (OAL's finish): the group's name is read, not shown
  if (group.valueOnlyLabel && named && valueLabel) {
    return (
      <p id={id} className={styles.groupLabel}>
        <span className={styles.visuallyHidden}>{group.label}: </span>
        {valueLabel}
      </p>
    )
  }
  return (
    <p id={id} className={styles.groupLabel}>
      {group.label}
      {named && valueLabel && (
        <>
          {' — '}
          <span className={styles.groupValue}>{valueLabel}</span>
        </>
      )}
    </p>
  )
}
