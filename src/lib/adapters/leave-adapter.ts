// ============================================
// HRM Trà Sữa 🧋 — Leave Data Adapter
// Đơn xin nghỉ lưu trên máy chủ qua /api/requests (type = 'leave').
// Trước đây trình duyệt ghi thẳng bảng Supabase `don_tu` (đang mở quyền cho mọi người);
// nay máy chủ là nơi lưu duy nhất, trình duyệt chỉ giữ bản sao để hiển thị nhanh.
// ============================================

import type { LeaveRequest, LeaveStatus, LeaveType } from '@/lib/mock-data-leave'
import { LEAVE_TYPE_MAP } from '@/lib/mock-data-leave'
import type { AuthUser } from '@/store/auth-store'

const LEAVE_EXTRA_META_KEY = 'HOMIES_LEAVE_EXTRA_METADATA_V1'
const LOCAL_LEAVE_BACKUP_KEY = 'homies_leave_requests'

export interface LeaveExtraMeta {
  leave_type?: LeaveType
  isHalfDay?: boolean
  halfDayPeriod?: 'morning' | 'afternoon'
  document_url?: string
  days?: number
}

function getStoredLeaveMetadata(): Record<string, LeaveExtraMeta> {
  if (typeof window === 'undefined') return {}
  try {
    const raw = localStorage.getItem(LEAVE_EXTRA_META_KEY)
    return raw ? JSON.parse(raw) : {}
  } catch {
    return {}
  }
}

function saveStoredLeaveMetadata(map: Record<string, LeaveExtraMeta>) {
  if (typeof window === 'undefined') return
  try {
    localStorage.setItem(LEAVE_EXTRA_META_KEY, JSON.stringify(map))
  } catch {}
}

export function getLeaveExtraMeta(key?: string): LeaveExtraMeta {
  if (!key) return {}
  const map = getStoredLeaveMetadata()
  return map[key] || {}
}

export function setLeaveExtraMeta(keys: (string | undefined)[], meta: Partial<LeaveExtraMeta>) {
  const map = getStoredLeaveMetadata()
  const validKeys = keys.filter((k): k is string => Boolean(k && k.trim()))
  if (validKeys.length === 0) return

  const existing = validKeys.reduce<LeaveExtraMeta>((acc, k) => ({ ...acc, ...(map[k] || {}) }), {})
  const merged: LeaveExtraMeta = {
    ...existing,
    ...meta,
  }

  validKeys.forEach(k => {
    map[k] = merged
  })

  saveStoredLeaveMetadata(map)
}

export function normalizeLeaveType(rawType?: unknown): LeaveType {
  if (!rawType) return 'unpaid'
  const normalized = String(rawType).trim().toLowerCase().replace(/[\s-]+/g, '_')

  switch (normalized) {
    case 'annual':
    case 'phep_nam':
    case 'annual_leave':
    case 'nghi_phep_nam':
    case 'nghi_phep':
      return 'annual'
    case 'sick':
    case 'nghi_om':
    case 'om':
    case 'sick_leave':
    case 'benh':
      return 'sick'
    case 'unpaid':
    case 'khong_luong':
    case 'unpaid_leave':
    case 'nghi_khong_luong':
      return 'unpaid'
    case 'wedding':
    case 'nghi_cuoi':
    case 'cuoi':
    case 'ket_hon':
    case 'wedding_leave':
      return 'wedding'
    case 'bereavement':
    case 'nghi_tang':
    case 'tang':
    case 'dam_tang':
    case 'bereavement_leave':
      return 'bereavement'
    case 'maternity':
    case 'thai_san':
    case 'nghi_thai_san':
    case 'maternity_leave':
      return 'maternity'
    case 'personal':
    case 'viec_rieng':
    case 'personal_leave':
      return 'personal'
    default:
      console.warn(`[LeaveAdapter] Không nhận diện được loại nghỉ: "${String(rawType)}", tự động chuyển về "unpaid" để bảo vệ quỹ lương.`)
      return 'unpaid'
  }
}

export function normalizeLeaveStatus(rawStatus?: unknown): LeaveStatus {
  if (!rawStatus) return 'pending'
  const normalized = String(rawStatus).trim().toLowerCase().replace(/[\s-]+/g, '_')

  switch (normalized) {
    case 'approved':
    case 'da_duyet':
    case 'duyet':
      return 'approved'
    case 'rejected':
    case 'tu_choi':
    case 'tu_chuoi':
    case 'khong_duyet':
      return 'rejected'
    case 'cancelled':
    case 'canceled':
    case 'da_huy':
    case 'huy':
      return 'cancelled'
    case 'draft':
    case 'nhap':
      return 'draft'
    case 'pending':
    case 'cho_duyet':
    case 'cho':
      return 'pending'
    default:
      console.warn(`[LeaveAdapter] Không nhận diện được trạng thái đơn nghỉ: "${String(rawStatus)}", tự động chuyển về "pending".`)
      return 'pending'
  }
}

const computeDays = (startDate: string, endDate: string, isHalfDay?: boolean): number => {
  if (isHalfDay) return 0.5
  try {
    const s = new Date(startDate).getTime()
    const e = new Date(endDate).getTime()
    const diff = Math.round((e - s) / (1000 * 60 * 60 * 24)) + 1
    return diff > 0 ? diff : 1
  } catch {
    return 1
  }
}

/** Dòng đơn trả về từ /api/requests. */
interface ServerLeaveRow {
  id: string
  employee_id: string
  employee_name?: string
  store_id?: string
  type?: string
  reason?: string
  date?: string
  status?: string
  created_at?: string
  updated_at?: string
  approved_by?: string
  approved_at?: string
  approver_id?: string
  approver_comment?: string
  leave_type?: string
  start_date?: string
  end_date?: string
  days?: number
  is_half_day?: boolean
  half_day_period?: 'morning' | 'afternoon'
  document_url?: string
}

export function mapServerLeaveRow(row: ServerLeaveRow): LeaveRequest {
  // Đơn cũ tạo trước khi có các ô nghỉ phép: lấy bổ sung từ bản ghi phụ trên trình duyệt (nếu có)
  const meta = getLeaveExtraMeta(row.id)
  const leaveType = normalizeLeaveType(row.leave_type || meta.leave_type)
  const startDate = row.start_date || row.date || (row.created_at || new Date().toISOString()).slice(0, 10)
  const endDate = row.end_date || startDate
  const isHalfDay = row.is_half_day ?? meta.isHalfDay ?? false
  const status = normalizeLeaveStatus(row.status)
  const decidedAt = row.approved_at
  return {
    id: row.id,
    employee_id: row.employee_id,
    employee_name: row.employee_name || 'Nhân sự',
    employee_position: 'Nhân viên',
    store_id: row.store_id || 'store-001',
    leave_type: leaveType,
    leave_type_label: LEAVE_TYPE_MAP[leaveType]?.name || 'Không lương',
    status,
    start_date: startDate,
    end_date: endDate,
    days: row.days ?? meta.days ?? computeDays(startDate, endDate, isHalfDay),
    isHalfDay,
    halfDayPeriod: row.half_day_period ?? meta.halfDayPeriod,
    reason: row.reason || '',
    document_url: row.document_url ?? meta.document_url,
    created_at: row.created_at || new Date().toISOString(),
    updated_at: row.updated_at || row.created_at || new Date().toISOString(),
    approver_id: row.approver_id,
    approver_name: row.approved_by,
    approved_at: status === 'approved' ? decidedAt : undefined,
    rejected_at: status === 'rejected' ? decidedAt : undefined,
    approver_comment: row.approver_comment,
    hasScheduleConflict: false,
  }
}

async function readError(res: Response, fallback: string): Promise<string> {
  const data = await res.json().catch(() => null)
  return (data && typeof data.error === 'string' && data.error) || fallback
}

function readLocalBackup(): LeaveRequest[] {
  if (typeof window === 'undefined') return []
  try {
    const raw = localStorage.getItem(LOCAL_LEAVE_BACKUP_KEY)
    const parsed = raw ? JSON.parse(raw) : []
    return Array.isArray(parsed) ? parsed as LeaveRequest[] : []
  } catch {
    return []
  }
}

function writeLocalBackup(list: LeaveRequest[]) {
  if (typeof window === 'undefined') return
  try {
    localStorage.setItem(LOCAL_LEAVE_BACKUP_KEY, JSON.stringify(list))
  } catch {}
}

function upsertLocalBackup(item: LeaveRequest) {
  writeLocalBackup([item, ...readLocalBackup().filter(r => r.id !== item.id)])
}

export interface LeaveAdapter {
  getAllLeaveRequests: (currentUser?: AuthUser) => Promise<LeaveRequest[]>
  getLeaveRequestsByEmployee: (employeeId: string) => Promise<LeaveRequest[]>
  /** Ném lỗi nếu máy chủ không lưu được đơn. */
  createLeaveRequest: (req: Partial<LeaveRequest>, currentUser?: AuthUser) => Promise<LeaveRequest>
  /** Ném lỗi nếu máy chủ không cập nhật được đơn. */
  updateLeaveRequestStatus: (
    id: string,
    status: LeaveStatus,
    approver?: AuthUser,
    comment?: string
  ) => Promise<LeaveRequest | null>
}

export const leaveAdapter: LeaveAdapter = {
  // Máy chủ tự lọc theo quyền người đăng nhập (nhân viên: đơn của mình; quản lý: chi nhánh mình).
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  async getAllLeaveRequests(_currentUser?: AuthUser): Promise<LeaveRequest[]> {
    try {
      const res = await fetch('/api/requests?type=leave', { cache: 'no-store' })
      if (res.ok) {
        const json = await res.json()
        const rows: ServerLeaveRow[] = Array.isArray(json?.data) ? json.data : []
        const mapped = rows.map(mapServerLeaveRow)
        writeLocalBackup(mapped)
        return mapped
      }
    } catch (err) {
      console.warn('[LeaveAdapter] Không đọc được đơn nghỉ từ máy chủ, dùng bản sao trên máy:', err)
    }
    return readLocalBackup()
  },

  async getLeaveRequestsByEmployee(employeeId: string): Promise<LeaveRequest[]> {
    const list = await this.getAllLeaveRequests()
    return list.filter(r => r.employee_id === employeeId)
  },

  async createLeaveRequest(req: Partial<LeaveRequest>, currentUser?: AuthUser): Promise<LeaveRequest> {
    const now = new Date().toISOString()
    const startDate = req.start_date || now.slice(0, 10)
    const endDate = req.end_date || startDate
    const isHalfDay = req.isHalfDay ?? false
    const leaveType = normalizeLeaveType(req.leave_type)
    const res = await fetch('/api/requests', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        type: 'leave',
        employee_id: req.employee_id || currentUser?.id,
        employee_name: req.employee_name || currentUser?.full_name,
        store_id: req.store_id || currentUser?.store_id,
        title: 'Đơn xin nghỉ phép',
        reason: req.reason || '',
        leave_type: leaveType,
        start_date: startDate,
        end_date: endDate,
        days: req.days ?? computeDays(startDate, endDate, isHalfDay),
        is_half_day: isHalfDay,
        half_day_period: req.halfDayPeriod,
        document_url: req.document_url,
      }),
    })
    if (!res.ok) throw new Error(await readError(res, 'Không gửi được đơn nghỉ lên máy chủ'))
    const json = await res.json()
    const saved = mapServerLeaveRow(json.data as ServerLeaveRow)
    if (req.employee_position) saved.employee_position = req.employee_position
    upsertLocalBackup(saved)
    return saved
  },

  async updateLeaveRequestStatus(
    id: string,
    status: LeaveStatus,
    _approver?: AuthUser,
    comment?: string
  ): Promise<LeaveRequest | null> {
    const normStatus = normalizeLeaveStatus(status)
    const action = normStatus === 'approved' ? 'approve' : normStatus === 'rejected' ? 'reject' : normStatus === 'cancelled' ? 'cancel' : null
    if (!action) throw new Error('Trạng thái đơn nghỉ không hợp lệ')
    const res = await fetch('/api/requests', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id, action, approver_comment: comment }),
    })
    if (!res.ok) throw new Error(await readError(res, 'Không cập nhật được đơn nghỉ trên máy chủ'))
    const json = await res.json()
    const updated = mapServerLeaveRow({ ...(json.data as ServerLeaveRow), status: normStatus })
    upsertLocalBackup(updated)
    return updated
  },
}
