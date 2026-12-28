// Detailing catalogue — searchable, filterable package grid.
//
// The category row is an Animate UI Tabs set, so the active pill slides.
// Cards carry the image, the feature list and the price — no decoration.

import React, { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Car, Wrench, CheckCircle2 } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { SkeletonLoader } from '../components/Spinner'
import { Card } from '../components/ui/card'
import { Badge } from '../components/ui/badge'
import { Input } from '../components/ui/input'
import { CategoryPicker, type CategoryOption } from '../components/CategoryPicker'
import { Reveal, Stagger, StaggerItem } from '../components/Motion'
import { formatServicePrice, getServicePricing } from '../lib/servicePrice'

interface Service {
  id: string;
  name: string;
  price: number;
  offer_price?: number | null;
  discount_percent?: number | null;
  description: string | null;
  category: string | null;
  image_url: string | null;
  features?: string | null;
}

const FALLBACK_CATEGORIES: CategoryOption[] = [
  'Basic',
  'Standard',
  'Premium',
  'Add-on',
].map((name) => ({ name, image_url: null }))

export const ClientPackages: React.FC = () => {
  const navigate = useNavigate()
  const [services, setServices] = useState<Service[]>([])
  const [loading, setLoading] = useState(true)
  const [selectedCategory, setSelectedCategory] = useState('All')
  const [searchTerm, setSearchTerm] = useState('')
  const [categories, setCategories] = useState<CategoryOption[]>([
    { name: 'All', image_url: null },
    ...FALLBACK_CATEGORIES,
  ])

  useEffect(() => {
    const fetchCategories = async () => {
      try {
        const { data } = await supabase
          .from('service_categories')
          .select('name, image_url')
          .order('name')
        if (data && data.length > 0) {
          setCategories([{ name: 'All', image_url: null }, ...(data as CategoryOption[])])
        }
      } catch (err) {
        console.error('Category load:', err)
      }
    }

    const fetchServices = async () => {
      setLoading(true)
      try {
        const { data, error } = await supabase
          .from('services')
          .select('*')
          .order('price', { ascending: true })

        if (error) throw error
        setServices((data as Service[]) || [])
      } catch (err) {
        console.error('Packages catalog load error:', err)
      } finally {
        setLoading(false)
      }
    }

    fetchCategories()
    fetchServices()
  }, [])

  const filtered = services.filter((s) => {
    const matchesSearch =
      s.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
      (s.description && s.description.toLowerCase().includes(searchTerm.toLowerCase()))

    const matchesCategory = selectedCategory === 'All' || s.category === selectedCategory
    return matchesSearch && matchesCategory
  })

  return (
    <div className="space-y-6 text-left">
      <Reveal>
        <div>
          <h1 className="text-xl font-black tracking-tight text-[var(--theme-text,#0F172A)]">
            Detailing Packages & Pricing
          </h1>
          <p className="mt-0.5 text-xs font-medium text-[var(--theme-text2,#334155)]">
            Explore every detailing solution and the current price catalogue.
          </p>
        </div>
      </Reveal>

      {/* Search + category filter */}
      <Reveal delay={0.04}>
        <Card className="elev-sm flex flex-col gap-4 p-4">
          <div className="relative flex-1">
            <Input
              type="search"
              placeholder="Search detailing packages..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              aria-label="Search packages"
            />
          </div>

          <CategoryPicker
            categories={categories}
            value={selectedCategory}
            onChange={setSelectedCategory}
          />
        </Card>
      </Reveal>

      {loading ? (
        <SkeletonLoader rows={4} />
      ) : filtered.length === 0 ? (
        <Card className="elev-sm py-16 text-center">
          <span className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-2xl border border-[var(--theme-border,#E2E8F0)] bg-[color-mix(in_srgb,var(--theme-p,#1E293B)_8%,transparent)] text-[var(--theme-p,#1E293B)]">
            <Wrench className="h-6 w-6" />
          </span>
          <p className="text-sm font-semibold text-[var(--theme-text2,#334155)]">
            No services found matching selection.
          </p>
        </Card>
      ) : (
        <Stagger className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3" gap={0.06}>
          {filtered.map((s) => {
            const featureList = s.features
              ? s.features
                  .split('\n')
                  .map((f) => f.trim())
                  .filter(Boolean)
              : ['Hand washed with eco shampoo', 'Interior detailed & polished']
            const pricing = getServicePricing(s)

            return (
              <StaggerItem key={s.id}>
                <Card className="group flex h-full flex-col overflow-hidden p-0 transition-shadow duration-300 hover:elev-lg">
                  <div
                    className="relative h-44 cursor-pointer overflow-hidden border-b border-[var(--theme-border,#E2E8F0)] bg-[color-mix(in_srgb,var(--theme-p,#1E293B)_8%,transparent)]"
                    onClick={() => navigate(`/services/${s.id}`)}
                    role="link"
                    aria-label={`View details of ${s.name}`}
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault()
                        navigate(`/services/${s.id}`)
                      }
                    }}
                  >
                    {(() => {
                      const cover =
                        s.image_url ||
                        categories.find((c) => c.name === s.category)?.image_url ||
                        null
                      return cover ? (
                        <img
                          src={cover}
                          alt={s.name}
                          className="h-full w-full object-cover transition-transform duration-700 ease-out group-hover:scale-105"
                        />
                      ) : (
                        <span className="flex h-full w-full items-center justify-center text-[var(--theme-text2,#334155)]">
                          <Car className="h-10 w-10 stroke-1" />
                        </span>
                      )
                    })()}
                    <span className="absolute left-3 top-3">
                      <Badge tone="accent">{s.category || 'Basic'}</Badge>
                    </span>
                    {pricing.hasDiscount && (
                      <span className="absolute right-3 top-3">
                        <Badge tone="accent">{pricing.discountPercent}% OFF</Badge>
                      </span>
                    )}
                  </div>

                  <div className="flex flex-1 flex-col justify-between">
                    <div className="space-y-2 p-5">
                      <h3 className="text-base font-extrabold text-[var(--theme-text,#0F172A)]">
                        {s.name}
                      </h3>
                      <p className="text-xs font-medium leading-relaxed text-[var(--theme-text2,#334155)]">
                        {s.description || 'No description provided.'}
                      </p>

                      <ul className="space-y-1.5 pt-2">
                        {featureList.map((feature, fIdx) => (
                          <li
                            key={fIdx}
                            className="flex items-start gap-1.5 text-[11px] font-semibold text-[var(--theme-text2,#334155)]"
                          >
                            <CheckCircle2 className="mt-px h-3.5 w-3.5 shrink-0 text-[var(--theme-p,#1E293B)]" />
                            {feature}
                          </li>
                        ))}
                      </ul>
                    </div>

                    <div className="flex items-center justify-between gap-3 border-t border-[var(--theme-border,#E2E8F0)] px-5 py-4">
                      <div className="flex flex-col">
                        <span className="text-[10px] font-bold uppercase text-[var(--theme-text2,#334155)]">
                          Total Cost
                        </span>
                        <div className="flex flex-wrap items-baseline gap-2">
                          {pricing.hasDiscount && (
                            <span className="text-xs font-semibold text-[var(--theme-text2,#334155)] line-through">
                              ₹{formatServicePrice(pricing.originalPrice)}
                            </span>
                          )}
                          <span className="text-xl font-black tabular-nums text-[var(--theme-text,#0F172A)]">
                            ₹{formatServicePrice(pricing.finalPrice)}
                          </span>
                        </div>
                      </div>
                      <Link
                        to={`/dashboard/book?serviceId=${s.id}`}
                        className="inline-flex h-9 items-center justify-center rounded-lg bg-[var(--theme-btn,#1E293B)] px-4 text-[10px] font-bold uppercase tracking-wider text-[var(--theme-btn-text,#fff)] transition-all duration-200 hover:bg-[var(--theme-btn-hover,#334155)] active:scale-[0.985]"
                      >
                        Book Package
                      </Link>
                    </div>
                  </div>
                </Card>
              </StaggerItem>
            )
          })}
        </Stagger>
      )}
    </div>
  )
}
