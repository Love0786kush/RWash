// OpenStreetMap helpers — reverse geocoding + address search via Nominatim.
// No API key needed. Usage stays within Nominatim's fair-use expectations:
// light queries from user interaction only, results cached by the browser fetch.

export interface ReverseGeocodeResult {
  /** Short label for compact UI, e.g. "Jaipur, Rajasthan". */
  label: string
  /** Full display address for forms. */
  fullAddress: string
}

export interface AddressSuggestion {
  label: string
  lat: number
  lon: number
}

export interface ServiceAreaPoint {
  center_lat: number
  center_lng: number
  radius_m: number
  /** Custom drawn shape (ring of points). When present it wins over the circle. */
  polygon?: { lat: number; lng: number }[] | null
}

const NOMINATIM = 'https://nominatim.openstreetmap.org'

/** lat/lng -> OSM display address. Returns null on failure. */
export async function reverseGeocode(lat: number, lng: number): Promise<ReverseGeocodeResult | null> {
  try {
    const res = await fetch(
      `${NOMINATIM}/reverse?format=jsonv2&addressdetails=1&accept-language=en&lat=${lat}&lon=${lng}`,
      { headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(8000) },
    )
    const data = await res.json().catch(() => null)
    if (!data?.display_name) return null
    const addr = data.address || {}
    const locality = addr.city || addr.town || addr.village || addr.suburb || addr.county || ''
    const label =
      [locality, addr.state].filter(Boolean).join(', ') ||
      String(data.display_name).split(',').slice(0, 2).join(',').trim()
    return { label, fullAddress: String(data.display_name) }
  } catch {
    return null
  }
}

/** Free-text address search (India first). Empty array on failure. */
export async function searchAddresses(query: string): Promise<AddressSuggestion[]> {
  const q = query.trim()
  if (q.length < 3) return []
  try {
    const res = await fetch(
      `${NOMINATIM}/search?format=jsonv2&addressdetails=1&accept-language=en&countrycodes=in&limit=5&q=${encodeURIComponent(q)}`,
      { headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(8000) },
    )
    const data = await res.json().catch(() => null)
    if (!Array.isArray(data)) return []
    return data
      .map((row: any) => ({
        label: String(row.display_name || ''),
        lat: Number(row.lat),
        lon: Number(row.lon),
      }))
      .filter((s) => s.label && Number.isFinite(s.lat) && Number.isFinite(s.lon))
  } catch {
    return []
  }
}

/** Great-circle distance between two points, in metres. */
export function distanceMeters(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371000
  const toRad = (d: number) => (d * Math.PI) / 180
  const dLat = toRad(lat2 - lat1)
  const dLng = toRad(lng2 - lng1)
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2)
  return 2 * R * Math.asin(Math.sqrt(a))
}

/** Ray-casting point-in-polygon test. Ring points are { lat, lng }. */
export function pointInPolygon(lat: number, lng: number, polygon: { lat: number; lng: number }[]): boolean {
  if (polygon.length < 3) return false
  let inside = false
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const xi = polygon[i].lng
    const yi = polygon[i].lat
    const xj = polygon[j].lng
    const yj = polygon[j].lat
    const crosses = yi > lat !== yj > lat && lng < ((xj - xi) * (lat - yi)) / (yj - yi) + xi
    if (crosses) inside = !inside
  }
  return inside
}

/** True when the point falls inside at least one area. No areas = always true. */
export function isInsideAnyArea(lat: number, lng: number, areas: ServiceAreaPoint[]): boolean {
  if (!areas.length) return true
  return areas.some((a) =>
    a.polygon && a.polygon.length >= 3
      ? pointInPolygon(lat, lng, a.polygon)
      : distanceMeters(lat, lng, a.center_lat, a.center_lng) <= a.radius_m,
  )
}
