import React, { useEffect, useState } from 'react'
import {
  RiCalendarLine,
  RiCheckboxCircleLine,
  RiDeleteBin6Line,
  RiMoneyRupeeCircleLine,
  RiPencilLine,
  RiPriceTag3Line,
  RiShieldCheckLine,
  RiStarLine,
} from '@remixicon/react'
import { Button } from '@/components/base/buttons/button'
import { IconButton } from '@/components/base/buttons/icon-button'
import { Input } from '@/components/base/input/input'
import { Textarea } from '@/components/base/textarea/textarea'
import { Select, SelectItem } from '@/components/base/select/select'
import { SearchField } from '@/components/base/search-field/search-field'
import { Checkbox } from '@/components/base/checkbox/checkbox'
import { Chip } from '@/components/base/badges/chip'
import type { ChipColor } from '@/components/base/badges/chip'
import { Avatar } from '@/components/base/avatar/avatar'
import { Table, TableBody, TableCell, TableColumn, TableHeader, TableRow } from '@/components/base/table/table'
import { Tabs, TabList, Tab, TabPanel } from '@/components/base/tabs/tabs'
import { cx } from '@/utils/cx'
import { supabase } from '../lib/supabase'
import { useToast } from '../context/ToastContext'
import { SkeletonLoader } from '../components/Spinner'
import { Modal } from '../components/Modal'

interface Subscription {
  id: string;
  customer_id: string;
  plan_name: string;
  price: number;
  billing_cycle: string;
  status: 'Active' | 'Cancelled' | 'Expired' | 'Suspended';
  start_date: string;
  end_date: string;
  customers: {
    name: string;
    email: string;
  } | null;
}

interface SubscriptionPlan {
  id: string;
  name: string;
  price: number;
  billing_cycle: string;
  offer_tag: string | null;
  features: string[];
  is_active: boolean;
  popular: boolean;
}

const DEFAULT_PLANS: SubscriptionPlan[] = [
  {
    id: 'default-1',
    name: 'Basic Shield Plan',
    price: 999,
    billing_cycle: 'Monthly',
    offer_tag: '🔥 20% OFF',
    features: [
      '2 Doorstep Steam Washes / Mo',
      'Exterior Wash & Polish',
      'Tire Shine & Rim Detailing',
      '10% Off Add-on Services'
    ],
    is_active: true,
    popular: false
  },
  {
    id: 'default-2',
    name: 'Pro Gloss Monthly',
    price: 1999,
    billing_cycle: 'Monthly',
    offer_tag: '⭐ BEST VALUE',
    features: [
      '4 Doorstep Steam Washes / Mo',
      'Full Interior Deep Vacuuming',
      'Hydrophobic Ceramic Coating',
      '20% Off All Detailing Packages',
      'Priority Slot Booking'
    ],
    is_active: true,
    popular: true
  },
  {
    id: 'default-3',
    name: 'VIP Detailing Club',
    price: 3999,
    billing_cycle: 'Quarterly',
    offer_tag: '👑 VIP SPECIAL',
    features: [
      'Unlimited Detailing Washes / Quarter',
      'Complete Engine & Leather Care',
      'Premium Carnauba Hand Wax',
      'Dedicated Mobile Detailer',
      'Free Emergency Cleanup'
    ],
    is_active: true,
    popular: false
  }
]

const STATUS_COLORS: Record<string, ChipColor> = {
  Active: 'lime',
  Cancelled: 'yellow',
  Expired: 'neutral',
  Suspended: 'rose',
}

export const Subscriptions: React.FC = () => {
  const [activeTab, setActiveTab] = useState<'members' | 'plans'>('members')
  const [loading, setLoading] = useState(true)
  const [subscriptions, setSubscriptions] = useState<Subscription[]>([])
  const [customPlans, setCustomPlans] = useState<SubscriptionPlan[]>([])
  const [searchTerm, setSearchTerm] = useState('')
  const [statusFilter, setStatusFilter] = useState('All')
  const [updatingId, setUpdatingId] = useState<string | null>(null)
  const { showToast } = useToast()

  // Plan Modal States
  const [isPlanModalOpen, setIsPlanModalOpen] = useState(false)
  const [editingPlan, setEditingPlan] = useState<SubscriptionPlan | null>(null)
  const [planName, setPlanName] = useState('')
  const [planPrice, setPlanPrice] = useState('')
  const [billingCycle, setBillingCycle] = useState('Monthly')
  const [offerTag, setOfferTag] = useState('')
  const [featuresText, setFeaturesText] = useState('')
  const [isPopular, setIsPopular] = useState(false)
  const [isActive, setIsActive] = useState(true)
  const [savingPlan, setSavingPlan] = useState(false)

  const fetchSubscriptions = async () => {
    try {
      const { data, error } = await supabase
        .from('subscriptions')
        .select(`
          *,
          customers (
            name,
            email
          )
        `)
        .order('created_at', { ascending: false })

      if (!error && data) {
        setSubscriptions((data as unknown as Subscription[]) || [])
      }
    } catch (err: any) {
      console.error('Fetch subscriptions error:', err)
    }
  }

  const fetchPlans = async (silent = false) => {
    if (!silent) setLoading(true)
    try {
      const { data, error } = await supabase
        .from('subscription_plans')
        .select('*')
        .order('created_at', { ascending: false })

      if (error || !data || data.length === 0) {
        setCustomPlans(DEFAULT_PLANS)
      } else {
        const parsed = data.map((item: any) => ({
          ...item,
          features: Array.isArray(item.features)
            ? item.features
            : typeof item.features === 'string'
            ? JSON.parse(item.features)
            : []
        }))
        setCustomPlans(parsed)
      }
    } catch (err: any) {
      console.warn('Fetch subscription plans error, fallback to defaults:', err)
      setCustomPlans(DEFAULT_PLANS)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    fetchSubscriptions()
    fetchPlans()

    const channel1 = supabase
      .channel('subs-realtime-admin')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'subscriptions' }, () => {
        fetchSubscriptions()
      })
      .subscribe()

    const channel2 = supabase
      .channel('plans-realtime-admin')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'subscription_plans' }, () => {
        fetchPlans(true)
      })
      .subscribe()

    return () => {
      supabase.removeChannel(channel1)
      supabase.removeChannel(channel2)
    }
  }, [])

  const updateSubStatus = async (id: string, newStatus: string) => {
    setUpdatingId(id)
    try {
      const { error } = await supabase
        .from('subscriptions')
        .update({ status: newStatus as 'Active' | 'Cancelled' | 'Expired' | 'Suspended' | 'Pending' })
        .eq('id', id)

      if (error) throw error
      showToast(`Subscription status updated to ${newStatus}`, 'success')
      fetchSubscriptions()
    } catch (err: any) {
      showToast('Update failed: ' + err.message, 'error')
    } finally {
      setUpdatingId(null)
    }
  }

  // Open Modal for Create Plan
  const openCreatePlanModal = () => {
    setEditingPlan(null)
    setPlanName('')
    setPlanPrice('')
    setBillingCycle('Monthly')
    setOfferTag('')
    setFeaturesText('')
    setIsPopular(false)
    setIsActive(true)
    setIsPlanModalOpen(true)
  }

  // Open Modal for Edit Plan
  const openEditPlanModal = (plan: SubscriptionPlan) => {
    setEditingPlan(plan)
    setPlanName(plan.name)
    setPlanPrice(plan.price.toString())
    setBillingCycle(plan.billing_cycle || 'Monthly')
    setOfferTag(plan.offer_tag || '')
    setFeaturesText(Array.isArray(plan.features) ? plan.features.join('\n') : '')
    setIsPopular(plan.popular || false)
    setIsActive(plan.is_active ?? true)
    setIsPlanModalOpen(true)
  }

  // Save Custom Subscription Plan (Create or Update)
  const handleSavePlan = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!planName.trim() || !planPrice || isNaN(Number(planPrice))) {
      showToast('Please enter a valid plan name and numeric price', 'warning')
      return
    }

    setSavingPlan(true)
    try {
      const featuresArray = featuresText
        .split('\n')
        .map(f => f.trim())
        .filter(f => f.length > 0)

      const payload = {
        name: planName.trim(),
        price: parseFloat(planPrice),
        billing_cycle: billingCycle as 'Monthly' | 'Quarterly' | 'Yearly',
        offer_tag: offerTag.trim() || null,
        features: featuresArray,
        popular: isPopular,
        is_active: isActive
      }

      if (editingPlan && !editingPlan.id.startsWith('default-')) {
        const { error } = await supabase
          .from('subscription_plans')
          .update(payload)
          .eq('id', editingPlan.id)

        if (error) {
          if (error.message.includes('subscription_plans')) {
            // Local state fallback if SQL table not run yet
            setCustomPlans(prev => prev.map(p => p.id === editingPlan.id ? { ...p, ...payload, features: featuresArray } : p))
            showToast(`Plan "${planName}" updated locally!`, 'success')
            setIsPlanModalOpen(false)
            return
          }
          throw error
        }
        showToast(`Plan "${planName}" updated successfully!`, 'success')
      } else {
        const { data, error } = await supabase
          .from('subscription_plans')
          .insert(payload)
          .select()

        if (error) {
          if (error.message.includes('subscription_plans')) {
            // Local state fallback if SQL table not run yet
            const newLocalPlan: SubscriptionPlan = {
              id: 'custom-' + Date.now(),
              ...payload,
              features: featuresArray
            }
            setCustomPlans(prev => [newLocalPlan, ...prev])
            showToast(`New Plan "${planName}" created! (Saved locally)`, 'success')
            setIsPlanModalOpen(false)
            return
          }
          throw error
        }
        showToast(`New Plan "${planName}" created with offer tag!`, 'success')
      }

      setIsPlanModalOpen(false)
      fetchPlans()
    } catch (err: any) {
      showToast('Error saving plan: ' + err.message, 'error')
    } finally {
      setSavingPlan(false)
    }
  }

  const handleDeletePlan = async (id: string, name: string) => {
    if (id.startsWith('default-')) {
      setCustomPlans(prev => prev.filter(p => p.id !== id))
      showToast(`Plan "${name}" removed.`, 'info')
      return
    }

    if (!window.confirm(`Are you sure you want to permanently delete plan "${name}" from database?`)) return

    try {
      const { data, error } = await supabase
        .from('subscription_plans')
        .delete()
        .eq('id', id)
        .select()

      if (error) throw error

      if (!data || data.length === 0) {
        const { error: retryError } = await supabase
          .from('subscription_plans')
          .delete()
          .match({ id: id })
        if (retryError) throw retryError
      }

      showToast(`Plan "${name}" permanently deleted from database!`, 'success')
      fetchPlans()
    } catch (err: any) {
      showToast('Delete failed: ' + err.message, 'error')
    }
  }

  // Toggle Plan Active Status
  const handleTogglePlanActive = async (plan: SubscriptionPlan) => {
    if (plan.id.startsWith('default-')) {
      setCustomPlans(prev => prev.map(p => p.id === plan.id ? { ...p, is_active: !p.is_active } : p))
      showToast(`Plan status updated to ${!plan.is_active ? 'Active' : 'Inactive'}`, 'info')
      return
    }

    try {
      const { error } = await supabase
        .from('subscription_plans')
        .update({ is_active: !plan.is_active })
        .eq('id', plan.id)

      if (error) throw error
      showToast(`Plan status updated!`, 'success')
      fetchPlans()
    } catch (err: any) {
      showToast('Toggle failed: ' + err.message, 'error')
    }
  }

  // Member Filter Logic
  const filteredSubscribers = subscriptions.filter((sub) => {
    const custName = sub.customers?.name?.toLowerCase() || ''
    const custEmail = sub.customers?.email?.toLowerCase() || ''
    const pName = sub.plan_name.toLowerCase()
    
    const matchesSearch = custName.includes(searchTerm.toLowerCase()) || 
                          custEmail.includes(searchTerm.toLowerCase()) ||
                          pName.includes(searchTerm.toLowerCase())

    const matchesStatus = statusFilter === 'All' || sub.status === statusFilter

    return matchesSearch && matchesStatus
  })

  // Metric summaries
  const totalSubscribers = subscriptions.filter(s => s.status === 'Active' || s.status === 'Cancelled').length
  const activeSubs = subscriptions.filter(s => s.status === 'Active').length
  const mrr = subscriptions
    .filter(s => s.status === 'Active')
    .reduce((sum, s) => sum + parseFloat(s.price.toString()), 0)

  return (
    <div className="flex flex-col gap-6 text-start">
      {/* Header */}
      <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between animate-fade-in">
        <div className="flex flex-col gap-1">
          <h1 className="text-title-1-semibold text-text-primary">Detailing Subscriptions & Custom Offers</h1>
          <p className="text-body-2-regular text-text-secondary">Manage customer membership passes, active cycles, and create custom subscription plans with special offer tags.</p>
        </div>

        <Button leadingIcon={RiPriceTag3Line} onClick={openCreatePlanModal}>Create Custom Plan</Button>
      </div>

      {/* Metric Cards */}
      <div className="grid grid-cols-1 gap-6 sm:grid-cols-3 animate-fade-in">
        <div className="flex items-center justify-between rounded-3xl border border-border-button-default bg-background-primary-default p-6 shadow-xs">
          <div className="flex flex-col gap-1">
            <span className="text-caption-1-semibold uppercase tracking-wide text-text-tertiary">Active Members</span>
            <span className="text-display-4-semibold text-text-primary">{activeSubs}</span>
          </div>
          <div className="flex size-12 items-center justify-center rounded-2xl bg-background-secondary-default text-accent-600">
            <RiShieldCheckLine className="size-6" aria-hidden />
          </div>
        </div>

        <div className="flex items-center justify-between rounded-3xl border border-border-button-default bg-background-primary-default p-6 shadow-xs">
          <div className="flex flex-col gap-1">
            <span className="text-caption-1-semibold uppercase tracking-wide text-text-tertiary">Active Plans Available</span>
            <span className="text-display-4-semibold text-text-primary">{customPlans.filter(p => p.is_active).length}</span>
          </div>
          <div className="flex size-12 items-center justify-center rounded-2xl bg-background-secondary-default text-accent-600">
            <RiPriceTag3Line className="size-6" aria-hidden />
          </div>
        </div>

        <div className="flex items-center justify-between rounded-3xl border border-border-button-default bg-background-primary-default p-6 shadow-xs">
          <div className="flex flex-col gap-1">
            <span className="text-caption-1-semibold uppercase tracking-wide text-text-tertiary">Monthly Recurring Revenue</span>
            <span className="text-display-4-semibold text-text-primary">₹{mrr.toFixed(2)}</span>
          </div>
          <div className="flex size-12 items-center justify-center rounded-2xl bg-background-secondary-default text-accent-600">
            <RiMoneyRupeeCircleLine className="size-6" aria-hidden />
          </div>
        </div>
      </div>

      {/* Tabs */}
      <Tabs
        selectedKey={activeTab}
        onSelectionChange={(key) => setActiveTab(key as 'members' | 'plans')}
      >
        <TabList>
          <Tab id="members" count={subscriptions.length}>Active Member Passes</Tab>
          <Tab id="plans" count={customPlans.length}>Custom Subscription Plans & Offers</Tab>
        </TabList>

        {/* TAB 1: Member Subscriptions */}
        <TabPanel id="members">
          <div className="flex flex-col gap-4">
            <div className="flex flex-col gap-4 rounded-3xl border border-border-button-default bg-background-primary-default p-4 shadow-xs md:flex-row md:items-center md:justify-between">
              <SearchField
                aria-label="Search member name, email or plan"
                placeholder="Search member name, email or plan..."
                value={searchTerm}
                onChange={setSearchTerm}
                shape="rounded"
                className="flex-1"
              />

              <div className="flex min-w-max items-center gap-2">
                <span className="text-caption-1-semibold uppercase tracking-wide text-text-tertiary">Status:</span>
                <Select
                  aria-label="Status"
                  selectedKey={statusFilter}
                  onSelectionChange={(key) => setStatusFilter(String(key ?? 'All'))}
                  triggerClassName="min-w-32"
                >
                  <SelectItem id="All" textValue="All Statuses">All Statuses</SelectItem>
                  <SelectItem id="Active" textValue="Active">Active</SelectItem>
                  <SelectItem id="Cancelled" textValue="Cancelled">Cancelled</SelectItem>
                  <SelectItem id="Suspended" textValue="Suspended">Suspended</SelectItem>
                </Select>
              </div>
            </div>

            {filteredSubscribers.length === 0 ? (
              <div className="rounded-3xl border border-border-button-default bg-background-primary-default py-16 text-center shadow-xs">
                <div className="mx-auto mb-4 flex size-16 items-center justify-center rounded-3xl border border-border-button-default bg-background-secondary-default text-foreground-icon-tertiary">
                  <RiShieldCheckLine className="size-7" aria-hidden />
                </div>
                <h3 className="text-title-3-semibold text-text-primary">No Active Members Found</h3>
                <p className="mx-auto mt-1 max-w-xs text-body-2-regular text-text-tertiary">Member passes will appear here when clients subscribe to plans.</p>
              </div>
            ) : (
              <div className="overflow-hidden rounded-3xl border border-border-button-default bg-background-primary-default shadow-xs">
                <Table aria-label="Active member passes" size="sm" selectionMode="none">
                  <TableHeader>
                    <TableColumn id="customer" isRowHeader>Customer Details</TableColumn>
                    <TableColumn id="plan">Plan Name</TableColumn>
                    <TableColumn id="pricing">Pricing</TableColumn>
                    <TableColumn id="renewal">Next Renewal / Expiry</TableColumn>
                    <TableColumn id="status">Status</TableColumn>
                    <TableColumn id="actions" className="text-end">Actions</TableColumn>
                  </TableHeader>
                  <TableBody>
                    {filteredSubscribers.map((sub) => (
                      <TableRow key={sub.id} id={sub.id}>
                        <TableCell>
                          <div className="flex items-center gap-2">
                            <Avatar
                              size="sm"
                              initials={(sub.customers?.name || 'Customer')
                                .split(' ')
                                .map((part) => part.charAt(0))
                                .slice(0, 2)
                                .join('')
                                .toUpperCase()}
                            />
                            <div className="flex flex-col">
                              <span className="text-body-medium text-text-primary">{sub.customers?.name || 'Customer'}</span>
                              <span className="text-caption-1-regular text-text-tertiary">{sub.customers?.email || 'N/A'}</span>
                            </div>
                          </div>
                        </TableCell>
                        <TableCell>{sub.plan_name}</TableCell>
                        <TableCell>
                          <span className="text-body-medium text-text-primary">₹{sub.price}</span>
                          <span className="text-caption-1-regular text-text-tertiary"> / {sub.billing_cycle || 'Monthly'}</span>
                        </TableCell>
                        <TableCell>
                          <div className="flex items-center gap-1.5 text-text-secondary">
                            <RiCalendarLine className="size-4 shrink-0 text-foreground-icon-tertiary" aria-hidden />
                            <span>{new Date(sub.end_date).toLocaleDateString()}</span>
                          </div>
                        </TableCell>
                        <TableCell>
                          <Chip variant="caption" color={STATUS_COLORS[sub.status] || 'neutral'}>{sub.status}</Chip>
                        </TableCell>
                        <TableCell className="text-end">
                          <div className="flex justify-end gap-2">
                            {sub.status !== 'Active' && (
                              <Button
                                variant="secondary"
                                size="xs"
                                disabled={updatingId === sub.id}
                                onClick={() => updateSubStatus(sub.id, 'Active')}
                              >
                                Activate
                              </Button>
                            )}
                            {sub.status !== 'Suspended' && (
                              <Button
                                variant="secondary"
                                size="xs"
                                disabled={updatingId === sub.id}
                                onClick={() => updateSubStatus(sub.id, 'Suspended')}
                              >
                                Suspend
                              </Button>
                            )}
                            {sub.status !== 'Cancelled' && (
                              <Button
                                variant="secondary"
                                size="xs"
                                disabled={updatingId === sub.id}
                                onClick={() => updateSubStatus(sub.id, 'Cancelled')}
                              >
                                Cancel
                              </Button>
                            )}
                          </div>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            )}
          </div>
        </TabPanel>

        {/* TAB 2: Subscription Plans & Offers Manager */}
        <TabPanel id="plans">
          <div className="grid grid-cols-1 gap-6 md:grid-cols-3">
            {customPlans.map((plan) => (
              <div
                key={plan.id}
                className={cx(
                  'relative flex flex-col justify-between rounded-3xl border bg-background-primary-default p-6 shadow-xs transition-all',
                  plan.popular ? 'border-accent-500 ring-2 ring-accent-500/20' : 'border-border-button-default',
                  !plan.is_active && 'bg-background-secondary-default opacity-65',
                )}
              >
                {/* Offer Tag Badge */}
                {plan.offer_tag && (
                  <Chip
                    variant="caption"
                    color="orange"
                    className="absolute -top-3 start-6 gap-1 rounded-full px-3 shadow-xs"
                  >
                    <RiPriceTag3Line className="size-3" aria-hidden />
                    {plan.offer_tag}
                  </Chip>
                )}

                {plan.popular && (
                  <Chip
                    variant="caption"
                    color="purple"
                    className="absolute end-3 top-3 gap-1 rounded-full"
                  >
                    <RiStarLine className="size-3" aria-hidden /> Popular
                  </Chip>
                )}

                <div className="flex flex-col gap-4 pt-2">
                  <div className="flex flex-col gap-1">
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="text-title-3-semibold text-text-primary">{plan.name}</h3>
                      <Chip variant="caption" color={plan.is_active ? 'lime' : 'neutral'}>
                        {plan.is_active ? 'Active' : 'Inactive'}
                      </Chip>
                    </div>
                    <div className="flex items-baseline gap-1">
                      <span className="text-display-4-semibold text-text-primary">₹{plan.price}</span>
                      <span className="text-body-2-regular text-text-secondary">/{plan.billing_cycle || 'Monthly'}</span>
                    </div>
                  </div>

                  {/* Features Checklist */}
                  <div className="flex flex-col gap-2.5 border-t border-separator-border pt-3">
                    {Array.isArray(plan.features) && plan.features.map((feat, idx) => (
                      <div key={idx} className="flex items-center gap-2 text-body-2-regular text-text-secondary">
                        <RiCheckboxCircleLine className="size-4 shrink-0 text-accent-600" aria-hidden />
                        <span>{feat}</span>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Action Buttons */}
                <div className="mt-6 flex items-center justify-between gap-2 border-t border-separator-border pt-6">
                  <Button
                    variant="secondary"
                    size="small"
                    onClick={() => handleTogglePlanActive(plan)}
                  >
                    {plan.is_active ? 'Deactivate' : 'Activate'}
                  </Button>

                  <div className="flex items-center gap-2">
                    <IconButton
                      icon={RiPencilLine}
                      size="small"
                      aria-label={`Edit ${plan.name}`}
                      onClick={() => openEditPlanModal(plan)}
                    />
                    <IconButton
                      icon={RiDeleteBin6Line}
                      size="small"
                      aria-label={`Delete ${plan.name}`}
                      onClick={() => handleDeletePlan(plan.id, plan.name)}
                      className="text-text-error-primary"
                    />
                  </div>
                </div>
              </div>
            ))}
          </div>
        </TabPanel>
      </Tabs>

      {/* CREATE / EDIT PLAN MODAL */}
      <Modal
        isOpen={isPlanModalOpen}
        onClose={() => setIsPlanModalOpen(false)}
        title={editingPlan ? `Edit Subscription Plan: ${editingPlan.name}` : "Create Custom Subscription Plan & Offer"}
      >
        <form onSubmit={handleSavePlan} className="flex flex-col gap-4 text-start">
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <Input
              label="Plan Name"
              isRequired
              value={planName}
              onChange={setPlanName}
              placeholder="e.g. Royal Polish Pass"
            />

            <Input
              label="Price (₹)"
              type="number"
              isRequired
              value={planPrice}
              onChange={setPlanPrice}
              placeholder="e.g. 1499"
            />
          </div>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <Select
              label="Billing Cycle"
              selectedKey={billingCycle}
              onSelectionChange={(key) => setBillingCycle(String(key ?? 'Monthly'))}
              className="w-full"
              triggerClassName="w-full"
            >
              <SelectItem id="Monthly" textValue="Monthly">Monthly</SelectItem>
              <SelectItem id="Quarterly" textValue="Quarterly">Quarterly</SelectItem>
              <SelectItem id="Yearly" textValue="Yearly">Yearly</SelectItem>
            </Select>

            <Input
              label="Offer Tag / Discount Badge"
              value={offerTag}
              onChange={setOfferTag}
              placeholder="e.g. 🔥 SAVE 30% OFF or FLAT ₹500 OFF"
            />
          </div>

          <Textarea
            label="Included Features List (One per line)"
            rows={4}
            value={featuresText}
            onChange={setFeaturesText}
            placeholder={'e.g.\n4 Doorstep Steam Washes / Mo\nFull Interior Deep Vacuuming\nHydrophobic Ceramic Coating\nPriority Slot Booking'}
          />

          <div className="flex items-center gap-6 pt-2">
            <Checkbox isSelected={isPopular} onChange={setIsPopular}>
              Mark as Popular / Best Value
            </Checkbox>

            <Checkbox isSelected={isActive} onChange={setIsActive}>
              Active for Client Purchase
            </Checkbox>
          </div>

          <div className="flex justify-end gap-3 border-t border-separator-border pt-4">
            <Button variant="secondary" onClick={() => setIsPlanModalOpen(false)}>Cancel</Button>
            <Button type="submit" disabled={savingPlan}>
              {savingPlan ? 'Saving Plan...' : editingPlan ? 'Update Plan' : 'Create Custom Plan'}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  )
}
