// Ghép tên địa danh (từ bản đồ) vào danh sách Tỉnh / Quận / Phường có sẵn của ứng dụng.
// Hàm thuần, dùng được ở trình duyệt và có test.

export interface AddressOptionProvince {
  id: string
  name: string
  districts: { id: string; name: string; wards: string[] }[]
}

export interface ReverseAddressParts {
  /** Số nhà + tên đường, ví dụ "49 Hồ Bá Phấn" */
  street?: string
  /** Mọi tên hành chính bản đồ trả về (phường, quận, thành phố, tỉnh...) */
  areaNames: string[]
}

export interface AddressMatch {
  provinceId: string | null
  districtId: string | null
  wardName: string | null
  street: string
}

type AreaType = 'tp' | 'tinh' | 'quan' | 'huyen' | 'thixa' | 'phuong' | 'xa' | 'thitran' | null

const PREFIXES: [RegExp, AreaType][] = [
  [/^(thanh pho|tp\.?)\s+/, 'tp'],
  [/^tinh\s+/, 'tinh'],
  [/^quan\s+/, 'quan'],
  [/^huyen\s+/, 'huyen'],
  [/^thi xa\s+/, 'thixa'],
  [/^thi tran\s+/, 'thitran'],
  [/^phuong\s+/, 'phuong'],
  [/^xa\s+/, 'xa'],
]

export function normalizeAreaName(raw: string): { type: AreaType; core: string } {
  let text = (raw || '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .replace(/[.,]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  // "tp. ho chi minh" -> dấu chấm đã thành khoảng trắng
  let type: AreaType = null
  for (const [re, t] of PREFIXES) {
    if (re.test(text)) {
      type = t
      text = text.replace(re, '').trim()
      break
    }
  }
  // Số có số 0 đứng đầu: "Phường 01" = "Phường 1"
  if (/^\d+$/.test(text)) text = String(Number(text))
  return { type, core: text }
}

function sameArea(candidate: string, option: string): boolean {
  const a = normalizeAreaName(candidate)
  const b = normalizeAreaName(option)
  if (!a.core || a.core !== b.core) return false
  // "Phường 1" không được ghép với "Quận 1"
  if (a.type && b.type && a.type !== b.type) {
    const cityLike = new Set<AreaType>(['tp', 'tinh'])
    if (!(cityLike.has(a.type) && cityLike.has(b.type))) return false
  }
  return true
}

export function matchVietnamAddress(parts: ReverseAddressParts, provinces: AddressOptionProvince[]): AddressMatch {
  const names = parts.areaNames.filter(Boolean)
  const result: AddressMatch = { provinceId: null, districtId: null, wardName: null, street: (parts.street || '').trim() }

  const province = provinces.find(p => names.some(n => sameArea(n, p.name)))
  if (!province) return result
  result.provinceId = province.id

  const district = province.districts.find(d => names.some(n => sameArea(n, d.name)))
  if (!district) return result
  result.districtId = district.id

  const ward = district.wards.find(w => names.some(n => sameArea(n, w)))
  if (ward) result.wardName = ward
  return result
}
