// Membership passes — the subscription catalogue.
//
// One card per plan, the active pass gets its own panel. Everything uses the
// runtime theme tokens and the shared kit.

import React, { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { CheckCircle2 } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { useClientAuth } from '../context/ClientAuthContext'
import { useToast } from '../context/ToastContext'
import { Spinner } from '../components/Spinner'
import { Button } from '../components/ui/button'
import { Card } from '../components/ui/card'
import { Badge } from '../components/ui/badge'
import { ConfirmDialog } from '../components/ConfirmDialog'
import { Reveal, Stagger, StaggerItem } from '../components/Motion'

interface Subscription {
  id: string;
  customer_id: string;
  plan_name: string;
  price: number;
  billing_cycle: string;
  status: 'Active' | 'Cancelled' | 'Expired';
  start_date: string;
  end_date: string;
}

interface SubscriptionPlan {
  id: string;
  name: string;
  price: number;
  billing_cycle: string;
  offer_tag?: string;
  features: string[];
  is_active?: boolean;
  popular?: boolean;
}

const DEFAULT_CLIENT_PLANS: SubscriptionPlan[] = [
  {
    id: 'default-1',
    name: 'Basic Shield Plan',
    price: 999,
    billing_cycle: 'Monthly',
    offer_tag: '20% OFF',
    features: [
      '2 Doorstep Steam Washes / Mo',
      'Exterior Wash & Polish',
      'Tire Shine & Rim Detailing',
      '10% Off Add-on Services'
    ],
    popular: false
  },
  {
    id: 'default-2',
    name: 'Pro Gloss Monthly',
    price: 1999,
    billing_cycle: 'Monthly',
    offer_tag: 'BEST VALUE',
    features: [
      '4 Doorstep Steam Washes / Mo',
      'Full Interior Deep Vacuuming',
      'Hydrophobic Ceramic Coating',
      '20% Off All Detailing Packages',
      'Priority Slot Booking'
    ],
    popular: true
  },
  {
    id: 'default-3',
    name: 'VIP Detailing Club',
    price: 3999,
    billing_cycle: 'Quarterly',
    offer_tag: 'VIP SPECIAL',
    features: [
      'Unlimited Detailing Washes / Quarter',
      'Complete Engine & Leather Care',
      'Premium Carnauba Hand Wax',
      'Dedicated Mobile Detailer',
      'Free Emergency Cleanup'
    ],
    popular: false
  }
]

export const ClientSubscriptions: React.FC = () => {
  const navigate = useNavigate()
  const { customer } = useClientAuth()
  const { showToast } = useToast()
  const [loading, setLoading] = useState(true)
  const [activeSub, setActiveSub] = useState<Subscription | null>(null)
  const [availablePlans, setAvailablePlans] = useState<SubscriptionPlan[]>(DEFAULT_CLIENT_PLANS)
  const [confirmCancel, setConfirmCancel] = useState(false)
  const [cancelling, setCancelling] = useState(false)
  const [goldLogo, setGoldLogo] = useState<string | null>(null)

  const fetchSubscriptionAndPlans = async () => {
    setLoading(true)
    try {
      // 1. Fetch available custom plans created by admin
      const { data: plansData, error: plansErr } = await supabase
        .from('subscription_plans')
        .select('*')
        .eq('is_active', true)
        .order('created_at', { ascending: false })

      if (!plansErr && plansData && plansData.length > 0) {
        const parsedPlans = plansData.map((item: any) => ({
          ...item,
          features: Array.isArray(item.features)
            ? item.features
            : typeof item.features === 'string'
            ? JSON.parse(item.features)
            : []
        }))
        setAvailablePlans(parsedPlans)
      } else {
        setAvailablePlans(DEFAULT_CLIENT_PLANS)
      }

      // 2. Fetch customer active subscription if logged in
      if (customer) {
        const { data, error } = await supabase
          .from('subscriptions')
          .select('*')
          .eq('customer_id', customer.id)
          .in('status', ['Active', 'Cancelled'])
          .order('created_at', { ascending: false })
          .limit(1)
          .maybeSingle()

        if (!error && data) {
          setActiveSub(data)
        }
      }

      // 3. Gold logo for subscription branding (Admin > Logos, kind gold)
      const { data: goldData } = await (supabase as any)
        .from('logos')
        .select('image_url')
        .eq('is_active', true)
        .eq('kind', 'gold')
        .order('sort_order', { ascending: true })
        .limit(1)
      if (goldData?.[0]?.image_url) setGoldLogo(goldData[0].image_url)
    } catch (err: any) {
      console.warn('Fetch subscriptions error:', err)
      setAvailablePlans(DEFAULT_CLIENT_PLANS)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    fetchSubscriptionAndPlans()
  }, [customer])

  const handleOpenCheckout = (plan: SubscriptionPlan) => {
    showToast(`Redirecting to booking checkout for ${plan.name}...`, 'info')
    navigate('/dashboard/book')
  }

  const handleCancelSub = async () => {
    if (!activeSub || cancelling) return
    try {
      setCancelling(true)
      const { error } = await supabase
        .from('subscriptions')
        .update({ status: 'Cancelled' })
        .eq('id', activeSub.id)

      if (error) throw error
      showToast('Subscription cancelled successfully.', 'info')
      setConfirmCancel(false)
      fetchSubscriptionAndPlans()
    } catch (err: any) {
      showToast('Cancellation failed: ' + err.message, 'error')
    } finally {
      setCancelling(false)
    }
  }

  if (loading) {
    return (
      <div className="flex justify-center py-20">
        <Spinner size="large" />
      </div>
    )
  }

  return (
    <div className="space-y-8 text-left">
      <Reveal>
        <div className="flex items-center gap-3">
          {goldLogo && (
            <img
              src={goldLogo}
              alt="RWash Gold"
              className="h-12 w-12 shrink-0 rounded-full border border-[var(--theme-border,#E2E8F0)] bg-white object-cover p-0.5 shadow-sm"
            />
          )}
          <div>
            <h1 className="text-xl font-bold tracking-tight text-[var(--theme-text,#0F172A)]">
              My detailing membership passes
            </h1>
            <p className="mt-0.5 text-xs text-[var(--theme-text2,#334155)]">
              Subscribe to a pass and unlock premium wash cycles with exclusive offer pricing.
            </p>
          </div>
        </div>
      </Reveal>

      {activeSub ? (
        <Reveal as="article">
          <Card className="elev-sm flex flex-col items-start justify-between gap-6 p-6 md:flex-row md:items-center md:p-8" style={{ background: 'linear-gradient(135deg, #FFFBEB 0%, #FFFFFF 55%)', borderColor: '#F59E0B' }}>
            <div className="space-y-4">
              <div className="flex flex-wrap items-center gap-3">
                <Badge tone={activeSub.status === 'Active' ? 'success' : 'warning'}>
                  {activeSub.status}
                </Badge>
                <span className="rounded-full bg-amber-500 px-2.5 py-1 text-[10px] font-black uppercase tracking-wider text-white">
                  Gold Member
                </span>
                <h2 className="text-lg font-black text-[var(--theme-text,#0F172A)]">
                  {activeSub.plan_name}
                </h2>
              </div>

              <div className="grid grid-cols-2 gap-x-8 gap-y-3">
                <p className="text-xs font-semibold text-[var(--theme-text2,#334155)]">
                  Price:{' '}
                  <strong className="text-[var(--theme-text,#0F172A)]">
                    ₹{activeSub.price} / {activeSub.billing_cycle || 'month'}
                  </strong>
                </p>
                <p className="text-xs font-semibold text-[var(--theme-text2,#334155)]">
                  Renews:{' '}
                  <strong className="text-[var(--theme-text,#0F172A)]">
                    {new Date(activeSub.end_date).toLocaleDateString()}
                  </strong>
                </p>
              </div>
            </div>

            <div className="w-full md:w-auto">
              {activeSub.status === 'Active' ? (
                <Button variant="danger" className="w-full" onClick={() => setConfirmCancel(true)}>
                  Cancel Subscription
                </Button>
              ) : (
                <p className="text-[10px] font-bold uppercase tracking-wider text-amber-600 md:text-right">
                  Cancelled — active until {new Date(activeSub.end_date).toLocaleDateString()}
                </p>
              )}
            </div>
          </Card>
        </Reveal>
      ) : (
        <Stagger className="grid grid-cols-1 gap-6 md:grid-cols-3" gap={0.07}>
          {availablePlans.map((plan) => (
            <StaggerItem key={plan.id || plan.name}>
              <Card
                className={
                  'flex h-full flex-col overflow-hidden p-0 transition-shadow duration-300 hover:elev-lg ' +
                  (plan.popular
                    ? 'border-amber-500 shadow-[0_18px_40px_-18px_rgba(245,158,11,0.55)] ring-2 ring-amber-500/30'
                    : '')
                }
              >
                {plan.popular && (
                  <div className="h-1.5 w-full bg-gradient-to-r from-amber-600 via-yellow-400 to-amber-600" aria-hidden="true" />
                )}
                <div className="relative p-6 pt-10">
                  {plan.offer_tag && (
                    <span className="absolute left-4 top-3 rounded-full bg-[var(--theme-btn,#1E293B)] px-3 py-1 text-[10px] font-black uppercase tracking-wider text-[var(--theme-btn-text,#fff)]">
                      {plan.offer_tag}
                    </span>
                  )}
                  {plan.popular && (
                    <span className="absolute right-4 top-3 rounded-full border border-[var(--theme-border,#E2E8F0)] px-2.5 py-1 text-[9px] font-black uppercase tracking-wider text-[var(--theme-p,#1E293B)]">
                      Best Deal
                    </span>
                  )}

                  <h3 className="text-base font-extrabold text-[var(--theme-text,#0F172A)]">
                    {plan.name}
                  </h3>
                  <div className="mt-2 flex items-baseline gap-1">
                    <span className="text-3xl font-black text-[var(--theme-text,#0F172A)]">
                      ₹{plan.price}
                    </span>
                    <span className="text-xs font-semibold text-[var(--theme-text2,#334155)]">
                      /{plan.billing_cycle || 'month'}
                    </span>
                  </div>
                </div>

                <div className="flex-1 space-y-3.5 border-t border-[var(--theme-border,#E2E8F0)] p-6 pt-5">
                  {Array.isArray(plan.features) &&
                    plan.features.map((feat, idx) => (
                      <div
                        key={idx}
                        className="flex items-start gap-2.5 text-xs font-semibold text-[var(--theme-text2,#334155)]"
                      >
                        <CheckCircle2 className="mt-px h-4 w-4 shrink-0 text-emerald-500" />
                        <span>{feat}</span>
                      </div>
                    ))}
                </div>

                <div className="border-t border-[var(--theme-border,#E2E8F0)] p-5">
                  <Button
                    variant={plan.popular ? 'primary' : 'outline'}
                    className="w-full"
                    onClick={() => handleOpenCheckout(plan)}
                  >
                    Subscribe Now
                  </Button>
                </div>
              </Card>
            </StaggerItem>
          ))}
        </Stagger>
      )}

      <ConfirmDialog
        isOpen={confirmCancel}
        onClose={() => setConfirmCancel(false)}
        onConfirm={handleCancelSub}
        title="Cancel Membership Pass"
        message="You will retain access until the end of your current billing cycle. Continue?"
        confirmText="Yes, Cancel Subscription"
        isLoading={cancelling}
        isDanger
      />
    </div>
  )
}
