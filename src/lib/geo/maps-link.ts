// Đọc tọa độ (vĩ độ, kinh độ) từ link Google Maps hoặc chữ người dùng dán vào.
// Hàm thuần, dùng chung cho trình duyệt và máy chủ.

export interface LatLng {
  lat: number
  lng: number
}

function toLatLng(latRaw: string, lngRaw: string): LatLng | null {
  const lat = Number(latRaw)
  const lng = Number(lngRaw)
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null
  if (Math.abs(lat) > 90 || Math.abs(lng) > 180) return null
  if (lat === 0 && lng === 0) return null
  return { lat: Number(lat.toFixed(6)), lng: Number(lng.toFixed(6)) }
}

const NUM = '(-?\\d{1,3}(?:\\.\\d+)?)'

/**
 * Thứ tự ưu tiên:
 * 1) `!3d<lat>!4d<lng>` — vị trí ghim của địa điểm (chính xác nhất).
 * 2) `q=`, `ll=`, `query=`, `destination=`, `center=` dạng lat,lng.
 * 3) `@lat,lng` — tâm bản đồ.
 * 4) Chữ thường dạng "10.825123, 106.764512".
 */
export function extractCoordinates(input: string): LatLng | null {
  if (!input) return null
  let text = input.trim()
  try {
    text = decodeURIComponent(text)
  } catch {
    // giữ nguyên nếu chuỗi không giải mã được
  }

  const pin = text.match(new RegExp(`!3d${NUM}!4d${NUM}`))
  if (pin) {
    const r = toLatLng(pin[1], pin[2])
    if (r) return r
  }

  const param = text.match(
    new RegExp(`[?&;](?:q|ll|sll|query|destination|daddr|center)=(?:loc:)?\\s*${NUM}\\s*,\\s*${NUM}`)
  )
  if (param) {
    const r = toLatLng(param[1], param[2])
    if (r) return r
  }

  const at = text.match(new RegExp(`@${NUM},${NUM}`))
  if (at) {
    const r = toLatLng(at[1], at[2])
    if (r) return r
  }

  // Chỉ nhận chữ thường khi số có phần thập phân (tránh nhầm số nhà, số điện thoại)
  const plain = text.match(/(-?\d{1,3}\.\d{3,})\s*,\s*(-?\d{1,3}\.\d{3,})/)
  if (plain) return toLatLng(plain[1], plain[2])

  return null
}

const ALLOWED_MAPS_HOSTS = new Set([
  'maps.app.goo.gl',
  'goo.gl',
  'g.co',
  'google.com',
  'www.google.com',
  'maps.google.com',
  'google.com.vn',
  'www.google.com.vn',
  'maps.google.com.vn',
])

/** Chỉ cho phép đi theo link của Google Maps (chống lợi dụng máy chủ gọi địa chỉ lạ). */
export function isAllowedMapsUrl(raw: string): boolean {
  let url: URL
  try {
    url = new URL(raw)
  } catch {
    return false
  }
  if (url.protocol !== 'https:') return false
  if (url.username || url.password || url.port) return false
  return ALLOWED_MAPS_HOSTS.has(url.hostname.toLowerCase())
}

/** Lấy đường link đầu tiên trong đoạn chữ dán vào (Google Maps app hay dán kèm tên quán). */
export function findFirstUrl(text: string): string | null {
  const m = text.match(/https?:\/\/[^\s"'<>]+/)
  return m ? m[0] : null
}

/**
 * Tọa độ có nằm trong khung Việt Nam không (kể cả Hoàng Sa, Trường Sa).
 * Máy chủ đặt ở nước ngoài mở link Google có thể nhận tâm bản đồ theo vị trí máy chủ,
 * nên mọi tọa độ ngoài khung này đều bị loại.
 */
export function isInVietnam(p: LatLng | null | undefined): boolean {
  if (!p) return false
  return p.lat >= 8 && p.lat <= 23.5 && p.lng >= 102 && p.lng <= 117.5
}

/**
 * Lấy tên địa điểm / địa chỉ chữ trong link Google Maps để tìm tọa độ khi link không chứa số.
 * Ví dụ: /maps/place/8B+Nguyễn+Đình+Chiểu,+Tân+Định/... hoặc ?q=8B Nguyễn Đình Chiểu.
 */
export function extractPlaceQuery(raw: string): string | null {
  let url: URL
  try {
    url = new URL(raw)
  } catch {
    return null
  }
  const clean = (s: string) => {
    let t = s.replace(/\+/g, ' ')
    try {
      t = decodeURIComponent(t)
    } catch {
      // giữ nguyên
    }
    t = t.replace(/\s+/g, ' ').trim()
    // bỏ chuỗi chỉ toàn số tọa độ
    if (!t || /^-?\d+(\.\d+)?\s*,\s*-?\d+(\.\d+)?$/.test(t)) return null
    return t.slice(0, 200)
  }
  const place = url.pathname.match(/\/maps\/(?:place|search)\/([^/]+)/)
  if (place) {
    const r = clean(place[1])
    if (r) return r
  }
  for (const key of ['q', 'query', 'destination', 'daddr']) {
    const v = url.searchParams.get(key)
    if (v) {
      const r = clean(v)
      if (r) return r
    }
  }
  return null
}
