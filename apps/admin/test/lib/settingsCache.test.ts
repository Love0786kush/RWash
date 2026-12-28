// test/lib/settingsCache.test.ts
import { describe, it, expect, vi, beforeEach } from 'vitest'

const { mockSupabase } = vi.hoisted(() => ({
  mockSupabase: {
    from: vi.fn(),
  },
}))

vi.mock('../../src/lib/supabase', () => ({
  supabase: mockSupabase,
}))

import { getSettings, clearSettingsCache } from '../../src/lib/settingsCache'

const chain = (result: { data: any; error: any }) => ({
  select: vi.fn().mockReturnThis(),
  eq: vi.fn().mockReturnThis(),
  maybeSingle: vi.fn().mockResolvedValue(result),
})

const publicRow = {
  id: 1,
  business_name: 'RWash',
  logo_url: 'https://example.test/logo.png',
  social_links: { theme_color: 'SkyBlue' },
}

beforeEach(() => {
  vi.clearAllMocks()
  clearSettingsCache()
})

describe('getSettings', () => {
  it('returns the full settings row for an admin session', async () => {
    mockSupabase.from.mockReturnValue(chain({ data: { id: 1, business_name: 'RWash', phone_number: '999' }, error: null }))

    const row = await getSettings()

    expect(mockSupabase.from).toHaveBeenCalledWith('settings')
    expect(row?.phone_number).toBe('999')
  })

  it('falls back to the public view when settings is not readable', async () => {
    mockSupabase.from.mockImplementation((table: string) =>
      table === 'settings'
        ? chain({ data: null, error: { message: '401 unauthorized' } })
        : chain({ data: publicRow, error: null }),
    )

    const row = await getSettings()

    expect(mockSupabase.from).toHaveBeenCalledWith('public_settings')
    expect(row?.business_name).toBe('RWash')
    expect(row?.logo_url).toBe(publicRow.logo_url)
  })

  it('does not let the public fallback shadow the admin row', async () => {
    mockSupabase.from.mockImplementation((table: string) =>
      table === 'settings'
        ? chain({ data: null, error: { message: '401 unauthorized' } })
        : chain({ data: publicRow, error: null }),
    )
    await getSettings()

    mockSupabase.from.mockReset()
    mockSupabase.from.mockReturnValue(chain({ data: { id: 1, business_name: 'RWash', phone_number: '999' }, error: null }))

    const row = await getSettings()

    expect(mockSupabase.from).toHaveBeenCalledWith('settings')
    expect(row?.phone_number).toBe('999')
  })
})
