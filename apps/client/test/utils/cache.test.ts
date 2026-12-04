import { beforeEach, describe, expect, it, vi } from 'vitest'
import { CACHE_KEYS, clearAllCache, clearCached, getCached, setCached } from '../../src/utils/cache'

describe('cache utils', () => {
  beforeEach(() => {
    localStorage.clear()
  })

  it('stores and reads a value', () => {
    setCached(CACHE_KEYS.SETTINGS, { theme: 'dark' })
    expect(getCached<{ theme: string }>(CACHE_KEYS.SETTINGS)).toEqual({ theme: 'dark' })
  })

  it('returns null for expired values', () => {
    const now = Date.now()
    vi.spyOn(Date, 'now').mockReturnValue(now)
    setCached(CACHE_KEYS.HOME_BANNERS, ['old'], 5)
    vi.spyOn(Date, 'now').mockReturnValue(now + 6 * 60 * 1000)
    expect(getCached(CACHE_KEYS.HOME_BANNERS)).toBeNull()
    vi.restoreAllMocks()
  })

  it('clears a single key and all rwash keys', () => {
    setCached('one', 1)
    setCached('two', 2)
    clearCached('one')
    expect(getCached('one')).toBeNull()
    expect(getCached('two')).toBe(2)
    clearAllCache()
    expect(getCached('two')).toBeNull()
  })
})
