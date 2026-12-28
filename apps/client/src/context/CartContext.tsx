// Service cart — Blinkit-style ADD pill state, persisted locally.
//
// Prices are snapshotted from the live catalogue pricing helper at add time;
// checkout re-reads live prices and the Cashfree order function charges from
// the server-stored booking breakdown, so a stale snapshot can never change
// what is actually charged.

import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import { getServicePricing, type ServicePricingInput } from '../lib/servicePrice'

export interface CartServiceInput extends ServicePricingInput {
  id: string
  name: string
  image_url?: string | null
  category?: string | null
}

export interface CartItem {
  serviceId: string
  name: string
  imageUrl: string | null
  category: string | null
  originalPrice: number
  finalPrice: number
  discountPercent: number
  qty: number
}

interface CartContextValue {
  items: CartItem[]
  count: number
  originalTotal: number
  finalTotal: number
  savings: number
  addItem: (service: CartServiceInput) => void
  removeItem: (serviceId: string) => void
  setQty: (serviceId: string, qty: number) => void
  qtyOf: (serviceId: string) => number
  clear: () => void
}

const CartContext = createContext<CartContextValue | null>(null)
const STORAGE_KEY = 'rwash-cart-v1'

const loadInitial = (): CartItem[] => {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw)
    return Array.isArray(parsed) ? parsed.filter((i) => i && i.serviceId && i.qty > 0) : []
  } catch {
    return []
  }
}

export const CartProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [items, setItems] = useState<CartItem[]>(loadInitial)

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(items))
    } catch {
      // Storage full/blocked — cart still works in-memory for this session.
    }
  }, [items])

  const addItem = useCallback((service: CartServiceInput) => {
    const pricing = getServicePricing(service)
    setItems((prev) => {
      const existing = prev.find((i) => i.serviceId === service.id)
      if (existing) {
        return prev.map((i) =>
          i.serviceId === service.id
            ? { ...i, qty: i.qty + 1, originalPrice: pricing.originalPrice, finalPrice: pricing.finalPrice, discountPercent: pricing.discountPercent }
            : i,
        )
      }
      return [
        ...prev,
        {
          serviceId: service.id,
          name: service.name,
          imageUrl: service.image_url || null,
          category: service.category || null,
          originalPrice: pricing.originalPrice,
          finalPrice: pricing.finalPrice,
          discountPercent: pricing.discountPercent,
          qty: 1,
        },
      ]
    })
  }, [])

  const removeItem = useCallback((serviceId: string) => {
    setItems((prev) => prev.filter((i) => i.serviceId !== serviceId))
  }, [])

  const setQty = useCallback((serviceId: string, qty: number) => {
    setItems((prev) =>
      qty <= 0
        ? prev.filter((i) => i.serviceId !== serviceId)
        : prev.map((i) => (i.serviceId === serviceId ? { ...i, qty: Math.min(qty, 20) } : i)),
    )
  }, [])

  const clear = useCallback(() => setItems([]), [])

  const value = useMemo<CartContextValue>(() => {
    const count = items.reduce((sum, i) => sum + i.qty, 0)
    const originalTotal = items.reduce((sum, i) => sum + i.originalPrice * i.qty, 0)
    const finalTotal = items.reduce((sum, i) => sum + i.finalPrice * i.qty, 0)
    return {
      items,
      count,
      originalTotal,
      finalTotal,
      savings: Math.max(0, originalTotal - finalTotal),
      addItem,
      removeItem,
      setQty,
      qtyOf: (serviceId: string) => items.find((i) => i.serviceId === serviceId)?.qty || 0,
      clear,
    }
  }, [items, addItem, removeItem, setQty, clear])

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>
}

export const useCart = (): CartContextValue => {
  const ctx = useContext(CartContext)
  if (!ctx) throw new Error('useCart must be used within CartProvider')
  return ctx
}
