/**
 * Đọc hồ sơ nhân viên lưu trên máy chủ (`db.employees`) để tính lương.
 * Hàm thuần: không gọi mạng, không đọc bộ nhớ trình duyệt (có test).
 */

export type PayrollContractTerm = 'khong_hop_dong' | 'duoi_3_thang' | 'tu_3_thang'

/** Thông tin thuế / bảo hiểm riêng từng nhân viên, CEO nhập trong hồ sơ nhân sự. */
export interface ServerPayrollProfile {
  has_insurance?: boolean
  dependents_count?: number
  pit_contract_term?: PayrollContractTerm
  pit_commitment_08?: boolean
  insurance_salary?: number
  contract_insurance_allowances?: number
  weekly_rest_days?: number[]
}

export const PAYROLL_PROFILE_FIELDS = [
  'has_insurance',
  'dependents_count',
  'pit_contract_term',
  'pit_commitment_08',
  'insurance_salary',
  'contract_insurance_allowances',
  'weekly_rest_days',
] as const

export interface ServerEmployeeLike extends ServerPayrollProfile {
  id?: unknown
  full_name?: unknown
  employee_code?: unknown
  role?: unknown
  store_id?: unknown
  position_id?: unknown
  status?: unknown
  base_salary?: unknown
  hourly_rate?: unknown
  employee_type?: unknown
  department_name?: unknown
  resign_date?: unknown
}

export type PayrollEmploymentType = 'part_time' | 'full_time'

/**
 * Hình thức làm việc: lấy từ hồ sơ (chọn khi mời). Hồ sơ cũ chưa có thì
 * coi là toàn thời gian khi có lương tháng, ngược lại là bán thời gian.
 */
export function resolveEmploymentType(emp: Pick<ServerEmployeeLike, 'employee_type' | 'base_salary'>): PayrollEmploymentType {
  const raw = String(emp.employee_type || '')
  if (raw === 'part_time' || raw === 'ban_thoi_gian') return 'part_time'
  if (raw === 'full_time' || raw === 'toan_thoi_gian') return 'full_time'
  return Number(emp.base_salary) > 0 ? 'full_time' : 'part_time'
}

const ROLE_TO_DB: Record<string, string> = {
  ceo: 'ban_giam_doc',
  hr_admin: 'quan_tri_hr',
  store_manager: 'quan_ly_cua_hang',
  area_manager: 'quan_ly_khu_vuc',
  shift_leader: 'truong_ca',
  employee: 'nhan_vien',
}

function toStatus(status: unknown): string {
  if (status === 'probation') return 'thu_viec'
  if (status === 'resigned' || status === 'inactive') return 'da_nghi_viec'
  return 'hoat_dong'
}

function positiveNumber(value: unknown): number | undefined {
  const n = typeof value === 'number' ? value : Number(value)
  return Number.isFinite(n) && n > 0 ? n : undefined
}

/** Chuẩn hóa phần thuế / bảo hiểm: bỏ giá trị sai, giữ nguyên ô để trống. */
export function readPayrollProfile(emp: ServerPayrollProfile): ServerPayrollProfile {
  const out: ServerPayrollProfile = {}
  if (typeof emp.has_insurance === 'boolean') out.has_insurance = emp.has_insurance
  const dependents = Number(emp.dependents_count)
  if (emp.dependents_count !== undefined && emp.dependents_count !== null && Number.isInteger(dependents) && dependents >= 0 && dependents <= 20) {
    out.dependents_count = dependents
  }
  const term = emp.pit_contract_term
  if (term === 'khong_hop_dong' || term === 'duoi_3_thang' || term === 'tu_3_thang') out.pit_contract_term = term
  if (typeof emp.pit_commitment_08 === 'boolean') out.pit_commitment_08 = emp.pit_commitment_08
  const insuranceSalary = positiveNumber(emp.insurance_salary)
  if (insuranceSalary !== undefined) out.insurance_salary = insuranceSalary
  const allowances = positiveNumber(emp.contract_insurance_allowances)
  if (allowances !== undefined) out.contract_insurance_allowances = allowances
  if (Array.isArray(emp.weekly_rest_days)) {
    const days = Array.from(new Set(emp.weekly_rest_days.map(Number).filter(d => Number.isInteger(d) && d >= 0 && d <= 6))).sort()
    if (days.length > 0) out.weekly_rest_days = days
  }
  return out
}

/**
 * Dữ liệu ghi lên máy chủ cho phần thuế / bảo hiểm.
 * `null` hoặc ô trống nghĩa là xóa giá trị đã lưu (trả về khóa với giá trị `null`).
 */
export function sanitizePayrollProfilePatch(patch: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {}
  const clean = readPayrollProfile(patch as ServerPayrollProfile)
  for (const field of PAYROLL_PROFILE_FIELDS) {
    if (!(field in patch)) continue
    const value = clean[field]
    out[field] = value === undefined ? null : value
  }
  return out
}

export interface PayrollEmployeeRowFromServer {
  id: string
  ma_nhan_vien: string
  ho_ten: string
  chuc_vu_id: string
  cua_hang_id: string
  muc_luong_co_ban: number
  trang_thai: string
  vai_tro: string
  loai_hop_dong: string
  tham_gia_bao_hiem: boolean | null
  so_nguoi_phu_thuoc: number | null
  chuc_vu_luong_co_ban: number
  chuc_vu_ten: string
  cua_hang_ten: string
  ngay_nghi_viec?: string | null
  payroll_profile?: ServerPayrollProfile
}

/** Đổi 1 hồ sơ nhân viên trên máy chủ sang dòng dữ liệu bảng lương đang dùng. */
export function mapServerEmployeeToPayrollRow(emp: ServerEmployeeLike): PayrollEmployeeRowFromServer {
  const type = resolveEmploymentType(emp)
  const profile = readPayrollProfile(emp)
  const salary = type === 'part_time' ? Number(emp.hourly_rate) || 0 : Number(emp.base_salary) || 0
  return {
    id: String(emp.id || ''),
    ma_nhan_vien: String(emp.employee_code || ''),
    ho_ten: String(emp.full_name || ''),
    chuc_vu_id: String(emp.position_id || ''),
    cua_hang_id: String(emp.store_id || ''),
    muc_luong_co_ban: salary > 0 ? salary : 0,
    trang_thai: toStatus(emp.status),
    vai_tro: ROLE_TO_DB[String(emp.role || '')] || 'nhan_vien',
    loai_hop_dong: type === 'part_time' ? 'ban_thoi_gian' : 'toan_thoi_gian',
    // Để trống = theo quy tắc mặc định của bảng lương (toàn thời gian đóng, bán thời gian theo ngưỡng)
    tham_gia_bao_hiem: profile.has_insurance ?? null,
    so_nguoi_phu_thuoc: profile.dependents_count ?? null,
    chuc_vu_luong_co_ban: 0,
    chuc_vu_ten: String(emp.department_name || ''),
    cua_hang_ten: '',
    ngay_nghi_viec: typeof emp.resign_date === 'string' && emp.resign_date ? emp.resign_date : null,
    payroll_profile: profile,
  }
}
