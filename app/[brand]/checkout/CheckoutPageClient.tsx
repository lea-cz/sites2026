'use client'

import Link from 'next/link'
import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import * as oalIcons from '@/src/components/icons/oal'
import * as mnnIcons from '@/src/components/icons/mnn'
import * as tgrIcons from '@/src/components/icons/tgr'
import * as lalIcons from '@/src/components/icons/lal'
import * as ibIcons from '@/src/components/icons/ib'
import type { IconProps } from '@/src/components/icons/Icon'
import type { CartItem } from '../_context/CartContext'
import { Button } from '../_components/Button'
import { CheckoutFooter } from '../_components/CheckoutFooter'
import { Checkbox } from '../_components/Checkbox'
import { Header } from '../_components/Header'
import { useCart, WARRANTY_CENTS, cartSubtotal, promotionalDiscount } from '../_context/CartContext'
import { createPlacedOrder, savePlacedOrder, DEMO_CONTACT } from '../_context/placedOrder'
import { getBrandFromPathname, BRANDS, BRAND_GIFT_CONFIG, type BrandKey } from '../_config/brands'
import { prefixNavLinks, withBrandPrefix } from '../_config/brandPaths'
import { DEFAULT_NAV_LINKS, DEFAULT_TOPLINE } from '../_config/siteContent'
import { getGiftOptions, type BrandGiftOption } from '../_config/giftOptions'
import { getDemoBag, ERROR_PREVIEW_CART_SIZE } from '../_config/demoCart'
import { oosScenarioCount, readCartSize, readFlow, readGiftingVariant, readIsOosState, readIsOutdatedState, readOosScenario, readPickerLayout, resolveGiftingVariant } from '../_config/demoParams'
import { getOutdatedPreview, readOutdatedScenario, splitsUnavailable } from '../_config/outdatedPreview'
import { getBrandFeatures, getFlowConfig, getFlowSteps } from '../_config/flow'
import { GiftingOptions } from '../_components/cart/GiftingOptions'
import { GiftingSection as GiftingSectionV2 } from '../_components/cart/GiftingV2'
import { Usps } from '../_components/cart/Usps'
import type { GiftItem } from '../_components/cart/GiftingV2'
import { CheckoutConflictAlert } from '../_components/checkout/CheckoutConflictAlert'
import { OutdatedItemsModal, useOutdatedItems, type OutdatedItemsModalHandle } from '../_components/checkout/OutdatedItems'
import { areOptionsItemBound, findOptionForItem } from '../_components/cart/GiftingOptions'
import type { GiftAssignment, GiftOption } from '../_components/cart/GiftingOptions'
import styles from './CheckoutPage.module.css'

// ─── Brand icons ──────────────────────────────────────────────────────────────

interface BrandIcons {
  GiftIcon:      React.ComponentType<IconProps>
  ChevronIcon:   React.ComponentType<IconProps>
  ShippingIcon:  React.ComponentType<IconProps>
  ReturnIcon:    React.ComponentType<IconProps>
  WarrantyIcon:  React.ComponentType<IconProps>
  CheckmarkIcon: React.ComponentType<IconProps>
  CheckboxIcon:  React.ComponentType<IconProps>
  DropdownIcon:  React.ComponentType<IconProps>
  PlusMinusIcon: React.ComponentType<IconProps>
  TooltipIcon:   React.ComponentType<IconProps>
  LockIcon:      React.ComponentType<IconProps>
  CouponIcon:    React.ComponentType<IconProps>
  XIcon:         React.ComponentType<IconProps>
  TrashCanIcon:  React.ComponentType<IconProps>
  AiMagicIcon:   React.ComponentType<IconProps>
  WarningIcon:   React.ComponentType<IconProps>
  ArrowIcon:     React.ComponentType<IconProps>
}

const BRAND_ICONS: Record<string, BrandIcons> = {
  oal: oalIcons,
  mnn: mnnIcons,
  tgr: tgrIcons,
  lal: lalIcons,
  ib:  ibIcons,
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

/**
 * Express checkout (Apple Pay) and its "or" divider are hidden for now.
 * The markup below is intentionally kept — flip this to true to bring it back.
 */
const SHOW_EXPRESS_CHECKOUT = false

/** The unavailable-items alert — the cart page's copy as one paragraph, saying "bag" as checkout does. */
const OOS_ALERT = {
  title:   'Unavailable items in your bag',
  message: 'We’re sorry to inform you that one or more items in your bag are no longer available.',
  /** "Remove Item" for one unavailable line, "Remove Items" for several. */
  action:  (count: number) => count === 1 ? 'Remove Item' : 'Remove Items',
}

function formatPrice(cents: number): string {
  const dollars = cents / 100
  return `$${dollars % 1 === 0 ? dollars.toFixed(0) : dollars.toFixed(2)}`
}

// ─── Data ─────────────────────────────────────────────────────────────────────

interface UpsellProduct {
  id:             string
  name:           string
  price:          number
  originalPrice?: number
  image:          string
}

const UPSELL_PRODUCTS: UpsellProduct[] = [
  {
    id: 'jewelry-care-kit',
    name: 'Jewelry Care Kit',
    price: 1200,
    image: 'https://cdn.oakandluna.com/digital-asset/product/lock-luna-charm-with-round-cut-moissanite-gold-vermeil-6.jpg',
  },
  {
    id: 'climber-earrings',
    name: 'Climber Earrings',
    price: 2500,
    originalPrice: 5000,
    image: 'https://cdn.oakandluna.com/digital-asset/product/engraved-comprass-necklace-gold-vermeil-1.jpg',
  },
]

// ─── Step Breadcrumb ──────────────────────────────────────────────────────────

interface StepBreadcrumbProps {
  currentStep:    number
  completedSteps: Set<number>
  icons:          BrandIcons
  brand:          string
  /** Absent in a flow with no cart page, which drops the step entirely. */
  cartHref?:      string
  /** The crumbs this flow actually has, in order. */
  steps:          ReadonlyArray<{ n: number; label: string }>
  onEditStep:     (step: number) => void
}

/**
 * Every step this checkout can have, in order, keyed by the identity the page's
 * state machine uses. Which of them a given flow actually renders is decided in
 * CheckoutPageInner — the earlier phases hand shipping and gifting to the cart
 * page, and a step that is not there should be neither numbered nor named.
 */
const CONTACT_STEP  = 1
const SHIPPING_STEP = 2
const GIFTING_STEP  = 3
const PAYMENT_STEP  = 4

const STEP_LABELS: Record<number, string> = {
  [CONTACT_STEP]:  'Contact & Delivery',
  [SHIPPING_STEP]: 'Shipping',
  [PAYMENT_STEP]:  'Payment',
}

function StepBreadcrumb({ currentStep, completedSteps, icons, brand, cartHref, steps, onEditStep }: StepBreadcrumbProps) {
  const { ChevronIcon } = icons

  return (
    <nav className={styles.stepBreadcrumb} aria-label="Checkout steps">
      {/* Cart — only in the flows that have one. The shrinking step count is
          part of what the phases are demonstrating. */}
      {cartHref && (
        <span className={styles.stepBreadcrumbItem}>
          <Link
            href={cartHref}
            className={`${styles.stepBreadcrumbLabel} ${styles.stepBreadcrumbCompleted}`}
          >
            Cart
          </Link>
          <span className={styles.stepBreadcrumbSep} aria-hidden="true">
            <ChevronIcon size={12} />
          </span>
        </span>
      )}

      {steps.map(({ n, label }, i) => {
        const isActive    = n === currentStep
        const isCompleted = completedSteps.has(n)

        return (
          <span key={n} className={styles.stepBreadcrumbItem}>
            {i > 0 && (
              <span className={styles.stepBreadcrumbSep} aria-hidden="true">
                <ChevronIcon size={12} />
              </span>
            )}
            {isCompleted ? (
              <button
                type="button"
                className={`${styles.stepBreadcrumbLabel} ${styles.stepBreadcrumbCompleted}`}
                onClick={() => onEditStep(n)}
                aria-label={`${label}, completed — click to edit`}
              >
                {label}
              </button>
            ) : (
              <span
                className={`${styles.stepBreadcrumbLabel} ${isActive ? styles.stepBreadcrumbActive : styles.stepBreadcrumbLocked}`}
                aria-current={isActive ? 'step' : undefined}
              >
                {label}
              </span>
            )}
          </span>
        )
      })}
    </nav>
  )
}

// ─── Accordion Step ───────────────────────────────────────────────────────────

interface AccordionStepProps {
  title:             string
  stepNumber:        number
  isActive:          boolean
  isCompleted:       boolean
  completedSummary?: React.ReactNode
  onEdit:            () => void
  children:          React.ReactNode
  preTitle?:         React.ReactNode
  subHeader?:        React.ReactNode
  icon?:             React.ReactNode
  editLabel?:        string
  headerRight?:      React.ReactNode
  /** Demo: lets a locked step be opened before the steps above it are done. */
  onOpenLocked?:     () => void
}

function AccordionStep({ title, stepNumber, isActive, isCompleted, completedSummary, onEdit, children, preTitle, subHeader, icon, editLabel = 'Edit', headerRight, onOpenLocked }: AccordionStepProps) {
  const prefixedTitle = `${stepNumber}. ${title}`

  if (!isActive && !isCompleted) {
    return (
      <div className={styles.accordionStep} data-step={stepNumber}>
        <div className={styles.accordionLockedCard}>
          <div className={styles.accordionCompletedHeader}>
            <h2 className={styles.accordionLockedTitle}>
              {prefixedTitle}
              {icon && <span className={styles.accordionTitleIcon}>{icon}</span>}
            </h2>
            {onOpenLocked && (
              <button type="button" className={styles.accordionEditBtn} onClick={onOpenLocked}>Open</button>
            )}
          </div>
        </div>
      </div>
    )
  }

  if (isCompleted && !isActive) {
    return (
      <div className={styles.accordionStep} data-step={stepNumber}>
        <div className={styles.accordionCompletedCard}>
          <div className={styles.accordionCompletedHeader}>
            <h2 className={styles.accordionCompletedTitle}>
              {prefixedTitle}
              {icon && <span className={styles.accordionTitleIcon}>{icon}</span>}
            </h2>
            <button type="button" className={styles.accordionEditBtn} onClick={onEdit}>{editLabel}</button>
          </div>
          {completedSummary && (
            <div className={styles.accordionCompletedDetails}>{completedSummary}</div>
          )}
        </div>
      </div>
    )
  }

  return (
    <div className={styles.accordionStep} data-step={stepNumber}>
      <div className={styles.accordionActiveCard}>
        {preTitle}
        <div className={subHeader ? styles.accordionTitleArea : undefined}>
          <div className={styles.accordionHeader}>
            <h2 className={styles.accordionTitle}>
              {prefixedTitle}
              {icon && <span className={styles.accordionTitleIcon}>{icon}</span>}
            </h2>
            {headerRight && <div className={styles.accordionHeaderRight}>{headerRight}</div>}
          </div>
          {subHeader && <div className={styles.accordionSubHeader}>{subHeader}</div>}
        </div>
        <div className={`${styles.accordionBody}${subHeader ? ` ${styles.accordionBodyWithSubHeader}` : ''}`} data-accordion-body>
          {children}
        </div>
      </div>
    </div>
  )
}

// ─── Checkout Item Row ────────────────────────────────────────────────────────

/** The add-on's name as the floating cart sells it. */
const PLAN_TITLE = '5-Year Protection Plan'

interface CheckoutItemRowProps {
  item:           CartItem
  icons:          BrandIcons
  showGuarantee?: boolean
  onAddGift?:     () => void
  /** Packaging applied to this item, shown as an "Includes:" line below it. */
  gift?:          { name: string; price: number }
  /** Out of stock: an "Item Unavailable" line heads it, as in the cart. */
  unavailable?:   boolean
  /** Outdated and not yet fixed: a "Quick update needed" line heads it, its "Update item" opening the item editor. */
  onUpdate?:      () => void
}

function CheckoutItemRow({ item, icons, showGuarantee, onAddGift, gift, unavailable, onUpdate }: CheckoutItemRowProps) {
  const [detailsOpen, setDetailsOpen] = useState(false)
  const hasOptions = item.selectedOptions && item.selectedOptions.length > 0
  const { ChevronIcon, GiftIcon, WarningIcon } = icons

  /** What this line carries besides the product itself, in the order added. */
  const addOns: { key: string; name: string; price: number; icon?: React.ReactNode }[] = []
  if (gift) {
    addOns.push({
      key: 'gift', name: gift.name, price: gift.price,
      icon: <span className={styles.summaryGiftIcon} aria-hidden="true"><GiftIcon size={16} /></span>,
    })
  }
  if (item.warranty) {
    addOns.push({ key: 'warranty', name: PLAN_TITLE, price: WARRANTY_CENTS })
  }

  return (
    <article className={styles.checkoutItem}>
      {/* Spans the row rather than sitting beside the image, so the promise
          reads as a banner over the whole line item. */}
      {showGuarantee && <p className={styles.deliveryGuarantee}>Guaranteed to arrive by Christmas</p>}
      {unavailable && (
        <p className={styles.itemUnavailable}>
          <span className={styles.itemUnavailableIcon} aria-hidden="true"><WarningIcon size={24} /></span>
          Item Unavailable
        </p>
      )}
      {!unavailable && onUpdate && (
        <p className={styles.itemUnavailable}>
          <span className={styles.itemUpdateIcon} aria-hidden="true"><WarningIcon size={24} /></span>
          {/* Worded as the popup is — its title, and its button. */}
          Quick update needed
          <button type="button" className={styles.itemUpdateLink} onClick={onUpdate}>
            Update item<span className="sr-only">: {item.name}</span>
          </button>
        </p>
      )}
      <div className={styles.checkoutItemRow}>
        <div className={styles.itemImageWrap}>
          <img src={item.image} alt={item.name} className={styles.itemImage} />
        </div>
        <div className={styles.itemContent}>
          <div className={styles.itemInfoGroup}>
            <div className={styles.itemTitleRow}>
              <p className={styles.itemName}>{item.name}</p>
              <div className={styles.itemPrices}>
                {item.originalPrice && (
                  <span className={styles.priceOriginal}>{formatPrice(item.originalPrice)}</span>
                )}
                <span className={styles.priceSelling}>{formatPrice(item.price)}</span>
              </div>
            </div>

            {hasOptions && (
              <button
                type="button"
                className={styles.viewDetailsToggle}
                onClick={() => setDetailsOpen(prev => !prev)}
                aria-expanded={detailsOpen}
              >
                View Details
                <span className={detailsOpen ? styles.chevronOpen : styles.chevronClosed} aria-hidden="true">
                  <ChevronIcon size={24} />
                </span>
              </button>
            )}

            {detailsOpen && hasOptions && (
              <dl className={styles.optionsGrid}>
                {item.selectedOptions!.map(({ label, value }) => (
                  <div key={label} className={styles.optionRow}>
                    <dt className={styles.optionLabel}>{label}:</dt>
                    <dd className={styles.optionValue}>{value}</dd>
                  </div>
                ))}
              </dl>
            )}
          </div>

          {onAddGift && (
            <button type="button" className={styles.addGiftLink} onClick={onAddGift}>
              Add gift options
            </button>
          )}

        </div>{/* end itemContent */}
      </div>

      {/* Everything bought alongside this piece, read-only: one box, one
          "Includes:", a line each. Packaging and the protection plan are the
          same kind of thing to a shopper reading a receipt, so they are listed
          together rather than in two differently-shaped rows. */}
      {addOns.length > 0 && (
        <div className={styles.summaryGiftRow}>
          {/* The gift icon leads the line, at the image's left edge. */}
          {addOns.find(a => a.icon)?.icon}
          <strong className={styles.summaryGiftIncludes}>Includes:</strong>
          <ul className={styles.summaryIncludesList}>
            {addOns.map(addOn => (
              <li key={addOn.key} className={styles.summaryIncludesItem}>
                <span className={styles.summaryGiftLabel}>
                  {addOn.name}
                </span>
                <span className={styles.summaryGiftPrice}>{formatPrice(addOn.price)}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </article>
  )
}

// ─── Upsell Card ──────────────────────────────────────────────────────────────

function UpsellCard({ product, icons }: { product: UpsellProduct; icons: BrandIcons }) {
  return (
    <div className={styles.upsellCard}>
      <div className={styles.upsellImageWrap}>
        <img src={product.image} alt={product.name} className={styles.upsellImage} loading="lazy" />
      </div>
      <p className={styles.upsellName}>{product.name}</p>
      <div className={styles.upsellPrices}>
        {product.originalPrice && (
          <span className={styles.priceOriginal}>{formatPrice(product.originalPrice)}</span>
        )}
        <span className={styles.priceSelling}>{formatPrice(product.price)}</span>
      </div>
      <Button
        variant="upsell-primary"
        trailingIcon={<icons.PlusMinusIcon size={24} />}
        className={styles.upsellButton}
      >
        Add
      </Button>
    </div>
  )
}

// ─── You May Also Like ────────────────────────────────────────────────────────

function _YouMayAlsoLike({ icons }: { icons: BrandIcons }) {
  return (
    <section className={styles.upsellSection} aria-labelledby="upsell-heading">
      <h2 id="upsell-heading" className={styles.sectionTitle}>You May Also Like</h2>
      <div className={styles.upsellGrid}>
        {UPSELL_PRODUCTS.map(product => (
          <UpsellCard key={product.id} product={product} icons={icons} />
        ))}
      </div>
    </section>
  )
}

// ─── Order Summary ────────────────────────────────────────────────────────────

interface OrderSummaryProps {
  items:                CartItem[]
  icons:                BrandIcons
  showDetails?:         boolean
  subtotal?:            number
  selectedShipping?:    'free' | 'standard'
  hideHeader?:          boolean
  hideBenefits?:        boolean
  taxAmount?:           number | null
  orderTotalDisplay?:   number
  /** Gift packaging, totalled separately from merchandise. */
  giftTotal?:           number
  /** How many items are wrapped — shown beside the label once above one. */
  giftCount?:           number
  /** itemId -> packaging applied to it. */
  giftByItemId?:        Record<string, { name: string; price: number }>
  onOpenGiftModal?:     (itemId: string) => void
  /**
   * Fold the item list away behind a chevron on the summary title, closed to
   * start. Desktop only: the summary sits alongside the form the whole way
   * down, so the totals are what the shopper keeps glancing at, and the items
   * are there to check once. On mobile the summary is a sheet opened on
   * purpose, so its items stay out in the open.
   */
  collapsibleItems?:    boolean
  /**
   * Whether the item list starts open. Set per gifting variant rather than
   * fixed: V2 chooses packaging on the page and benefits from seeing the bag
   * it is choosing for, where V1 leads with the item list in the section
   * itself and would just be repeating it here.
   */
  defaultItemsOpen?:    boolean
  /**
   * Whether this summary asks for a promo code. False once an earlier page
   * already did: one code, one place to enter it.
   */
  showPromo?:           boolean
  /** The three promises, inside the card beneath the total. */
  showUsps?:            boolean
  /** Dropped on brands whose products no plan covers. */
  uspsWarranty?:        boolean
  /** Lines that are out of stock, flagged "Item Unavailable". */
  unavailableIds?:      Set<string>
  /** Outdated lines still to fix, flagged "Quick update needed" — each "Update item" opens the editor. */
  outdatedIds?:         Set<string>
  onUpdateItem?:        (itemId: string) => void
}

function OrderSummary({ items, icons, showDetails, subtotal = 0, selectedShipping = 'free', hideHeader, hideBenefits, taxAmount, orderTotalDisplay, onOpenGiftModal, giftByItemId, giftTotal = 0, giftCount = 0, collapsibleItems, defaultItemsOpen = false, showPromo = true, showUsps, uspsWarranty = true, unavailableIds, outdatedIds, onUpdateItem }: OrderSummaryProps) {
  const [promoCode,    setPromoCode]    = useState('')
  const [promoApplied, setPromoApplied] = useState(false)
  const [appliedCode,  setAppliedCode]  = useState('')
  const [itemsOpen,    setItemsOpen]    = useState(defaultItemsOpen)
  const itemsId = useId()

  // Switching variant changes what the default is, and the summary is not
  // remounted when it happens — so follow the new default rather than stranding
  // the shopper on the old one. Toggling by hand still sticks within a variant.
  useEffect(() => { setItemsOpen(defaultItemsOpen) }, [defaultItemsOpen])

  const { ShippingIcon, ReturnIcon, WarrantyIcon, CouponIcon, XIcon, ChevronIcon } = icons
  const shippingCost   = selectedShipping === 'standard' ? 500 : 0
  /* A markdown is a promotional discount too, so it shares the line with the
     coupon rather than adding a second one. Zero with nothing marked down. */
  const discountAmount = (promoApplied ? Math.round(subtotal * 0.20) : 0) + promotionalDiscount(items)
  const orderTotal     = subtotal + giftTotal + shippingCost - discountAmount + (taxAmount ?? 0)
  const displayTotal   = orderTotalDisplay ?? orderTotal

  // Reads as part of the title now rather than a figure opposite it, so it is
  // parenthesised and set in body type.
  const countLabel = `(${items.length} ${items.length === 1 ? 'item' : 'items'})`

  const handleApplyPromo = () => {
    if (promoCode.trim()) {
      setAppliedCode(promoCode.trim().toUpperCase())
      setPromoApplied(true)
    }
  }

  const handleRemovePromo = () => {
    setPromoApplied(false)
    setAppliedCode('')
    setPromoCode('')
  }

  return (
    <section className={styles.orderSummary} aria-labelledby="summary-heading">
      {!hideHeader && (
        <div className={styles.summaryHeader}>
          {/* The chevron is the control, so it lives inside the button with the
              words — the count opposite stays plain text rather than becoming
              a second, silent hit area. */}
          <h2 id="summary-heading" className={styles.summaryTitle}>
            {collapsibleItems ? (
              <button
                type="button"
                className={styles.summaryTitleToggle}
                aria-expanded={itemsOpen}
                aria-controls={itemsId}
                onClick={() => setItemsOpen(prev => !prev)}
              >
                Order Summary
                <span className={styles.summaryCount}>{countLabel}</span>
                <span
                  className={itemsOpen ? styles.chevronOpen : styles.chevronClosed}
                  aria-hidden="true"
                >
                  <ChevronIcon size={24} />
                </span>
              </button>
            ) : (
              <>
                Order Summary
                <span className={styles.summaryCount}>{countLabel}</span>
              </>
            )}
          </h2>
        </div>
      )}

      {/* Kept in the DOM while closed so the button's aria-controls always
          resolves; [hidden] is honoured by the rule beside .summaryItems. */}
      {/* With a flagged line, a rule between lines keeps each flag with its own item. */}
      <div
        id={itemsId}
        className={`${styles.summaryItems}${unavailableIds?.size || outdatedIds?.size ? ` ${styles.summaryItemsDivided}` : ''}`}
        hidden={collapsibleItems && !itemsOpen}
      >
        {items.map(item => (
          <CheckoutItemRow
            key={item.id}
            item={item}
            icons={icons}
            showGuarantee={selectedShipping === 'standard'}
            onAddGift={onOpenGiftModal ? () => onOpenGiftModal(item.id) : undefined}
            gift={giftByItemId?.[item.id]}
            unavailable={unavailableIds?.has(item.id)}
            onUpdate={onUpdateItem && outdatedIds?.has(item.id) ? () => onUpdateItem(item.id) : undefined}
          />
        ))}
      </div>

      {showDetails && (
        <>
          {showPromo && (
          <div className={styles.promoRow}>
            <span className={styles.promoQuestion}>
              <CouponIcon size={16} />
              Have a promo code?
            </span>
            {promoApplied ? (
              <div className={styles.promoAppliedWrap}>
                <div className={styles.appliedPromoBox}>
                  <span className={styles.appliedPromoIcon}><CouponIcon size={16} /></span>
                  <span className={styles.appliedPromoCode}>{appliedCode}</span>
                  <button type="button" className={styles.removePromoBtn} onClick={handleRemovePromo} aria-label="Remove promo code">
                    <XIcon size={16} />
                  </button>
                </div>
                <p className={styles.promoSuccessMsg}>You saved 20% with this coupon.</p>
              </div>
            ) : (
              <div className={styles.storeCreditRow}>
                <div className={styles.storeCreditInput}>
                  <input
                    type="text"
                    placeholder="Promo code"
                    value={promoCode}
                    onChange={e => setPromoCode(e.target.value)}
                    onKeyDown={e => e.key === 'Enter' && handleApplyPromo()}
                    className={styles.input}
                    aria-label="Promo code"
                  />
                </div>
                <Button variant="primary" className={styles.applyButton} onClick={handleApplyPromo}>Apply</Button>
              </div>
            )}
          </div>
          )}

          <div className={styles.totalsRows}>
            <div className={styles.totalRow}>
              <span className={styles.totalLabel}>Subtotal:</span>
              <span className={styles.totalValue}>{formatPrice(subtotal)}</span>
            </div>
            {giftTotal > 0 && (
              <div className={styles.totalRow}>
                <span className={styles.totalLabel}>
                  Gift packaging{giftCount > 1 ? ` (${giftCount})` : ''}:
                </span>
                <span className={styles.totalValue}>{formatPrice(giftTotal)}</span>
              </div>
            )}
            <div className={styles.totalRow}>
              <span className={styles.totalLabel}>Shipping:</span>
              <span className={styles.totalValue}>
                {selectedShipping === 'free' ? 'Free' : formatPrice(shippingCost)}
              </span>
            </div>
            {discountAmount > 0 && (
              <div className={styles.totalRow}>
                <span className={styles.totalLabel}>Promotional Discounts:</span>
                <span className={styles.promoDiscountValue}>
                  <CouponIcon size={24} color="var(--colors-success)" />
                  -{formatPrice(discountAmount)}
                </span>
              </div>
            )}
            <div className={styles.totalRow}>
              <span className={styles.totalLabel}>Tax:</span>
              {taxAmount != null
                ? <span className={styles.totalValue}>{formatPrice(taxAmount)}</span>
                : <span className={styles.totalValueMuted}>Not calculated</span>
              }
            </div>
          </div>

          <div className={styles.summaryDivider} />

          <div className={styles.orderTotalRow}>
            <span className={styles.orderTotalLabel}>Order Total:</span>
            <span className={styles.orderTotalValue}>{formatPrice(displayTotal)}</span>
          </div>
          {promoApplied && (
            <p className={styles.savingsNote}>You're saving {formatPrice(discountAmount)} on this order!</p>
          )}

          {/* Inside the card, under the total, with no rule above: the list is
              part of the summary rather than a footnote hung beneath it. */}
          {showUsps && (
            <Usps icons={icons} showWarranty={uspsWarranty} className={styles.summaryUsps} />
          )}

        </>
      )}
    </section>
  )
}

// ─── Page Inner ────────────────────────────────────────────────────────────────

function CheckoutPageInner() {
  const pathname     = usePathname()
  const brand        = getBrandFromPathname(pathname)
  const router       = useRouter()
  const searchParams = useSearchParams()

  // Preview-only: ?state=error renders the session-conflict view, so the error
  // can be linked and shared for QA and design review. The real flow is wired
  // to the submit response instead — see the TODO on the alert below.
  const isErrorPreview = searchParams.get('state') === 'error'

  // Preview-only: ?fields=black shows the split layout — no box around the
  // form, the summary on a tinted half — to compare against the default. The
  // name is historical; the fields themselves are the theme's own.
  const isSplitLayoutPreview = searchParams.get('fields') === 'black'

  // Preview-only: ?state=outdated flags bag lines that no longer match their
  // product. Wired to the demo scenarios in _config/outdatedPreview; the real
  // list comes from the cart validation response.
  const isOutdatedPreview = readIsOutdatedState(searchParams)
  const outdatedScenario  = readOutdatedScenario(searchParams)

  // Preview-only: ?state=oos marks the bag's first line (or first two,
  // ?oos=two) out of stock.
  const isOosPreview = readIsOosState(searchParams)
  const oosCount     = isOosPreview ? oosScenarioCount(readOosScenario(searchParams)) : 0

  /**
   * Full document load of the same checkout with `state` dropped, so the page
   * genuinely re-reads rather than re-rendering the stale view. A plain
   * reload() would keep ?state=error and bring the alert straight back.
   * Against the real API this becomes a reload of the canonical checkout URL.
   */
  const reloadWithoutConflict = () => {
    const next = new URLSearchParams(searchParams.toString())
    next.delete('state')
    const query = next.toString()
    window.location.href = query ? `${pathname}?${query}` : pathname
  }
  const icons    = BRAND_ICONS[brand]
  const navLinks = prefixNavLinks(brand, DEFAULT_NAV_LINKS)
  const topline  = {
    ...DEFAULT_TOPLINE,
    helpHref:  withBrandPrefix(brand, DEFAULT_TOPLINE.helpHref),
    trackHref: withBrandPrefix(brand, DEFAULT_TOPLINE.trackHref),
    contactHref: withBrandPrefix(brand, DEFAULT_TOPLINE.contactHref),
  }

  const { items: cartItems, replaceItems } = useCart()

  const previewEntries = useMemo(
    () => isOutdatedPreview ? getOutdatedPreview(cartItems, outdatedScenario) : [],
    [isOutdatedPreview, outdatedScenario, cartItems],
  )
  // Option 2 splits the bag: the popup asks only for updates, and unavailable
  // lines get the inline out-of-stock alert once it closes.
  const splitUnavailable = isOutdatedPreview && splitsUnavailable(outdatedScenario)
  const outdatedEntries = useMemo(
    () => splitUnavailable ? previewEntries.filter(e => e.issue.kind !== 'unavailable') : previewEntries,
    [splitUnavailable, previewEntries],
  )
  const inlineUnavailableIds = splitUnavailable
    ? previewEntries.filter(e => e.issue.kind === 'unavailable').map(e => e.itemId)
    : []
  // Brand, bag size and state all live in the URL, so any toggle starts the scenario over.
  const outdated    = useOutdatedItems(cartItems, outdatedEntries, `${brand}?${searchParams.toString()}`)
  /** The bag as checkout shows it: outdated lines with their fixes and removals applied. */
  // Out of stock (preview): held over the bag like the outdated fixes, so the
  // demo re-sync can't put a removed line back. Any toggle starts it over.
  const oosLineIds = [...cartItems.slice(0, oosCount).map(item => item.id), ...inlineUnavailableIds]
  const [oosRemoved, setOosRemoved] = useState(false)
  useEffect(() => { setOosRemoved(false) }, [brand, searchParams])

  const items       = outdated.items.filter(item => !(oosRemoved && oosLineIds.includes(item.id)))
  /** Out-of-stock lines still in the bag: while any are, lead with the alert and hold payment. */
  const oosIds      = oosRemoved ? [] : oosLineIds.filter(id => items.some(item => item.id === id))
  const hasOos      = oosIds.length > 0
  const subtotal    = cartSubtotal(items)
  /** Payment cannot start while this is true — card, PayPal, Apple Pay, Google Pay. */
  const hasOutdated = outdated.pending.length > 0

  // The flow behind the button: on Lime and Lou, V1/V2 run the V2 flow and V3 the V3 flow.
  const giftingVariant = resolveGiftingVariant(brand, readGiftingVariant(searchParams))
  const flow       = readFlow(searchParams)
  const flowConfig = getFlowConfig(flow)

  /**
   * The steps this flow renders, in order. Identities stay put — the state
   * machine and every onEdit key off them — so only the number the shopper
   * reads moves. Without this, Phase 1 numbered its two steps "1." and "4.".
   */
  const visibleSteps: number[] = [
    CONTACT_STEP,
    ...(flowConfig.shipping === 'checkout' ? [SHIPPING_STEP] : []),
    ...(flowConfig.gifting  === 'checkout' ? [GIFTING_STEP]  : []),
    PAYMENT_STEP,
  ]
  /** What to print in front of a step's title: its place in this flow. */
  const stepLabel = (step: number) => visibleSteps.indexOf(step) + 1
  /** Gifting has no crumb of its own; the rest follow the same list. */
  const breadcrumbSteps = visibleSteps
    .filter(n => n !== GIFTING_STEP)
    .map(n => ({ n, label: STEP_LABELS[n] }))
  const features   = getBrandFeatures(brand as BrandKey)
  const query      = searchParams.toString()

  const isTgr          = brand === 'tgr'
  const brandGiftOptions = getGiftOptions(brand)
  // Printed designs are brand-scoped and shared by every option flagged `designs`.
  const giftDesigns = BRAND_GIFT_CONFIG[brand as BrandKey]?.assets?.designOptions ?? []


  // Gifting assignments live here (lifted out of GiftingOptions) so the order
  // total can reflect them. One assignment per item, keyed by itemId.
  // Warranty lines are not giftable.
  const eligibleGiftItems = items.filter(item =>
    !item.name.toLowerCase().includes('warranty')
  )

  // Demo scenario: on TGR the third cart line carries only the Classic box, so
  // selecting it skips the option list and opens the panel straight away — the
  // same shortcut single-option brands get. Eligibility is per item, so this is
  // expressed as an allow-list on the option the third line cannot use.
  const soloOnlyItemId = brand === 'tgr' ? eligibleGiftItems[2]?.id : undefined

  const toGiftOption = (o: BrandGiftOption): GiftOption => ({
    id:              o.id,
    name:            o.name,
    description:     o.description,
    longDescription: o.longDescription,
    price:           o.price,
    imageUrl:        o.image,
    designs:         o.designs,
    wantsName:       o.wantsName,
    wantsPhoto:      o.wantsPhoto,
  })

  // The bag as the gifting section sees it. An item carrying its own options
  // brings them along, and those replace the brand list for that item — so the
  // totals and the summary below must resolve an assignment against the item,
  // not against the brand catalog alone.
  /**
   * The line's personalization in one short line, read off the same
   * `selectedOptions` the order summary's View Details lists. What a shopper
   * personalised — the song, the names — is what tells two lines of the same
   * product apart, so those lead; a line without them shows its first two.
   */
  const personalizationSummary = (options: CartItem['selectedOptions']): string | undefined => {
    const filled = (options ?? []).filter(o => o.value && o.value !== '—')
    if (filled.length === 0) return undefined
    const personal = ['Song', 'Names/Date', 'Name', 'Names', 'Initials', 'Engraving', 'Text']
    const lead = filled.filter(o => personal.includes(o.label))
    return (lead.length > 0 ? lead : filled).slice(0, 2).map(o => `${o.label}: ${o.value}`).join(' · ')
  }

  const giftItems: GiftItem[] = eligibleGiftItems.map(i => ({
    id:          i.id,
    name:        i.name,
    imageUrl:    i.image,
    details:     personalizationSummary(i.selectedOptions),
    // V2's item cards show it; V1 ignores it.
    price:       i.price,
    giftOptions: i.giftOptions?.map(toGiftOption),
  }))

  const optionForAssignment = (a: GiftAssignment) =>
    findOptionForItem(giftItems, brandGiftOptions.map(toGiftOption), a.itemId, a.optionId)

  // Identical inputs for both gifting variants — only the flow over them differs.
  const giftingOptions: GiftOption[] = brandGiftOptions.map(o => ({
    ...toGiftOption(o),
    eligibleItemIds: soloOnlyItemId && o.id === 'personalized-gift-box'
      ? eligibleGiftItems.filter(i => i.id !== soloOnlyItemId).map(i => i.id)
      : undefined,
  }))

  const giftingIcons = {
    GiftIcon:      icons.GiftIcon,
    CheckmarkIcon: icons.CheckmarkIcon,
    XIcon:         icons.XIcon,
    AiMagicIcon:   icons.AiMagicIcon,
    TrashCanIcon:  icons.TrashCanIcon,
    PlusMinusIcon: icons.PlusMinusIcon,
  }

  const generateGiftNote = async () => 'Wishing you a wonderful day filled with joy!'

  const [giftAssignments, setGiftAssignments] = useState<GiftAssignment[]>([])

  // ── Step state machine ──────────────────────────────────────────────────────
  // Steps: 1=Contact & Delivery, 2=Shipping Method, 3=Gift Options, 4=Payment
  // Steps 2 and 3 activate simultaneously when step 1 is completed.
  const [activeSteps,    setActiveSteps]    = useState<Set<number>>(new Set([1]))
  const [completedSteps, setCompletedSteps] = useState<Set<number>>(new Set())

  const isActive    = (s: number) => activeSteps.has(s)
  const isCompleted = (s: number) => completedSteps.has(s)

  /* Shipping and gifting share one pane: they open together and are finished
     by the same Continue, so one is never active without the other. Read off
     `visibleSteps` rather than written out, because a flow that keeps either
     on the cart page has only the other here — or neither. */
  const stepGroup = (step: number): number[] =>
    step === SHIPPING_STEP || step === GIFTING_STEP
      ? visibleSteps.filter(n => n === SHIPPING_STEP || n === GIFTING_STEP)
      : [step]

  /** What this flow opens after the given step, or undefined at the end. */
  const stepAfter = (step: number): number | undefined => {
    const group = stepGroup(step)
    return visibleSteps[visibleSteps.indexOf(group[group.length - 1]) + 1]
  }

  /** "Continue to Shipping" — named for whatever this flow opens next. */
  const continueLabel = (step: number) => {
    const next = stepAfter(step)
    if (next === undefined) return 'Continue'
    return `Continue to ${next === GIFTING_STEP ? 'Gift Options' : STEP_LABELS[next]}`
  }

  const editStep = (step: number) => {
    if (step === SHIPPING_STEP) {
      // Editing shipping re-opens both shipping and gift options
      const group = stepGroup(SHIPPING_STEP)
      setActiveSteps(new Set(group))
      setCompletedSteps(prev => { const n = new Set(prev); group.forEach(g => n.delete(g)); return n })
    } else if (step === 3) {
      // Editing gift options only — shipping stays completed
      setActiveSteps(new Set([3]))
      setCompletedSteps(prev => { const n = new Set(prev); n.delete(3); return n })
    } else {
      setActiveSteps(new Set([step]))
      setCompletedSteps(prev => { const n = new Set(prev); n.delete(step); return n })
    }
  }

  const completeStep = (step: number) => {
    const group = stepGroup(step)
    setCompletedSteps(prev => new Set([...prev, ...group]))
    const next = stepAfter(step)
    // Steps opened early (demo) and not yet finished stay open; in the normal
    // order nothing else is active, so this is just the next step.
    setActiveSteps(prev => {
      const stillOpen = [...prev].filter(s => !group.includes(s))
      return new Set([...stillOpen, ...(next === undefined ? [] : stepGroup(next))])
    })
  }

  /** Demo: open gifting before Contact & Delivery is filled, leaving it open. */
  const openGiftingEarly = () => {
    setActiveSteps(prev => new Set([...prev, GIFTING_STEP]))
  }

  const animateAndComplete = (step: number) => {
    const nextStep = stepAfter(step)
    const stepEl   = document.querySelector(`[data-step="${step}"]`) as HTMLElement | null
    const body     = stepEl?.querySelector('[data-accordion-body]') as HTMLElement | null

    const scrollToNext = () => {
      // Double rAF: first frame lets React flush the re-render, second fires after layout is settled
      requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          const nextEl = document.querySelector(`[data-step="${nextStep}"]`) as HTMLElement | null
          if (!nextEl) return
          // Measure all sticky bars at top of viewport so the title clears them
          let stickyHeight = 0
          document.querySelectorAll('[data-sticky-top]').forEach(el => {
            stickyHeight += (el as HTMLElement).getBoundingClientRect().height
          })
          const top = nextEl.getBoundingClientRect().top + window.scrollY - stickyHeight - 16
          window.scrollTo({ top: Math.max(0, top), behavior: 'smooth' })
        })
      })
    }

    if (!body) {
      completeStep(step)
      scrollToNext()
      return
    }

    const DURATION = 300
    const height   = body.scrollHeight

    body.style.overflow   = 'hidden'
    body.style.maxHeight  = `${height}px`
    body.style.opacity    = '1'
    body.style.transition = `max-height ${DURATION}ms ease, opacity ${DURATION}ms ease`

    requestAnimationFrame(() => {
      body.style.maxHeight = '0px'
      body.style.opacity   = '0'

      setTimeout(() => {
        completeStep(step)
        scrollToNext()
      }, DURATION)
    })
  }

  /* The gifting step's Continue. Handed to the gifting section to render inside
     itself, above its closing divider, rather than sitting after it. */
  const giftingContinue = (
    <div className="flex">
      <Button
        variant="primary"
        className={styles.continueBtn}
        onClick={() => animateAndComplete(GIFTING_STEP)}
      >
        {continueLabel(GIFTING_STEP)}
      </Button>
    </div>
  )

  // ── Mobile summary sheet ────────────────────────────────────────────────────
  const [mobileSummaryOpen, setMobileSummaryOpen] = useState(false)


  // ── Form state ──────────────────────────────────────────────────────────────

  // Contact
  const [email,      setEmail]      = useState('')
  const [emailOptIn, setEmailOptIn] = useState(true)
  const [smsOptIn,   setSmsOptIn]   = useState(false)

  /* The phone field's help bubble and the SMS terms popover. Both are opened
     by their own control and neither blocks the form, so they are plain
     local state rather than anything routed. */
  const [phoneTipOpen,  setPhoneTipOpen]  = useState(false)
  const [smsTermsOpen,  setSmsTermsOpen]  = useState(false)
  const phoneTipId  = useId()
  const smsTermsId  = useId()
  const smsTermsRef = useRef<HTMLDivElement>(null)

  /* A popover closes on Escape and on a click past its own edge — it is not
     modal, so nothing else is trapped or disabled while it is open. */
  useEffect(() => {
    if (!smsTermsOpen) return

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setSmsTermsOpen(false)
    }
    const onPointerDown = (event: MouseEvent) => {
      if (!smsTermsRef.current?.contains(event.target as Node)) setSmsTermsOpen(false)
    }

    document.addEventListener('keydown', onKeyDown)
    document.addEventListener('mousedown', onPointerDown)
    return () => {
      document.removeEventListener('keydown', onKeyDown)
      document.removeEventListener('mousedown', onPointerDown)
    }
  }, [smsTermsOpen])

  // Delivery
  const [country,       setCountry]       = useState('')
  const [firstName,     setFirstName]     = useState('')
  const [lastName,      setLastName]      = useState('')
  const [streetAddress, setStreetAddress] = useState('')
  const [aptSuite,      setAptSuite]      = useState('')
  const [city,          setCity]          = useState('')
  const [addrState,     setAddrState]     = useState('')
  const [zipCode,       setZipCode]       = useState('')
  const [phone,         setPhone]         = useState('')

  // Shipping
  const [selectedShipping, setSelectedShipping] = useState<'free' | 'standard'>('free')

  // Payment
  const [billingSameAsShipping, setBillingSameAsShipping] = useState(true)
  const [billingFirstName,      setBillingFirstName]      = useState('')
  const [billingLastName,       setBillingLastName]       = useState('')
  const [billingStreetAddress,  setBillingStreetAddress]  = useState('')
  const [billingAptSuite,       setBillingAptSuite]       = useState('')
  const [billingCity,           setBillingCity]           = useState('')
  const [billingState,          setBillingState]          = useState('')
  const [billingZipCode,        setBillingZipCode]        = useState('')
  const [applyStoreCredit,      setApplyStoreCredit]      = useState(false)
  const [storeCreditCode,       setStoreCreditCode]       = useState('')
  const [paymentMethod,    setPaymentMethod]    = useState<'credit-card' | 'paypal' | 'applepay' | null>(null)
  const [promoCode,        setPromoCode]        = useState('')
  const [promoApplied,     setPromoApplied]     = useState(false)
  const [appliedPromoCode, setAppliedPromoCode] = useState('')
  const [cardNumber,       setCardNumber]       = useState('')
  const [cardExpiry,       setCardExpiry]       = useState('')
  const [cardCvv,          setCardCvv]          = useState('')
  const [cardName,         setCardName]         = useState('')
  const [summaryOpen,      setSummaryOpen]      = useState(true)

  /**
   * Every field the checkout asks for, filled from the demo contact.
   *
   * Setters are stable, so this never changes identity and the effect below
   * runs only when the preview is switched on.
   */
  const fillDemoDetails = useCallback(() => {
    setEmail(DEMO_CONTACT.email)
    setCountry('US')
    setFirstName(DEMO_CONTACT.firstName)
    setLastName(DEMO_CONTACT.lastName)
    setStreetAddress(DEMO_CONTACT.line1)
    setCity(DEMO_CONTACT.city)
    setAddrState(DEMO_CONTACT.state)
    setZipCode(DEMO_CONTACT.zip)
    setPhone(DEMO_CONTACT.phone)

    setPaymentMethod('credit-card')
    setCardName(`${DEMO_CONTACT.firstName} ${DEMO_CONTACT.lastName}`)
    setCardNumber('4242 4242 4242 4242')
    setCardExpiry('04/29')
    setCardCvv('123')
  }, [])

  // The error preview is only legible against a filled-in checkout — an empty
  // form would read as a validation error rather than a stale-session one.
  useEffect(() => {
    if (!isErrorPreview) return
    fillDemoDetails()
  }, [isErrorPreview, fillDemoDetails])

  // The outdated preview is a returning shopper (often from an abandoned-cart
  // email): their details are already in, and they land on Payment. Fixing the
  // bag drops them straight back there.
  useEffect(() => {
    if (!isOutdatedPreview && !isOosPreview) return
    fillDemoDetails()
    setCompletedSteps(new Set(visibleSteps.filter(n => n !== PAYMENT_STEP)))
    setActiveSteps(new Set([PAYMENT_STEP]))
    // visibleSteps is rebuilt each render from the flow; the flow is in the URL,
    // so a change to it re-runs this through searchParams.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOutdatedPreview, isOosPreview, fillDemoDetails, searchParams])

  // Opened straight from a shared ?state=error link the bag is empty, which
  // would render the conflict over a $0 order. Fill it to the same size the
  // toggle pins the preview to. Only ever seeds an empty cart.
  useEffect(() => {
    // `?items=` is explicit and the demo controls own it, so this only covers
    // the older shape of the link, where the bag size was left unsaid.
    if (!(isErrorPreview || isOutdatedPreview || isOosPreview) || cartItems.length > 0 || readCartSize(searchParams) !== null) return
    replaceItems(getDemoBag(brand as BrandKey, ERROR_PREVIEW_CART_SIZE))
  }, [isErrorPreview, isOutdatedPreview, isOosPreview, cartItems.length, replaceItems, brand, searchParams])

  const { DropdownIcon, TooltipIcon, CheckmarkIcon, CheckboxIcon, LockIcon, XIcon, CouponIcon, ShippingIcon, ReturnIcon, WarrantyIcon, ChevronIcon } = icons

  const handleApplyMobilePromo = () => {
    if (promoCode.trim()) {
      setAppliedPromoCode(promoCode.trim().toUpperCase())
      setPromoApplied(true)
    }
  }

  const handleRemoveMobilePromo = () => {
    setPromoApplied(false)
    setAppliedPromoCode('')
    setPromoCode('')
  }

  // ── Derived ─────────────────────────────────────────────────────────────────
  const shippingCost   = selectedShipping === 'standard' ? 500 : 0
  /* A markdown is a promotional discount too, so it shares the line with the
     coupon rather than adding a second one. Zero with nothing marked down. */
  const discountAmount = (promoApplied ? Math.round(subtotal * 0.20) : 0) + promotionalDiscount(items)
  // Gift packaging is part of the merchandise subtotal, so it sits inside the
  // taxable base rather than being tacked on after tax.
  const giftTotal      = giftAssignments.reduce(
    (sum, a) => sum + (optionForAssignment(a)?.price ?? 0), 0)
  const giftedSubtotal = subtotal + giftTotal
  const taxAmount      = isCompleted(1) ? Math.round(giftedSubtotal * 0.08) : null
  const orderTotal     = giftedSubtotal + shippingCost - discountAmount + (taxAmount ?? 0)

  // ── Outdated items ──────────────────────────────────────────────────────────
  const [outdatedOpen, setOutdatedOpen] = useState(false)
  /** Only in the outdated preview: switching state away closes it with the scenario. */
  const outdatedShown = outdatedOpen && isOutdatedPreview
  /** The item editor is up over the popup — its scrim covers the header too. */
  const [outdatedEditing, setOutdatedEditing] = useState(false)

  /** Opens the item editor for one line, from its "Update" in the order summary. */
  const outdatedModalRef = useRef<OutdatedItemsModalHandle>(null)

  // The popup opens as soon as a line is outdated — again with each new
  // scenario. It can be dismissed: the lines then wait in the order summary,
  // flagged "Quick update needed", and trying to pay brings the popup back.
  useEffect(() => {
    if (hasOutdated) setOutdatedOpen(true)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hasOutdated, brand, searchParams])

  /**
   * Every way of starting payment goes through here: with a line still
   * outdated, it reopens the popup instead. The check is synchronous on
   * purpose: Apple Pay and Google Pay sheets must start inside the tap
   * itself, with no request in between.
   */
  const guardPayment = (pay: () => void) => {
    if (hasOutdated) { setOutdatedOpen(true); return }
    if (hasOos) return
    pay()
  }

  /** Back to where the shopper was — the Payment section, or whichever step is open — clear of the sticky bars. */
  const continueAfterOutdated = () => {
    setOutdatedOpen(false)
    const step = isActive(PAYMENT_STEP) ? PAYMENT_STEP : [...activeSteps][0] ?? CONTACT_STEP
    // After the modal hands focus back, which would otherwise win the scroll.
    requestAnimationFrame(() => requestAnimationFrame(() => {
      // Something still unavailable (Option 2): to its alert, the next thing
      // to deal with. Otherwise to the step — data-step carries the number the
      // shopper reads, not the step's identity.
      const target = (hasOos
        ? document.querySelector('[data-oos-alert]')
        : document.querySelector(`[data-step="${stepLabel(step)}"]`)) as HTMLElement | null
      if (!target) return
      let stickyHeight = 0
      document.querySelectorAll('[data-sticky-top]').forEach(el => {
        stickyHeight += (el as HTMLElement).getBoundingClientRect().height
      })
      const top = target.getBoundingClientRect().top + window.scrollY - stickyHeight - 16
      window.scrollTo({ top: Math.max(0, top), behavior: 'smooth' })
    }))
  }

  /**
   * Express Apple Pay authorized. Folds the cart and whatever the shopper has
   * filled in into an order, stashes it for the confirmation page, and goes
   * there. Tax is normally only priced once the address is known; express skips
   * that step, so it is computed on the same 8% basis here.
   */
  const handleApplePaySuccess = () => {
    // Nothing to pay for — leave the shopper on checkout rather than sending
    // them to a confirmation page with no order behind it.
    if (items.length === 0) return

    const orderTax = taxAmount ?? Math.round(subtotal * 0.08)

    savePlacedOrder(createPlacedOrder({
      items,
      customer: {
        firstName: firstName.trim() || DEMO_CONTACT.firstName,
        lastName:  lastName.trim()  || DEMO_CONTACT.lastName,
        email:     email.trim()     || DEMO_CONTACT.email,
        phone:     phone.trim()     || DEMO_CONTACT.phone,
      },
      address: {
        line1: [streetAddress.trim() || DEMO_CONTACT.line1, aptSuite.trim()].filter(Boolean).join(', '),
        city:  city.trim()      || DEMO_CONTACT.city,
        state: addrState.trim() || DEMO_CONTACT.state,
        zip:   zipCode.trim()   || DEMO_CONTACT.zip,
      },
      shipping: selectedShipping,
      paymentLabel: 'Apple Pay',
      totals: {
        subtotal,
        shipping: shippingCost,
        promoDiscount: discountAmount,
        tax: orderTax,
        total: subtotal + shippingCost - discountAmount + orderTax,
      },
    }))

    router.push(`/${brand}/thank-you`)
  }

  const step1Valid = email.trim() !== '' && firstName.trim() !== '' && lastName.trim() !== ''
    && streetAddress.trim() !== '' && city.trim() !== '' && addrState.trim() !== '' && zipCode.trim() !== ''

  const step1Summary = (
    <div className={styles.completedGroup}>
      <div className={styles.completedSection}>
        <span className={styles.completedLabel}>Contact</span>
        <span className={styles.completedValue}>{email}</span>
      </div>
      <div className={styles.completedSection}>
        <span className={styles.completedLabel}>Deliver to</span>
        <span className={styles.completedValue}>{country}</span>
        <span className={styles.completedValue}>{firstName} {lastName}</span>
        <span className={styles.completedValue}>{streetAddress}{aptSuite ? `, ${aptSuite}` : ''}</span>
        <span className={styles.completedValue}>{city}, {addrState} {zipCode}</span>
        <span className={styles.completedValue}>{phone}</span>
      </div>
    </div>
  )
  const step2Summary = (
    <div className={styles.completedGroup}>
      {/* Name, then the estimate, then what it costs. Ranged right against the
          card's far edge the price sat a long way from the method it belongs
          to, with nothing between them — easy to read past. */}
      <div className={styles.completedSection}>
        <span className={styles.completedLabel}>
          {selectedShipping === 'free' ? 'Free Shipping' : 'Standard Shipping'}
        </span>
        <span className={styles.completedValue}>
          {selectedShipping === 'free' ? 'Arrives 6-8 business days after production time' : 'Arrives 4-6 business days after production time'}
        </span>
        <span className={styles.completedShippingPrice}>
          {selectedShipping === 'free' ? 'FREE' : formatPrice(shippingCost)}
        </span>
      </div>
    </div>
  )
  const step4Summary = (
    <div className={styles.completedGroup}>
      <div className={styles.completedSection}>
        <span className={styles.completedLabel}>Payment method</span>
        <span className={styles.completedValue}>
          {paymentMethod === 'credit-card' ? 'Credit Card' : paymentMethod === 'paypal' ? 'PayPal' : paymentMethod === 'applepay' ? 'Apple Pay' : 'Not selected'}
        </span>
      </div>
    </div>
  )

  // Packaging shown per item in the order summary.
  const giftByItemId: Record<string, { name: string; price: number }> = {}
  for (const a of giftAssignments) {
    const opt = optionForAssignment(a)
    if (opt) giftByItemId[a.itemId] = { name: opt.name, price: opt.price }
  }

  const summaryProps = {
    items, icons,
    taxAmount,
    giftByItemId,
    giftTotal,
    giftCount: giftAssignments.length,
    // Option 1's unavailable lines, too, once the popup is dismissed.
    unavailableIds: new Set([...oosIds, ...outdated.pending.filter(e => e.issue.kind === 'unavailable').map(e => e.itemId)]),
    outdatedIds:    new Set(outdated.pending.filter(e => e.issue.kind !== 'unavailable').map(e => e.itemId)),
    onUpdateItem:   (itemId: string) => outdatedModalRef.current?.edit(itemId),
  }

  return (
    <div className={`${styles.page}${isSplitLayoutPreview ? ` ${styles.splitLayoutPreview}` : ''}`}>

      {/* Preview-only: the header — and the demo toggles in it — rises above the
          popup's scrim, so brand, items and state can still be switched. */}
      <div
        className={`${styles.checkoutHeaderWrap}${outdatedShown && !outdatedEditing ? ` ${styles.checkoutHeaderAboveOverlay}` : ''}`}
        data-sticky-top
      >
        <Header variant="white" brand={brand} navLinks={navLinks} topline={topline} />
      </div>

      {/* Mobile sticky order summary bar — top, below header */}
      <div className={styles.mobileSummaryTopBar} data-sticky-top onClick={() => setMobileSummaryOpen(true)} role="button" tabIndex={0} aria-label="View order summary" onKeyDown={e => e.key === 'Enter' && setMobileSummaryOpen(true)}>
        <div className={styles.mobileSummaryTopBarInner}>
          <div className={styles.mobileSummaryTopBarLeft}>
            <span className={styles.mobileSummaryTopBarTitle}>Order Summary</span>
            <span className={styles.mobileSummaryTopBarCount}>{items.length} {items.length === 1 ? 'item' : 'items'}</span>
          </div>
          <div className={styles.mobileSummaryTopBarRight}>
            <span className={styles.mobileSummaryTopBarPrice}>{formatPrice(orderTotal)}</span>
            <span className={`${styles.mobileSummaryTopBarChevron} ${mobileSummaryOpen ? styles.mobileSummaryTopBarChevronOpen : ''}`}>
              <DropdownIcon size={24} />
            </span>
          </div>
        </div>
      </div>

      {/* Mobile summary backdrop */}
      <div
        className={`${styles.mobileSummaryOverlay} ${mobileSummaryOpen ? styles.mobileSummaryOverlayVisible : ''}`}
        aria-hidden="true"
        onClick={() => setMobileSummaryOpen(false)}
      />

      {/* Mobile summary bottom sheet */}
      <div className={`${styles.mobileSummarySheet} ${mobileSummaryOpen ? styles.mobileSummarySheetOpen : ''}`} role="dialog" aria-label="Order summary">
        <div className={styles.mobileSummarySheetHeader}>
          <h2 className={styles.mobileSummarySheetTitle}>Order Summary ({items.length} {items.length === 1 ? 'item' : 'items'})</h2>
          <button type="button" className={styles.mobileSummarySheetClose} aria-label="Close order summary" onClick={() => setMobileSummaryOpen(false)}>
            <XIcon size={24} />
          </button>
        </div>
        <div className={styles.mobileSummarySheetBody}>
          <OrderSummary {...summaryProps} hideHeader showDetails hideBenefits showPromo={flowConfig.promo === 'checkout'} subtotal={subtotal} selectedShipping={selectedShipping} orderTotalDisplay={orderTotal} />
        </div>
      </div>

      <main id="main-content" className={styles.main}>
        <div className={styles.pageInner}>
          <div className={styles.layout}>

            {/* ══════════════ LEFT COLUMN ══════════════ */}
            <div className={styles.formCol}>

              {/* Sits in its own section above the bordered step box, not inside it.
                  TODO: replace `isErrorPreview` with the real conflict state once the
                  submit endpoint is live. When POST /checkout/order answers with a
                  session-conflict / stale-version response (409), hold that response
                  in state and render this alert with the server's own title and
                  message, keeping Place Order disabled until the page is re-read. */}
              {isErrorPreview && (
                <CheckoutConflictAlert
                  icons={icons}
                  className={styles.conflictAlert}
                  onRefresh={reloadWithoutConflict}
                />
              )}

              {/* Out of stock: the error alert's own UI, the cart page's copy,
                  and a way forward — remove the line, then pay. */}
              {hasOos && (
                // Marked so the outdated popup (Option 2) can hand off to it.
                <div data-oos-alert>
                  <CheckoutConflictAlert
                    icons={icons}
                    className={styles.conflictAlert}
                    title={OOS_ALERT.title}
                    message={OOS_ALERT.message}
                    actionLabel={OOS_ALERT.action(oosIds.length)}
                    onAction={() => setOosRemoved(true)}
                    stacked
                    tone="neutral"
                  />
                </div>
              )}

              <div className={styles.leftCol}>

              {/* Step breadcrumb — hidden via CSS, kept for accessibility */}
              <StepBreadcrumb
                currentStep={[...activeSteps][0] ?? 1}
                completedSteps={completedSteps}
                icons={icons}
                brand={brand}
                cartHref={flowConfig.hasCartPage ? `/${brand}/cart${query ? `?${query}` : ''}` : undefined}
                steps={breadcrumbSteps}
                onEditStep={editStep}
              />

              {/* ── Step 1: Contact & Delivery ── */}
              <AccordionStep
                title="Contact & Delivery"
                stepNumber={stepLabel(CONTACT_STEP)}
                isActive={isActive(1)}
                isCompleted={isCompleted(1)}
                completedSummary={step1Summary}
                onEdit={() => editStep(1)}
                headerRight={
                  <button type="button" className={styles.autofillBtn} onClick={fillDemoDetails}>
                    Autofill
                  </button>
                }
                preTitle={SHOW_EXPRESS_CHECKOUT ? (
                  <section className={styles.expressCheckout}>
                    <p className={styles.expressTitle}>Express Checkout</p>
                    <div className={styles.expressButtons}>
                      <button type="button" className={styles.expressBtn} aria-label="Pay with Apple Pay" onClick={() => guardPayment(handleApplePaySuccess)}>
                        <img src="/images/payment/ApplePay.svg" alt="Apple Pay" height={20} style={{ filter: 'invert(1)' }} />
                      </button>
                    </div>
                    <div className={styles.expressDivider}><span>or</span></div>
                  </section>
                ) : undefined}
              >
                {/* Contact */}
                <div className={styles.formSubSection}>
                  <div className={styles.formSubHead}>
                    <h3 className={styles.formSubTitle}>Contact</h3>
                    <p className={styles.sectionSubtitle}>(Notifications will be sent to this email)</p>
                  </div>
                  <div className={styles.fieldGroup}>
                    <div className={styles.fieldWrap}>
                      <input
                        type="email"
                        placeholder="Email Address"
                        value={email}
                        onChange={e => setEmail(e.target.value)}
                        className={styles.input}
                        aria-label="Email address"
                        autoComplete="email"
                      />
                    </div>
                    <Checkbox
                      checked={emailOptIn}
                      onChange={setEmailOptIn}
                      icons={{ CheckboxIcon, CheckmarkIcon }}
                    >
                      Yes, email me special offers and 20% off my next purchase!{' '}
                      <a href="#" className={styles.inlineLink}>Mailing Conditions</a>
                    </Checkbox>
                  </div>
                </div>

                {/* Delivery */}
                <div className={styles.formSubSection}>
                  <h3 className={styles.formSubTitle}>Deliver to</h3>
                  <div className={styles.fieldGroup}>
                    <div className={styles.fieldWrap}>
                      <select
                        value={country}
                        onChange={e => setCountry(e.target.value)}
                        className={styles.select}
                        aria-label="Country"
                      >
                        <option value="" disabled hidden>Select Country</option>
                        <option value="US">United States</option>
                        <option value="CA">Canada</option>
                        <option value="GB">United Kingdom</option>
                        <option value="AU">Australia</option>
                        <option value="IL">Israel</option>
                      </select>
                      <span className={styles.selectIcon} aria-hidden="true">
                        <DropdownIcon size={24} />
                      </span>
                    </div>

                    <div className={styles.twoCol}>
                      <div className={styles.fieldWrap}>
                        <input type="text" placeholder="First Name" value={firstName} onChange={e => setFirstName(e.target.value)} className={styles.input} aria-label="First name" autoComplete="given-name" />
                      </div>
                      <div className={styles.fieldWrap}>
                        <input type="text" placeholder="Last Name" value={lastName} onChange={e => setLastName(e.target.value)} className={styles.input} aria-label="Last name" autoComplete="family-name" />
                      </div>
                    </div>

                    <div className={styles.fieldWrap}>
                      <input type="text" placeholder="Street Address" value={streetAddress} onChange={e => setStreetAddress(e.target.value)} className={styles.input} aria-label="Street address" autoComplete="address-line1" />
                    </div>

                    <div className={styles.fieldWrap}>
                      <input type="text" placeholder="Apt, suite, unit, building (optional)" value={aptSuite} onChange={e => setAptSuite(e.target.value)} className={styles.input} aria-label="Apartment, suite (optional)" autoComplete="address-line2" />
                    </div>

                    <div className={styles.fieldWrap}>
                      <input type="text" placeholder="City" value={city} onChange={e => setCity(e.target.value)} className={styles.input} aria-label="City" autoComplete="address-level2" />
                    </div>

                    <div className={styles.twoCol}>
                      <div className={styles.fieldWrap}>
                        <input type="text" placeholder="State" value={addrState} onChange={e => setAddrState(e.target.value)} className={styles.input} aria-label="State" autoComplete="address-level1" />
                      </div>
                      <div className={styles.fieldWrap}>
                        <input type="text" placeholder="Zip Code" value={zipCode} onChange={e => setZipCode(e.target.value)} className={styles.input} aria-label="Zip code" autoComplete="postal-code" />
                      </div>
                    </div>

                    <div className={styles.fieldWrap}>
                      <input type="tel" placeholder="Phone Number" value={phone} onChange={e => setPhone(e.target.value)} className={styles.input} aria-label="Phone number" autoComplete="tel" />

                      {/* What used to be a line of small print under the field.
                          It only answers a question the field raises, so it
                          waits to be asked. */}
                      <span
                        className={styles.fieldIconRight}
                        onMouseEnter={() => setPhoneTipOpen(true)}
                        onMouseLeave={() => setPhoneTipOpen(false)}
                      >
                        <button
                          type="button"
                          className={styles.fieldTipButton}
                          aria-label="Why we ask for your phone number"
                          aria-describedby={phoneTipId}
                          aria-expanded={phoneTipOpen}
                          onFocus={() => setPhoneTipOpen(true)}
                          onBlur={() => setPhoneTipOpen(false)}
                          onClick={() => setPhoneTipOpen(open => !open)}
                        >
                          <TooltipIcon size={16} />
                        </button>

                        {/* Always in the DOM so aria-describedby resolves. */}
                        <span
                          id={phoneTipId}
                          role="tooltip"
                          className={`${styles.fieldTooltip} ${phoneTipOpen ? styles.fieldTooltipVisible : ''}`}
                        >
                          Shipping notifications will be sent to this number
                        </span>
                      </span>
                    </div>

                    <div className={styles.smsOptInRow}>
                      <Checkbox
                        checked={smsOptIn}
                        onChange={setSmsOptIn}
                        icons={{ CheckboxIcon, CheckmarkIcon }}
                      >
                        Get offers and updates by text
                      </Checkbox>

                      <div className={styles.smsTermsWrap} ref={smsTermsRef}>
                        <button
                          type="button"
                          className={styles.smsTermsToggle}
                          aria-expanded={smsTermsOpen}
                          aria-controls={smsTermsId}
                          onClick={() => setSmsTermsOpen(open => !open)}
                        >
                          See Terms
                        </button>

                        {smsTermsOpen && (
                          <div
                            id={smsTermsId}
                            role="dialog"
                            aria-label="Text message terms"
                            className={styles.smsTermsPopover}
                          >
                            <p className={styles.smsTermsBody}>
                              By checking this box, you agree to receive recurring automated marketing
                              texts (offers, new arrivals, cart reminders, and order updates) from{' '}
                              {BRANDS.find(b => b.key === brand)?.label} at the number provided. This is
                              optional and not required to complete your purchase. Message frequency
                              varies, and message and data rates may apply. You can withdraw your consent
                              at any time. See our{' '}
                              <a className={styles.inlineLink} href={withBrandPrefix(brand, '/terms')}>Terms</a>
                              {' '}and{' '}
                              <a className={styles.inlineLink} href={withBrandPrefix(brand, '/privacy')}>Privacy Policy</a>.
                            </p>
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                </div>

                <div className={styles.stepContinueRow}>
                  <Button
                    variant="primary"
                    className={styles.continueBtn}
                    disabled={!step1Valid}
                    onClick={() => animateAndComplete(CONTACT_STEP)}
                  >
                    {continueLabel(CONTACT_STEP)}
                  </Button>
                </div>
              </AccordionStep>

              {/* ── Step 2: Shipping Method — Phase 1 chose it on the cart page ── */}
              {flowConfig.shipping === 'checkout' && (
              <AccordionStep
                title="Shipping Method"
                stepNumber={stepLabel(SHIPPING_STEP)}
                isActive={isActive(2)}
                isCompleted={isCompleted(2)}
                completedSummary={step2Summary}
                onEdit={() => editStep(2)}
              >
                <div className={styles.shippingOptions} role="radiogroup" aria-label="Shipping method">
                  <label className={`${styles.shippingOption} ${selectedShipping === 'free' ? styles.shippingOptionSelected : ''}`}>
                    <input type="radio" name="shippingMethod" value="free" checked={selectedShipping === 'free'} onChange={() => setSelectedShipping('free')} className={styles.radioInput} />
                    <div className={styles.shippingOptionContent}>
                      <div className={styles.shippingOptionInfo}>
                        <span className={styles.shippingOptionName}>Free Shipping</span>
                        <span className={styles.shippingOptionDate}>Arrives 6-8 business days after production time</span>
                      </div>
                      <span className={styles.shippingOptionPrice}>FREE</span>
                    </div>
                  </label>

                  <label className={`${styles.shippingOption} ${selectedShipping === 'standard' ? styles.shippingOptionSelected : ''}`}>
                    <input type="radio" name="shippingMethod" value="standard" checked={selectedShipping === 'standard'} onChange={() => setSelectedShipping('standard')} className={styles.radioInput} />
                    <div className={styles.shippingOptionContent}>
                      <div className={styles.shippingOptionInfo}>
                        <span className={styles.shippingOptionName}>Standard Shipping</span>
                        <p className={styles.shippingOptionGuarantee}>Guaranteed to arrive by Christmas</p>
                        <span className={styles.shippingOptionDate}>Arrives 4-6 business days after production time</span>
                      </div>
                      <span className={styles.shippingOptionPrice}>$5</span>
                    </div>
                  </label>
                </div>

                <div className={styles.carriersRow}>
                  <img src="/images/carriers/ups.svg"   alt="UPS"   className={styles.carrierLogo} />
                  <img src="/images/carriers/usps.svg"  alt="USPS"  className={styles.carrierLogo} />
                  <img src="/images/carriers/fedex.svg" alt="FedEx" className={styles.carrierLogo} />
                  <img src="/images/carriers/dhl.svg"   alt="DHL"   className={styles.carrierLogo} />
                </div>

                {/* Gifting shares this pane and carries the Continue when it
                    is here; without it, shipping closes the pane itself. */}
                {flowConfig.gifting !== 'checkout' && (
                  <div className={styles.stepContinueRow}>
                    <Button
                      variant="primary"
                      className={styles.continueBtn}
                      onClick={() => animateAndComplete(SHIPPING_STEP)}
                    >
                      {continueLabel(SHIPPING_STEP)}
                    </Button>
                  </div>
                )}
              </AccordionStep>
              )}

              {/* ── Step 3: Gifting ──
                  Two variants of the same step, in the same slot, chosen by
                  `?gifting=`. They share the lifted assignments, so the totals
                  and the order summary are indifferent to which one is on. */}
              {/* Shut, gifting still holds its number in the sequence. The
                  title is read off the same data the section itself reads, so
                  a brand whose options are notes says so in both places. */}
              {flowConfig.gifting === 'checkout' && !isActive(GIFTING_STEP) && (
                <AccordionStep
                  title={areOptionsItemBound(giftItems) ? 'Add Gift Note' : 'Add Gift Packaging'}
                  stepNumber={stepLabel(GIFTING_STEP)}
                  isActive={false}
                  isCompleted={isCompleted(GIFTING_STEP)}
                  onEdit={() => editStep(GIFTING_STEP)}
                  onOpenLocked={openGiftingEarly}
                >
                  {null}
                </AccordionStep>
              )}

              {/* Continue goes inside the gifting section, above its closing
                  divider, so the step ends the way shipping and payment do —
                  button, rule, then the next step's title. */}
              {flowConfig.gifting !== 'checkout' || !isActive(GIFTING_STEP) ? null : giftingVariant !== 'v1' ? (
                <GiftingSectionV2
                  stepNumber={stepLabel(GIFTING_STEP)}
                  options={giftingOptions}
                  designs={giftDesigns}
                  items={giftItems}
                  assignments={giftAssignments}
                  onChange={setGiftAssignments}
                  icons={{ ...giftingIcons, WarningIcon: icons.WarningIcon, ArrowIcon: icons.ArrowIcon }}
                  onGenerateNote={generateGiftNote}
                  /* The V2 and V3 buttons are swapped on purpose: V2 shows the
                     on-page panel flow (the section's 'v3') and V3 the side
                     panel flow (its 'v2'). */
                  variant={giftingVariant === 'v2' ? 'v3' : giftingVariant === 'v3' ? 'v2' : giftingVariant}
                  pickerLayout={readPickerLayout(searchParams)}
                  footer={giftingContinue}
                />
              ) : (
                <GiftingOptions
                  stepNumber={stepLabel(GIFTING_STEP)}
                  options={giftingOptions}
                  designs={giftDesigns}
                  items={giftItems}
                  assignments={giftAssignments}
                  onChange={setGiftAssignments}
                  icons={giftingIcons}
                  onGenerateNote={generateGiftNote}
                  footer={giftingContinue}
                />
              )}

              {/* ── Step 4: Payment ── */}
              <AccordionStep
                title="Payment"
                stepNumber={stepLabel(PAYMENT_STEP)}
                isActive={isActive(4)}
                isCompleted={isCompleted(4)}
                completedSummary={step4Summary}
                onEdit={() => editStep(4)}
                headerRight={
                  <div className={styles.secureBadge}>
                    <LockIcon size={24} />
                    <span className={styles.secureBadgeText}>Secure</span>
                  </div>
                }
              >
                {/* Billing Address */}
                <div className={styles.formSubSection}>
                  <h3 className={styles.formSubTitle}>Billing Address</h3>
                  <div className={styles.fieldGroup}>
                    <label className={styles.checkboxLabel}>
                      <input type="checkbox" checked={billingSameAsShipping} onChange={e => setBillingSameAsShipping(e.target.checked)} className={styles.checkbox} />
                      <span className={styles.checkboxText}>Billing matches shipping address</span>
                    </label>
                    {!billingSameAsShipping && (
                      <div className={styles.fieldGroup}>
                        <div className={styles.twoCol}>
                          <div className={styles.fieldWrap}>
                            <input type="text" placeholder="First Name" value={billingFirstName} onChange={e => setBillingFirstName(e.target.value)} className={styles.input} aria-label="Billing first name" autoComplete="billing given-name" />
                          </div>
                          <div className={styles.fieldWrap}>
                            <input type="text" placeholder="Last Name" value={billingLastName} onChange={e => setBillingLastName(e.target.value)} className={styles.input} aria-label="Billing last name" autoComplete="billing family-name" />
                          </div>
                        </div>
                        <div className={styles.fieldWrap}>
                          <input type="text" placeholder="Street Address" value={billingStreetAddress} onChange={e => setBillingStreetAddress(e.target.value)} className={styles.input} aria-label="Billing street address" autoComplete="billing address-line1" />
                        </div>
                        <div className={styles.fieldWrap}>
                          <input type="text" placeholder="Apt, suite (optional)" value={billingAptSuite} onChange={e => setBillingAptSuite(e.target.value)} className={styles.input} aria-label="Billing apt, suite" autoComplete="billing address-line2" />
                        </div>
                        <div className={styles.fieldWrap}>
                          <input type="text" placeholder="City" value={billingCity} onChange={e => setBillingCity(e.target.value)} className={styles.input} aria-label="Billing city" autoComplete="billing address-level2" />
                        </div>
                        <div className={styles.twoCol}>
                          <div className={styles.fieldWrap}>
                            <input type="text" placeholder="State" value={billingState} onChange={e => setBillingState(e.target.value)} className={styles.input} aria-label="Billing state" autoComplete="billing address-level1" />
                          </div>
                          <div className={styles.fieldWrap}>
                            <input type="text" placeholder="Zip Code" value={billingZipCode} onChange={e => setBillingZipCode(e.target.value)} className={styles.input} aria-label="Billing zip code" autoComplete="billing postal-code" />
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                </div>

                {/* Payment Options */}
                <div className={styles.formSubSection}>
                  <h3 className={styles.formSubTitle}>Payment options</h3>
                  <div className={styles.fieldGroup}>
                    <div className={styles.paymentOptions} role="radiogroup" aria-label="Payment method">

                      {/* Apply Store Credit — first, above the payment methods */}
                      <div className={styles.storeCreditOptionRow}>
                        <button
                          type="button"
                          className={styles.storeCreditOptionBtn}
                          onClick={() => setApplyStoreCredit(prev => !prev)}
                          aria-expanded={applyStoreCredit}
                        >
                          <span className={`${styles.storeCreditChevron} ${applyStoreCredit ? styles.storeCreditChevronOpen : ''}`}>
                            <ChevronIcon size={24} />
                          </span>
                          <span className={styles.paymentOptionName}>Apply Store Credit</span>
                        </button>
                        {applyStoreCredit && (
                          <div className={styles.storeCreditExpandedRow}>
                            <div className={styles.storeCreditInput}>
                              <input type="text" placeholder="Please enter code" value={storeCreditCode} onChange={e => setStoreCreditCode(e.target.value)} className={styles.input} aria-label="Store credit code" />
                            </div>
                            <Button variant="primary" className={styles.applyButton}>Apply</Button>
                          </div>
                        )}
                      </div>

                      {/* Credit Card — expandable fields when selected */}
                      <div className={styles.paymentOptionGroup}>
                        <label className={`${styles.paymentOption} ${paymentMethod === 'credit-card' ? styles.paymentOptionSelected : ''}`} onClick={e => { e.preventDefault(); setPaymentMethod(paymentMethod === 'credit-card' ? null : 'credit-card') }}>
                          <input type="radio" name="paymentMethod" value="credit-card" checked={paymentMethod === 'credit-card'} onChange={() => {}} className={styles.radioInputHidden} />
                          <span className={`${styles.customRadio} ${paymentMethod === 'credit-card' ? styles.customRadioSelected : ''}`} />
                          <span className={styles.paymentOptionName}>Credit Card</span>
                          <span className={styles.paymentOptionIcons}><img src="/images/payment/creditcard.svg" alt="Credit card" height={24} /></span>
                        </label>
                        {paymentMethod === 'credit-card' && (
                          <div className={styles.cardFields}>
                            <div className={styles.fieldWrap}>
                              <input type="text" placeholder="Credit card number" value={cardNumber} onChange={e => setCardNumber(e.target.value)} className={styles.input} aria-label="Credit card number" autoComplete="cc-number" />
                            </div>
                            <div className={styles.cardExpiryRow}>
                              <div className={styles.fieldWrap}>
                                <input type="text" placeholder="Expiry (MM / YY)" value={cardExpiry} onChange={e => setCardExpiry(e.target.value)} className={styles.input} aria-label="Expiry date" autoComplete="cc-exp" />
                              </div>
                              <div className={styles.fieldWrap}>
                                <input type="text" placeholder="CVV" value={cardCvv} onChange={e => setCardCvv(e.target.value)} className={styles.input} aria-label="CVV" autoComplete="cc-csc" maxLength={4} />
                              </div>
                            </div>
                            <div className={styles.fieldWrap}>
                              <input type="text" placeholder="Name on card" value={cardName} onChange={e => setCardName(e.target.value)} className={styles.input} aria-label="Name on card" autoComplete="cc-name" />
                            </div>
                          </div>
                        )}
                      </div>

                      <label className={`${styles.paymentOption} ${paymentMethod === 'paypal' ? styles.paymentOptionSelected : ''}`} onClick={e => { e.preventDefault(); setPaymentMethod(paymentMethod === 'paypal' ? null : 'paypal') }}>
                        <input type="radio" name="paymentMethod" value="paypal" checked={paymentMethod === 'paypal'} onChange={() => {}} className={styles.radioInputHidden} />
                        <span className={`${styles.customRadio} ${paymentMethod === 'paypal' ? styles.customRadioSelected : ''}`} />
                        <span className={styles.paymentOptionName}>PayPal</span>
                        <span className={styles.paymentOptionIcons}><img src="/images/payment/PayPal.svg" alt="PayPal" height={24} /></span>
                      </label>

                      <label className={`${styles.paymentOption} ${paymentMethod === 'applepay' ? styles.paymentOptionSelected : ''}`} onClick={e => { e.preventDefault(); setPaymentMethod(paymentMethod === 'applepay' ? null : 'applepay') }}>
                        <input type="radio" name="paymentMethod" value="applepay" checked={paymentMethod === 'applepay'} onChange={() => {}} className={styles.radioInputHidden} />
                        <span className={`${styles.customRadio} ${paymentMethod === 'applepay' ? styles.customRadioSelected : ''}`} />
                        <span className={styles.paymentOptionName}>ApplePay</span>
                        <span className={styles.paymentOptionIcons}><img src="/images/payment/ApplePay.svg" alt="Apple Pay" height={24} /></span>
                      </label>

                    </div>
                  </div>
                </div>

                {/* Order Summary — collapsible, mobile only */}
                <div className={styles.paymentOrderSummary}>
                  <button
                    type="button"
                    className={styles.paymentSummaryHeader}
                    onClick={() => setSummaryOpen(prev => !prev)}
                    aria-expanded={summaryOpen}
                  >
                    <div className={styles.paymentSummaryHeaderLeft}>
                      <span className={`${styles.summaryToggleChevron} ${summaryOpen ? styles.summaryToggleChevronOpen : ''}`}>
                        <ChevronIcon size={24} />
                      </span>
                      <span className={styles.paymentSummaryTitle}>Order Summary</span>
                    </div>
                    <span className={styles.itemCount}>{items.length} {items.length === 1 ? 'item' : 'items'}</span>
                  </button>

                  {summaryOpen && (
                    <div className={styles.paymentSummaryBody}>
                      {/* Same rule as the summary card's: the phases with a
                          cart page collected the code there. */}
                      {flowConfig.promo === 'checkout' && (
                      <div className={styles.promoRow}>
                        <span className={styles.promoQuestion}>Have a promo code?</span>
                        {promoApplied ? (
                          <div className={styles.promoAppliedWrap}>
                            <div className={styles.appliedPromoBox}>
                              <span className={styles.appliedPromoIcon}><CouponIcon size={16} /></span>
                              <span className={styles.appliedPromoCode}>{appliedPromoCode}</span>
                              <button type="button" className={styles.removePromoBtn} onClick={handleRemoveMobilePromo} aria-label="Remove promo code">
                                <XIcon size={16} />
                              </button>
                            </div>
                            <p className={styles.promoSuccessMsg}>You saved 20% with this coupon.</p>
                          </div>
                        ) : (
                          <div className={styles.storeCreditRow}>
                            <div className={styles.storeCreditInput}>
                              <input
                                type="text"
                                placeholder="Promo"
                                value={promoCode}
                                onChange={e => setPromoCode(e.target.value)}
                                onKeyDown={e => e.key === 'Enter' && handleApplyMobilePromo()}
                                className={styles.input}
                                aria-label="Promo code"
                              />
                            </div>
                            <Button variant="primary" className={styles.applyButton} onClick={handleApplyMobilePromo}>Apply</Button>
                          </div>
                        )}
                      </div>
                      )}

                      <div className={styles.totalsRows}>
                        <div className={styles.totalRow}>
                          <span className={styles.totalLabel}>Subtotal:</span>
                          <span className={styles.totalValue}>{formatPrice(subtotal)}</span>
                        </div>
                        <div className={styles.totalRow}>
                          <span className={styles.totalLabel}>Shipping:</span>
                          <span className={styles.totalValue}>
                            {selectedShipping === 'free' ? 'Free' : formatPrice(shippingCost)}
                          </span>
                        </div>
                        {discountAmount > 0 && (
                          <div className={styles.totalRow}>
                            <span className={styles.totalLabel}>Promotional Discounts:</span>
                            <span className={styles.promoDiscountValue}>
                              <CouponIcon size={24} color="var(--colors-success)" />
                              -{formatPrice(discountAmount)}
                            </span>
                          </div>
                        )}
                        <div className={styles.totalRow}>
                          <span className={styles.totalLabel}>Tax:</span>
                          {taxAmount != null
                            ? <span className={styles.totalValue}>{formatPrice(taxAmount)}</span>
                            : <span className={styles.totalValueMuted}>Not calculated</span>
                          }
                        </div>
                      </div>

                      <div className={styles.summaryDivider} />

                      <div className={styles.orderTotalRow}>
                        <span className={styles.orderTotalLabel}>Order Total:</span>
                        <span className={styles.orderTotalValue}>{formatPrice(orderTotal)}</span>
                      </div>
                    </div>
                  )}
                </div>

                {/* Repeat of the alert, directly above the disabled Place Order
                    button — anyone who scrolled past the first one meets the
                    blocked button here with no other explanation.
                    Not announced: the copy at the top of the form already is. */}
                {isErrorPreview && (
                  <CheckoutConflictAlert
                    icons={icons}
                    announce={false}
                    onRefresh={reloadWithoutConflict}
                  />
                )}

                {/* Place Order */}
                <div className={styles.placeOrderSection}>
                  <Button
                    variant="primary"
                    onClick={() => guardPayment(() => completeStep(4))}
                    /* A stale checkout cannot be submitted: the newer session has
                       already saved different data, so the order must be re-read.
                       With a line still outdated it stays live, so the tap can
                       bring the outdated-items popup back. */
                    disabled={!hasOutdated && (
                      isErrorPreview ||
                      hasOos ||
                      paymentMethod === null ||
                      (paymentMethod === 'credit-card' && (!cardNumber.trim() || !cardCvv.trim() || !cardName.trim()))
                    )}
                    aria-disabled={(!hasOutdated && (isErrorPreview || hasOos)) || undefined}
                    className={`${styles.placeOrderButton}${!hasOutdated && (isErrorPreview || hasOos) ? ` ${styles.placeOrderButtonBlocked}` : ''}`}
                    style={
                      paymentMethod === 'paypal'   ? { background: '#0070BA', color: '#fff', borderColor: '#0070BA' } :
                      paymentMethod === 'applepay' ? { background: '#000000', color: '#fff', borderColor: '#000000' } :
                      undefined
                    }
                  >
                    {paymentMethod === 'paypal' ? 'Log in with PayPal' :
                     paymentMethod === 'applepay' ? (
                       <span className={styles.applePayBtnContent}>
                         Continue with
                         <img src="/images/payment/ApplePay.svg" alt="Apple Pay" className={styles.applePayBtnLogo} />
                       </span>
                     ) : 'Place Order'}
                  </Button>
                </div>
                {promoApplied && (
                  <p className={`${styles.savingsNote} ${styles.paymentSavingsNote}`}>You're saving {formatPrice(discountAmount)} on this order!</p>
                )}

                {/* Perks — mobile only, below CTA */}
                <ul className={styles.paymentPerks}>
                  <li className={styles.benefit}>
                    <span className={styles.benefitIcon}><ShippingIcon size={24} /></span>
                    <span>Free shipping on all orders</span>
                  </li>
                  <li className={styles.benefit}>
                    <span className={styles.benefitIcon}><ReturnIcon size={24} /></span>
                    <span>60-day extended returns</span>
                  </li>
                  <li className={styles.benefit}>
                    <span className={styles.benefitIcon}><WarrantyIcon size={24} /></span>
                    <span>2-year warranty</span>
                  </li>
                </ul>

              </AccordionStep>

              {/* You May Also Like — mobile (hidden) */}

              </div>
            </div>
            {/* ══════════════ END LEFT COLUMN ══════════════ */}

            {/* ══════════════ RIGHT COLUMN ══════════════ */}
            <aside className={styles.rightCol}>
              {/* The lines open from the start once the bag has a page of its
                  own: the shopper settled it there and left it behind, so this
                  is the only place it still shows. V2 opens them too, since its
                  packaging step writes into these very lines. */}
              <div className={styles.orderSummaryDesktop}>
                <OrderSummary
                  {...summaryProps}
                  showDetails
                  collapsibleItems
                  defaultItemsOpen={flowConfig.hasCartPage || giftingVariant !== 'v1'}
                  showPromo={flowConfig.promo === 'checkout'}
                  showUsps={flowConfig.usps === 'checkout'}
                  uspsWarranty={features.warranty}
                  subtotal={subtotal}
                  selectedShipping={selectedShipping}
                />
              </div>
              {/* You May Also Like — desktop (hidden) */}
            </aside>
            {/* ══════════════ END RIGHT COLUMN ══════════════ */}

          </div>


        </div>
      </main>

      <OutdatedItemsModal
        ref={outdatedModalRef}
        open={outdatedShown}
        entries={outdated.entries}
        cartItems={cartItems}
        resolutions={outdated.resolutions}
        onFix={outdated.fix}
        onRemove={outdated.remove}
        onContinue={continueAfterOutdated}
        onDismiss={() => setOutdatedOpen(false)}
        shopHref={`/${brand}`}
        icons={icons}
        clearHeader
        onEditingChange={setOutdatedEditing}
      />

      <CheckoutFooter brand={brand as BrandKey} />
    </div>
  )
}

// ─── Export ────────────────────────────────────────────────────────────────────

export default function CheckoutPageClient() {
  return <CheckoutPageInner />
}
