import { describe, expect, it } from 'vitest'
import { formatServicePrice, getServicePricing } from '../../src/lib/servicePrice'

describe('getServicePricing', () => {
  it('rounds the database-backed 599 / 10% offer to 539', () => {
    const pricing = getServicePricing({ price: 599, discount_percent: 10, offer_price: 539 })
    expect(pricing.finalPrice).toBe(539)
    expect(pricing.savings).toBe(60)
    expect(pricing.hasDiscount).toBe(true)
  })

  it('calculates the same integer offer when a stored offer is unavailable', () => {
    expect(getServicePricing({ price: 599, discount_percent: 10 }).finalPrice).toBe(539)
  })

  it('keeps regular prices unchanged when there is no discount', () => {
    const pricing = getServicePricing({ price: 799, discount_percent: 0, offer_price: null })
    expect(pricing.finalPrice).toBe(799)
    expect(pricing.hasDiscount).toBe(false)
  })

  it('applies flat rupee discounts (599 − ₹100 = 499) and derives percent', () => {
    const pricing = getServicePricing({ price: 599, discount_amount: 100, offer_price: 499 })
    expect(pricing.finalPrice).toBe(499)
    expect(pricing.discountAmount).toBe(100)
    expect(pricing.discountPercent).toBe(17)
    expect(pricing.hasDiscount).toBe(true)
    expect(getServicePricing({ price: 599, discount_amount: 100 }).finalPrice).toBe(499)
  })

  it('clamps invalid discounts and formats Indian rupees without decimals', () => {
    expect(getServicePricing({ price: 100, discount_percent: 150 }).finalPrice).toBe(0)
    expect(formatServicePrice(539)).toBe('539')
    expect(formatServicePrice(1299)).toBe('1,299')
  })
})
