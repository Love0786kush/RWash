import React, { useState, useEffect, useRef } from 'react'
import {
  RiCalendarLine,
  RiMailLine,
  RiSearchLine,
  RiErrorWarningLine,
  RiUserLine,
} from '@remixicon/react'
import { supabase } from '../lib/supabase'
import { useToast } from '../context/ToastContext'
import { Modal } from '../components/Modal'
import { Avatar } from '@/components/base/avatar/avatar'
import { Chip, type ChipColor } from '@/components/base/badges/chip'
import { IconButton } from '@/components/base/buttons/icon-button'
import { SearchField } from '@/components/base/search-field/search-field'
import { Pagination } from '@/components/base/pagination/pagination'
import { Skeleton } from '@/components/base/skeleton/skeleton'
import { Spinner } from '@/components/base/spinner/spinner'
import {
  Table,
  TableBody,
  TableCell,
  TableColumn,
  TableHeader,
  TableRow,
} from '@/components/base/table/table'
import { cx } from '@/utils/cx'

interface Customer {
  id: string;
  name: string;
  email: string | null;
  phone: string | null;
  status?: 'Active' | 'Inactive' | 'Suspended';
  first_login_source?: 'app' | 'website';
  created_at: string;
}

interface BookingHistoryItem {
  id: string;
  vehicle_type: string;
  booking_date: string;
  booking_time: string;
  status: string;
  services: {
    name: string;
    price: number;
  } | null;
}

const HISTORY_CHIP_COLORS: Record<string, ChipColor> = {
  Pending: 'yellow',
  Confirmed: 'purple',
  Assigned: 'blue',
  Completed: 'lime',
  Cancelled: 'rose',
}

export const Customers: React.FC = () => {
  const [customers, setCustomers] = useState<Customer[]>([])
  const [loading, setLoading] = useState(true)
  const [searchTerm, setSearchTerm] = useState('')
  
  // Pagination
  const [currentPage, setCurrentPage] = useState(1)
  const [totalCount, setTotalCount] = useState(0)
  const ITEMS_PER_PAGE = 8

  // Inspection states
  const [selectedCustomer, setSelectedCustomer] = useState<Customer | null>(null)
  const [customerHistory, setCustomerHistory] = useState<BookingHistoryItem[]>([])
  const [historyLoading, setHistoryLoading] = useState(false)

  const [suspendingId, setSuspendingId] = useState<string | null>(null)
  const { showToast } = useToast()

  const toggleCustomerSuspension = async (c: Customer) => {
    setSuspendingId(c.id)
    const newStatus = c.status === 'Suspended' ? 'Active' : 'Suspended'
    try {
      const { error } = await supabase
        .from('customers')
        .update({ status: newStatus })
        .eq('id', c.id)

      if (error) throw error
      showToast(`Customer account ${newStatus === 'Suspended' ? 'suspended' : 'activated'} successfully!`, 'success')
      fetchCustomers()
    } catch (err: any) {
      showToast('Action failed: ' + err.message, 'error')
    } finally {
      setSuspendingId(null)
    }
  }

  const fetchCustomers = async (silent = false) => {
    if (!silent) setLoading(true)
    try {
      const from = (currentPage - 1) * ITEMS_PER_PAGE
      const to = from + ITEMS_PER_PAGE - 1

      const ordered = supabase
        .from('customers')
        .select('*', { count: 'exact' })
        .order('name', { ascending: true })
      const term = searchTerm.trim().toLowerCase()

      if (term) {
        const { data, error } = await ordered
        if (error) throw error
        const matches = ((data as Customer[]) || []).filter((c) =>
          (c.name?.toLowerCase() || '').includes(term) ||
          (c.email?.toLowerCase() || '').includes(term) ||
          (c.phone || '').includes(term)
        )
        setCustomers(matches.slice(from, to + 1))
        setTotalCount(matches.length)
      } else {
        const { data, count, error } = await ordered.range(from, to)
        if (error) throw error
        setCustomers((data as Customer[]) || [])
        setTotalCount(count || 0)
      }
    } catch (err: any) {
      if (!silent) showToast('Failed to load customers: ' + err.message, 'error')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    fetchCustomers()

    const channel = supabase
      .channel('customers-realtime-admin')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'customers' }, () => {
        fetchCustomers(true)
      })
      .subscribe()

    return () => {
      supabase.removeChannel(channel)
    }
  }, [currentPage, searchTerm])

  useEffect(() => {
    setCurrentPage(1)
  }, [searchTerm])

  const handleInspectCustomer = async (customer: Customer) => {
    setSelectedCustomer(customer)
    setHistoryLoading(true)
    try {
      let query = supabase
        .from('bookings')
        .select(`
          id,
          vehicle_type,
          booking_date,
          booking_time,
          status,
          services!bookings_service_id_fk (
            name,
            price
          )
        `)

      if (customer.id) {
        query = query.eq('customer_id', customer.id)
      }

      const { data, error } = await query.order('created_at', { ascending: false })

      if (error) {
        // Legacy bookings may have been created before customer_id was linked,
        // so fall back to matching the (optional) email on the booking itself.
        if (customer.email) {
          const fallbackRes = await supabase
            .from('bookings')
            .select(`
              id,
              vehicle_type,
              booking_date,
              booking_time,
              status,
              services!bookings_service_id_fk (
                name,
                price
              )
            `)
            .eq('customer_email', customer.email)
            .order('created_at', { ascending: false })

          if (!fallbackRes.error) {
            setCustomerHistory((fallbackRes.data as unknown as BookingHistoryItem[]) || [])
            return
          }
        }
        throw error
      }

      setCustomerHistory((data as unknown as BookingHistoryItem[]) || [])
    } catch (err: any) {
      console.warn('Customer history fetch note:', err)
      setCustomerHistory([])
    } finally {
      setHistoryLoading(false)
    }
  }

  const filteredCustomers = customers.filter((c) => {
    const name = c.name?.toLowerCase() || ''
    const email = c.email?.toLowerCase() || ''
    const phone = c.phone || ''
    const query = searchTerm.toLowerCase()

    return name.includes(query) || email.includes(query) || phone.includes(query)
  })

  const totalPages = Math.ceil(totalCount / ITEMS_PER_PAGE)

  return (
    <div className="flex w-full flex-col gap-6">
      <div className="flex flex-col gap-0.5">
        <h1 className="text-title-1-semibold text-text-primary">Customer Database</h1>
        <p className="text-body-regular text-text-secondary">Manage customer records and inspect scheduling history.</p>
      </div>

      <div className="rounded-3xl border border-border-button-default bg-background-primary-default p-4 shadow-xs">
        <SearchField
          aria-label="Search customers"
          placeholder="Search by customer name, email, or telephone..."
          value={searchTerm}
          onChange={setSearchTerm}
          shape="rounded"
          className="w-full"
        />
      </div>

      {loading ? (
        <div className="rounded-3xl border border-border-button-default bg-background-primary-default p-6 shadow-xs">
          <div className="flex flex-col gap-3">
            {Array.from({ length: 5 }).map((_, idx) => (
              <div key={idx} className="flex items-center justify-between gap-4 border-b border-separator-border py-3">
                <Skeleton shape="text" className="h-4 w-1/4" />
                <Skeleton shape="text" className="h-4 w-1/5" />
                <Skeleton shape="text" className="h-4 w-1/6" />
                <Skeleton shape="text" className="h-4 w-1/6" />
                <Skeleton shape="text" className="h-4 w-1/12" />
              </div>
            ))}
          </div>
        </div>
      ) : filteredCustomers.length === 0 ? (
        <div className="rounded-3xl border border-border-button-default bg-background-primary-default py-16 text-center shadow-xs">
          <div className="mx-auto mb-4 flex size-16 items-center justify-center rounded-3xl border border-border-button-default bg-background-secondary-default text-foreground-icon-primary">
            <RiUserLine className="size-7" aria-hidden />
          </div>
          <h3 className="text-title-3-semibold text-text-primary">No Customers</h3>
          <p className="mx-auto mt-1 max-w-xs text-body-regular text-text-secondary">Customer list is currently empty.</p>
        </div>
      ) : (
        <div className="flex flex-col gap-4">
          <div className="overflow-hidden rounded-3xl border border-border-table bg-background-primary-default shadow-xs">
            <Table aria-label="Customers" size="sm" selectionMode="none" className="min-w-[720px]">
              <TableHeader>
                <TableColumn id="name" isRowHeader>Customer Name</TableColumn>
                <TableColumn id="email">Email</TableColumn>
                <TableColumn id="phone">Phone Number</TableColumn>
                <TableColumn id="source">First Login</TableColumn>
                <TableColumn id="joined">Joined Date</TableColumn>
                <TableColumn id="status">Status</TableColumn>
                <TableColumn id="actions" className="text-end">Actions</TableColumn>
              </TableHeader>
              <TableBody>
                {filteredCustomers.map((customer) => (
                  <TableRow key={customer.id} id={customer.id} className="hover:bg-background-secondary-hover">
                    <TableCell>
                      <div className="flex items-center gap-2.5">
                        <Avatar size="sm" color="neutral" initials={customer.name.substring(0, 2).toUpperCase()} />
                        <span className="text-body-medium text-text-primary">{customer.name}</span>
                      </div>
                    </TableCell>
                    <TableCell className="text-body-medium text-text-secondary">
                      {customer.email || 'No email'}
                    </TableCell>
                    <TableCell className="text-body-medium text-text-secondary">
                      {customer.phone || 'No phone'}
                    </TableCell>
                    <TableCell>
                      <Chip variant="caption" color={customer.first_login_source === 'app' ? 'lime' : 'neutral'}>
                        {customer.first_login_source === 'app' ? 'App' : 'Website'}
                      </Chip>
                    </TableCell>
                    <TableCell className="whitespace-nowrap text-body-medium text-text-tertiary">
                      {new Date(customer.created_at).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })}
                    </TableCell>
                    <TableCell>
                      <Chip variant="caption" color={customer.status === 'Suspended' ? 'rose' : 'lime'}>
                        {customer.status || 'Active'}
                      </Chip>
                    </TableCell>
                    <TableCell>
                      <div className="flex items-center justify-end gap-1.5">
                        <IconButton
                          icon={RiSearchLine}
                          size="small"
                          aria-label="View customer profile and history"
                          title="View Customer Profile & History"
                          onClick={() => handleInspectCustomer(customer)}
                        />
                        <IconButton
                          icon={RiErrorWarningLine}
                          size="small"
                          aria-label={customer.status === 'Suspended' ? 'Unsuspend customer account' : 'Suspend customer account'}
                          title={customer.status === 'Suspended' ? 'Unsuspend Customer Account' : 'Suspend Customer Account'}
                          disabled={suspendingId === customer.id}
                          onClick={() => toggleCustomerSuspension(customer)}
                        />
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>

          {/* Pagination Controls */}
          {totalPages > 1 && (
            <div className="flex flex-col items-center justify-between gap-4 px-2 pt-2 sm:flex-row">
              <span className="text-body-2-medium text-text-secondary">
                Showing {customers.length} of {totalCount} customers
              </span>
              <Pagination
                page={currentPage}
                totalPages={totalPages}
                onChange={setCurrentPage}
                aria-label="Customers pages"
              />
            </div>
          )}
        </div>
      )}

      {/* Customer Profile & History Modal */}
      <Modal
        isOpen={!!selectedCustomer}
        onClose={() => {
          setSelectedCustomer(null)
          setCustomerHistory([])
        }}
        title="Customer Profile & History"
        size="lg"
      >
        {selectedCustomer && (
          <div className="flex flex-col gap-5">
            <div className="rounded-3xl border border-border-button-default bg-background-secondary-default p-5">
              <div className="flex items-start gap-4">
                <Avatar size="lg" color="neutral" initials={selectedCustomer.name.substring(0, 2).toUpperCase()} />
                <div className="min-w-0 flex-1">
                  <h3 className="text-title-3-semibold leading-tight text-text-primary">{selectedCustomer.name}</h3>
                  <p className="mt-0.5 text-body-2-medium text-text-tertiary">
                    Registered {new Date(selectedCustomer.created_at).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })}
                  </p>
                  <div className="mt-3 grid grid-cols-1 gap-2 text-body-2-medium text-text-secondary sm:grid-cols-2">
                    <div className="flex min-w-0 items-center gap-2">
                      <RiMailLine className="size-3.5 shrink-0 text-foreground-icon-secondary" aria-hidden />
                      <span className="truncate">{selectedCustomer.email || 'No email registered'}</span>
                    </div>
                    <div className="flex min-w-0 items-center gap-2">
                      <span className="truncate" dir="auto">{selectedCustomer.phone || 'No phone registered'}</span>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            <div>
              <h4 className="mb-3 flex items-center gap-2 text-caption-1-semibold uppercase tracking-wider text-text-primary">
                <RiCalendarLine className="size-3.5 text-foreground-icon-secondary" aria-hidden />
                <span>Wash Appointment History</span>
              </h4>

              {historyLoading ? (
                <div className="flex justify-center py-10"><Spinner size="md" /></div>
              ) : customerHistory.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-border-button-default bg-background-secondary-default py-10 text-center">
                  <RiErrorWarningLine className="mx-auto mb-2 size-6 text-foreground-icon-secondary" aria-hidden />
                  <p className="text-body-2-medium text-text-secondary">No bookings registered for this customer.</p>
                </div>
              ) : (
                <div className="overflow-hidden rounded-2xl border border-border-table bg-background-primary-default">
                  <Table aria-label="Customer booking history" size="sm" selectionMode="none">
                    <TableHeader>
                      <TableColumn id="service" isRowHeader>Service Name</TableColumn>
                      <TableColumn id="vehicle">Vehicle</TableColumn>
                      <TableColumn id="date">Scheduled Date</TableColumn>
                      <TableColumn id="price" className="text-end">Price</TableColumn>
                      <TableColumn id="status">Status</TableColumn>
                    </TableHeader>
                    <TableBody>
                      {customerHistory.map((history) => {
                        const servName = history.services?.name || 'Custom Wash'
                        const price = history.services?.price ? `₹${parseFloat(history.services.price.toString()).toFixed(2)}` : '-'
                        return (
                          <TableRow key={history.id} id={history.id} className="hover:bg-background-secondary-hover">
                            <TableCell className="text-body-medium text-text-primary">{servName}</TableCell>
                            <TableCell className="text-body-medium text-text-secondary">{history.vehicle_type}</TableCell>
                            <TableCell className="whitespace-nowrap text-body-medium text-text-secondary">{history.booking_date} • {history.booking_time}</TableCell>
                            <TableCell className="text-end text-body-medium tabular-nums text-text-primary">{price}</TableCell>
                            <TableCell>
                              <Chip variant="caption" color={HISTORY_CHIP_COLORS[history.status] || 'gray'}>
                                {history.status}
                              </Chip>
                            </TableCell>
                          </TableRow>
                        )
                      })}
                    </TableBody>
                  </Table>
                </div>
              )}
            </div>
          </div>
        )}
      </Modal>
    </div>
  )
}
