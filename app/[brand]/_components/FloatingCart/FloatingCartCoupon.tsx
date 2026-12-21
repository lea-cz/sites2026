'use client'

import type { IconProps } from '@/src/components/icons/Icon'
import styles from './FloatingCartCoupon.module.css'

/** The coupon kept in the cart because it is the better discount. */
export const COUPON_1 = 'Coupon 1'
/** Coupon 1's discount, as on the cart page. */
export const COUPON_RATE = 0.2

export interface CouponIcons {
  CouponIcon:    React.ComponentType<IconProps>
  CheckmarkIcon: React.ComponentType<IconProps>
}

/**
 * Mockup (RES-15838): the shopper came back with a second coupon, and the cart
 * kept Coupon 1 because it is the better discount. The row is the live sites'
 * "Coupon applied  CODE (-$x)" row, unchanged; the notice under it is new.
 */
export function FloatingCartCoupon({
  icons,
  discountLabel,
}: {
  icons: CouponIcons
  /** The discount, formatted — shown after the code as on the live row. */
  discountLabel: string
}) {
  const { CouponIcon, CheckmarkIcon } = icons

  return (
    <div className={styles.coupon}>
      <div className={styles.appliedRow}>
        <span className={styles.appliedLabel}>
          <span className={styles.appliedIcon} aria-hidden="true"><CouponIcon size={16} /></span>
          Coupon applied
        </span>
        <span className={styles.appliedCode}>{COUPON_1} (-{discountLabel})</span>
      </div>

      <div className={styles.notice} role="status">
        <span className={styles.noticeIcon} aria-hidden="true">
          <CheckmarkIcon size={16} />
        </span>
        <p className={styles.noticeText}>Highest discount applied</p>
      </div>
    </div>
  )
}
