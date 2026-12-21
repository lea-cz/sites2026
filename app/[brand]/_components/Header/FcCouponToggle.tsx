'use client'

import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import { FC_COUPON_PARAM, FC_COUPON_VARIANTS, readFcCoupon } from '../../_config/demoParams'
import { Dropdown } from './CartSizeToggle'
import styles from './Header.module.css'

/**
 * Demo control for the coupon in the floating cart (`?fccoupon=kept`).
 * Sits in the floating cart's header, beside the flow control.
 */
export function FcCouponToggle({ className }: { className?: string }) {
  const router       = useRouter()
  const pathname     = usePathname()
  const searchParams = useSearchParams()
  const current      = readFcCoupon(searchParams)
  const label        = FC_COUPON_VARIANTS.find(v => v.value === current)!.short

  /** Rewrites only this key; anything else on the URL survives. */
  const select = (value: string) => {
    const params = new URLSearchParams(searchParams.toString())
    params.set(FC_COUPON_PARAM, value)
    router.replace(`${pathname}?${params.toString()}`, { scroll: false })
  }

  return (
    <Dropdown label={`Coupon: ${label}`} title="Coupon in the floating cart" className={className}>
      {close => (
        <div className={`${styles.scenarioRow} ${styles.scenarioList}`}>
          {FC_COUPON_VARIANTS.map(v => (
            <button key={v.value} type="button" aria-pressed={v.value === current} onClick={() => { select(v.value); close() }}>
              {v.label}
            </button>
          ))}
        </div>
      )}
    </Dropdown>
  )
}
