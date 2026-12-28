// Shared catalogue pricing: `price` is the list price, `offer_price` is the
// database-maintained integer price after the catalogue discount — either a
// percent (`discount_percent`) or a flat rupee amount (`discount_amount`,
// which wins when both are present, mirroring the DB trigger).
export interface ServicePricingInput {
  price: number | string
  offer_price?: number | string | null
  discount_percent?: number | string | null
  discount_amount?: number | string | null
}

const numberValue = (value: number | string | null | undefined) => {
  if (value === null || value === undefined || value === '') return null
  const parsed = Number(value)
  return Number.isFinite(parsed) ? parsed : null
}

export const getServicePricing = (service: ServicePricingInput) => {
  const originalPrice = Math.max(0, numberValue(service.price) ?? 0)
  const flatAmount = Math.max(0, Math.round(numberValue(service.discount_amount) ?? 0))
  const storedOffer = numberValue(service.offer_price)

  if (flatAmount > 0) {
    const flatFinal = Math.max(0, Math.round(originalPrice - flatAmount))
    const finalPrice = storedOffer !== null ? Math.max(0, Math.round(storedOffer)) : flatFinal
    const discountPercent =
      originalPrice > 0 ? Math.min(100, Math.round((1 - finalPrice / originalPrice) * 100)) : 0
    return {
      originalPrice,
      finalPrice,
      discountPercent,
      discountAmount: flatAmount,
      hasDiscount: finalPrice < originalPrice,
      savings: Math.max(0, originalPrice - finalPrice),
    }
  }

  const discountPercent = Math.min(
    100,
    Math.max(0, Math.round(numberValue(service.discount_percent) ?? 0)),
  )
  const calculatedPrice = Math.max(
    0,
    Math.round(originalPrice * (1 - discountPercent / 100)),
  )
  const finalPrice = discountPercent > 0 && storedOffer !== null
    ? Math.max(0, Math.round(storedOffer))
    : calculatedPrice

  return {
    originalPrice,
    finalPrice,
    discountPercent,
    discountAmount: 0,
    hasDiscount: discountPercent > 0 && finalPrice < originalPrice,
    savings: Math.max(0, originalPrice - finalPrice),
  }
}

const inr = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 0 })
export const formatServicePrice = (value: number) => inr.format(Math.round(value))
