import React, { useState, useEffect } from 'react'
import { supabase } from '../lib/supabase'
import { getSettings, setSettingsCache } from '../lib/settingsCache'
import { useToast } from '../context/ToastContext'
import {
  RiAddLine,
  RiCheckLine,
  RiCloseLine,
  RiDeleteBinLine,
  RiSparkling2Line,
  RiTicketLine,
} from '@remixicon/react'
import { Button } from '@/components/base/buttons/button'
import { IconButton } from '@/components/base/buttons/icon-button'
import { LinkButton } from '@/components/base/buttons/link-button'
import { Chip } from '@/components/base/badges/chip'
import { Input } from '@/components/base/input/input'
import { SearchField } from '@/components/base/search-field/search-field'
import { Select, SelectItem } from '@/components/base/select/select'
import { Spinner, SpinnerGlyph } from '@/components/base/spinner/spinner'
import { Switch } from '@/components/base/switch/switch'
import {
  Table,
  TableBody,
  TableCell,
  TableColumn,
  TableHeader,
  TableRow,
} from '@/components/base/table/table'
import { cx } from '@/utils/cx'

interface Coupon {
  id: string;
  code: string;
  discount_amount: number;
  customer_id: string | null;
  is_used: boolean;
  created_at: string;
  customers?: {
    name: string;
    email: string;
  } | null;
}

interface Customer {
  id: string;
  name: string;
  email?: string | null;
}

export const Offers: React.FC = () => {
  const { showToast } = useToast()
  const [loading, setLoading] = useState(true)
  const [savingSettings, setSavingSettings] = useState(false)
  const [creatingCoupon, setCreatingCoupon] = useState(false)
  const [coupons, setCoupons] = useState<Coupon[]>([])
  const [customers, setCustomers] = useState<Customer[]>([])
  const [searchQuery, setSearchQuery] = useState('')

  // Settings state
  const [autoDiscountEnabled, setAutoDiscountEnabled] = useState(true)
  const [autoDiscountAmount, setAutoDiscountAmount] = useState(99)

  // New Coupon Form state
  const [newCode, setNewCode] = useState('')
  const [newAmount, setNewAmount] = useState(99)
  const [selectedCustomerId, setSelectedCustomerId] = useState('')

  const fetchOffersData = async (silent = false) => {
    try {
      if (!silent) setLoading(true)

      // Settings come from the shared cache — no duplicate query on every refresh.
      const settingsData = await getSettings()

      if (settingsData) {
        setAutoDiscountEnabled(!!settingsData.auto_new_user_discount_enabled)
        setAutoDiscountAmount(settingsData.auto_new_user_discount_amount || 99)
      }

      // Fetch Customers
      const { data: customersData } = await supabase
        .from('customers')
        .select('id, name, email')
        .order('name', { ascending: true })

      setCustomers(customersData || [])

      // Fetch Coupons
      const { data: couponsData, error: couponsError } = await supabase
        .from('coupons')
        .select(`
          id, code, discount_amount, customer_id, is_used, created_at,
          customers ( name, email )
        `)
        .order('created_at', { ascending: false })

      if (couponsError && couponsError.message.includes('relation "public.coupons" does not exist')) {
        showToast('Coupons table does not exist. Please run migration SQL in your Supabase SQL Editor!', 'error')
      } else {
        // Supabase untyped client infers `customers` as an array; normalize to the
        // single-object shape declared on Coupon before storing in state.
        setCoupons((couponsData || []) as unknown as Coupon[])
      }

    } catch (err: any) {
      console.error('Offers fetch error:', err)
      if (!silent) showToast('Error loading offers: ' + err.message, 'error')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    fetchOffersData()

    const channel = supabase
      .channel('coupons-realtime-admin')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'coupons' }, () => {
        fetchOffersData(true)
      })
      .subscribe()

    return () => {
      supabase.removeChannel(channel)
    }
  }, [])

  const handleSaveSettings = async () => {
    try {
      setSavingSettings(true)
      const { error } = await supabase
        .from('settings')
        .update({
          auto_new_user_discount_enabled: autoDiscountEnabled,
          auto_new_user_discount_amount: autoDiscountAmount
        })
        .eq('id', 1)

      if (error) throw error
      const cached = await getSettings()
      if (cached) {
        setSettingsCache({
          ...cached,
          auto_new_user_discount_enabled: autoDiscountEnabled,
          auto_new_user_discount_amount: autoDiscountAmount,
        })
      }
      showToast('Offer settings saved successfully', 'success')
    } catch (err: any) {
      showToast('Failed to save settings: ' + err.message, 'error')
    } finally {
      setSavingSettings(false)
    }
  }

  const handleGenerateRandomCode = () => {
    const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789'
    let result = 'RWASH'
    for (let i = 0; i < 5; i++) {
      result += chars.charAt(Math.floor(Math.random() * chars.length))
    }
    setNewCode(result)
  }

  const handleCreateCoupon = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!newCode.trim()) {
      showToast('Please enter a coupon code', 'warning')
      return
    }

    try {
      setCreatingCoupon(true)
      const couponCodeVal = newCode.trim().toUpperCase()
      const { error } = await supabase
        .from('coupons')
        .insert({
          code: couponCodeVal,
          discount_amount: newAmount,
          customer_id: selectedCustomerId || null,
          is_used: false
        })

      if (error) throw error

      // Dispatch real-time push notification for the shared offer
      try {
        // A null customer_id is the broadcast channel: every signed-in customer
        // can read it (see the "public broadcast notification select" RLS policy).
        const isTargeted = Boolean(selectedCustomerId)
        await supabase.from('notifications').insert({
          title: isTargeted ? "Special Offer For You!" : "New Promo Code Shared!",
          message: isTargeted
            ? `Exclusive coupon code "${couponCodeVal}" has been assigned to you. Get ₹${newAmount} off on checkout!`
            : `A new public offer "${couponCodeVal}" is active! Use it on checkout to get ₹${newAmount} discount.`,
          customer_id: selectedCustomerId || null,
          is_read: false
        })
      } catch (notiErr) {
        console.warn('Failed to dispatch notification:', notiErr)
      }

      showToast(`Coupon ${couponCodeVal} created successfully`, 'success')
      setNewCode('')
      setSelectedCustomerId('')
      fetchOffersData()
    } catch (err: any) {
      showToast('Failed to create coupon: ' + err.message, 'error')
    } finally {
      setCreatingCoupon(false)
    }
  }

  const handleDeleteCoupon = async (id: string) => {
    if (!confirm('Are you sure you want to permanently delete this coupon from the database?')) return

    try {
      const { data, error } = await supabase
        .from('coupons')
        .delete()
        .eq('id', id)
        .select()

      if (error) throw error

      if (!data || data.length === 0) {
        const { error: retryError } = await supabase
          .from('coupons')
          .delete()
          .match({ id: id })
        if (retryError) throw retryError
      }

      showToast('Coupon permanently deleted from database!', 'info')
      fetchOffersData()
    } catch (err: any) {
      showToast('Failed to delete coupon: ' + err.message, 'error')
    }
  }

  const filteredCoupons = coupons.filter(c =>
    c.code.toLowerCase().includes(searchQuery.toLowerCase()) ||
    (c.customers?.name || '').toLowerCase().includes(searchQuery.toLowerCase()) ||
    (c.customers?.email || '').toLowerCase().includes(searchQuery.toLowerCase())
  )

  if (loading) {
    return (
      <div className="flex justify-center py-24">
        <Spinner size="lg" aria-label="Loading offers" />
      </div>
    )
  }

  const cardClass = 'space-y-6 rounded-3xl border border-border-button-default bg-background-primary-default p-6 shadow-xs'
  const sectionTitleClass = 'flex items-center gap-3 text-title-3-semibold text-text-primary'

  return (
    <div className="animate-fade-in space-y-8 pb-12">
      {/* Page Header */}
      <div className="flex items-center justify-between">
        <div className="flex flex-col gap-1">
          <h1 className="text-title-1-semibold uppercase text-text-primary">Offers &amp; Discounts</h1>
          <p className="text-body-2-regular text-text-secondary">
            Manage customer coupons and automatic registration gifts.
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-8 lg:grid-cols-3">
        {/* Left Side: Auto Discount & Coupon Maker Forms */}
        <div className="space-y-8 lg:col-span-1">

          {/* Automatic Sign Up Gift Settings Card */}
          <div className={cardClass}>
            <div className={cx(sectionTitleClass, 'border-b border-separator-border pb-4')}>
              <RiSparkling2Line className="size-5 text-foreground-icon-secondary" aria-hidden />
              <h2>Auto Sign-up Gift</h2>
            </div>

            <div className="space-y-4">
              <div className="flex items-center justify-between gap-4">
                <div className="flex flex-col gap-0.5">
                  <span className="text-body-medium text-text-primary">Automatic Coupon Status</span>
                  <p className="text-body-2-regular text-text-secondary">Toggle new user gift coupons ON/OFF.</p>
                </div>
                <Switch
                  aria-label="Automatic coupon status"
                  isSelected={autoDiscountEnabled}
                  onChange={setAutoDiscountEnabled}
                />
              </div>

              {autoDiscountEnabled && (
                <Input
                  label="Discount Amount (₹)"
                  type="number"
                  value={String(autoDiscountAmount)}
                  onChange={(value) => setAutoDiscountAmount(parseFloat(value) || 0)}
                  placeholder="e.g. 99"
                />
              )}

              <Button
                variant="primary"
                className="w-full"
                disabled={savingSettings}
                onClick={handleSaveSettings}
                leadingIcon={savingSettings ? undefined : RiCheckLine}
              >
                {savingSettings ? <SpinnerGlyph size="sm" className="text-white" /> : 'Save Settings'}
              </Button>
            </div>
          </div>

          {/* Create Coupon Form Card */}
          <div className={cardClass}>
            <div className={cx(sectionTitleClass, 'border-b border-separator-border pb-4')}>
              <RiTicketLine className="size-5 text-foreground-icon-secondary" aria-hidden />
              <h2>Create New Coupon</h2>
            </div>

            <form onSubmit={handleCreateCoupon} className="space-y-4">
              <div className="space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-body-2-semibold text-text-secondary">Coupon Code</span>
                  <LinkButton
                    type="button"
                    size="xs"
                    onClick={handleGenerateRandomCode}
                  >
                    Generate Random
                  </LinkButton>
                </div>
                <Input
                  aria-label="Coupon Code"
                  value={newCode}
                  onChange={(value) => setNewCode(value.toUpperCase())}
                  placeholder="e.g. WELCOME99"
                />
              </div>

              <Input
                label="Discount Value (₹)"
                type="number"
                value={String(newAmount)}
                onChange={(value) => setNewAmount(parseFloat(value) || 0)}
                placeholder="99"
              />

              <div className="space-y-1">
                <span className="text-body-2-semibold text-text-secondary">Assign Customer (Optional)</span>
                <Select
                  aria-label="Assign Customer (Optional)"
                  className="w-full"
                  selectedKey={selectedCustomerId || 'public'}
                  onSelectionChange={(key) => setSelectedCustomerId(key && key !== 'public' ? String(key) : '')}
                >
                  <SelectItem id="public">Public / Any Customer</SelectItem>
                  {customers.map(c => (
                    <SelectItem key={c.id} id={c.id}>{c.name} ({c.email})</SelectItem>
                  ))}
                </Select>
              </div>

              <Button
                type="submit"
                variant="primary"
                className="w-full"
                disabled={creatingCoupon}
                leadingIcon={creatingCoupon ? undefined : RiAddLine}
              >
                {creatingCoupon ? <SpinnerGlyph size="sm" className="text-white" /> : 'Create Coupon'}
              </Button>
            </form>
          </div>

        </div>

        {/* Right Side: Active Coupons List */}
        <div className="space-y-4 lg:col-span-2">
          <SearchField
            aria-label="Search coupons"
            shape="rounded"
            value={searchQuery}
            onChange={setSearchQuery}
            placeholder="Search coupons by code or customer details..."
          />

          <div className="overflow-hidden rounded-3xl border border-border-button-default bg-background-primary-default shadow-xs">
            {filteredCoupons.length === 0 ? (
              <div className="px-6 py-12 text-center text-body-2-regular text-text-tertiary">
                No active coupons found.
              </div>
            ) : (
              <Table aria-label="Coupons" size="sm">
                <TableHeader>
                  <TableColumn id="code">Coupon Code</TableColumn>
                  <TableColumn id="discount">Discount Value</TableColumn>
                  <TableColumn id="customer">Customer Link</TableColumn>
                  <TableColumn id="status">Usage Status</TableColumn>
                  <TableColumn id="actions">Actions</TableColumn>
                </TableHeader>
                <TableBody>
                  {filteredCoupons.map((c) => (
                    <TableRow key={c.id}>
                      <TableCell>
                        <Chip color="blue" variant="subtle" className="font-mono">{c.code}</Chip>
                      </TableCell>
                      <TableCell className="text-body-medium text-text-primary">
                        ₹{parseFloat(c.discount_amount.toString()).toFixed(2)}
                      </TableCell>
                      <TableCell>
                        {c.customers ? (
                          <div className="flex flex-col">
                            <span className="text-body-2-semibold text-text-primary">{c.customers.name}</span>
                            <span className="text-body-2-regular text-text-secondary">{c.customers.email}</span>
                          </div>
                        ) : (
                          <Chip color="gray" variant="caption">Public Code</Chip>
                        )}
                      </TableCell>
                      <TableCell>
                        {c.is_used ? (
                          <Chip color="lime" variant="caption">
                            <RiCheckLine className="size-3" aria-hidden /> Used / Expired
                          </Chip>
                        ) : (
                          <Chip color="orange" variant="caption">
                            <RiCloseLine className="size-3" aria-hidden /> Active / Unused
                          </Chip>
                        )}
                      </TableCell>
                      <TableCell>
                        <div className="flex justify-end">
                          <IconButton
                            icon={RiDeleteBinLine}
                            size="small"
                            aria-label="Delete / Revoke Coupon"
                            title="Delete / Revoke Coupon"
                            className="hover:bg-background-secondary-hover hover:text-text-error-primary"
                            onClick={() => handleDeleteCoupon(c.id)}
                          />
                        </div>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
