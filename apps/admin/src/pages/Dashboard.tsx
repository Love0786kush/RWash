import React, { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  RiArrowRightLine,
  RiCalendarCheckLine,
  RiCheckboxCircleFill,
  RiGroupLine,
  RiMoneyRupeeCircleLine,
  RiRefreshLine,
  RiSearchLine,
  RiShoppingBag3Line,
  RiUserLine,
} from '@remixicon/react'
import { supabase } from '../supabaseClient'
import { useToast } from '../context/ToastContext'
import { Button } from '@/components/base/buttons/button'
import { IconButton } from '@/components/base/buttons/icon-button'
import { Chip, type ChipColor } from '@/components/base/badges/chip'
import { Skeleton } from '@/components/base/skeleton/skeleton'
import { InputBase } from '@/components/base/input/input'
import { StatCards, type Stat } from '@/components/application/dashboard/stat-cards'
import { RevenueChartCard } from '@/components/application/dashboard/revenue-chart-card'
import { OrdersChartCard } from '@/components/application/dashboard/orders-chart-card'
import { Table, TableBody, TableCell, TableColumn, TableHeader, TableRow } from '@/components/base/table/table'
import { cx } from '@/utils/cx'
import { BookingsWithoutWasher } from '../components/BookingsWithoutWasher'
import { requestNotificationPermission } from '../utils/audioAlert'

const DASHBOARD_CACHE_TTL = 15_000

interface Stats { totalBookings: number; totalCustomers: number; totalServices: number; todaysBookings: number }
interface RecentBooking {
  id: string; status: string; booking_date: string; booking_time: string; sync_source?: string | null
  customers: { name: string } | null
  services: { name: string; price: number } | null
}
interface MonthlyPoint { month: string; Bookings: number; Revenue: number }
interface TopServiceData { name: string; Washes: number }
interface SourceData { name: string; value: number }
interface PaymentSummary { paid: number; pending: number; collected: number }
interface DashboardSnapshot {
  stats: Stats; recentBookings: RecentBooking[]; monthly: MonthlyPoint[]
  topServices: TopServiceData[]; sourceSplit: SourceData[]; paymentSummary: PaymentSummary; fetchedAt: number
}

const STATUS_CHIP_COLORS: Record<string, ChipColor> = {
  Pending: 'yellow', Confirmed: 'purple', Assigned: 'blue', Completed: 'lime', Cancelled: 'rose',
}

export const Dashboard: React.FC = () => {
  const [loading, setLoading] = useState(true)
  const [updatingId, setUpdatingId] = useState<string | null>(null)
  const [stats, setStats] = useState<Stats>({ totalBookings: 0, totalCustomers: 0, totalServices: 0, todaysBookings: 0 })
  const [recentBookings, setRecentBookings] = useState<RecentBooking[]>([])
  const [monthly, setMonthly] = useState<MonthlyPoint[]>([])
  const [topServices, setTopServices] = useState<TopServiceData[]>([])
  const [sourceSplit, setSourceSplit] = useState<SourceData[]>([])
  const [paymentSummary, setPaymentSummary] = useState<PaymentSummary>({ paid: 0, pending: 0, collected: 0 })
  const [query, setQuery] = useState('')

  const cacheRef = useRef<DashboardSnapshot | null>(null)
  const inflightRef = useRef<Promise<void> | null>(null)
  const refreshTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const { showToast } = useToast()
  const navigate = useNavigate()

  const applySnapshot = (snapshot: DashboardSnapshot) => {
    setStats(snapshot.stats); setRecentBookings(snapshot.recentBookings)
    setMonthly(snapshot.monthly); setTopServices(snapshot.topServices)
    setSourceSplit(snapshot.sourceSplit); setPaymentSummary(snapshot.paymentSummary)
  }

  const fetchDashboardData = async (silent = false, force = false): Promise<void> => {
    if (!force && cacheRef.current && Date.now() - cacheRef.current.fetchedAt < DASHBOARD_CACHE_TTL) {
      applySnapshot(cacheRef.current); return
    }
    if (inflightRef.current) return inflightRef.current
    const run = async () => {
      try {
        const todayStr = new Date().toISOString().split('T')[0]
        const [bookingsRes, customersRes, servicesRes, todaysRes, recentRes, allBookingsForCharts] = await Promise.all([
          supabase.from('bookings').select('id', { count: 'exact', head: true }),
          supabase.from('customers').select('id', { count: 'exact', head: true }),
          supabase.from('services').select('id', { count: 'exact', head: true }),
          supabase.from('bookings').select('id', { count: 'exact', head: true }).eq('booking_date', todayStr),
          supabase.from('bookings').select(`
            id, status, booking_date, booking_time, sync_source,
            customers!bookings_customer_id_fk (name),
            services!bookings_service_id_fk (name, price)
          `).order('created_at', { ascending: false }).limit(8),
          supabase.from('bookings').select(`
            status, booking_date, sync_source, payment_status, payment_amount, price_breakdown,
            services!bookings_service_id_fk (name, price)
          `),
        ])

        const rawBookings = allBookingsForCharts.data || []
        const monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
        const monthlyCounts: Record<string, number> = {}
        const monthlyRev: Record<string, number> = {}
        const last6Months: string[] = []
        for (let i = 5; i >= 0; i--) {
          const d = new Date(); d.setMonth(d.getMonth() - i)
          const label = `${monthNames[d.getMonth()]} ${d.getFullYear().toString().substring(2)}`
          last6Months.push(label); monthlyCounts[label] = 0; monthlyRev[label] = 0
        }
        rawBookings.forEach((b: any) => {
          if (!b.booking_date) return
          const dateObj = new Date(b.booking_date)
          const label = `${monthNames[dateObj.getMonth()]} ${dateObj.getFullYear().toString().substring(2)}`
          if (last6Months.includes(label)) {
            monthlyCounts[label] += 1
            if (b.status === 'Completed' && b.services?.price) monthlyRev[label] += parseFloat(b.services.price)
          }
        })
        const serviceCounts: Record<string, number> = {}
        rawBookings.forEach((b: any) => { const sName = b.services?.name || 'Custom Wash'; serviceCounts[sName] = (serviceCounts[sName] || 0) + 1 })
        const sortedServices = Object.keys(serviceCounts).map((k) => ({ name: k, Washes: serviceCounts[k] })).sort((a, b) => b.Washes - a.Washes).slice(0, 5)
        const sourceCounts: Record<string, number> = {}
        rawBookings.forEach((b: any) => {
          const src = String(b.sync_source || '').toLowerCase()
          const label = src.includes('android') || src.includes('app') ? 'App' : src.includes('web') ? 'Website' : 'Unknown'
          sourceCounts[label] = (sourceCounts[label] || 0) + 1
        })
        const split = Object.entries(sourceCounts).map(([name, value]) => ({ name, value }))
        let paid = 0; let collected = 0
        rawBookings.forEach((b: any) => {
          const ps = String(b.payment_status || '').toLowerCase()
          if (/paid|success|completed/.test(ps)) {
            paid += 1
            const amount = Number(b.payment_amount ?? b.price_breakdown?.total ?? 0)
            if (Number.isFinite(amount)) collected += amount
          }
        })
        const snapshot: DashboardSnapshot = {
          stats: { totalBookings: bookingsRes.count || 0, totalCustomers: customersRes.count || 0, totalServices: servicesRes.count || 0, todaysBookings: todaysRes.count || 0 },
          recentBookings: (recentRes.data as unknown as RecentBooking[]) || [],
          monthly: last6Months.map((m) => ({ month: m, Bookings: monthlyCounts[m], Revenue: parseFloat(monthlyRev[m].toFixed(2)) })),
          topServices: sortedServices,
          sourceSplit: split,
          paymentSummary: { paid, pending: rawBookings.length - paid, collected: parseFloat(collected.toFixed(2)) },
          fetchedAt: Date.now(),
        }
        cacheRef.current = snapshot
        applySnapshot(snapshot)
      } catch (err: any) {
        if (!silent) showToast('Error syncing dashboard: ' + err.message, 'error')
      } finally {
        setLoading(false)
      }
    }
    inflightRef.current = run()
    try { await inflightRef.current } finally { inflightRef.current = null }
  }

  const scheduleRefresh = () => {
    if (refreshTimerRef.current) clearTimeout(refreshTimerRef.current)
    refreshTimerRef.current = setTimeout(() => { refreshTimerRef.current = null; fetchDashboardData(true, true) }, 1200)
  }

  useEffect(() => {
    fetchDashboardData(); requestNotificationPermission()
    const channel = supabase.channel('dashboard-realtime')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'bookings' }, scheduleRefresh)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'services' }, scheduleRefresh)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'customers' }, scheduleRefresh)
      .subscribe()
    return () => { if (refreshTimerRef.current) clearTimeout(refreshTimerRef.current); supabase.removeChannel(channel) }
  }, [])

  const handleUpdateStatus = async (id: string, newStatus: string) => {
    setUpdatingId(id)
    try {
      const { error } = await supabase
        .from('bookings')
        .update({ status: newStatus as 'Pending' | 'Confirmed' | 'Accepted' | 'Assigned' | 'In Progress' | 'Completed' | 'Cancelled' })
        .eq('id', id)
      if (error) throw error
      showToast(`Booking marked as ${newStatus}`, 'success')
      fetchDashboardData(false, true)
    } catch (err: any) {
      showToast('Failed to update status: ' + err.message, 'error')
    } finally { setUpdatingId(null) }
  }

  const statItems: Stat[] = [
    { icon: RiMoneyRupeeCircleLine, label: 'Total revenue', value: `₹${paymentSummary.collected.toLocaleString('en-IN')}`, delta: `${paymentSummary.paid} paid`, deltaColor: paymentSummary.pending > 0 ? 'neutral' : 'lime', tone: 'blue', caption: 'Collected from paid bookings', hint: 'Collected amount from bookings marked as paid/success/completed.' },
    { icon: RiCalendarCheckLine, label: 'Total bookings', value: String(stats.totalBookings), delta: `${stats.todaysBookings} today`, deltaColor: 'lime', tone: 'orange', caption: 'All booking sources', hint: 'Total bookings across app and website. Delta shows bookings scheduled for today.' },
    { icon: RiGroupLine, label: 'Customers', value: String(stats.totalCustomers), delta: 'Live', deltaColor: 'lime', tone: 'purple', caption: 'Registered customers', hint: 'Total registered customers in the shared database.' },
    { icon: RiShoppingBag3Line, label: 'Services', value: String(stats.totalServices), delta: `${sourceSplit.length || 0} sources`, deltaColor: 'neutral', tone: 'emerald', caption: 'Active services', hint: 'Services available in the catalog.' },
  ]

  const revenueData = useMemo(() => monthly.map((m) => ({ label: m.month.split(' ')[0], current: m.Revenue, previous: 0 })), [monthly])
  const ordersData = useMemo(() => monthly.map((m) => ({ label: m.month.split(' ')[0], current: m.Bookings, previous: 0 })), [monthly])
  const filteredBookings = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return recentBookings
    return recentBookings.filter((b) => [b.customers?.name, b.services?.name, b.status, b.booking_date, b.booking_time].some((v) => String(v || '').toLowerCase().includes(q)))
  }, [recentBookings, query])

  if (loading) {
    return (
      <div className="flex w-full flex-col gap-4" aria-busy="true">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div className="space-y-2"><Skeleton shape="text" className="h-8 w-56" /><Skeleton shape="text" className="h-4 w-80 max-w-full" /></div>
          <Skeleton className="h-9 w-36 rounded-2lg" />
        </div>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">{Array.from({ length: 4 }).map((_, i) => <div key={i} className="h-[168px] rounded-2xl bg-background-secondary-default" />)}</div>
        <div className="grid grid-cols-1 gap-4 xl:grid-cols-2"><div className="h-[344px] rounded-2xl bg-background-secondary-default" /><div className="h-[344px] rounded-2xl bg-background-secondary-default" /></div>
        <div className="h-72 rounded-2xl bg-background-secondary-default" />
      </div>
    )
  }

  return (
    <div className="flex w-full flex-col gap-4 animate-fade-in">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
        <div className="min-w-0">
          <p className="text-caption-1-semibold uppercase tracking-[0.18em] text-text-tertiary">Overview</p>
          <h1 className="mt-1 text-title-1-semibold text-text-primary">Dashboard</h1>
          <p className="mt-1 text-body-regular text-text-secondary">Monitor revenue, bookings, customers, and recent activity.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="secondary" size="small" leadingIcon={RiRefreshLine} onClick={() => fetchDashboardData(false, true)}>Refresh</Button>
          <Button variant="secondary" size="small" onClick={() => navigate('/reports')}>Reports</Button>
          <Button size="small" trailingIcon={RiArrowRightLine} onClick={() => navigate('/bookings')}>Manage bookings</Button>
        </div>
      </div>

      <BookingsWithoutWasher />

      <StatCards variant="footer" stats={statItems} columns={4} />

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        <RevenueChartCard data={revenueData} title="Revenue" currency="₹" />
        <OrdersChartCard data={ordersData} title="Orders" />
      </div>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
        <section className="rounded-2xl border border-border-button-default bg-background-secondary-default p-4 xl:col-span-2">
          <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <p className="text-body-medium text-text-secondary">Recent activity</p>
              <h3 className="text-title-3-semibold text-text-primary">Latest bookings</h3>
              <p className="text-body-2-regular text-text-tertiary">Real bookings from your RWash database.</p>
            </div>
            <div className="flex items-center gap-2">
              <InputBase
                aria-label="Search bookings"
                placeholder="Search"
                leadingIcon={RiSearchLine}
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                fieldClassName="min-w-[180px] rounded-full bg-background-primary-default sm:w-[220px]"
                className="text-body-medium"
              />
              <Button variant="ghost" size="small" trailingIcon={RiArrowRightLine} onClick={() => navigate('/bookings')}>View all</Button>
            </div>
          </div>

          <Table aria-label="Recent bookings" size="sm" selectionMode="none" className="min-w-[760px]">
            <TableHeader>
              <TableColumn id="customer" isRowHeader>Customer</TableColumn>
              <TableColumn id="service">Service</TableColumn>
              <TableColumn id="price">Price</TableColumn>
              <TableColumn id="date">Scheduled</TableColumn>
              <TableColumn id="status">Status</TableColumn>
              <TableColumn id="actions" className="text-end">Actions</TableColumn>
            </TableHeader>
            <TableBody renderEmptyState={() => <div className="py-12 text-center text-body-2-medium text-text-secondary">No bookings found.</div>}>
              {filteredBookings.map((b) => (
                <TableRow key={b.id} id={b.id} className="hover:bg-background-primary-hover">
                  <TableCell className="text-body-medium text-text-primary">{b.customers?.name || 'Walk-in'}</TableCell>
                  <TableCell className="text-body-2-medium text-text-secondary">{b.services?.name || 'Custom Service'}</TableCell>
                  <TableCell className="text-body-medium tabular-nums text-text-primary">{b.services?.price ? `₹${parseFloat(String(b.services.price)).toFixed(2)}` : '-'}</TableCell>
                  <TableCell className="text-body-2-medium text-text-secondary">{b.booking_date} · {b.booking_time}</TableCell>
                  <TableCell><Chip variant="caption" color={STATUS_CHIP_COLORS[b.status] || 'gray'}>{b.status}</Chip></TableCell>
                  <TableCell>
                    <div className={cx('flex items-center justify-end gap-1.5')}>
                      {b.status === 'Pending' && <IconButton icon={RiCheckboxCircleFill} size="small" aria-label="Confirm appointment" disabled={updatingId === b.id} onClick={() => handleUpdateStatus(b.id, 'Confirmed')} />}
                      {b.status === 'Confirmed' && <IconButton icon={RiUserLine} size="small" aria-label="Select washer" disabled={updatingId === b.id} onClick={() => navigate(`/bookings?highlightId=${b.id}`)} />}
                      {b.status === 'Assigned' && <IconButton icon={RiCheckboxCircleFill} size="small" aria-label="Complete wash" disabled={updatingId === b.id} onClick={() => handleUpdateStatus(b.id, 'Completed')} />}
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </section>

        <section className="rounded-2xl border border-border-button-default bg-background-secondary-default p-4">
          <div className="mb-4 flex items-start justify-between gap-3">
            <div>
              <p className="text-body-medium text-text-secondary">Performance</p>
              <h3 className="text-title-3-semibold text-text-primary">Sources & services</h3>
            </div>
            <Button variant="ghost" size="small" onClick={() => navigate('/services')}>Services</Button>
          </div>
          <div className="space-y-4">
            <div>
              <p className="text-caption-1-semibold uppercase tracking-wider text-text-tertiary">Booking sources</p>
              <div className="mt-2 flex flex-wrap gap-2">
                {sourceSplit.length ? sourceSplit.map((s) => <Chip key={s.name} variant="caption" color="soft">{s.name}: {s.value}</Chip>) : <span className="text-body-2-medium text-text-secondary">No bookings yet</span>}
              </div>
            </div>
            <div>
              <p className="text-caption-1-semibold uppercase tracking-wider text-text-tertiary">Top services</p>
              <div className="mt-2 space-y-2">
                {topServices.length ? topServices.map((s) => (
                  <div key={s.name} className="flex items-center justify-between gap-3 rounded-xl bg-background-primary-default px-3 py-2">
                    <span className="truncate text-body-2-medium text-text-primary">{s.name}</span>
                    <span className="text-caption-1-semibold tabular-nums text-text-secondary">{s.Washes}</span>
                  </div>
                )) : <span className="text-body-2-medium text-text-secondary">No service bookings recorded yet.</span>}
              </div>
            </div>
            <div className="rounded-xl bg-background-primary-default px-3 py-3">
              <p className="text-caption-1-semibold uppercase tracking-wider text-text-tertiary">Payment summary</p>
              <div className="mt-2 flex items-center justify-between text-body-2-medium text-text-secondary"><span>Paid bookings</span><span className="text-text-primary tabular-nums">{paymentSummary.paid}</span></div>
              <div className="mt-1 flex items-center justify-between text-body-2-medium text-text-secondary"><span>Pending</span><span className="text-text-primary tabular-nums">{paymentSummary.pending}</span></div>
            </div>
          </div>
        </section>
      </div>
    </div>
  )
}
