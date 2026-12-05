import { supabase } from '../lib/supabase'

const ALLOWED: Record<string, { ext: string; magic: (b: Uint8Array) => boolean }> = {
  'image/jpeg': {
    ext: 'jpg',
    magic: (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff,
  },
  'image/png': {
    ext: 'png',
    magic: (b) => b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47,
  },
  'image/webp': {
    ext: 'webp',
    magic: (b) =>
      String.fromCharCode(b[0], b[1], b[2], b[3]) === 'RIFF' &&
      String.fromCharCode(b[8], b[9], b[10], b[11]) === 'WEBP',
  },
}

const MAX_BYTES = 5 * 1024 * 1024

export const uploadService = {
  async uploadImage(
    file: File,
    folder: 'avatars' | 'vehicles' = 'avatars'
  ): Promise<string> {
    const type = ALLOWED[file.type]
    if (!type) throw new Error('Only JPG, PNG and WEBP images are allowed')
    if (!file.size || file.size > MAX_BYTES) throw new Error('Image must be under 5 MB')
    const header = new Uint8Array(await file.slice(0, 12).arrayBuffer())
    if (!type.magic(header)) throw new Error('Invalid image file')

    const fileName = `${folder}/${Date.now()}_${crypto.randomUUID()}.${type.ext}`

    const { data: auth } = await supabase.auth.getUser()
    const uid = auth.user?.id
    if (!uid) throw new Error('Please sign in again to upload images')

    const filePath = `${folder}/${uid}/${fileName.split('/').pop()}`

    const { error: uploadError } = await supabase.storage
      .from('rwash-images')
      .upload(filePath, file, {
        cacheControl: '3600',
        contentType: file.type,
        upsert: false,
      })

    if (uploadError) throw uploadError

    const { data } = supabase.storage
      .from('rwash-images')
      .getPublicUrl(filePath)

    return data.publicUrl
  },
}
