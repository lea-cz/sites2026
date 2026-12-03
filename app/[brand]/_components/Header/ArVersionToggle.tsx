'use client'

import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import { AR_VERSION_PARAM, AR_VERSIONS, readArVersion } from '../../_config/viewInRoomDemo'
import { Dropdown } from './CartSizeToggle'
import styles from './Header.module.css'

/**
 * Demo control for Music Memories: which View in Room the page's button
 * opens, V1 (camera + floor line) or V2 (the phone's own AR) (`?ar=v2`).
 */
export function ArVersionToggle({ className }: { className?: string }) {
  const router       = useRouter()
  const pathname     = usePathname()
  const searchParams = useSearchParams()
  const current      = readArVersion(searchParams)

  /** Rewrites only this key; anything else on the URL survives. */
  const select = (value: string) => {
    const params = new URLSearchParams(searchParams.toString())
    params.set(AR_VERSION_PARAM, value)
    router.replace(`${pathname}?${params.toString()}`, { scroll: false })
  }

  return (
    <Dropdown label={`View in Room: ${current.toUpperCase()}`} title="View in Room version" className={className}>
      {close => (
        <div className={`${styles.scenarioRow} ${styles.scenarioList}`}>
          {AR_VERSIONS.map(v => (
            <button key={v.value} type="button" aria-pressed={v.value === current} onClick={() => { select(v.value); close() }}>
              {v.label}
            </button>
          ))}
        </div>
      )}
    </Dropdown>
  )
}
