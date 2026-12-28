import { describe, expect, it } from 'vitest'
import { calculateServiceOffer } from '../../src/utils/servicePrice'

describe('calculateServiceOffer', () => {
  it('matches the services trigger for 599 with 10% off', () => {
    expect(calculateServiceOffer(599, 10)).toEqual({
      discountPercent: 10,
      discountAmount: 0,
      offerPrice: 539,
      savings: 60,
      badgeLabel: '10% OFF',
    })
  })

  it('uses the regular integer price when discount is zero', () => {
    expect(calculateServiceOffer(799, 0)).toEqual({
      discountPercent: 0,
      discountAmount: 0,
      offerPrice: 799,
      savings: 0,
      badgeLabel: '',
    })
  })

  it('restricts percent discounts to 0–100', () => {
    expect(calculateServiceOffer(100, 120).offerPrice).toBe(0)
    expect(calculateServiceOffer(100, -5).offerPrice).toBe(100)
  })

  it('supports flat rupee discounts (599 − ₹100 = 499)', () => {
    expect(calculateServiceOffer(599, 100, 'flat')).toEqual({
      discountPercent: 17,
      discountAmount: 100,
      offerPrice: 499,
      savings: 100,
      badgeLabel: '₹100 OFF',
    })
  })

  it('clamps flat discounts at zero price', () => {
    expect(calculateServiceOffer(100, 250, 'flat').offerPrice).toBe(0)
    expect(calculateServiceOffer(100, -5, 'flat').offerPrice).toBe(100)
  })
})
