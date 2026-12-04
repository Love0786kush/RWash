import { supabase } from '../lib/supabase'

export async function currentCustomerId(): Promise<string | null> {
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return null
  const { data } = await supabase
    .from('customers')
    .select('id')
    .or(`user_id.eq.${user.id},profile_id.eq.${user.id}`)
    .maybeSingle()
  return data?.id || null
}
