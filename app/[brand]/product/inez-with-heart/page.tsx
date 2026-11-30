import { Phase2Page } from '../phase2Page'

/** Phase 2 — OAL Inez Initial Heart Necklace: initial, zodiac, diamond size and shape, heart color; every piece always on */
export default function InezWithHeartPage({ params }: { params: Promise<{ brand: string }> }) {
  return <Phase2Page params={params} slug="inez-with-heart" />
}
