// Doorstep address picker — OpenStreetMap (Nominatim) powered.
//
// The field is the shared Input, so it lines up with every other form
// control in the app. Typing an address shows OSM suggestions; "Use current
// location" auto-fetches the GPS pin and reverse-geocodes it. When admin has
// drawn service-area circles, a pin outside every circle gets a warning.

import React, { useEffect, useRef, useState } from 'react'
import { MapPin, CheckCircle2 } from 'lucide-react'
import { Button } from './ui/button'
import { Input } from './ui/input'
import { Label } from './ui/input'
import { supabase } from '../lib/supabase'
import {
  isInsideAnyArea,
  reverseGeocode,
  searchAddresses,
  type AddressSuggestion,
  type ServiceAreaPoint,
} from '../lib/osm'

interface LocationPickerProps {
  address: string;
  setAddress?: (val: string) => void;
  latitude?: number | null;
  setLatitude?: (val: number | null) => void;
  longitude?: number | null;
  setLongitude?: (val: number | null) => void;
  onLocationSelect?: (addr: string, lat: number | null, lng: number | null) => void;
}

export const LocationPicker: React.FC<LocationPickerProps> = ({
  address,
  setAddress,
  latitude = null,
  setLatitude,
  longitude = null,
  setLongitude,
  onLocationSelect
}) => {
  const [locating, setLocating] = useState(false)
  const [locationError, setLocationError] = useState<string | null>(null)
  const [suggestions, setSuggestions] = useState<AddressSuggestion[]>([])
  const [areas, setAreas] = useState<ServiceAreaPoint[]>([])
  const searchTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const autoTriedRef = useRef(false)

  const updateAddr = (val: string) => {
    if (setAddress) setAddress(val)
    if (onLocationSelect) onLocationSelect(val, latitude, longitude)
  }

  const updateCoords = (lat: number | null, lng: number | null) => {
    if (setLatitude) setLatitude(lat)
    if (setLongitude) setLongitude(lng)
    if (onLocationSelect) onLocationSelect(address, lat, lng)
  }

  const handleGetCurrentLocation = () => {
    setLocationError(null)

    if (!navigator.geolocation) {
      setLocationError('Geolocation is not supported by your browser. Please type your address manually.')
      return
    }

    setLocating(true)
    navigator.geolocation.getCurrentPosition(
      async (position) => {
        const lat = position.coords.latitude
        const lng = position.coords.longitude
        updateCoords(lat, lng)

        try {
          const geo = await reverseGeocode(lat, lng)
          if (geo) {
            updateAddr(geo.fullAddress)
          } else {
            updateAddr(`Doorstep Location (${lat.toFixed(4)}, ${lng.toFixed(4)})`)
            setLocationError('Address lookup is unavailable right now — coordinates were saved. Please refine the address manually.')
          }
        } catch {
          updateAddr(`Doorstep Location (${lat.toFixed(4)}, ${lng.toFixed(4)})`)
          setLocationError('Address lookup is unavailable right now — coordinates were saved. Please refine the address manually.')
        } finally {
          setLocating(false)
        }
      },
      (error) => {
        console.error('Geolocation error:', error)
        setLocationError('Could not detect your location. Please type your address manually.')
        setLocating(false)
      },
      { enableHighAccuracy: true, timeout: 10000 }
    )
  }

  // Auto-fetch: picker khulte hi current location try karo (browser permission
  // prompt aayega). Address/coords pehle se hain to dobara nahi poochta.
  useEffect(() => {
    if (autoTriedRef.current) return
    autoTriedRef.current = true
    if (!address && latitude == null && longitude == null) handleGetCurrentLocation()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Admin-drawn service areas (circles) — outside warning ke liye.
  useEffect(() => {
    let active = true
    ;(async () => {
      const { data } = await (supabase as any)
        .from('service_areas')
        .select('center_lat, center_lng, radius_m, polygon')
        .eq('is_active', true)
        .limit(50)
      if (active) setAreas(((data as ServiceAreaPoint[]) || []).filter((a) => Number.isFinite(a.center_lat)))
    })()
    return () => {
      active = false
    }
  }, [])

  const outsideArea =
    areas.length > 0 && latitude != null && longitude != null && !isInsideAnyArea(latitude, longitude, areas)

  /** OSM address suggestions as the user types (debounced). */
  const handleAddressChange = (val: string) => {
    updateAddr(val)
    if (searchTimer.current) clearTimeout(searchTimer.current)
    if (val.trim().length < 3) {
      setSuggestions([])
      return
    }
    searchTimer.current = setTimeout(async () => {
      setSuggestions(await searchAddresses(val))
    }, 450)
  }

  const pickSuggestion = (s: AddressSuggestion) => {
    setSuggestions([])
    setLocationError(null)
    if (setLatitude) setLatitude(s.lat)
    if (setLongitude) setLongitude(s.lon)
    if (setAddress) setAddress(s.label)
    if (onLocationSelect) onLocationSelect(s.label, s.lat, s.lon)
  }

  return (
    <div className="space-y-3 text-left">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Label htmlFor="doorstep-address" className="mb-0 flex items-center gap-1.5">
          <MapPin className="h-3.5 w-3.5 text-[var(--theme-p,#1E293B)]" aria-hidden="true" />
          Doorstep service address
        </Label>

        <Button
          type="button"
          size="sm"
          variant="ghost"
          onClick={handleGetCurrentLocation}
          isLoading={locating}
        >
          {locating ? 'Detecting location' : 'Use current location'}
        </Button>
      </div>

      <div className="relative">
        <Input
          id="doorstep-address"
          type="text"
          value={address}
          onChange={(e) => handleAddressChange(e.target.value)}
          onBlur={() => {
            // Small delay so a suggestion click (mousedown) lands first.
            setTimeout(() => setSuggestions([]), 180)
          }}
          placeholder="Enter House No, Street, Apartment, City for Doorstep Detailing..."
          autoComplete="off"
        />
        {suggestions.length > 0 && (
          <ul className="absolute inset-x-0 top-full z-20 mt-1 max-h-56 overflow-auto rounded-xl border border-[var(--theme-border,#E2E8F0)] bg-[var(--theme-card,#fff)] py-1 shadow-lg">
            {suggestions.map((s, i) => (
              <li key={`${s.lat}-${s.lon}-${i}`}>
                <button
                  type="button"
                  onClick={() => pickSuggestion(s)}
                  className="flex w-full items-start gap-2 px-3 py-2 text-left text-xs font-semibold text-[var(--theme-text,#0F172A)] transition-colors hover:bg-[color-mix(in_srgb,var(--theme-p,#1E293B)_8%,transparent)]"
                >
                  <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--theme-p,#1E293B)]" aria-hidden="true" />
                  <span className="line-clamp-2">{s.label}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      {locationError && (
        <p className="text-[10px] font-bold text-amber-600 dark:text-amber-400 leading-relaxed">
          {locationError}
        </p>
      )}

      {latitude && longitude && (
        <p className="flex items-center gap-1.5 text-[10px] font-bold text-emerald-600 dark:text-emerald-400">
          <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
          <span>GPS pin locked: {latitude.toFixed(5)}, {longitude.toFixed(5)}</span>
        </p>
      )}

      {outsideArea && (
        <p className="text-[10px] font-bold text-amber-600 dark:text-amber-400 leading-relaxed">
          Service is not available at this location yet — we are expanding to your area soon.
        </p>
      )}
    </div>
  )
}
