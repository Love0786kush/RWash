import { supabase } from '../lib/supabase'
import type { Booking } from '../types'
import { currentCustomerId } from './ownership'

export const bookingService = {
  async getMyBookings(_customerId?: string): Promise<Booking[]> {
    const customerId = await currentCustomerId()
    if (!customerId) return []
    const { data, error } = await supabase
      .from('bookings')
      .select('*, services!bookings_service_id_fk(*)')
      .eq('customer_id', customerId)
      .order('booking_date', { ascending: false })

    if (error) throw error
    return (data as unknown as Booking[]) ?? []
  },

  async createBooking(booking: Partial<Booking>): Promise<Booking> {
    const customerId = await currentCustomerId()
    if (!customerId) throw new Error('Customer profile not found')

    const { data, error } = await supabase
      .from('bookings')
      .insert({ ...booking, customer_id: customerId } as any)
      .select('*, services!bookings_service_id_fk(*)')
      .single()

    if (error) throw error
    return data as unknown as Booking
  },

  async cancelBooking(id: string, reason?: string): Promise<void> {
    const customerId = await currentCustomerId()
    if (!customerId) throw new Error('Customer profile not found')

    const { error } = await supabase
      .from('bookings')
      .update({
        status: 'Cancelled',
        cancelled_at: new Date().toISOString(),
        cancel_reason: reason || 'Cancelled by customer',
      })
      .eq('id', id)
      .eq('customer_id', customerId)

    if (error) throw error
  },
}
