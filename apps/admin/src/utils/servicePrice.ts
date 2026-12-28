// The database trigger uses the same whole-rupee calculation. Keeping the
// preview identical means the admin sees exactly what customers will pay.
//
// Discount can be entered either as a percent (`% OFF`) or as a flat rupee
// amount (`₹ OFF`); flat wins when both are present, mirroring the trigger.

export type DiscountType = 'percent' | 'flat'

export interface ServiceOffer {
  discountPercent: number
  discountAmount: number
  offerPrice: number
  savings: number
  badgeLabel: string
}

export const calculateServiceOffer = (
  price: number,
  discount: number,
  type: DiscountType = 'percent',
): ServiceOffer => {
  const safePrice = Number.isFinite(price) ? Math.max(0, price) : 0

  if (type === 'flat') {
    const discountAmount = Number.isFinite(discount) ? Math.max(0, Math.round(discount)) : 0
    const offerPrice = Math.max(0, Math.round(safePrice - discountAmount))
    const discountPercent =
      safePrice > 0 ? Math.round((1 - offerPrice / safePrice) * 100) : 0
    return {
      discountPercent,
      discountAmount,
      offerPrice,
      savings: Math.max(0, safePrice - offerPrice),
      badgeLabel: discountAmount > 0 ? `₹${discountAmount} OFF` : '',
    }
  }

  const discountPercent = Number.isFinite(discount)
    ? Math.min(100, Math.max(0, Math.round(discount)))
    : 0
  const offerPrice =
    discountPercent > 0
      ? Math.max(0, Math.round(safePrice * (1 - discountPercent / 100)))
      : Math.round(safePrice)

  return {
    discountPercent,
    discountAmount: 0,
    offerPrice,
    savings: discountPercent > 0 ? Math.max(0, safePrice - offerPrice) : 0,
    badgeLabel: discountPercent > 0 ? `${discountPercent}% OFF` : '',
  }
}
