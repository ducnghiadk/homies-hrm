import { NextRequest, NextResponse } from 'next/server'
import { MANAGER_ROLES, requireAuth } from '@/lib/server/auth-helper'
import { extractCoordinates, extractPlaceQuery, findFirstUrl, isAllowedMapsUrl, isInVietnam, type LatLng } from '@/lib/geo/maps-link'

// Mở link Google Maps rút gọn (maps.app.goo.gl/...) để lấy tọa độ cửa hàng.
// Chỉ đi theo link của Google (danh sách cho phép ở mỗi bước chuyển hướng).
const MAX_REDIRECTS = 6
const MAX_BODY_CHARS = 600_000
const TIMEOUT_MS = 8000

async function fetchStep(url: string, signal: AbortSignal): Promise<Response> {
  return fetch(url, {
    method: 'GET',
    redirect: 'manual',
    signal,
    headers: {
      'User-Agent': 'Mozilla/5.0 (compatible; HomiesHRM/1.0)',
      'Accept-Language': 'vi,en;q=0.8',
    },
    cache: 'no-store',
  })
}

// Tìm tọa độ theo tên địa điểm trong link, chỉ trong Việt Nam (khi link không chứa số tọa độ).
async function searchPlaceInVietnam(query: string, signal: AbortSignal): Promise<LatLng | null> {
  const q = /vi[eệ]t\s*nam/i.test(query) ? query : `${query}, Việt Nam`
  const res = await fetch(
    `https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&countrycodes=vn&accept-language=vi&q=${encodeURIComponent(q)}`,
    { signal, headers: { 'User-Agent': 'HomiesHRM/1.0 (store address lookup)' }, cache: 'no-store' }
  )
  if (!res.ok) return null
  const data = await res.json().catch(() => null)
  if (!Array.isArray(data) || data.length === 0) return null
  const p = { lat: Number(Number(data[0].lat).toFixed(6)), lng: Number(Number(data[0].lon).toFixed(6)) }
  return isInVietnam(p) ? p : null
}

const vnOnly = (p: LatLng | null) => (isInVietnam(p) ? p : null)

export async function POST(req: NextRequest) {
  const gate = await requireAuth(req, MANAGER_ROLES)
  if (!gate.ok) return gate.response

  let body: { url?: unknown; address?: unknown }
  try {
    body = await req.json()
  } catch {
    return NextResponse.json({ success: false, error: 'Dữ liệu gửi lên không hợp lệ.' }, { status: 400 })
  }
  // Dán địa chỉ chữ (không có link): tìm thẳng trong Việt Nam
  const address = typeof body.address === 'string' ? body.address.replace(/\s+/g, ' ').trim().slice(0, 200) : ''
  if (address && typeof body.url !== 'string') {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), TIMEOUT_MS)
    try {
      const found = await searchPlaceInVietnam(address, controller.signal)
      if (found) return NextResponse.json({ success: true, data: { ...found, approximate: true, query: address } })
    } catch (err) {
      console.warn('[maps/resolve] address search failed', err instanceof Error ? err.message : err)
    } finally {
      clearTimeout(timer)
    }
    return NextResponse.json(
      { success: false, error: 'Không tìm thấy địa chỉ này trong Việt Nam. Hãy ghi rõ hơn (thêm phường, quận, thành phố) hoặc dán link Google Maps.' },
      { status: 422 }
    )
  }

  const raw = typeof body.url === 'string' ? body.url.slice(0, 2000) : ''
  const start = findFirstUrl(raw)
  if (!start || !isAllowedMapsUrl(start)) {
    return NextResponse.json(
      { success: false, error: 'Chỉ nhận link Google Maps (bắt đầu bằng https://maps.app.goo.gl/ hoặc https://www.google.com/maps).' },
      { status: 400 }
    )
  }

  const direct = vnOnly(extractCoordinates(start))
  if (direct) return NextResponse.json({ success: true, data: direct })

  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS)
  let placeQuery = extractPlaceQuery(start)
  try {
    let current = start
    for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
      const res = await fetchStep(current, controller.signal)
      const location = res.headers.get('location')

      if (res.status >= 300 && res.status < 400 && location) {
        const next = new URL(location, current).toString()
        placeQuery = extractPlaceQuery(next) || placeQuery
        const fromLink = vnOnly(extractCoordinates(next))
        if (fromLink) return NextResponse.json({ success: true, data: fromLink })
        if (!isAllowedMapsUrl(next)) break
        current = next
        continue
      }

      // Trang cuối: chỉ nhận vị trí ghim (!3d!4d) có trong trang và nằm ở Việt Nam.
      // Không dùng tâm bản đồ/ảnh thu nhỏ: máy chủ ở nước ngoài sẽ nhận tâm theo vị trí máy chủ.
      if (res.ok) {
        const html = (await res.text()).slice(0, MAX_BODY_CHARS).replace(/&amp;/g, '&')
        const pinMatch = html.match(/!3d-?\d{1,3}\.\d+!4d-?\d{1,3}\.\d+/)
        const fromPage = vnOnly(extractCoordinates(pinMatch?.[0] || ''))
        if (fromPage) return NextResponse.json({ success: true, data: fromPage })
      }
      break
    }

    // Link không chứa tọa độ Việt Nam: tìm theo tên địa điểm/địa chỉ trong link
    if (placeQuery) {
      const found = await searchPlaceInVietnam(placeQuery, controller.signal)
      if (found) {
        return NextResponse.json({ success: true, data: { ...found, approximate: true, query: placeQuery } })
      }
    }
  } catch (err) {
    console.warn('[maps/resolve] failed', err instanceof Error ? err.message : err)
  } finally {
    clearTimeout(timer)
  }

  return NextResponse.json(
    {
      success: false,
      error:
        'Không đọc được tọa độ từ link này. Cách chắc chắn: mở Google Maps, nhấn giữ đúng vị trí quán cho tới khi hiện ghim đỏ, bấm vào dãy số tọa độ để sao chép rồi dán vào đây.',
    },
    { status: 422 }
  )
}
