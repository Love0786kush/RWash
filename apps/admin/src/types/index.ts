// RWash Types Definition matching Supabase Master Schema v2.0

export interface Profile {
  id: string
  full_name: string
  email: string
  phone_number?: string | null
  avatar_url?: string | null
  address?: string | null
  city?: string | null
  role: 'Admin' | 'Customer' | 'Worker'
  created_at: string
  updated_at: string
}

export interface Admin {
  id: string
  email: string
  created_at: string
}

export interface Customer {
  id: string
  profile_id?: string | null
  user_id?: string | null
  name: string
  email?: string | null
  phone?: string | null
  avatar_url?: string | null
  status: 'Active' | 'Inactive' | 'Suspended'
  total_bookings: number
  total_spent: number
  loyalty_points: number
  created_at: string
  updated_at?: string
}

export interface Worker {
  id: string
  name: string
  phone?: string | null
  email?: string | null
  avatar_url?: string | null
  skill_level: 'Standard' | 'Premium' | 'Expert'
  status: 'Active' | 'Inactive' | 'On Leave'
  rating: number
  total_bookings: number
  created_at: string
  updated_at: string
}

export interface ServiceCategory {
  id: string
  name: string
  description?: string | null
  icon?: string | null
  image_url?: string | null
  color: string
  sort_order: number
  created_at: string
}

export interface Service {
  id: string
  name: string
  category_id?: string | null
  category?: string | null
  description?: string | null
  features: string[]
  price: number
  offer_price?: number | null
  discount_percent?: number
  discount_amount?: number
  gallery_images?: string[]
  duration: number
  image_url?: string | null
  vehicle_types?: string[]
  status: 'Active' | 'Inactive'
  created_at: string
  updated_at: string
}

export interface Vehicle {
  id: string
  customer_id: string
  brand: string
  model: string
  vehicle_number: string
  color: string
  vehicle_type: 'Sedan' | 'SUV' | 'Hatchback' | 'Luxury' | 'Bike' | 'Commercial'
  image_url?: string | null
  is_default: boolean
  created_at: string
  updated_at?: string
}

export interface Booking {
  id: string
  customer_id?: string | null
  vehicle_id?: string | null
  vehicle_type: string
  vehicle_number?: string | null
  vehicle_make?: string | null
  vehicle_model?: string | null
  vehicle_color?: string | null
  service_id?: string | null
  worker_id?: string | null
  booking_date: string
  booking_time: string
  address?: string | null
  latitude?: number | null
  longitude?: number | null
  notes?: string | null
  customer_name?: string | null
  customer_phone?: string | null
  customer_email?: string | null
  coupon_code?: string | null
  base_amount: number
  discount_amount: number
  final_amount: number
  price_breakdown?: {
    list_price?: number
    service_discount_percent?: number
    service_discount_amount?: number
    coupon_discount_amount?: number
    total_discount?: number
    total?: number
  } | null
  payment_status: 'Unpaid' | 'Partial' | 'Paid' | 'Refunded'
  status: 'Pending' | 'Confirmed' | 'Accepted' | 'Assigned' | 'In Progress' | 'Completed' | 'Cancelled'
  cancelled_at?: string | null
  cancel_reason?: string | null
  completed_at?: string | null
  created_at: string
  updated_at: string
  services?: Service
  customers?: Customer
  workers?: Worker
}

export interface Review {
  id: string
  booking_id: string
  customer_id: string
  service_id: string
  worker_id?: string | null
  rating: number
  comment?: string | null
  is_published: boolean
  created_at: string
}

export interface Payment {
  id: string
  booking_id?: string | null
  customer_id?: string | null
  amount: number
  currency: string
  payment_method?: 'UPI' | 'Card' | 'Cash' | 'Net Banking' | 'Wallet' | 'Subscription'
  payment_gateway?: 'Razorpay' | 'Cash' | 'Manual' | 'Subscription'
  gateway_order_id?: string | null
  gateway_payment_id?: string | null
  status: 'Pending' | 'Processing' | 'Success' | 'Failed' | 'Refunded' | 'Partially Refunded'
  paid_at?: string | null
  created_at: string
}

export interface SubscriptionPlan {
  id: string
  name: string
  price: number
  billing_cycle: 'Monthly' | 'Quarterly' | 'Yearly'
  offer_tag?: string | null
  features: string[]
  washes_per_month?: number | null
  discount_percent: number
  is_active: boolean
  popular: boolean
  sort_order: number
  created_at: string
}

export interface Subscription {
  id: string
  customer_id: string
  plan_id?: string | null
  plan_name: string
  price: number
  billing_cycle: string
  washes_used: number
  washes_total?: number | null
  status: 'Active' | 'Cancelled' | 'Expired' | 'Suspended' | 'Pending'
  start_date: string
  end_date: string
  created_at: string
  updated_at: string
  subscription_plans?: SubscriptionPlan
  customers?: Customer
}

export interface Banner {
  id: string
  title?: string | null
  image_url: string
  coupon_code?: string | null
  redirect_url?: string | null
  is_visible: boolean
  display_order: number
  created_at: string
}

export interface Coupon {
  id: string
  code: string
  description?: string | null
  discount_type: 'flat' | 'percent'
  discount_amount: number
  max_discount?: number | null
  min_order_amount: number
  customer_id?: string | null
  usage_limit?: number | null
  usage_count: number
  is_used: boolean
  valid_from?: string | null
  valid_until?: string | null
  created_at: string
}

export interface NotificationCampaign {
  id: string
  name: string
  description?: string | null
  title: string
  body: string
  image_url?: string | null
  small_icon: string
  action_buttons: Array<{ text: string; url: string; type: string }>
  deep_link: string
  timer_expiry?: string | null
  category: string
  priority: 'High' | 'Normal' | 'Low'
  sound: boolean
  vibration: boolean
  target_audience: 'all' | 'selected_users' | 'segments' | 'topics'
  target_user_ids: string[]
  target_segment: string
  target_topic: string
  scheduled_time?: string | null
  status: 'Draft' | 'Scheduled' | 'Sending' | 'Sent' | 'Failed' | 'Cancelled'
  total_targeted: number
  successfully_sent: number
  failed_send: number
  clicked: number
  error_log?: string | null
  created_by?: string | null
  created_at: string
  sent_at?: string | null
}

export interface FcmToken {
  id: string
  customer_id?: string | null
  user_id?: string | null
  fcm_token: string
  device_type: 'android' | 'ios' | 'web'
  device_model?: string | null
  app_version?: string | null
  is_active: boolean
  last_used_at: string
}

export interface AppNotification {
  id: string
  customer_id: string | null
  title: string
  message: string
  is_read: boolean
  created_at: string
}

export interface Settings {
  id: number
  business_name?: string | null
  social_links?: Record<string, any> | null
  phone_number?: string | null
  whatsapp_support_number?: string | null
  auto_new_user_discount_enabled?: boolean | null
  auto_new_user_discount_amount?: number | null
  email?: string | null
  working_hours?: string | null
  shop_name: string
  tagline?: string | null
  logo_url?: string | null
  contact_phone?: string | null
  contact_email?: string | null
  whatsapp_number?: string | null
  address?: string | null
  city?: string | null
  working_hours_start: string
  working_hours_end: string
  working_days: string[]
  auto_discount_new_user: boolean
  auto_discount_percent: number
  currency: string
  booking_buffer_hours: number
  maintenance_mode: boolean
  updated_at: string
}

/**
 * Public subset of `settings`, exposed through the `public_settings` view so
 * anon callers (login screen, marketing pages) can read the brand without
 * touching the admin-only row.
 */
export interface PublicSettings {
  id: number
  business_name?: string | null
  social_links?: Record<string, any> | null
  phone_number?: string | null
  whatsapp_support_number?: string | null
  auto_new_user_discount_enabled?: boolean | null
  auto_new_user_discount_amount?: number | null
  email?: string | null
  working_hours?: string | null
  logo_url?: string | null
  address?: string | null
  updated_at?: string | null
}

export interface AdVideo {
  id: string
  title: string
  video_url: string
  poster_url?: string | null
  provider: 'supabase' | 'cloudflare'
  provider_id?: string | null
  placement: string
  is_active: boolean
  sort_order: number
  created_at: string
  updated_at?: string
}

export interface Ad {
  id: string
  title: string
  type: 'image' | 'video'
  image_url?: string | null
  video_url?: string | null
  provider: 'supabase' | 'cloudflare'
  link_url?: string | null
  placement: 'popup' | 'home' | 'services' | 'banner'
  is_active: boolean
  sort_order: number
  created_at: string
  updated_at?: string
}

export interface ServiceArea {
  id: string
  name: string
  center_lat: number
  center_lng: number
  radius_m: number
  polygon?: { lat: number; lng: number }[] | null
  is_active: boolean
  created_at: string
  updated_at?: string
}

export interface Logo {
  id: string
  name: string
  image_url: string
  kind: 'default' | 'festive' | 'gold'
  is_active: boolean
  sort_order: number
  created_at: string
  updated_at?: string
}

export interface AdminUiSettings {
  admin_id: string
  display_name: string
  avatar_url: string | null
  updated_at?: string
}

export interface SecureSetting {
  key: string
  value: string
  updated_at?: string
}

export interface NotificationCampaignLog {
  id: string
  campaign_id: string
  event: 'sent' | 'failed' | 'clicked'
  platform: string
  user_id?: string | null
  token_hint?: string | null
  detail?: string | null
  created_at: string
}

interface Relationship {
  foreignKeyName: string
  columns: string[]
  isOneToOne?: boolean
  referencedRelation: string
  referencedColumns: string[]
}

/**
 * Supabase's client expects every table to expose Row, Insert, Update and
 * Relationships. Deriving Insert/Update from Row keeps the hand-maintained
 * schema usable without a codegen step, while Relationships lets embedded
 * selects (e.g. `bookings?select=*,services(*)`) resolve to real types.
 */
// Interfaces (unlike type aliases) do not satisfy Supabase's
// `Row: Record<string, unknown>` constraint. Mapping the keys converts each
// interface into a type literal without losing its fields.
type TableRow<Row> = { [K in keyof Row]: Row[K] }

type TableDef<Row, Rels extends Relationship[] = []> = {
  Row: TableRow<Row>
  Insert: Partial<TableRow<Row>>
  Update: Partial<TableRow<Row>>
  Relationships: Rels
}

/** Views are read-only: Supabase expects no Insert/Update shape for them. */
type ViewDef<Row, Rels extends Relationship[] = []> = {
  Row: TableRow<Row>
  Relationships: Rels
}

export interface Database {
  public: {
    Tables: {
      profiles: TableDef<Profile>
      admins: TableDef<Admin>
      customers: TableDef<Customer>
      workers: TableDef<Worker>
      vehicles: TableDef<Vehicle>
      services: TableDef<Service>
      service_categories: TableDef<ServiceCategory>
      bookings: TableDef<Booking, [
        {
          foreignKeyName: 'bookings_service_id_fkey'
          columns: ['service_id']
          referencedRelation: 'services'
          referencedColumns: ['id']
        },
        {
          foreignKeyName: 'bookings_customer_id_fkey'
          columns: ['customer_id']
          referencedRelation: 'customers'
          referencedColumns: ['id']
        },
        {
          foreignKeyName: 'bookings_worker_id_fkey'
          columns: ['worker_id']
          referencedRelation: 'workers'
          referencedColumns: ['id']
        },
        {
          foreignKeyName: 'bookings_vehicle_id_fkey'
          columns: ['vehicle_id']
          referencedRelation: 'vehicles'
          referencedColumns: ['id']
        },
      ]>
      reviews: TableDef<Review>
      payments: TableDef<Payment>
      subscription_plans: TableDef<SubscriptionPlan>
      subscriptions: TableDef<Subscription, [
        {
          foreignKeyName: 'subscriptions_plan_id_fkey'
          columns: ['plan_id']
          referencedRelation: 'subscription_plans'
          referencedColumns: ['id']
        },
        {
          foreignKeyName: 'subscriptions_customer_id_fkey'
          columns: ['customer_id']
          referencedRelation: 'customers'
          referencedColumns: ['id']
        },
      ]>
      banners: TableDef<Banner>
      coupons: TableDef<Coupon>
      notification_campaigns: TableDef<NotificationCampaign>
      notification_campaign_logs: TableDef<NotificationCampaignLog>
      user_fcm_tokens: TableDef<FcmToken>
      notifications: TableDef<AppNotification>
      settings: TableDef<Settings>
      admin_ui_settings: TableDef<AdminUiSettings>
      secure_settings: TableDef<SecureSetting>
      ad_videos: TableDef<AdVideo>
      ads: TableDef<Ad>
      service_areas: TableDef<ServiceArea>
      logos: TableDef<Logo>
    }
    Views: {
      public_settings: ViewDef<PublicSettings>
    }
    Functions: Record<never, never>
    Enums: Record<never, never>
    CompositeTypes: Record<never, never>
  }
}

