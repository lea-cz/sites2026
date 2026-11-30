'use client'

import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { useOptionIcons } from './useOptionIcons'
import styles from './ProductOptions.module.css'

export interface ScrollRowProps {
  /** The group label, with the arrows beside it. */
  label: ReactNode
  /** Props for the scrolling row itself — role, aria-labelledby. */
  rowProps?: React.HTMLAttributes<HTMLDivElement>
  /** Extra class for the row (per-tile slide widths). */
  rowClassName?: string
  /** The label under the row, on its own (no arrows) — the selected value named below it */
  labelBelow?: boolean
  /** Keep this child in the middle of the row: scrolled there on each change, either end able to reach it */
  centerIndex?: number
  children: ReactNode
}

/**
 * One horizontal row that scrolls with CSS scroll-snap (swipe on touch).
 * ← → arrows appear only when the row overflows, and disable at either end.
 */
export function ScrollRow({ label, rowProps, rowClassName, labelBelow = false, centerIndex, children }: ScrollRowProps) {
  const { ArrowIcon } = useOptionIcons()
  const rowRef = useRef<HTMLDivElement>(null)
  const [edges, setEdges] = useState({ overflows: false, atStart: true, atEnd: true })

  const measure = useCallback(() => {
    const el = rowRef.current
    if (!el) return
    const overflows = el.scrollWidth > el.clientWidth + 1
    setEdges({
      overflows,
      atStart: el.scrollLeft <= 1,
      atEnd: el.scrollLeft + el.clientWidth >= el.scrollWidth - 1,
    })
  }, [])

  useEffect(() => {
    const el = rowRef.current
    if (!el) return
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    el.addEventListener('scroll', measure, { passive: true })
    return () => {
      ro.disconnect()
      el.removeEventListener('scroll', measure)
    }
  }, [measure])

  // Centre the picked child: pad the row so its ends can reach the middle (only
  // when it overflows — a short row is simply centred), then scroll to it
  const centered = useRef(false)
  const centre = useCallback(() => {
    const el = rowRef.current
    if (!el || centerIndex === undefined || centerIndex < 0) return
    const items = Array.from(el.children) as HTMLElement[]
    const target = items[centerIndex]
    if (!target) return
    el.style.paddingLeft = ''
    el.style.paddingRight = ''
    if (el.scrollWidth > el.clientWidth + 1) {
      el.style.paddingLeft = `${(el.clientWidth - items[0].offsetWidth) / 2}px`
      el.style.paddingRight = `${(el.clientWidth - items[items.length - 1].offsetWidth) / 2}px`
    }
    const left = target.getBoundingClientRect().left - el.getBoundingClientRect().left + el.scrollLeft
    el.scrollTo({ left: left - (el.clientWidth - target.offsetWidth) / 2, behavior: centered.current ? 'smooth' : 'auto' })
    centered.current = true
  }, [centerIndex])
  useLayoutEffect(() => { centre() }, [centre])
  useEffect(() => {
    if (centerIndex === undefined) return
    const el = rowRef.current
    if (!el) return
    const ro = new ResizeObserver(() => centre())
    ro.observe(el)
    return () => ro.disconnect()
  }, [centre, centerIndex])

  const scroll = (direction: 1 | -1) => {
    const el = rowRef.current
    if (el) el.scrollBy({ left: direction * el.clientWidth * 0.8, behavior: 'smooth' })
  }

  return (
    <div className={styles.group}>
      {!labelBelow && <div className={styles.labelRow}>
        {label}
        {edges.overflows && (
          <div className={styles.arrows}>
            <button
              type="button"
              className={`${styles.arrow} ${styles.arrowPrev}`}
              aria-label="Scroll back"
              disabled={edges.atStart}
              onClick={() => scroll(-1)}
            >
              <ArrowIcon size={24} />
            </button>
            <button
              type="button"
              className={styles.arrow}
              aria-label="Scroll forward"
              disabled={edges.atEnd}
              onClick={() => scroll(1)}
            >
              <ArrowIcon size={24} />
            </button>
          </div>
        )}
      </div>}
      <div ref={rowRef} {...rowProps} className={`${styles.scrollRow} ${rowClassName ?? ''}`}>
        {children}
      </div>
      {labelBelow && <div className={styles.labelRow}>{label}</div>}
    </div>
  )
}
