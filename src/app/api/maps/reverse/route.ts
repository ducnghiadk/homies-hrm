import { NextRequest, NextResponse } from 'next/server'
import { MANAGER_ROLES, requireAuth } from '@/lib/server/auth-helper'

// Đổi tọa độ GPS thành địa chỉ (số nhà, đường, phường, quận, tỉnh) bằng OpenStreetMap Nominatim.
// Có bộ nhớ tạm trong tiến trình để không gọi lại cùng một điểm nhiều lần.
const TIMEOUT_MS = 8000
const CACHE_LIMIT = 500
const cache = new Map<string, { street: string; areaNames: string[]; displayName: string }>()

const AREA_KEYS = [
  'quarter',
  'neighbourhood',
  'suburb',
  'village',
  'hamlet',
  'town',
  'city_district',
  'district',
  'county',
  'municipality',
  'city',
  'state_district',
  'state',
  'province',
]

export async function GET(req: NextRequest) {
  const gate = await requireAuth(req, MANAGER_ROLES)
  if (!gate.ok) return gate.response

  const lat = Number(req.nextUrl.searchParams.get('lat'))
  const lng = Number(req.nextUrl.searchParams.get('lng'))
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) {
    return NextResponse.json({ success: false, error: 'Tọa độ không hợp lệ.' }, { status: 400 })
  }

  const key = `${lat.toFixed(5)},${lng.toFixed(5)}`
  const cached = cache.get(key)
  if (cached) return NextResponse.json({ success: true, data: cached })

  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS)
  try {
    const url =
      `https://nominatim.openstreetmap.org/reverse?format=jsonv2&addressdetails=1&zoom=18` +
      `&accept-language=vi&lat=${lat}&lon=${lng}`
    const res = await fetch(url, {
      signal: controller.signal,
      headers: { 'User-Agent': 'HomiesHRM/1.0 (store address lookup)', Accept: 'application/json' },
      cache: 'no-store',
    })
    if (!res.ok) throw new Error(`HTTP ${res.status}`)
    const json = (await res.json()) as { address?: Record<string, string>; display_name?: string }
    const address = json.address || {}
    const street = [address.house_number, address.road].filter(Boolean).join(' ').trim()
    const areaNames = AREA_KEYS.map(k => address[k]).filter((v): v is string => typeof v === 'string' && v.length > 0)
    const data = { street, areaNames, displayName: json.display_name || '' }

    if (cache.size >= CACHE_LIMIT) cache.delete(cache.keys().next().value as string)
    cache.set(key, data)
    return NextResponse.json({ success: true, data })
  } catch (err) {
    console.warn('[maps/reverse] failed', err instanceof Error ? err.message : err)
    return NextResponse.json(
      { success: false, error: 'Chưa tìm được địa chỉ cho điểm này. Vui lòng chọn địa chỉ bằng tay.' },
      { status: 502 }
    )
  } finally {
    clearTimeout(timer)
  }
}
