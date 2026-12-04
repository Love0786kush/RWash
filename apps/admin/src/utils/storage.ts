import { supabase } from '../lib/supabase'

const BUCKET = 'rwash-images'

export function storagePathFromUrl(url: string | null | undefined, bucket = BUCKET): string | null {
  if (!url || !/^https?:\/\//i.test(url)) return null
  try {
    const parsed = new URL(url)
    const marker = `/object/public/${bucket}/`
    const index = parsed.pathname.indexOf(marker)
    if (index === -1) return null
    return decodeURIComponent(parsed.pathname.slice(index + marker.length).split('?')[0])
  } catch {
    return null
  }
}

export async function removeStorageImage(url: string | null | undefined): Promise<void> {
  const path = storagePathFromUrl(url)
  if (!path) return
  const { error } = await supabase.storage.from(BUCKET).remove([path])
  if (error) throw error
}
