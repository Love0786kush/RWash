// Customer dashboard — the calm control panel.
//
// Layout (one idea per block, one motion language):
//   1. Welcome header — a single quiet statement
//   2. Four stat tiles — the shape of the customer's history
//   3. Profile / coupons / offers — three supporting panels
//
// Everything is theme-token driven (the runtime theme can change at any
// moment), so no hard-coded hex and no `shadow-*` / `bg-white` utilities.

import React, { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { motion } from 'motion/react'
import { CalendarDays, ShieldCheck, CheckCircle2, XCircle } from 'lucide-react'
import { useClientAuth } from '../context/ClientAuthContext'
import { supabase } from '../lib/supabase'
import { SkeletonLoader } from '../components/Spinner'
import { useToast } from '../context/ToastContext'
import { Card } from '../components/ui/card'
import { Badge } from '../components/ui/badge'
import { Button } from '../components/ui/button'
import { AddToCartButton } from '../components/AddToCartButton'
import { formatServicePrice, getServicePricing } from '../lib/servicePrice'
import { Reveal, Stagger, StaggerItem } from '../components/Motion'

interface Banner {
  id: string;
  image_url: string;
  title: string | null;
}

interface Coupon {
  id: string;
  code: string;
  discount_amount: number | string;
}

interface DashboardService {
  id: string;
  name: string;
  price: number;
  offer_price?: number | null;
  discount_percent?: number | null;
  category: string | null;
  image_url: string | null;
  gallery_images?: string[] | null;
  duration?: number | null;
}

interface DashboardSubscription {
  id: string;
  plan_name: string;
  price: number;
  billing_cycle?: string | null;
  status: string;
  end_date?: string | null;
}

const PANEL_TITLE =
  'text-[11px] font-bold uppercase tracking-[0.18em] text-[var(--theme-text2,#334155)]'

export const ClientDashboard: React.FC = () => {
  const { customer, profile } = useClientAuth()
  const avatarUrl = customer?.avatar_url || profile?.avatar_url || null
  const displayName = customer?.name?.trim() && customer.name !== 'Customer' ? customer.name : profile?.full_name || customer?.name
  const displayEmail = customer?.email || profile?.email || 'Not added'
  const displayPhone = customer?.phone || profile?.phone_number || 'Not added'
  const displayAddress = customer?.address || profile?.address || null
  const displayCity = customer?.city || profile?.city || null
  const { showToast } = useToast()
  const [totalCount, setTotalCount] = useState(0)
  const [upcomingCount, setUpcomingCount] = useState(0)
  const [completedCount, setCompletedCount] = useState(0)
  const [cancelledCount, setCancelledCount] = useState(0)
  const [loading, setLoading] = useState(true)

  const [banners, setBanners] = useState<Banner[]>([])
  const [couponsList, setCouponsList] = useState<Coupon[]>([])
  const [servicesList, setServicesList] = useState<DashboardService[]>([])
  const [activeSub, setActiveSub] = useState<DashboardSubscription | null>(null)

  const fetchDashboardStats = async () => {
    try {
      setLoading(true)

      if (!customer) return

      // All three panels in parallel — sequential awaits made the skeleton
      // linger well past the data's actual arrival.
      const [bookingsRes, bannerRes, servicesRes, subRes, couponsRes] = await Promise.all([
        supabase.from('bookings').select('status').eq('customer_id', customer.id),
        supabase.from('banners').select('*').eq('is_visible', true).limit(2),
        supabase.from('services').select('*').order('price', { ascending: true }).limit(6),
        supabase
          .from('subscriptions')
          .select('*')
          .eq('customer_id', customer.id)
          .in('status', ['Active', 'Cancelled'])
          .order('created_at', { ascending: false })
          .limit(1)
          .maybeSingle(),
        // Only this customer's own coupons plus truly public ones — never
        // another customer's personal coupon codes.
        supabase
          .from('coupons')
          .select('*')
          .eq('is_used', false)
          .or(`customer_id.is.null,customer_id.eq.${customer.id}`)
          .order('created_at', { ascending: false })
          .limit(3),
      ])

      const bookingsData = bookingsRes.data
      if (bookingsData) {
        setTotalCount(bookingsData.length)
        setUpcomingCount(
          bookingsData.filter(
            (b) => b.status === 'Pending' || b.status === 'Confirmed' || b.status === 'Assigned'
          ).length
        )
        setCompletedCount(bookingsData.filter((b) => b.status === 'Completed').length)
        setCancelledCount(bookingsData.filter((b) => b.status === 'Cancelled').length)
      }

      setBanners(bannerRes.data || [])
      setCouponsList((couponsRes.data as Coupon[]) || [])
      setServicesList((servicesRes.data as DashboardService[]) || [])
      setActiveSub((subRes.data as DashboardSubscription) || null)
    } catch (err) {
      console.error('Client Dashboard fetch error:', err)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    fetchDashboardStats()

    if (!customer) return

    const channel = supabase
      .channel('client-dashboard-realtime')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'bookings', filter: `customer_id=eq.${customer.id}` },
        () => {
          fetchDashboardStats()
        }
      )
      .subscribe()

    return () => {
      supabase.removeChannel(channel)
    }
  }, [customer])

  if (loading) {
    return (
      <div className="space-y-6">
        <SkeletonLoader rows={4} />
      </div>
    )
  }

  const stats = [
    { title: 'Total Bookings', value: totalCount, icon: CalendarDays },
    { title: 'Upcoming Washes', value: upcomingCount, icon: ShieldCheck },
    { title: 'Completed Cleanings', value: completedCount, icon: CheckCircle2 },
    { title: 'Cancelled Appointments', value: cancelledCount, icon: XCircle },
  ]

  return (
    <div className="space-y-8 text-left">
      {/* ── 1. WELCOME ───────────────────────────────────────────────────── */}
      <Reveal>
        <div
          className="relative overflow-hidden rounded-3xl border border-[var(--theme-border,#E2E8F0)] p-5 sm:p-7 md:p-9"
          style={{
            background:
              'linear-gradient(120deg, color-mix(in srgb, var(--theme-p,#1E293B) 92%, #000) 0%, var(--theme-p,#1E293B) 45%, color-mix(in srgb, var(--theme-accent,#475569) 70%, var(--theme-p,#1E293B)) 100%)',
            color: 'var(--theme-btn-text,#fff)',
          }}
        >
          <div
            className="pointer-events-none absolute -right-16 -top-20 h-64 w-64 rounded-full blur-3xl opacity-25"
            style={{ backgroundColor: 'var(--theme-accent,#475569)' }}
          />
          <div className="relative z-10 max-w-xl space-y-3">
            <span className="text-[10px] font-bold uppercase tracking-[0.28em] opacity-80">
              Customer Dashboard
            </span>
            <h1 className="text-2xl font-black leading-[1.15] tracking-tight sm:text-3xl md:text-4xl">
              Welcome back, {displayName || 'valued client'}.
            </h1>
            <p className="text-xs font-medium leading-relaxed opacity-85 md:text-sm">
              Manage your cars, track detailing status, and book the next slot in a few taps.
            </p>
            <div className="flex flex-col gap-3 pt-2 min-[420px]:flex-row min-[420px]:flex-wrap">
              <Link
                to="/dashboard/book-now"
                className="inline-flex h-10 items-center justify-center rounded-lg bg-white px-4 text-[11px] font-extrabold uppercase tracking-wider text-[var(--theme-p,#1E293B)] transition-all duration-200 hover:bg-white/90 active:scale-[0.985]"
              >
                Book a Wash
              </Link>
              <Link
                to="/dashboard/vehicles"
                className="inline-flex h-10 items-center justify-center rounded-lg border border-white/35 px-4 text-[11px] font-extrabold uppercase tracking-wider text-white transition-all duration-200 hover:bg-white/12 active:scale-[0.985]"
              >
                My Vehicles
              </Link>
            </div>
          </div>
        </div>
      </Reveal>

      {/* ── 2. STATS ─────────────────────────────────────────────────────── */}
      <Stagger className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4 lg:gap-6">
        {stats.map((item) => {
          const Icon = item.icon
          return (
            <StaggerItem key={item.title}>
              <Card className="elev-sm flex items-center justify-between gap-2 p-4 sm:p-5">
                <div className="min-w-0">
                  <p className="text-[10px] font-bold uppercase leading-snug tracking-[0.14em] text-[var(--theme-text2,#334155)] sm:text-[11px]">
                    {item.title}
                  </p>
                  <p className="mt-1.5 text-xl font-black tracking-tight text-[var(--theme-text,#0F172A)] sm:text-2xl">
                    {item.value}
                  </p>
                </div>
                <span
                  className="hidden h-11 w-11 shrink-0 items-center justify-center rounded-xl min-[420px]:flex"
                  style={{
                    backgroundColor: 'color-mix(in srgb, var(--theme-p,#1E293B) 12%, transparent)',
                    color: 'var(--theme-p,#1E293B)',
                  }}
                >
                  <Icon className="h-5 w-5" aria-hidden="true" />
                </span>
              </Card>
            </StaggerItem>
          )
        })}
      </Stagger>

      {/* ── 3. PANELS ────────────────────────────────────────────────────── */}
      <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
        {/* Profile */}
        <Reveal as="article">
          <Card className="elev-sm h-full space-y-5 p-5 sm:p-6">
            <div className="flex items-center justify-between border-b border-[var(--theme-border,#E2E8F0)] pb-3">
              <h3 className={PANEL_TITLE}>Account profile</h3>
              <Link
                to="/dashboard/profile"
                className="text-[10px] font-bold uppercase tracking-wider text-[var(--theme-p,#1E293B)] transition-opacity duration-200 hover:opacity-70"
              >
                Edit
              </Link>
            </div>

            <div className="flex items-center gap-3">
              {avatarUrl ? (
                <img
                  src={avatarUrl}
                  alt=""
                  className="h-12 w-12 shrink-0 rounded-full border border-[var(--theme-border,#E2E8F0)] object-cover"
                />
              ) : (
                <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-[color-mix(in_srgb,var(--theme-p,#1E293B)_12%,transparent)] text-sm font-bold text-[var(--theme-p,#1E293B)]">
                  {displayName?.substring(0, 2).toUpperCase() || 'CU'}
                </span>
              )}
              <div className="min-w-0">
                <p className="truncate text-sm font-bold text-[var(--theme-text,#0F172A)]">
                  {displayName}
                </p>
                <p className="mt-0.5 truncate text-[10px] font-semibold text-[var(--theme-text2,#334155)]">
                  {displayEmail}
                </p>
              </div>
            </div>

            <dl className="space-y-2.5 text-[11px] font-semibold text-[var(--theme-text2,#334155)]">
              <div className="flex items-start justify-between gap-3">
                <dt className="shrink-0">Phone</dt>
                <dd className="min-w-0 break-all text-right text-[var(--theme-text,#0F172A)]">
                  {displayPhone}
                </dd>
              </div>
              <div className="flex items-start justify-between gap-3">
                <dt className="shrink-0">City</dt>
                <dd className="min-w-0 text-right text-[var(--theme-text,#0F172A)]">
                  {displayCity || 'Not added'}
                </dd>
              </div>
              <div className="flex items-start justify-between gap-3">
                <dt className="shrink-0">Address</dt>
                <dd className="min-w-0 whitespace-normal break-words text-right leading-relaxed text-[var(--theme-text,#0F172A)]">
                  {displayAddress || 'Not added'}
                </dd>
              </div>
            </dl>
          </Card>
        </Reveal>

        {/* Coupons */}
        <Reveal as="article" delay={0.06}>
          <Card className="elev-sm h-full space-y-4 p-5 sm:p-6">
            <div className="flex items-center justify-between border-b border-[var(--theme-border,#E2E8F0)] pb-3">
              <h3 className={PANEL_TITLE}>Active coupons</h3>
            </div>
            {couponsList.length === 0 ? (
              <p className="py-6 text-center text-xs font-semibold text-[var(--theme-text2,#334155)]">
                No coupons available.
              </p>
            ) : (
              <ul className="space-y-3">
                {couponsList.map((c) => (
                  <li
                    key={c.id}
                    className="flex items-center justify-between gap-3 rounded-xl border border-[var(--theme-border,#E2E8F0)] bg-[color-mix(in_srgb,var(--theme-p,#1E293B)_6%,transparent)] p-3"
                  >
                    <div className="flex min-w-0 flex-col">
                      <span className="truncate text-xs font-black tracking-wider text-[var(--theme-p,#1E293B)]">
                        {c.code}
                      </span>
                      <span className="mt-0.5 text-[9px] font-bold text-[var(--theme-text2,#334155)]">
                        Save ₹{parseFloat(String(c.discount_amount)).toFixed(0)}
                      </span>
                    </div>
                    <Button
                      variant="ghost"
                      size="sm"
                      className="shrink-0 text-[10px]"
                      onClick={() => {
                        navigator.clipboard.writeText(c.code)
                        showToast('Coupon code copied to clipboard!', 'info')
                      }}
                    >
                      Copy
                    </Button>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </Reveal>

        {/* Offers */}
        <Reveal as="article" delay={0.12} className="md:col-span-2 lg:col-span-1">
          <Card className="elev-sm h-full space-y-5 p-5 sm:p-6 lg:col-span-1">
            <div className="flex items-center justify-between border-b border-[var(--theme-border,#E2E8F0)] pb-3">
              <h3 className={PANEL_TITLE}>Latest brand offers</h3>
            </div>

            {banners.length === 0 ? (
              <p className="py-8 text-center text-xs font-medium text-[var(--theme-text2,#334155)]">
                No active promo banners right now.
              </p>
            ) : (
              <div className="grid grid-cols-1 gap-4 min-[420px]:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2">
                {banners.map((b) => (
                  <motion.div
                    key={b.id}
                    whileHover={{ y: -3 }}
                    transition={{ type: 'spring', stiffness: 260, damping: 24 }}
                    className="group relative h-36 overflow-hidden rounded-2xl border border-[var(--theme-border,#E2E8F0)]"
                  >
                    <img
                      src={b.image_url}
                      alt={b.title || 'Offer'}
                      className="h-full w-full object-cover transition-transform duration-700 ease-out group-hover:scale-105"
                    />
                    <div className="absolute inset-0 flex flex-col justify-end bg-gradient-to-t from-black/80 via-black/25 to-transparent p-4">
                      <span className="text-xs font-extrabold text-white">
                        {b.title || 'Exclusive Wash Deal'}
                      </span>
                    </div>
                  </motion.div>
                ))}
              </div>
            )}
          </Card>
        </Reveal>
      </div>

      {/* ── Services + subscription ─────────────────────────────────────── */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <Reveal as="article" className="lg:col-span-2">
          <Card className="elev-sm h-full space-y-4 p-5 sm:p-6">
            <div className="flex items-center justify-between border-b border-[var(--theme-border,#E2E8F0)] pb-3">
              <h3 className={PANEL_TITLE}>Book a service</h3>
              <Link
                to="/dashboard/packages"
                className="text-[10px] font-bold uppercase tracking-wider text-[var(--theme-p,#1E293B)] transition-opacity duration-200 hover:opacity-70"
              >
                View all
              </Link>
            </div>
            {servicesList.length === 0 ? (
              <p className="py-8 text-center text-xs font-medium text-[var(--theme-text2,#334155)]">
                No services available right now.
              </p>
            ) : (
              <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-3">
                {servicesList.map((s) => {
                  const pricing = getServicePricing(s)
                  return (
                    <article
                      key={s.id}
                      className="group flex flex-col overflow-hidden rounded-2xl border border-[var(--theme-border,#E2E8F0)] bg-[var(--theme-card,#fff)] transition-[box-shadow,border-color] duration-300 hover:elev-md hover:border-[var(--theme-p,#1E293B)]"
                    >
                      <Link to={`/services/${s.id}`} className="relative block aspect-[4/3] overflow-hidden bg-[color-mix(in_srgb,var(--theme-p,#1E293B)_8%,transparent)]" aria-label={`View ${s.name}`}>
                        {s.image_url ? (
                          <img src={s.image_url} alt={s.name} loading="lazy" className="h-full w-full object-cover transition-transform duration-700 group-hover:scale-105" />
                        ) : (
                          <span className="flex h-full w-full items-center justify-center font-display text-xl font-black text-[var(--theme-p,#1E293B)]">
                            {s.name.slice(0, 1).toUpperCase()}
                          </span>
                        )}
                        {pricing.hasDiscount && (
                          <span className="absolute left-2 top-2 rounded-md bg-[var(--theme-p,#1E293B)] px-2 py-1 text-[9px] font-black uppercase tracking-wider text-[var(--theme-btn-text,#fff)]">
                            {pricing.discountPercent}% OFF
                          </span>
                        )}
                      </Link>
                      <div className="flex flex-1 flex-col p-3">
                        <h4 className="line-clamp-2 min-h-[2.25rem] text-xs font-bold leading-snug text-[var(--theme-text,#0F172A)]">
                          <Link to={`/services/${s.id}`} className="transition-colors group-hover:text-[var(--theme-p,#1E293B)]">
                            {s.name}
                          </Link>
                        </h4>
                        <div className="mt-auto flex items-end justify-between gap-2 pt-2">
                          <span className="flex min-w-0 flex-col">
                            {pricing.hasDiscount && (
                              <span className="text-[10px] font-semibold text-[var(--theme-text2,#334155)] line-through">
                                ₹{formatServicePrice(pricing.originalPrice)}
                              </span>
                            )}
                            <span className="text-sm font-black tabular-nums text-[var(--theme-text,#0F172A)]">
                              ₹{formatServicePrice(pricing.finalPrice)}
                            </span>
                          </span>
                          <AddToCartButton service={s} />
                        </div>
                      </div>
                    </article>
                  )
                })}
              </div>
            )}
          </Card>
        </Reveal>

        <Reveal as="article" delay={0.08}>
          <Card className="elev-sm flex h-full flex-col space-y-4 p-5 sm:p-6">
            <div className="flex items-center justify-between border-b border-[var(--theme-border,#E2E8F0)] pb-3">
              <h3 className={PANEL_TITLE}>Subscription</h3>
              <Link
                to="/dashboard/subscriptions"
                className="text-[10px] font-bold uppercase tracking-wider text-[var(--theme-p,#1E293B)] transition-opacity duration-200 hover:opacity-70"
              >
                Manage
              </Link>
            </div>
            {activeSub ? (
              <div className="flex flex-1 flex-col gap-2">
                <div className="flex items-center justify-between gap-2">
                  <p className="min-w-0 truncate text-sm font-black text-[var(--theme-text,#0F172A)]">{activeSub.plan_name}</p>
                  <Badge tone={activeSub.status === 'Active' ? 'success' : 'warning'}>{activeSub.status}</Badge>
                </div>
                <p className="text-xs font-semibold text-[var(--theme-text2,#334155)]">
                  ₹{formatServicePrice(Number(activeSub.price) || 0)} / {activeSub.billing_cycle || 'month'}
                </p>
                {activeSub.end_date && (
                  <p className="text-[11px] font-medium text-[var(--theme-text2,#334155)]">
                    {activeSub.status === 'Active' ? 'Valid till' : 'Active until'}:{' '}
                    {new Date(activeSub.end_date).toLocaleDateString('en-IN')}
                  </p>
                )}
                <Link
                  to="/dashboard/book"
                  className="mt-auto inline-flex h-9 items-center justify-center rounded-lg bg-[var(--theme-btn,#1E293B)] px-4 text-[11px] font-extrabold uppercase tracking-wider text-[var(--theme-btn-text,#fff)] transition-opacity duration-200 hover:opacity-90"
                >
                  Book with plan
                </Link>
              </div>
            ) : (
              <div className="flex flex-1 flex-col gap-3">
                <p className="text-sm font-bold text-[var(--theme-text,#0F172A)]">No active subscription</p>
                <p className="text-xs font-medium leading-relaxed text-[var(--theme-text2,#334155)]">
                  Regular washes cost less on a plan. Pick monthly care for one car or the whole family fleet.
                </p>
                <Link
                  to="/dashboard/subscriptions"
                  className="mt-auto inline-flex h-9 items-center justify-center rounded-lg bg-[var(--theme-btn,#1E293B)] px-4 text-[11px] font-extrabold uppercase tracking-wider text-[var(--theme-btn-text,#fff)] transition-opacity duration-200 hover:opacity-90"
                >
                  View plans
                </Link>
              </div>
            )}
          </Card>
        </Reveal>
      </div>
    </div>
  )
}
