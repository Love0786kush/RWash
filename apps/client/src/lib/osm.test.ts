import { describe, it, expect } from 'vitest'
import { distanceMeters, isInsideAnyArea, pointInPolygon } from './osm'

const square = [
  { lat: 26.9, lng: 75.78 },
  { lat: 26.9, lng: 75.8 },
  { lat: 26.92, lng: 75.8 },
  { lat: 26.92, lng: 75.78 },
]

describe('pointInPolygon', () => {
  it('inside the square is true', () => {
    expect(pointInPolygon(26.91, 75.79, square)).toBe(true)
  })

  it('outside the square is false', () => {
    expect(pointInPolygon(26.95, 75.79, square)).toBe(false)
    expect(pointInPolygon(26.91, 75.7, square)).toBe(false)
  })

  it('fewer than 3 points never contains', () => {
    expect(pointInPolygon(26.91, 75.79, square.slice(0, 2))).toBe(false)
  })
})

describe('isInsideAnyArea', () => {
  it('no areas means everywhere allowed', () => {
    expect(isInsideAnyArea(0, 0, [])).toBe(true)
  })

  it('circle area contains nearby point only', () => {
    const areas = [{ center_lat: 26.9124, center_lng: 75.7873, radius_m: 5000, polygon: null }]
    expect(isInsideAnyArea(26.92, 75.79, areas)).toBe(true)
    expect(isInsideAnyArea(27.2, 76.2, areas)).toBe(false)
  })

  it('polygon wins over circle distance', () => {
    const areas = [{ center_lat: 0, center_lng: 0, radius_m: 1, polygon: square }]
    expect(isInsideAnyArea(26.91, 75.79, areas)).toBe(true)
    expect(isInsideAnyArea(26.95, 75.79, areas)).toBe(false)
  })
})

describe('distanceMeters', () => {
  it('zero for same point', () => {
    expect(distanceMeters(26.9124, 75.7873, 26.9124, 75.7873)).toBe(0)
  })

  it('Jaipur to nearby point is a few km', () => {
    const d = distanceMeters(26.9124, 75.7873, 26.95, 75.82)
    expect(d).toBeGreaterThan(3000)
    expect(d).toBeLessThan(8000)
  })
})
