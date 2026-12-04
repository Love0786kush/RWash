import { supabase } from '../lib/supabase'
import type { Vehicle } from '../types'
import { currentCustomerId } from './ownership'

export const vehicleService = {
  async getMyVehicles(_customerId?: string): Promise<Vehicle[]> {
    const customerId = await currentCustomerId()
    if (!customerId) return []
    const { data, error } = await supabase
      .from('vehicles')
      .select('*')
      .eq('customer_id', customerId)
      .order('is_default', { ascending: false })

    if (error) throw error
    return (data as unknown as Vehicle[]) ?? []
  },

  async addVehicle(vehicle: Partial<Vehicle>): Promise<Vehicle> {
    const customerId = await currentCustomerId()
    if (!customerId) throw new Error('Customer profile not found')

    const { data, error } = await supabase
      .from('vehicles')
      .insert({ ...vehicle, customer_id: customerId } as any)
      .select()
      .single()

    if (error) throw error
    return data as unknown as Vehicle
  },

  async deleteVehicle(id: string): Promise<void> {
    const customerId = await currentCustomerId()
    if (!customerId) throw new Error('Customer profile not found')
    const { error } = await supabase.from('vehicles').delete().eq('id', id).eq('customer_id', customerId)
    if (error) throw error
  },
}
