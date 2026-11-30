import { Phase2Page } from '../phase2Page'

/** Phase 2 — OAL Inez Initial Necklace: 1–5 initials, then a diamond (size, shape), a gemstone or no stone */
export default function InezInitialPage({ params }: { params: Promise<{ brand: string }> }) {
  return <Phase2Page params={params} slug="inez-initial" />
}
