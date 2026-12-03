import { NextRequest, NextResponse } from 'next/server'
import { MANAGER_ROLES, requireAuth } from '@/lib/server/auth-helper'
import { extractCoordinates, findFirstUrl, isAllowedMapsUrl } from '@/lib/geo/maps-link'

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

export async function POST(req: NextRequest) {
  const gate = await requireAuth(req, MANAGER_ROLES)
  if (!gate.ok) return gate.response

  let body: { url?: unknown }
  try {
    body = await req.json()
  } catch {
    return NextResponse.json({ success: false, error: 'Dữ liệu gửi lên không hợp lệ.' }, { status: 400 })
  }
  const raw = typeof body.url === 'string' ? body.url.slice(0, 2000) : ''
  const start = findFirstUrl(raw)
  if (!start || !isAllowedMapsUrl(start)) {
    return NextResponse.json(
      { success: false, error: 'Chỉ nhận link Google Maps (bắt đầu bằng https://maps.app.goo.gl/ hoặc https://www.google.com/maps).' },
      { status: 400 }
    )
  }

  const direct = extractCoordinates(start)
  if (direct) return NextResponse.json({ success: true, data: direct })

  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS)
  try {
    let current = start
    for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
      const res = await fetchStep(current, controller.signal)
      const location = res.headers.get('location')

      if (res.status >= 300 && res.status < 400 && location) {
        const next = new URL(location, current).toString()
        const fromLink = extractCoordinates(next)
        if (fromLink) return NextResponse.json({ success: true, data: fromLink })
        if (!isAllowedMapsUrl(next)) break
        current = next
        continue
      }

      // Trang cuối: tìm tọa độ trong nội dung (ảnh bản đồ thu nhỏ có "center=lat,lng")
      if (res.ok) {
        const html = (await res.text()).slice(0, MAX_BODY_CHARS).replace(/&amp;/g, '&')
        const fromPage = extractCoordinates(html.match(/staticmap\?[^"'\s]*/)?.[0] || '') || extractCoordinates(html.match(/\/maps\/[^"'\s]*@-?\d[^"'\s]*/)?.[0] || '')
        if (fromPage) return NextResponse.json({ success: true, data: fromPage })
      }
      break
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
