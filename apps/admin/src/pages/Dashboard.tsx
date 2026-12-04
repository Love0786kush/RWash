import React, { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  RiArrowRightLine,
  RiCalendarCheckLine,
  RiCheckboxCircleFill,
  RiGroupLine,
  RiMoneyRupeeCircleLine,
  RiRefreshLine,
  RiShoppingBag3Line,
  RiUserLine,
} from '@remixicon/react'
import {
  BarChart,
  Bar,
  LineChart,
  Line,
  PieChart,
  Pie,
  Cell,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
} from 'recharts'
import { supabase } from '../supabaseClient'
import { useToast } from '../context/ToastContext'
import { Button } from '@/components/base/buttons/button'
import { IconButton } from '@/components/base/buttons/icon-button'
import { Chip, type ChipColor } from '@/components/base/badges/chip'
import { Skeleton } from '@/components/base/skeleton/skeleton'
import { StatCards, type Stat } from '@/components/application/dashboard/stat-cards'
import { Table, TableBody, TableCell, TableColumn, TableHeader, TableRow } from '@/components/base/table/table'
import { cx } from '@/utils/cx'
import { requestNotificationPermission } from '../utils/audioAlert'

const DASHBOARD_CACHE_TTL = 15_000

interface Stats { totalBookings: number; totalCustomers: number; totalServices: number; todaysBookings: number }
interface RecentBooking {
  id: string; status: string; booking_date: string; booking_time: string
  customers: { name: string } | null
  services: { name: string; price: number } | null
}
interface MonthlyBookingData { month: string; Bookings: number }
interface MonthlyRevenueData { month: string; Revenue: number }
interface StatusData { name: string; value: number }
interface TopServiceData { name: string; Washes: number }
interface SourceData { name: string; value: number }
interface PaymentSummary { paid: number; pending: number; collected: number }
interface DashboardSnapshot {
  stats: Stats; recentBookings: RecentBooking[]; monthlyBookings: MonthlyBookingData[]
  monthlyRevenue: MonthlyRevenueData[]; statusChart: StatusData[]; topServices: TopServiceData[]
  sourceSplit: SourceData[]; paymentSummary: PaymentSummary; fetchedAt: number
}

const STATUS_CHIP_COLORS: Record<string, ChipColor> = {
  Pending: 'yellow', Confirmed: 'purple', Assigned: 'blue', Completed: 'lime', Cancelled: 'rose',
}
const STATUS_COLORS: Record<string, string> = {
  Pending: '#f59e0b', Confirmed: '#8b5cf6', Assigned: '#3b82f6', Completed: '#10b981', Cancelled: '#94a3b8',
}

export const Dashboard: React.FC = () => {
  const [loading, setLoading] = useState(true)
  const [updatingId, setUpdatingId] = useState<string | null>(null)
  const [stats, setStats] = useState<Stats>({ totalBookings: 0, totalCustomers: 0, totalServices: 0, todaysBookings: 0 })
  const [recentBookings, setRecentBookings] = useState<RecentBooking[]>([])
  const [monthlyBookings, setMonthlyBookings] = useState<MonthlyBookingData[]>([])
  const [monthlyRevenue, setMonthlyRevenue] = useState<MonthlyRevenueData[]>([])
  const [statusChart, setStatusChart] = useState<StatusData[]>([])
  const [topServices, setTopServices] = useState<TopServiceData[]>([])
  const [sourceSplit, setSourceSplit] = useState<SourceData[]>([])
  const [paymentSummary, setPaymentSummary] = useState<PaymentSummary>({ paid: 0, pending: 0, collected: 0 })

  const cacheRef = useRef<DashboardSnapshot | null>(null)
  const inflightRef = useRef<Promise<void> | null>(null)
  const refreshTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const { showToast } = useToast()
  const navigate = useNavigate()

  const applySnapshot = (snapshot: DashboardSnapshot) => {
    setStats(snapshot.stats); setRecentBookings(snapshot.recentBookings)
    setMonthlyBookings(snapshot.monthlyBookings); setMonthlyRevenue(snapshot.monthlyRevenue)
    setStatusChart(snapshot.statusChart); setTopServices(snapshot.topServices)
    setSourceSplit(snapshot.sourceSplit); setPaymentSummary(snapshot.paymentSummary)
  }

  const noBookingData = monthlyBookings.every((d) => d.Bookings === 0)
  const noRevenueData = monthlyRevenue.every((d) => d.Revenue === 0)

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
            id, status, booking_date, booking_time,
            customers!bookings_customer_id_fk (name),
            services!bookings_service_id_fk (name, price)
          `).order('created_at', { ascending: false }).limit(5),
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
        const statusCounts: Record<string, number> = { Pending: 0, Confirmed: 0, Assigned: 0, Completed: 0, Cancelled: 0 }
        rawBookings.forEach((b: any) => { const s = b.status || 'Pending'; statusCounts[s] = (statusCounts[s] || 0) + 1 })
        const serviceCounts: Record<string, number> = {}
        rawBookings.forEach((b: any) => { const sName = b.services?.name || 'Custom Wash'; serviceCounts[sName] = (serviceCounts[sName] || 0) + 1 })
        const sortedServices = Object.keys(serviceCounts).map((k) => ({ name: k, Washes: serviceCounts[k] })).sort((a, b) => b.Washes - a.Washes).slice(0, 4)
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
          monthlyBookings: last6Months.map((m) => ({ month: m, Bookings: monthlyCounts[m] })),
          monthlyRevenue: last6Months.map((m) => ({ month: m, Revenue: parseFloat(monthlyRev[m].toFixed(2)) })),
          statusChart: Object.keys(statusCounts).map((k) => ({ name: k, value: statusCounts[k] })),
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
      const { error } = await supabase.from('bookings').update({ status: newStatus }).eq('id', id)
      if (error) throw error
      showToast(`Booking marked as ${newStatus}`, 'success')
      fetchDashboardData(false, true)
    } catch (err: any) {
      showToast('Failed to update status: ' + err.message, 'error')
    } finally { setUpdatingId(null) }
  }

  const statItems: Stat[] = [
    { icon: RiCalendarCheckLine, label: 'Total bookings', value: String(stats.totalBookings), delta: `${stats.todaysBookings} today`, deltaColor: 'lime', tone: 'blue', caption: 'All-time bookings', hint: 'Total bookings across app and website. The delta shows bookings scheduled for today.' },
    { icon: RiGroupLine, label: 'Customers', value: String(stats.totalCustomers), delta: 'Live', deltaColor: 'lime', tone: 'purple', caption: 'Registered customers', hint: 'Total registered customers in the shared database.' },
    { icon: RiMoneyRupeeCircleLine, label: 'Amount collected', value: `₹${paymentSummary.collected.toLocaleString('en-IN')}`, delta: `${paymentSummary.paid} paid`, deltaColor: paymentSummary.pending > 0 ? 'neutral' : 'lime', tone: 'emerald', caption: `${paymentSummary.pending} pending payments`, hint: 'Collected amount from bookings marked as paid/success/completed.' },
    { icon: RiShoppingBag3Line, label: 'Services offered', value: String(stats.totalServices), delta: `${sourceSplit.length} sources`, deltaColor: 'neutral', tone: 'orange', caption: 'Active wash services', hint: 'Services available in the catalog. Source split includes app and website bookings.' },
  ]

  if (loading) {
    return (
      <div className="flex w-full flex-col gap-5" aria-busy="true">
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

  const chartTooltip = { backgroundColor: 'var(--theme-card, #FFFFFF)', color: 'var(--theme-text, #0D47A1)', borderRadius: '12px', border: '1px solid var(--theme-border, #E5E7EB)' }

  return (
    <div className="flex w-full flex-col gap-5 animate-fade-in">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div className="min-w-0">
          <p className="text-caption-1-semibold uppercase tracking-[0.18em] text-text-tertiary">Overview</p>
          <h1 className="mt-1 text-title-1-semibold text-text-primary">Dashboard</h1>
          <p className="mt-1 text-body-regular text-text-secondary">Realtime business metrics, bookings, and revenue from your shared RWash database.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="secondary" size="small" leadingIcon={RiRefreshLine} onClick={() => fetchDashboardData(false, true)}>Refresh</Button>
          <Button variant="secondary" size="small" onClick={() => navigate('/reports')}>Reports</Button>
          <Button size="small" trailingIcon={RiArrowRightLine} onClick={() => navigate('/bookings')}>Manage bookings</Button>
        </div>
      </div>

      <StatCards variant="footer" stats={statItems} columns={4} />

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
        <section className="rounded-2xl border border-border-button-default bg-background-secondary-default p-4 xl:col-span-2">
          <div className="mb-4 flex items-start justify-between gap-3">
            <div>
              <p className="text-body-medium text-text-secondary">Revenue trend</p>
              <p className="text-title-2-semibold text-text-primary">₹{paymentSummary.collected.toLocaleString('en-IN')}</p>
              <p className="text-body-2-regular text-text-tertiary">Completed booking revenue over the last 6 months.</p>
            </div>
            <Chip variant="caption" color="lime">Live</Chip>
          </div>
          <div className="h-[260px] w-full">
            {noRevenueData ? <div className="chart-empty">No completed revenue in the last 6 months yet.</div> : (
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={monthlyRevenue} margin={{ top: 8, right: 8, left: -8, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--theme-border, #E5E7EB)" opacity={0.35} vertical={false} />
                  <XAxis dataKey="month" tick={{ fontSize: 11, fill: 'var(--theme-text2, #4B5563)' }} tickLine={false} axisLine={false} />
                  <YAxis tick={{ fontSize: 11, fill: 'var(--theme-text2, #4B5563)' }} tickLine={false} axisLine={false} tickFormatter={(v) => `₹${v}`} />
                  <Tooltip formatter={(v: any) => [`₹${Number(v).toLocaleString('en-IN')}`, 'Revenue']} contentStyle={chartTooltip} />
                  <Line type="monotone" dataKey="Revenue" stroke="var(--theme-btn, #2196F3)" strokeWidth={3} dot={{ r: 3, fill: 'var(--theme-btn, #2196F3)' }} activeDot={{ r: 5 }} />
                </LineChart>
              </ResponsiveContainer>
            )}
          </div>
        </section>

        <section className="rounded-2xl border border-border-button-default bg-background-secondary-default p-4">
          <div className="mb-4">
            <p className="text-body-medium text-text-secondary">Booking status</p>
            <p className="text-title-3-semibold text-text-primary">Current mix</p>
          </div>
          <div className="relative h-[220px] w-full">
            {statusChart.every((s) => s.value === 0) ? <div className="chart-empty">No appointment statuses recorded yet.</div> : (
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie data={statusChart} cx="50%" cy="50%" innerRadius={58} outerRadius={78} paddingAngle={3} dataKey="value" stroke="var(--theme-card, #FFFFFF)" strokeWidth={2}>
                    {statusChart.map((entry) => <Cell key={entry.name} fill={STATUS_COLORS[entry.name] || '#94a3b8'} />)}
                  </Pie>
                  <Tooltip contentStyle={chartTooltip} />
                </PieChart>
              </ResponsiveContainer>
            )}
            {!statusChart.every((s) => s.value === 0) && (
              <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
                <span className="text-title-2-semibold tabular-nums text-text-primary">{statusChart.reduce((a, c) => a + c.value, 0)}</span>
                <span className="text-caption-1-semibold uppercase text-text-tertiary">Total</span>
              </div>
            )}
          </div>
          <div className="mt-3 flex flex-wrap gap-x-3 gap-y-2 text-body-2-medium text-text-secondary">
            {statusChart.map((entry) => (
              <span key={entry.name} className="flex items-center gap-1.5"><span className="size-2 rounded-full" style={{ backgroundColor: STATUS_COLORS[entry.name] || '#94a3b8' }} />{entry.name} ({entry.value})</span>
            ))}
          </div>
        </section>
      </div>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
        <section className="rounded-2xl border border-border-button-default bg-background-secondary-default p-4 xl:col-span-2">
          <div className="mb-4 flex items-start justify-between gap-3">
            <div>
              <p className="text-body-medium text-text-secondary">Wash volume</p>
              <p className="text-title-3-semibold text-text-primary">Monthly bookings</p>
              <p className="text-body-2-regular text-text-tertiary">Orders requested/completed in the last 6 months.</p>
            </div>
          </div>
          <div className="h-[260px] w-full">
            {noBookingData ? <div className="chart-empty">No wash bookings in the last 6 months yet.</div> : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={monthlyBookings} margin={{ top: 8, right: 8, left: -12, bottom: 0 }} barCategoryGap="28%">
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--theme-border, #E5E7EB)" opacity={0.35} vertical={false} />
                  <XAxis dataKey="month" tick={{ fontSize: 11, fill: 'var(--theme-text2, #4B5563)' }} tickLine={false} axisLine={false} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: 'var(--theme-text2, #4B5563)' }} tickLine={false} axisLine={false} />
                  <Tooltip cursor={{ fill: 'var(--theme-btn, #2196F3)', fillOpacity: 0.06 }} contentStyle={chartTooltip} />
                  <Bar dataKey="Bookings" fill="var(--theme-btn, #2196F3)" radius={[6, 6, 0, 0]} maxBarSize={42} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </section>

        <section className="rounded-2xl border border-border-button-default bg-background-secondary-default p-4">
          <div className="mb-4">
            <p className="text-body-medium text-text-secondary">Sources & services</p>
            <p className="text-title-3-semibold text-text-primary">Performance</p>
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
          </div>
        </section>
      </div>

      <section className="rounded-2xl border border-border-button-default bg-background-secondary-default p-4 sm:p-5">
        <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="text-body-medium text-text-secondary">Recent activity</p>
            <h3 className="text-title-3-semibold text-text-primary">Latest appointments</h3>
            <p className="text-body-2-regular text-text-tertiary">Quick actions for the newest 5 bookings.</p>
          </div>
          <Button variant="ghost" size="small" trailingIcon={RiArrowRightLine} onClick={() => navigate('/bookings')}>View all</Button>
        </div>

        <Table aria-label="Recent appointments" size="sm" selectionMode="none" className="min-w-[700px]">
          <TableHeader>
            <TableColumn id="customer" isRowHeader>Customer</TableColumn>
            <TableColumn id="service">Service</TableColumn>
            <TableColumn id="price">Price</TableColumn>
            <TableColumn id="date">Scheduled</TableColumn>
            <TableColumn id="status">Status</TableColumn>
            <TableColumn id="actions" className="text-end">Actions</TableColumn>
          </TableHeader>
          <TableBody renderEmptyState={() => <div className="py-12 text-center text-body-2-medium text-text-secondary">No bookings found.</div>}>
            {recentBookings.map((b) => (
              <TableRow key={b.id} id={b.id} className="hover:bg-background-primary-hover">
                <TableCell className="text-body-medium text-text-primary">{b.customers?.name || 'Walk-in'}</TableCell>
                <TableCell className="text-body-2-medium text-text-secondary">{b.services?.name || 'Custom Service'}</TableCell>
                <TableCell className="text-body-medium tabular-nums text-text-primary">{b.services?.price ? `₹${parseFloat(String(b.services.price)).toFixed(2)}` : '-'}</TableCell>
                <TableCell className="text-body-2-medium text-text-secondary">{b.booking_date} · {b.booking_time}</TableCell>
                <TableCell><Chip variant="caption" color={STATUS_CHIP_COLORS[b.status] || 'gray'}>{b.status}</Chip></TableCell>
                <TableCell>
                  <div className={cx('flex items-center justify-end gap-1.5')}>
                    {b.status === 'Pending' && <IconButton icon={RiCheckboxCircleFill} size="small" aria-label="Confirm appointment" disabled={updatingId === b.id} onClick={() => handleUpdateStatus(b.id, 'Confirmed')} />}
                    {b.status === 'Confirmed' && <IconButton icon={RiUserLine} size="small" aria-label="Assign detailer" disabled={updatingId === b.id} onClick={() => handleUpdateStatus(b.id, 'Assigned')} />}
                    {b.status === 'Assigned' && <IconButton icon={RiCheckboxCircleFill} size="small" aria-label="Complete wash" disabled={updatingId === b.id} onClick={() => handleUpdateStatus(b.id, 'Completed')} />}
                  </div>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </section>
    </div>
  )
}

