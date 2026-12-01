/**
 * Khóa sổ / mở khóa bảng lương tháng trên máy chủ (hàm thuần, có test).
 *
 * Khi CEO bấm "Khóa Sổ Lương Tháng", trình duyệt gửi bảng lương vừa tính.
 * Máy chủ lưu từng phiếu (ghi đè phiếu nháp cùng kỳ, giữ thưởng BSC đã duyệt),
 * tạo bản tổng hợp theo chi nhánh và đánh dấu đã khóa. Mở khóa chỉ đổi trạng thái
 * về nháp, không xóa số liệu.
 */

export interface PayrollLockRow {
  employee_id: string
  employee_name?: string
  employee_code?: string
  position?: string
  store_id?: string
  work_days?: number
  total_hours?: number
  standard_days?: number
  base_salary?: number
  total_allowances?: number
  total_bonuses?: number
  total_deductions?: number
  late_deduction?: number
  gross_salary?: number
  total_insurance?: number
  tax?: number
  net_salary: number
}

export interface LockableSlip {
  id: string
  employee_id: string
  employee_name: string
  employee_code: string
  position: string
  store_id: string
  period: string
  work_days: number
  total_hours?: number
  standard_days: number
  base_salary: number
  allowances: number
  bonus: number
  deductions: number
  late_deduction?: number
  net_salary: number
  status: 'draft' | 'locked'
  gross_salary?: number
  insurance?: number
  tax?: number
  bsc_bonus?: number
  needs_recalculation?: boolean
  updated_by?: string
  updated_at?: string
  [key: string]: unknown
}

export interface LockableSummary {
  period: string
  store_id: string
  store_name: string
  employee_count: number
  total_base: number
  total_allowance: number
  total_bonus: number
  total_deduction: number
  total_net: number
  status: 'draft' | 'locked'
  locked_by?: string
  locked_at?: string
}

export interface PayrollLockState {
  salary_slips: LockableSlip[]
  payroll_summaries: LockableSummary[]
}

export interface PayrollLockContext {
  period: string
  locker: string
  now: string
  /** Chi nhánh gốc của từng nhân viên trên máy chủ (dùng khi phiếu không ghi chi nhánh). */
  employeeStoreIds: Record<string, string | undefined>
  storeNames: Record<string, string | undefined>
}

export type PayrollLockResult =
  | { ok: true; state: PayrollLockState; slipCount: number; storeCount: number }
  | { ok: false; error: string }

const PERIOD_PATTERN = /^\d{4}-(0[1-9]|1[0-2])$/

export function isValidPayrollPeriod(period: unknown): period is string {
  return typeof period === 'string' && PERIOD_PATTERN.test(period)
}

function money(value: unknown): number {
  const num = Number(value ?? 0)
  return Number.isFinite(num) ? Math.round(num) : NaN
}

function validateRow(row: PayrollLockRow): string | null {
  if (!row || typeof row.employee_id !== 'string' || !row.employee_id.trim()) {
    return 'Có dòng bảng lương thiếu mã nhân viên.'
  }
  const fields: Array<keyof PayrollLockRow> = [
    'work_days', 'total_hours', 'standard_days', 'base_salary', 'total_allowances',
    'total_bonuses', 'total_deductions', 'late_deduction', 'gross_salary', 'total_insurance', 'tax', 'net_salary',
  ]
  for (const field of fields) {
    const value = money(row[field])
    if (Number.isNaN(value) || value < 0) {
      return `Số liệu "${field}" của nhân viên ${row.employee_name || row.employee_id} không hợp lệ.`
    }
  }
  return null
}

export function lockPayrollPeriod(
  state: PayrollLockState,
  rows: PayrollLockRow[],
  ctx: PayrollLockContext,
): PayrollLockResult {
  if (!isValidPayrollPeriod(ctx.period)) {
    return { ok: false, error: 'Kỳ lương không hợp lệ (định dạng YYYY-MM).' }
  }
  if (!Array.isArray(rows) || rows.length === 0) {
    return { ok: false, error: 'Bảng lương trống, chưa thể khóa sổ.' }
  }
  const seen = new Set<string>()
  for (const row of rows) {
    const error = validateRow(row)
    if (error) return { ok: false, error }
    if (seen.has(row.employee_id)) {
      return { ok: false, error: `Nhân viên ${row.employee_name || row.employee_id} bị lặp trong bảng lương.` }
    }
    seen.add(row.employee_id)
  }

  const otherSlips = state.salary_slips.filter(s => s.period !== ctx.period)
  const existingByEmployee = new Map(
    state.salary_slips.filter(s => s.period === ctx.period).map(s => [s.employee_id, s]),
  )

  const lockedSlips: LockableSlip[] = rows.map(row => {
    const existing = existingByEmployee.get(row.employee_id)
    const storeId = row.store_id || existing?.store_id || ctx.employeeStoreIds[row.employee_id] || ''
    return {
      ...(existing || {}),
      id: existing?.id || `slip-${ctx.period}-${row.employee_id}`,
      employee_id: row.employee_id,
      employee_name: row.employee_name || existing?.employee_name || '',
      employee_code: row.employee_code || existing?.employee_code || '',
      position: row.position || existing?.position || '',
      store_id: storeId,
      period: ctx.period,
      work_days: money(row.work_days),
      total_hours: money(row.total_hours),
      standard_days: money(row.standard_days) || existing?.standard_days || 26,
      base_salary: money(row.base_salary),
      allowances: money(row.total_allowances),
      bonus: money(row.total_bonuses),
      deductions: money(row.total_deductions),
      late_deduction: money(row.late_deduction),
      gross_salary: money(row.gross_salary),
      insurance: money(row.total_insurance),
      tax: money(row.tax),
      net_salary: money(row.net_salary),
      status: 'locked',
      needs_recalculation: false,
      updated_by: ctx.locker,
      updated_at: ctx.now,
    }
  })

  // Phiếu nháp cũ của nhân viên không còn trong bảng lương vẫn giữ nguyên (không xóa).
  const untouched = state.salary_slips.filter(s => s.period === ctx.period && !seen.has(s.employee_id))

  const byStore = new Map<string, LockableSummary>()
  for (const slip of lockedSlips) {
    const key = slip.store_id || 'chua_phan_bo'
    const summary = byStore.get(key) || {
      period: ctx.period,
      store_id: key,
      store_name: ctx.storeNames[key] || (key === 'chua_phan_bo' ? 'Chưa phân bổ chi nhánh' : key),
      employee_count: 0,
      total_base: 0,
      total_allowance: 0,
      total_bonus: 0,
      total_deduction: 0,
      total_net: 0,
      status: 'locked' as const,
      locked_by: ctx.locker,
      locked_at: ctx.now,
    }
    summary.employee_count += 1
    summary.total_base += slip.base_salary
    summary.total_allowance += slip.allowances
    summary.total_bonus += slip.bonus
    summary.total_deduction += slip.deductions
    summary.total_net += slip.net_salary
    byStore.set(key, summary)
  }

  return {
    ok: true,
    state: {
      salary_slips: [...otherSlips, ...untouched, ...lockedSlips],
      payroll_summaries: [
        ...state.payroll_summaries.filter(s => s.period !== ctx.period),
        ...byStore.values(),
      ],
    },
    slipCount: lockedSlips.length,
    storeCount: byStore.size,
  }
}

export function unlockPayrollPeriod(
  state: PayrollLockState,
  period: string,
  actor: string,
  now: string,
): PayrollLockResult {
  if (!isValidPayrollPeriod(period)) {
    return { ok: false, error: 'Kỳ lương không hợp lệ (định dạng YYYY-MM).' }
  }
  const isLocked = state.payroll_summaries.some(s => s.period === period && s.status === 'locked')
    || state.salary_slips.some(s => s.period === period && s.status === 'locked')
  if (!isLocked) {
    return { ok: false, error: 'Kỳ lương này chưa khóa sổ.' }
  }
  let slipCount = 0
  const salary_slips = state.salary_slips.map(s => {
    if (s.period !== period || s.status !== 'locked') return s
    slipCount++
    return { ...s, status: 'draft' as const, updated_by: actor, updated_at: now }
  })
  const payroll_summaries = state.payroll_summaries.map(s => {
    if (s.period !== period) return s
    return { ...s, status: 'draft' as const, locked_by: undefined, locked_at: undefined }
  })
  return {
    ok: true,
    state: { salary_slips, payroll_summaries },
    slipCount,
    storeCount: payroll_summaries.filter(s => s.period === period).length,
  }
}

export function isPayrollPeriodLocked(state: PayrollLockState, period: string): boolean {
  return state.payroll_summaries.some(s => s.period === period && s.status === 'locked')
}
