import type { Metadata } from 'next'
import { BRANDS, getBrandMeta, resolveBrand, type BrandKey } from '../_config/brands'
import { FINAL_FLOWS, PERSONALIZATION_FLOWS, PHASE2_PRODUCTS, flowPath, type FinalFlow } from '../_config/personalizationFlows'
import { getBrandProducts } from '../../../data/products/getBrandProducts'
import { FINAL_FLOW_COMPLEX_TEMPLATES, flowProductFor, templateProductId } from '../product/_templates'
import styles from '../flows/Flows.module.css'
import { HideDevTools } from '../flows/HideDevTools'
import { PhoneFrame } from '../flows/PhoneFrame'

export async function generateMetadata({ params }: { params: Promise<{ brand: string }> }): Promise<Metadata> {
  const { brand } = await params
  return { title: `Final flows — ${getBrandMeta(resolveBrand(brand)).label}` }
}

const productName = (brand: BrandKey, id: number | undefined) =>
  id === undefined ? undefined : getBrandProducts(brand).find((p) => p.id === id)?.name

const FLOW_COPY: Record<FinalFlow, { name: string; intro: string }> = {
  v1: {
    name: 'Sticky gallery (current layout)',
    intro:
      'Simple Personalization’s layout. The gallery comes first on mobile, with the product name and details under it, ' +
      'and it sticks under the header while the shopper fills in the form, so the preview updates in view.',
  },
  v2: {
    name: 'Sticky gallery with new layout – product info above the gallery',
    intro:
      'V1 with the breadcrumbs, product name, price and reviews above the gallery on mobile (the live preview’s V2). ' +
      'The gallery still sticks while the shopper fills in the form.',
  },
  v3: {
    name: 'Preview dock',
    intro:
      'Custom Personalization’s Option 1, as OAL had it. Every option is on the page and the gallery scrolls away ' +
      'with it. Once the shopper’s own design comes in, the preview docks at the top, behind a Your Personalization toggle.',
  },
  poc: {
    name: 'V2 with the B2 switch',
    intro:
      'V2 with its preview / gallery switch fixed to B2: centred on the image’s bottom edge, the choice in view filled black. ' +
      'Your Personalization shows the shopper’s design, Gallery the product photos and video.',
  },
  phase2: {
    name: 'Full-screen personalized preview',
    intro:
      'Final-Poc on OAL’s two Inez necklaces, the base for Phase 2: the shopper’s design opens in full screen, ' +
      'and each part of the necklace can be customized step by step.',
  },
}

// The complex products: the same flows, with several options driving the preview
const COMPLEX = (Object.entries(FINAL_FLOW_COMPLEX_TEMPLATES) as [BrandKey, string][])
  .map(([brand, templateId]) => ({ brand, id: templateProductId(templateId) }))
  .filter((x): x is { brand: BrandKey; id: number } => x.id !== undefined)

export default async function FinalFlowsPage() {
  const label = (b: BrandKey) => BRANDS.find((x) => x.key === b)?.shortLabel ?? b.toUpperCase()

  return (
    <main className={styles.page}>
      <HideDevTools />
      {/* Title and description on the left; what each flow's toggles switch on the right */}
      <header className={styles.headerSplit}>
        <div className={styles.headerMain}>
          <h1 className={styles.title}>Final flows</h1>
          <p className={styles.intro}>Every flow has toggles at the top of its page.</p>
        </div>
        <ul className={styles.toggleList} aria-label="Toggles on each flow">
          <li><strong>Topline</strong> – show or hide the promo bar under the header</li>
          <li><strong>Nested item</strong> – show or hide the second-item offer above Add to Bag (jewelry themes)</li>
          <li><strong>Material</strong> – how the materials display: a carousel of tiles, or image-only swatches (jewelry themes)</li>
          <li><strong>Layout</strong> – the personalization in two tabs, to keep it short, or in one single form (LAL)</li>
        </ul>
      </header>

      {FINAL_FLOWS.map((f) => (
        <section key={f} id={f} className={styles.section} aria-labelledby={`${f}-title`}>
          <div className={styles.sectionHead}>
            <h2 id={`${f}-title`} className={styles.sectionTitle}>{PERSONALIZATION_FLOWS[f].label} · {FLOW_COPY[f].name}</h2>
            <p className={styles.sectionIntro}>{FLOW_COPY[f].intro}</p>
          </div>
          <ul className={styles.row}>
            {f === 'phase2'
              // Phase 2: one frame per product, each on its own URL
              ? Object.values(PHASE2_PRODUCTS).map((id) => (
                  <PhoneFrame key={id} href={flowPath('oal', f, id)} label={label('oal')} title={productName('oal', id) ?? getBrandMeta('oal').label} />
                ))
              : PERSONALIZATION_FLOWS[f].brands.map((b) => (
                  <PhoneFrame key={b} href={flowPath(b, f)} label={label(b)} title={productName(b, flowProductFor(f, b)) ?? getBrandMeta(b).label} />
                ))}
          </ul>

          {f !== 'phase2' && (
            <>
              <h3 className={styles.subTitle}>Complex products, same flow</h3>
              <ul className={styles.row}>
                {COMPLEX.map(({ brand: b, id }) => (
                  <PhoneFrame key={b} href={flowPath(b, f, id)} label={label(b)} title={productName(b, id) ?? getBrandMeta(b).label} />
                ))}
              </ul>
            </>
          )}
        </section>
      ))}
    </main>
  )
}
