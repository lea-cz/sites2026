import { notFound } from 'next/navigation'
import { PERSONALIZATION_FLOWS, PHASE2_PRODUCTS } from '../_config/personalizationFlows'
import ProductDetailPageClient from './ProductDetailPageClient'

/**
 * A Phase 2 product page: Final-Poc's flow (the moving necklace, the
 * preview / gallery switch) on one product, under the product's own URL.
 * Every Phase 2 product renders through here, so a change to Phase 2
 * reaches them all. See _config/personalizationFlows.
 */
export async function Phase2Page({ params, slug }: { params: Promise<{ brand: string }>; slug: keyof typeof PHASE2_PRODUCTS }) {
  const { brand } = await params
  if (!(PERSONALIZATION_FLOWS.phase2.brands as string[]).includes(brand)) notFound()
  return <ProductDetailPageClient productId={PHASE2_PRODUCTS[slug]} finalFlow="phase2" />
}
