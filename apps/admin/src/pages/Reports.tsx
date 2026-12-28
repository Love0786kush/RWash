import React, { useState, useEffect } from 'react'
import {
  RiDownload2Line,
  RiFileTextLine,
  RiCalendarLine,
  RiCheckboxCircleFill,
  RiErrorWarningLine,
  RiGroupLine,
  RiArrowUpCircleFill,
  RiSettingsLine,
} from '@remixicon/react'
import { supabase } from '../lib/supabase'
import { useToast } from '../context/ToastContext'
import { Button } from '@/components/base/buttons/button'
import {
  SegmentedControl,
  SegmentedControlItem,
} from '@/components/base/segmented-control/segmented-control'
import { Skeleton } from '@/components/base/skeleton/skeleton'
import {
  Table,
  TableBody,
  TableCell,
  TableColumn,
  TableHeader,
  TableRow,
} from '@/components/base/table/table'
import { cx } from '@/utils/cx'
import { downloadCSV } from '../utils/csvExport'
import { downloadPDF } from '../utils/pdfExport'

interface PopularService {
  name: string;
  count: number;
  price: number;
}

interface ReportData {
  timeframe: string;
  totalBookings: number;
  completedBookings: number;
  pendingBookings: number;
  cancelledBookings: number;
  revenue: number;
  customers: number;
  popularServices: PopularService[];
  statusBreakdown: { label: string; count: number; barClass: string }[];
  trend: { label: string; count: number; revenue: number }[];
}

type Timeframe = 'Daily' | 'Weekly' | 'Monthly' | 'Yearly'

const TIMEFRAMES: Timeframe[] = ['Daily', 'Weekly', 'Monthly', 'Yearly']

export const Reports: React.FC = () => {
  const [timeframe, setTimeframe] = useState<Timeframe>('Monthly')
  const [loading, setLoading] = useState(true)
  const [reportData, setReportData] = useState<ReportData | null>(null)
  
  const { showToast } = useToast()

  const fetchReportData = async () => {
    setLoading(true)
    try {
      const now = new Date()
      let startDate = new Date()

      // Calculate date boundary based on selected timeframe
      if (timeframe === 'Daily') {
        startDate.setHours(0, 0, 0, 0)
      } else if (timeframe === 'Weekly') {
        startDate.setDate(now.getDate() - 7)
      } else if (timeframe === 'Monthly') {
        startDate.setMonth(now.getMonth() - 1)
      } else if (timeframe === 'Yearly') {
        startDate.setFullYear(now.getFullYear() - 1)
      }

      const startDateStr = startDate.toISOString().split('T')[0]

      // Fetch bookings within range
      const { data: bookingsRaw, error: bookingsErr } = await supabase
        .from('bookings')
        .select(`
          id,
          status,
          customer_id,
          booking_date,
          services!bookings_service_id_fk (
            name,
            price
          )
        `)
        .gte('booking_date', startDateStr)

      if (bookingsErr) throw bookingsErr

      const bookings = bookingsRaw || []

      // Calculate Statistics
      const totalBookings = bookings.length
      const completedBookings = bookings.filter((b: any) => b.status === 'Completed').length
      const pendingBookings = bookings.filter((b: any) => b.status === 'Pending').length
      const cancelledBookings = bookings.filter((b: any) => b.status === 'Cancelled').length

      let revenue = 0
      const customerIds = new Set<string>()
      const serviceSummary: { [key: string]: { count: number; price: number } } = {}

      bookings.forEach((b: any) => {
        if (b.customer_id) {
          customerIds.add(b.customer_id)
        }
        
        if (b.status === 'Completed' && b.services?.price) {
          revenue += parseFloat(b.services.price)
        }

        const servName = b.services?.name || 'Custom Wash'
        const servPrice = b.services?.price ? parseFloat(b.services.price) : 0
        
        if (!serviceSummary[servName]) {
          serviceSummary[servName] = { count: 0, price: servPrice }
        }
        serviceSummary[servName].count += 1
      })

      const popularServices: PopularService[] = Object.keys(serviceSummary)
        .map((k) => ({
          name: k,
          count: serviceSummary[k].count,
          price: serviceSummary[k].price,
        }))
        .sort((a, b) => b.count - a.count)

      // Chart data — isi report ke bookings se hi counts (koi alag query nahi).
      let otherCount = 0
      const byDay = new Map<string, { count: number; revenue: number }>()
      bookings.forEach((b: any) => {
        if (!['Completed', 'Pending', 'Cancelled'].includes(b.status)) otherCount += 1
        const d = typeof b.booking_date === 'string' ? b.booking_date : null
        if (d) {
          const e = byDay.get(d) ?? { count: 0, revenue: 0 }
          e.count += 1
          if (b.status === 'Completed' && b.services?.price) e.revenue += parseFloat(b.services.price)
          byDay.set(d, e)
        }
      })
      const daily = [...byDay.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([date, v]) => ({ date, ...v }))
      const trend = timeframe === 'Yearly'
        ? Object.values(daily.reduce((acc, d) => {
            const k = d.date.slice(0, 7)
            const cur = acc[k] ?? { label: k, count: 0, revenue: 0 }
            cur.count += d.count; cur.revenue += d.revenue; acc[k] = cur
            return acc
          }, {} as Record<string, { label: string; count: number; revenue: number }>)).sort((a, b) => a.label.localeCompare(b.label))
        : daily.map((d) => ({ label: d.date.slice(5), count: d.count, revenue: d.revenue }))
      const statusBreakdown = [
        { label: 'Completed', count: completedBookings, barClass: 'bg-chart-2' },
        { label: 'Pending', count: pendingBookings, barClass: 'bg-chart-1' },
        { label: 'Other active', count: otherCount, barClass: 'bg-chart-4' },
        { label: 'Cancelled', count: cancelledBookings, barClass: 'bg-chart-3' },
      ]

      setReportData({
        timeframe: `${timeframe} Report`,
        totalBookings,
        completedBookings,
        pendingBookings,
        cancelledBookings,
        revenue,
        customers: customerIds.size,
        popularServices,
        statusBreakdown,
        trend,
      })

    } catch (err: any) {
      showToast('Error compiling report details: ' + err.message, 'error')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    fetchReportData()
  }, [timeframe])

  const handleDownloadCSV = () => {
    if (!reportData) return
    const headers = ['Metric', 'Value']
    const rows = [
      ['Report Timeframe', reportData.timeframe],
      ['Total Appointments Booked', reportData.totalBookings.toString()],
      ['Washes Completed', reportData.completedBookings.toString()],
      ['Pending Appts', reportData.pendingBookings.toString()],
      ['Cancelled Appts', reportData.cancelledBookings.toString()],
      ['Gross Sales Revenue (₹)', `₹${reportData.revenue.toFixed(2)}`],
      ['Unique Customers Served', reportData.customers.toString()],
    ]

    // Append popular services headers and rows
    rows.push(['', ''])
    rows.push(['Service Breakdown', 'Wash Bookings Count'])
    reportData.popularServices.forEach((s) => {
      rows.push([s.name, `${s.count} orders (₹${(s.count * s.price).toFixed(2)})`])
    })

    downloadCSV(headers, rows, `RWash_${timeframe}_Report.csv`)
    showToast('CSV spreadsheet downloaded successfully', 'success')
  }

  const handleDownloadPDF = () => {
    if (!reportData) return
    downloadPDF(reportData, 'RWash')
    showToast('Print window launched for PDF download', 'success')
  }

  const trendMax = reportData ? Math.max(...reportData.trend.map((t) => t.count), 1) : 1
  const trendBusiest = reportData && reportData.trend.length > 0
    ? reportData.trend.reduce((a, b) => (b.count > a.count ? b : a))
    : null

  return (
    <div className="flex w-full flex-col gap-6">
      {/* Page Header */}
      <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
        <div className="flex flex-col gap-0.5">
          <h1 className="text-title-1-semibold text-text-primary">Business Reports</h1>
          <p className="text-body-regular text-text-secondary">Analyze sales performance and customer appointments metrics.</p>
        </div>
        
        {reportData && (
          <div className="flex gap-2.5">
            <Button
              variant="secondary"
              size="small"
              leadingIcon={RiDownload2Line}
              onClick={handleDownloadCSV}
            >
              Export CSV (Excel)
            </Button>
            <Button
              variant="primary"
              size="small"
              leadingIcon={RiFileTextLine}
              onClick={handleDownloadPDF}
            >
              Download PDF
            </Button>
          </div>
        )}
      </div>

      {/* Selector Filters */}
      <div className="flex flex-col gap-3 rounded-3xl border border-border-button-default bg-background-primary-default p-4 shadow-xs sm:flex-row sm:items-center sm:justify-between">
        <span className="text-caption-1-semibold uppercase tracking-wider text-text-tertiary">Select Report Range:</span>
        <SegmentedControl
          aria-label="Select report range"
          selectedKeys={[timeframe]}
          onSelectionChange={(keys) => {
            const next = [...(keys as Set<string>)][0] as Timeframe | undefined
            if (next) setTimeframe(next)
          }}
        >
          {TIMEFRAMES.map((t) => (
            <SegmentedControlItem key={t} id={t}>
              {t}
            </SegmentedControlItem>
          ))}
        </SegmentedControl>
      </div>

      {/* Statistics Content */}
      {loading ? (
        <div className="rounded-3xl border border-border-button-default bg-background-primary-default p-6 shadow-xs">
          <div className="flex flex-col gap-3">
            {Array.from({ length: 6 }).map((_, idx) => (
              <div key={idx} className="flex items-center justify-between gap-4 border-b border-separator-border py-3">
                <Skeleton shape="text" className="h-4 w-1/4" />
                <Skeleton shape="text" className="h-4 w-1/6" />
              </div>
            ))}
          </div>
        </div>
      ) : !reportData ? (
        <div className="py-20 text-center text-body-medium text-text-tertiary">Failed to generate report summaries.</div>
      ) : (
        <div className="flex w-full flex-col gap-6">
          {/* KPI Grid */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {[
              { title: 'Total Bookings', value: reportData.totalBookings, icon: RiCalendarLine, tone: 'text-status-orange-text' },
              { title: 'Completed Appts', value: reportData.completedBookings, icon: RiCheckboxCircleFill, tone: 'text-status-lime-text' },
              { title: 'Cancelled Appts', value: reportData.cancelledBookings, icon: RiErrorWarningLine, tone: 'text-status-rose-text' },
              { title: 'Gross Revenue', value: `₹${reportData.revenue.toFixed(2)}`, icon: RiArrowUpCircleFill, tone: 'text-status-blue-text' },
            ].map((card) => (
              <section key={card.title} className="flex min-w-0 items-center justify-between gap-4 rounded-3xl border border-border-button-default bg-background-primary-default p-5 shadow-xs">
                <div className="flex min-w-0 flex-col gap-1.5">
                  <p className="text-caption-1-semibold uppercase tracking-wider text-text-secondary">{card.title}</p>
                  <p className="truncate text-title-1-semibold tabular-nums text-text-primary">{card.value}</p>
                </div>
                <div className={cx('flex size-10 shrink-0 items-center justify-center rounded-2xl border border-border-button-default bg-background-secondary-default', card.tone)}>
                  <card.icon className="size-5" aria-hidden />
                </div>
              </section>
            ))}
          </div>

          {/* Charts — counts isi report ke bookings data se */}
          <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
            <section className="flex flex-col gap-4 rounded-3xl border border-border-button-default bg-background-primary-default p-6 shadow-xs">
              <div>
                <h3 className="text-title-3-semibold text-text-primary">Bookings by status</h3>
                <p className="text-body-2-medium text-text-secondary">Share of this report range</p>
              </div>
              {reportData.totalBookings === 0 ? (
                <p className="text-body-2-medium text-text-secondary">No bookings in this range.</p>
              ) : (
                <div className="flex flex-col gap-3">
                  {reportData.statusBreakdown.map((s) => {
                    const pct = Math.round((s.count / reportData.totalBookings) * 100)
                    return (
                      <div key={s.label}>
                        <div className="flex items-center justify-between gap-3 text-body-2-medium">
                          <span className="text-text-secondary">{s.label}</span>
                          <span className="tabular-nums text-text-primary">{s.count} ({pct}%)</span>
                        </div>
                        <div className="mt-1 h-2.5 overflow-hidden rounded-full bg-background-secondary-default">
                          <div className={cx('h-full rounded-full', s.barClass)} style={{ width: `${pct}%` }} />
                        </div>
                      </div>
                    )
                  })}
                </div>
              )}
            </section>

            <section className="flex flex-col gap-4 rounded-3xl border border-border-button-default bg-background-primary-default p-6 shadow-xs">
              <div>
                <h3 className="text-title-3-semibold text-text-primary">{timeframe === 'Yearly' ? 'Bookings by month' : 'Bookings by day'}</h3>
                <p className="text-body-2-medium text-text-secondary">Bookings count per {timeframe === 'Yearly' ? 'month' : 'day'} in this report</p>
              </div>
              {reportData.trend.length === 0 ? (
                <p className="text-body-2-medium text-text-secondary">No bookings in this range.</p>
              ) : (
                <>
                  <div className="flex h-36 items-end gap-1" role="img" aria-label={`Bookings trend chart, ${reportData.trend.length} periods`}>
                    {reportData.trend.map((d, i) => (
                      <div key={i} className="flex h-full min-w-0 flex-1 flex-col justify-end" title={`${d.label}: ${d.count} bookings`}>
                        <div className="w-full rounded-t-md bg-chart-1" style={{ height: `${Math.max(4, (d.count / trendMax) * 100)}%` }} />
                      </div>
                    ))}
                  </div>
                  <div className="flex items-center justify-between text-body-2-medium text-text-secondary">
                    <span>{reportData.trend[0].label}</span>
                    <span>{reportData.trend[reportData.trend.length - 1].label}</span>
                  </div>
                  {trendBusiest && (
                    <p className="text-body-2-medium text-text-secondary">
                      Busiest: <span className="text-text-primary">{trendBusiest.label}</span> · {trendBusiest.count} bookings
                    </p>
                  )}
                </>
              )}
            </section>
          </div>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
            {/* Breakdown counts */}
            <div className="flex flex-col gap-4 rounded-3xl border border-border-button-default bg-background-primary-default p-6 shadow-xs">
              <h3 className="border-b border-separator-border pb-2 text-title-3-semibold text-text-primary">Report Summary</h3>
              <div className="flex flex-col gap-3.5 text-body-2-medium text-text-secondary">
                <div className="flex items-center justify-between gap-4">
                  <span className="flex items-center gap-1.5"><RiCalendarLine className="size-4 text-foreground-icon-tertiary" aria-hidden /> Pending Orders</span>
                  <span className="tabular-nums text-text-primary">{reportData.pendingBookings}</span>
                </div>
                <div className="flex items-center justify-between gap-4">
                  <span className="flex items-center gap-1.5"><RiGroupLine className="size-4 text-foreground-icon-tertiary" aria-hidden /> Unique Clients Served</span>
                  <span className="tabular-nums text-text-primary">{reportData.customers}</span>
                </div>
                <div className="flex items-center justify-between gap-4 border-t border-separator-border pt-3">
                  <span className="text-body-medium text-status-orange-text">Completed Gross Revenue</span>
                  <span className="text-body-medium tabular-nums text-status-orange-text">₹{reportData.revenue.toFixed(2)}</span>
                </div>
              </div>
            </div>

            {/* Popular Services Table */}
            <div className="flex flex-col gap-4 rounded-3xl border border-border-button-default bg-background-primary-default p-6 shadow-xs lg:col-span-2">
              <h3 className="flex items-center gap-2 border-b border-border-button-default pb-2 text-title-3-semibold text-text-primary">
                <RiSettingsLine className="size-4.5 text-foreground-icon-secondary" aria-hidden />
                <span>Services Performance Breakdown</span>
              </h3>

              {reportData.popularServices.length === 0 ? (
                <div className="py-10 text-center text-body-2-medium text-text-secondary">No services booked within range.</div>
              ) : (
                <Table aria-label="Services performance breakdown" size="sm" selectionMode="none">
                  <TableHeader>
                    <TableColumn id="service" isRowHeader>Service Name</TableColumn>
                    <TableColumn id="count" className="text-center">Bookings Count</TableColumn>
                    <TableColumn id="rate" className="text-end">Unit Rate</TableColumn>
                    <TableColumn id="gross" className="text-end">Gross Total</TableColumn>
                  </TableHeader>
                  <TableBody>
                    {reportData.popularServices.map((s) => (
                      <TableRow key={s.name} id={s.name} className="hover:bg-background-secondary-hover">
                        <TableCell className="text-body-medium text-text-primary">{s.name}</TableCell>
                        <TableCell className="text-center text-body-medium text-text-secondary">{s.count} washes</TableCell>
                        <TableCell className="text-end text-body-medium tabular-nums text-text-secondary">₹{s.price.toFixed(2)}</TableCell>
                        <TableCell className="text-end text-body-medium tabular-nums text-status-orange-text">₹{(s.count * s.price).toFixed(2)}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
