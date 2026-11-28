/**
 * Mẫu ca mặc định trên máy chủ (`db.shift_templates`) — hàm thuần, có test.
 *
 * Khi máy chủ chưa lưu mẫu ca nào, GET /api/shifts trả danh sách mặc định.
 * Lần lưu mẫu ca đầu tiên phải giữ lại các ca mặc định này, nếu không danh
 * sách trên máy chủ chỉ còn đúng 1 ca vừa lưu.
 */

export interface DefaultShiftTemplate {
  id: string
  name: string
  code: string
  start: string
  end: string
  hours: number
  color: string
  store_scope: 'global'
  is_active: boolean
  is_flexible: boolean
  allowed_position_ids: string[]
  min_headcount: number
  max_headcount: number
}

/** Số giờ giữa 2 mốc "HH:MM" (ca qua đêm cộng 24 giờ). */
export function computeShiftHours(start: string, end: string): number {
  const toMin = (value: string) => {
    const [h, m] = String(value || '').split(':').map(Number)
    return (Number.isFinite(h) ? h : 0) * 60 + (Number.isFinite(m) ? m : 0)
  }
  let diff = toMin(end) - toMin(start)
  if (diff <= 0) diff += 24 * 60
  return Math.round((diff / 60) * 100) / 100
}

const BASE_POSITIONS = ['pos-001', 'pos-002', 'pos-bep']

export const DEFAULT_SHIFT_TEMPLATES: DefaultShiftTemplate[] = [
  { id: 'shift-001', name: 'Ca Sáng (08:30 - 12:00)', code: 'MORNING', start: '08:30', end: '12:00', hours: 3.5, color: '#D97706', store_scope: 'global', is_active: true, is_flexible: false, allowed_position_ids: BASE_POSITIONS, min_headcount: 1, max_headcount: 3 },
  { id: 'shift-002', name: 'Ca Trưa (12:00 - 17:00)', code: 'NOON', start: '12:00', end: '17:00', hours: 5, color: '#059669', store_scope: 'global', is_active: true, is_flexible: false, allowed_position_ids: BASE_POSITIONS, min_headcount: 1, max_headcount: 3 },
  { id: 'shift-003', name: 'Ca Tối (17:00 - 22:00)', code: 'EVENING', start: '17:00', end: '22:00', hours: 5, color: '#DC2626', store_scope: 'global', is_active: true, is_flexible: false, allowed_position_ids: BASE_POSITIONS, min_headcount: 1, max_headcount: 3 },
  { id: 'shift-004', name: 'Ca Cao Điểm Trưa (11:30 - 14:30)', code: 'PEAK_NOON', start: '11:30', end: '14:30', hours: 3, color: '#8B5CF6', store_scope: 'global', is_active: true, is_flexible: true, allowed_position_ids: [...BASE_POSITIONS, 'pos-004'], min_headcount: 0, max_headcount: 5 },
]

export function cloneDefaultShiftTemplates(): DefaultShiftTemplate[] {
  return DEFAULT_SHIFT_TEMPLATES.map(t => ({ ...t, allowed_position_ids: [...t.allowed_position_ids] }))
}

type TemplateLike = { id: string; code?: string }

/** Các ca mặc định chưa có trong danh sách (so theo mã ca hoặc mã code). */
export function findMissingDefaultShiftTemplates<T extends TemplateLike>(list: T[]): DefaultShiftTemplate[] {
  const ids = new Set(list.map(t => t.id))
  const codes = new Set(list.map(t => (t.code || '').toUpperCase()).filter(Boolean))
  return cloneDefaultShiftTemplates().filter(d => !ids.has(d.id) && !codes.has(d.code))
}

/** Trả về danh sách để lưu: nếu máy chủ chưa có mẫu ca nào thì bắt đầu từ ca mặc định. */
export function ensureShiftTemplatesSeeded<T extends TemplateLike>(list: T[] | undefined): Array<T | DefaultShiftTemplate> {
  if (Array.isArray(list) && list.length > 0) return list
  return cloneDefaultShiftTemplates()
}
