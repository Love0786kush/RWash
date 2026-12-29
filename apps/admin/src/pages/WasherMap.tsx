import React, { useCallback, useEffect, useRef, useState } from 'react'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import { Button } from '@/components/base/buttons/button'
import { Chip } from '@/components/base/badges/chip'
import { washerError, washerService, type WasherLocation } from '../services/washerService'

const card = 'rounded-3xl border border-border-button-default bg-background-primary-default p-4 shadow-xs'

function markerIcon(name: string, onDuty: boolean, photoUrl?: string | null) {
  const initial = (name || 'W').slice(0, 1).toUpperCase()
  const bg = onDuty ? '#16a34a' : '#64748b'
  const dot = `<span style="position:absolute;right:-1px;bottom:-1px;width:12px;height:12px;border-radius:9999px;background:${bg};border:2px solid #ffffff;box-shadow:0 1px 4px rgba(0,0,0,0.35)"></span>`
  const inner = photoUrl
    ? `<img src="${photoUrl}" alt="" style="width:38px;height:38px;border-radius:9999px;object-fit:cover;border:2px solid #ffffff;box-shadow:0 2px 8px rgba(0,0,0,0.35);display:block" />`
    : `<span style="display:flex;align-items:center;justify-content:center;width:38px;height:38px;border-radius:9999px;background:${bg};color:#fff;font-weight:800;font-size:15px;border:2px solid #ffffff;box-shadow:0 2px 8px rgba(0,0,0,0.35)">${initial}</span>`
  return L.divIcon({
    className: '',
    html: `<div style="position:relative;width:38px;height:38px">${inner}${dot}</div>`,
    iconSize: [38, 38],
    iconAnchor: [19, 19],
  })
}

function accuracyLine(l: WasherLocation): string {
  const bits: string[] = []
  if (l.accuracy_m != null) bits.push(`accuracy ±${Math.round(Number(l.accuracy_m))} m`)
  if (l.battery != null) bits.push(`battery ${l.battery}%`)
  if (l.moving) bits.push('moving')
  bits.push(`updated ${new Date(l.updated_at).toLocaleString('en-IN', { dateStyle: 'short', timeStyle: 'short' })}`)
  return bits.join(' · ')
}

/** Every washer on one OpenStreetMap, refreshed live (realtime + manual). */
export const WasherMap: React.FC = () => {
  const [locations, setLocations] = useState<WasherLocation[] | null>(null)
  const [error, setError] = useState('')
  const mapDivRef = useRef<HTMLDivElement | null>(null)
  const mapRef = useRef<L.Map | null>(null)
  const markersRef = useRef<Map<string, L.Marker>>(new Map())

  const load = useCallback(async () => {
    try {
      setLocations(await washerService.locations()); setError('')
    } catch (e) {
      setError(washerError(e))
    }
  }, [])

  useEffect(() => {
    load()
    return washerService.watch('washer-map-live', ['washer_locations', 'staff'], load)
  }, [load])

  useEffect(() => {
    if (!mapDivRef.current || mapRef.current) return
    const map = L.map(mapDivRef.current).setView([26.9124, 75.7873], 12)
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
      maxZoom: 19,
    }).addTo(map)
    mapRef.current = map
    return () => {
      map.remove()
      mapRef.current = null
      markersRef.current.clear()
    }
  }, [])

  useEffect(() => {
    const map = mapRef.current
    if (!map || !locations) return
    const seen = new Set<string>()
    for (const loc of locations) {
      seen.add(loc.washer_id)
      const name = loc.staff?.name ?? 'Washer'
      const photo = loc.staff?.photo_url
      const popup = `${photo ? `<img src="${photo}" alt="" style="width:44px;height:44px;border-radius:9999px;object-fit:cover;float:left;margin-right:8px" />` : ''}<strong>${name}</strong><br/>${loc.staff?.phone ?? ''}<br/>${accuracyLine(loc)}`
      const existing = markersRef.current.get(loc.washer_id)
      if (existing) {
        existing.setLatLng([loc.lat, loc.lng])
        existing.setIcon(markerIcon(name, Boolean(loc.staff?.on_duty), loc.staff?.photo_url))
        existing.getPopup()?.setContent(popup)
      } else {
        const marker = L.marker([loc.lat, loc.lng], { icon: markerIcon(name, Boolean(loc.staff?.on_duty), loc.staff?.photo_url) })
          .bindPopup(popup)
          .addTo(map)
        markersRef.current.set(loc.washer_id, marker)
      }
    }
    for (const [id, marker] of [...markersRef.current.entries()]) {
      if (!seen.has(id)) {
        marker.remove()
        markersRef.current.delete(id)
      }
    }
    if (locations.length > 0 && markersRef.current.size === locations.length) {
      const bounds = L.latLngBounds(locations.map((l) => [l.lat, l.lng] as [number, number]))
      map.fitBounds(bounds.pad(0.2))
    }
  }, [locations])

  return (
    <div className="flex w-full flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="text-caption-1-semibold uppercase tracking-[0.18em] text-text-tertiary">Partnership</p>
          <h1 className="mt-1 text-title-1-semibold text-text-primary">Washer Map</h1>
          <p className="mt-1 text-body-regular text-text-secondary">
            Every washer on one live map. Green = on duty, grey = off duty. Updates automatically as washers move.
          </p>
        </div>
        <Button variant="secondary" onClick={load}>Refresh</Button>
      </div>

      {error && (
        <div role="alert" className="flex items-center justify-between gap-3 rounded-2xl bg-status-rose-background p-4 text-status-rose-text">
          <span>{error}</span><Button variant="secondary" size="small" onClick={load}>Try again</Button>
        </div>
      )}

      <div ref={mapDivRef} className="h-[460px] w-full overflow-hidden rounded-3xl border border-border-button-default" />

      <div className="flex flex-col gap-3">
        <h2 className="text-title-3-semibold text-text-primary">Washers on map ({locations?.length ?? 0})</h2>
        {locations?.length === 0 && (
          <p className={card}>No live location yet. A washer appears here after they sign in to the RWash Partner app and share location.</p>
        )}
        <ul className="flex flex-col gap-3">
          {locations?.map((l) => (
            <li key={l.washer_id} className={`${card} flex flex-wrap items-center gap-3`}>
              <span className="min-w-48 flex-1">
                <span className="block text-body-medium text-text-primary">{l.staff?.name ?? 'Washer'}{l.staff?.phone ? ` · ${l.staff.phone}` : ''}</span>
                <span className="block text-body-2-medium text-text-secondary">{accuracyLine(l)}</span>
              </span>
              <Chip variant="caption" color={l.staff?.on_duty ? 'lime' : 'neutral'}>{l.staff?.on_duty ? 'On duty' : 'Off duty'}</Chip>
              <Button variant="secondary" size="small" onClick={() => mapRef.current?.setView([l.lat, l.lng], 15)}>Show on map</Button>
            </li>
          ))}
        </ul>
      </div>
    </div>
  )
}
