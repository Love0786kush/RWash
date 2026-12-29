import React, { useEffect, useRef, useState } from 'react'
import { RiDeleteBin6Line, RiMapPinLine } from '@remixicon/react'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import { Button } from '@/components/base/buttons/button'
import { IconButton } from '@/components/base/buttons/icon-button'
import { Input } from '@/components/base/input/input'
import { cx } from '@/utils/cx'
import { supabase } from '../lib/supabase'
import { useToast } from '../context/ToastContext'
import { ConfirmDialog } from '../components/ConfirmDialog'
import { Spinner } from '../components/Spinner'

interface ServiceArea {
  id: string
  name: string
  center_lat: number
  center_lng: number
  radius_m: number
  polygon?: { lat: number; lng: number }[] | null
  is_active: boolean
  created_at: string
}

const DEFAULT_CENTER = { lat: 26.9124, lng: 75.7873 } // Jaipur
const MIN_RADIUS = 500
const MAX_RADIUS = 50000

const centerIcon = () =>
  L.divIcon({
    className: '',
    html: '<div style="width:16px;height:16px;border-radius:9999px;background:#2563eb;border:3px solid #ffffff;box-shadow:0 1px 5px rgba(0,0,0,0.45)"></div>',
    iconSize: [16, 16],
    iconAnchor: [8, 8],
  })

export const ServiceArea: React.FC = () => {
  const [areas, setAreas] = useState<ServiceArea[]>([])
  const [loading, setLoading] = useState(true)
  const [name, setName] = useState('')
  const [radiusM, setRadiusM] = useState(5000)
  const [center, setCenter] = useState(DEFAULT_CENTER)
  const [saving, setSaving] = useState(false)
  const [busyId, setBusyId] = useState<string | null>(null)
  const [areaToDelete, setAreaToDelete] = useState<ServiceArea | null>(null)
  const [isConfirmOpen, setIsConfirmOpen] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [mode, setMode] = useState<'circle' | 'polygon'>('circle')
  const [drawing, setDrawing] = useState(false)
  const [polyPoints, setPolyPoints] = useState<{ lat: number; lng: number }[]>([])

  const mapDivRef = useRef<HTMLDivElement | null>(null)
  const mapRef = useRef<L.Map | null>(null)
  const circleRef = useRef<L.Circle | null>(null)
  const markerRef = useRef<L.Marker | null>(null)
  const polyPreviewRef = useRef<L.Polygon | null>(null)
  const pointHandlerRef = useRef<(p: { lat: number; lng: number }) => void>(() => {})
  pointHandlerRef.current = (p) => {
    if (drawing) setPolyPoints((prev) => [...prev, p])
    else setCenter(p)
  }

  const { showToast } = useToast()

  const fetchAreas = async () => {
    setLoading(true)
    try {
      const { data, error } = await (supabase as any)
        .from('service_areas')
        .select('*')
        .order('created_at', { ascending: false })
      if (error) throw error
      setAreas((data as ServiceArea[]) || [])
    } catch (err: any) {
      showToast('Failed to load service areas: ' + err.message, 'error')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    fetchAreas()
    const channel = supabase
      .channel('service-areas-realtime-admin')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'service_areas' }, fetchAreas)
      .subscribe()
    return () => { supabase.removeChannel(channel) }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Map init (ek baar) — OpenStreetMap tiles, click se center set hota hai.
  useEffect(() => {
    if (!mapDivRef.current || mapRef.current) return
    const map = L.map(mapDivRef.current).setView([DEFAULT_CENTER.lat, DEFAULT_CENTER.lng], 12)
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
      maxZoom: 19,
    }).addTo(map)
    markerRef.current = L.marker([DEFAULT_CENTER.lat, DEFAULT_CENTER.lng], { icon: centerIcon() }).addTo(map)
    circleRef.current = L.circle([DEFAULT_CENTER.lat, DEFAULT_CENTER.lng], {
      radius: 5000,
      color: '#2563eb',
      weight: 2,
      fillColor: '#3b82f6',
      fillOpacity: 0.15,
    }).addTo(map)
    map.on('click', (e: L.LeafletMouseEvent) => {
      pointHandlerRef.current({ lat: e.latlng.lat, lng: e.latlng.lng })
    })
    mapRef.current = map
    return () => {
      map.remove()
      mapRef.current = null
      circleRef.current = null
      markerRef.current = null
    }
  }, [])

  // Center / radius badle to map update karo.
  useEffect(() => {
    markerRef.current?.setLatLng([center.lat, center.lng])
    circleRef.current?.setLatLng([center.lat, center.lng])
    circleRef.current?.setRadius(radiusM)
  }, [center, radiusM])

  // Custom drawn shape ka preview.
  useEffect(() => {
    const map = mapRef.current
    if (!map) return
    if (polyPoints.length === 0) {
      if (polyPreviewRef.current) {
        polyPreviewRef.current.remove()
        polyPreviewRef.current = null
      }
      return
    }
    const latlngs = polyPoints.map((p) => [p.lat, p.lng] as [number, number])
    if (polyPreviewRef.current) polyPreviewRef.current.setLatLngs(latlngs)
    else {
      polyPreviewRef.current = L.polygon(latlngs, {
        color: '#2563eb',
        weight: 2,
        fillColor: '#3b82f6',
        fillOpacity: 0.18,
      }).addTo(map)
    }
  }, [polyPoints])

  const locateArea = (area: ServiceArea) => {
    setName(area.name)
    setCenter({ lat: area.center_lat, lng: area.center_lng })
    if (area.polygon && area.polygon.length >= 3) {
      setMode('polygon')
      setDrawing(false)
      setPolyPoints(area.polygon)
      setRadiusM(area.radius_m > 0 ? area.radius_m : 5000)
      mapRef.current?.fitBounds(L.latLngBounds(area.polygon.map((p) => [p.lat, p.lng] as [number, number])))
    } else {
      setMode('circle')
      setDrawing(false)
      setPolyPoints([])
      setRadiusM(area.radius_m)
      mapRef.current?.setView([area.center_lat, area.center_lng], 12)
    }
  }

  const handleSave = async () => {
    if (!name.trim()) {
      showToast('Area ka naam likho (e.g. Jaipur Central)', 'warning')
      return
    }
    const isPolygon = mode === 'polygon'
    if (isPolygon && polyPoints.length < 3) {
      showToast('Custom area ke liye kam se kam 3 points par click karo', 'warning')
      return
    }
    setSaving(true)
    try {
      const centroid = isPolygon
        ? {
            lat: polyPoints.reduce((s, p) => s + p.lat, 0) / polyPoints.length,
            lng: polyPoints.reduce((s, p) => s + p.lng, 0) / polyPoints.length,
          }
        : center
      const { error } = await (supabase as any).from('service_areas').insert([{
        name: name.trim(),
        center_lat: centroid.lat,
        center_lng: centroid.lng,
        radius_m: isPolygon ? 0 : radiusM,
        polygon: isPolygon ? polyPoints : null,
        is_active: true,
      }])
      if (error) throw error
      showToast('Service area save! Website/app isi circle me location use karegi.', 'success')
      setName('')
      if (isPolygon) setPolyPoints([])
      fetchAreas()
    } catch (err: any) {
      showToast('Error saving area: ' + err.message, 'error')
    } finally {
      setSaving(false)
    }
  }

  const toggleActive = async (area: ServiceArea) => {
    setBusyId(area.id)
    try {
      const { error } = await (supabase as any)
        .from('service_areas')
        .update({ is_active: !area.is_active, updated_at: new Date().toISOString() })
        .eq('id', area.id)
      if (error) throw error
      showToast(area.is_active ? 'Area band kar diya' : 'Area live kar diya', 'success')
      fetchAreas()
    } catch (err: any) {
      showToast('Failed: ' + err.message, 'error')
    } finally {
      setBusyId(null)
    }
  }

  const handleDelete = async () => {
    if (!areaToDelete) return
    setDeleting(true)
    try {
      const { error } = await (supabase as any).from('service_areas').delete().eq('id', areaToDelete.id)
      if (error) throw error
      showToast('Area deleted!', 'success')
      setIsConfirmOpen(false)
      setAreaToDelete(null)
      fetchAreas()
    } catch (err: any) {
      showToast('Failed to delete: ' + err.message, 'error')
    } finally {
      setDeleting(false)
    }
  }

  return (
    <div className="flex flex-col gap-6">
      {/* Header */}
      <div className="flex flex-col gap-1 animate-fade-in">
        <h1 className="text-title-1-semibold text-text-primary">Service Area</h1>
        <p className="text-body-2-regular text-text-secondary">
          Map par click karke center set karo, circle ka size matlab kitni door tak service milegi.
          Website aur app isi area ke andar ki location use karegi.
        </p>
      </div>

      {/* Draw card */}
      <div className="flex flex-col gap-4 rounded-3xl border border-border-button-default bg-background-primary-default p-5">
        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant={mode === 'circle' ? 'primary' : 'secondary'}
            onClick={() => { setMode('circle'); setDrawing(false); setPolyPoints([]) }}
          >
            Circle Area
          </Button>
          <Button
            type="button"
            variant={mode === 'polygon' ? 'primary' : 'secondary'}
            onClick={() => { setMode('polygon'); setDrawing(true); setPolyPoints([]) }}
          >
            Custom Draw
          </Button>
          {mode === 'polygon' && (
            <>
              <span className="text-body-2-regular text-text-secondary">
                Points: {polyPoints.length}
                {drawing ? ' — map par click karke area banao, phir Finish Drawing dabao' : ' — drawing band hai, naam deke Save karo'}
              </span>
              {drawing ? (
                <Button
                  type="button"
                  variant="secondary"
                  onClick={() => {
                    if (polyPoints.length < 3) {
                      showToast('Kam se kam 3 points chahiye shape banane ke liye', 'warning')
                      return
                    }
                    setDrawing(false)
                    showToast('Drawing complete — ab naam deke Save karo', 'success')
                  }}
                >
                  Finish Drawing
                </Button>
              ) : (
                <Button type="button" variant="secondary" onClick={() => setDrawing(true)}>
                  Draw phir se
                </Button>
              )}
              <Button
                type="button"
                variant="secondary"
                onClick={() => { setPolyPoints([]); setDrawing(true) }}
              >
                Clear Points
              </Button>
            </>
          )}
        </div>

        <div className="flex flex-col gap-4 md:flex-row md:items-end">
          <div className="min-w-0 flex-1">
            <Input
              label="Area ka naam"
              isRequired
              value={name}
              onChange={setName}
              placeholder="e.g. Jaipur Central"
            />
          </div>
          <div className="flex w-full flex-col gap-2 md:w-72">
            {mode === 'circle' ? (
              <>
                <p className="text-body-medium text-text-primary">
                  Circle radius: <span className="font-semibold">{(radiusM / 1000).toFixed(1)} km</span>
                </p>
                <input
                  type="range"
                  min={MIN_RADIUS}
                  max={MAX_RADIUS}
                  step={250}
                  value={radiusM}
                  onChange={(e) => setRadiusM(Number(e.target.value))}
                  className="w-full"
                  aria-label="Service area radius in metres"
                />
                <p className="text-caption-1-regular text-text-tertiary">
                  Center: {center.lat.toFixed(5)}, {center.lng.toFixed(5)}
                </p>
              </>
            ) : (
              <>
                <p className="text-body-medium text-text-primary">
                  Custom shape: <span className="font-semibold">{polyPoints.length} points</span>
                </p>
                <p className="text-caption-1-regular text-text-tertiary">
                  Map par ghumte hue outline banao — aakhri point pehle point se khud jud jayega.
                </p>
              </>
            )}
          </div>
          <Button onClick={handleSave} disabled={saving || loading}>
            {saving ? <><Spinner size="small" /> Saving...</> : 'Save Area'}
          </Button>
        </div>

        <div ref={mapDivRef} className="h-[420px] w-full overflow-hidden rounded-2lg border border-border-button-default" />

        <p className="text-caption-1-regular text-text-tertiary">
          Map par kahin bhi click karo — center wahin shift ho jayega aur circle uske hisaab se banega.
          Map: OpenStreetMap.
        </p>
      </div>

      {/* Saved areas */}
      <div className="flex flex-col gap-3">
        <h2 className="text-title-3-semibold text-text-primary">Saved Areas</h2>
        {loading ? (
          <div className="flex items-center justify-center py-10">
            <Spinner size="large" />
          </div>
        ) : areas.length === 0 ? (
          <div className="flex flex-col items-center gap-3 rounded-3xl border border-border-button-default bg-background-primary-default p-10 text-center">
            <RiMapPinLine className="size-10 text-text-tertiary" aria-hidden />
            <p className="text-body-medium text-text-primary">Abhi koi service area nahi hai</p>
            <p className="max-w-md text-body-2-regular text-text-secondary">
              Upar map par circle bana ke "Save Area" dabao. Jab tak koi area live nahi hai,
              website/app sab locations accept karegi.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {areas.map((area) => (
              <div
                key={area.id}
                className="flex flex-col gap-2 rounded-3xl border border-border-button-default bg-background-primary-default p-5 shadow-xs transition-shadow hover:shadow-md"
              >
                <div className="flex items-center gap-2">
                  <h3 className="min-w-0 flex-1 truncate text-body-medium text-text-primary">{area.name}</h3>
                  <span
                    className={cx(
                      'inline-flex shrink-0 items-center gap-1.5 rounded-full border border-border-button-default px-2.5 py-1 text-caption-1-semibold',
                      area.is_active ? 'text-text-primary' : 'text-text-tertiary',
                    )}
                  >
                    <span className={cx('size-2 rounded-full bg-accent-500', !area.is_active && 'opacity-40')} aria-hidden />
                    {area.is_active ? 'Live' : 'Band'}
                  </span>
                </div>
                <p className="text-body-2-regular text-text-secondary">
                  {area.polygon && area.polygon.length >= 3
                    ? `Custom Area · ${area.polygon.length} points`
                    : `Radius: ${(area.radius_m / 1000).toFixed(1)} km`}
                  {' · '}{area.center_lat.toFixed(4)}, {area.center_lng.toFixed(4)}
                </p>
                <div className="flex items-center gap-2 pt-1">
                  <Button variant="secondary" onClick={() => locateArea(area)}>
                    Map par dikhao
                  </Button>
                  <span className="flex-1" />
                  <Button
                    variant="secondary"
                    disabled={busyId === area.id}
                    onClick={() => toggleActive(area)}
                  >
                    {area.is_active ? 'Band karo' : 'Live karo'}
                  </Button>
                  <IconButton
                    icon={RiDeleteBin6Line}
                    size="small"
                    aria-label={`Delete ${area.name}`}
                    onClick={() => {
                      setAreaToDelete(area)
                      setIsConfirmOpen(true)
                    }}
                  />
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Delete Confirm */}
      <ConfirmDialog
        isOpen={isConfirmOpen}
        title="Delete Service Area?"
        message={`"${areaToDelete?.name}" delete ho jayega. App/website us circle ko service area nahi manegi.`}
        onConfirm={handleDelete}
        onCancel={() => { setIsConfirmOpen(false); setAreaToDelete(null) }}
        isLoading={deleting}
      />
    </div>
  )
}
