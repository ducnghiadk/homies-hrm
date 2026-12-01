import { PAYROLL_PERIOD_STATUS } from '@/lib/payroll/payroll-status'
import type { PayrollLockRow } from '@/lib/payroll/payroll-lock'

/**
 * Kỳ lương (khóa sổ / mở khóa) đọc và ghi qua máy chủ (/api/payroll, /api/payroll/lock).
 * Trước đây trình duyệt ghi thẳng vào bảng Supabase `ky_luong` / `phieu_luong` (đang mở quyền cho mọi người);
 * nay máy chủ là nơi lưu duy nhất để có thể đóng quyền các bảng đó.
 */

function toPeriod(thang: number, nam: number): string {
  return `${nam}-${String(thang).padStart(2, '0')}`
}

function num(value: unknown): number {
  const n = Number(value ?? 0)
  return Number.isFinite(n) ? n : 0
}

async function readError(res: Response, fallback: string): Promise<string> {
  const data = await res.json().catch(() => null)
  return (data && typeof data.error === 'string' && data.error) || fallback
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function toLockRow(r: any): PayrollLockRow {
  return {
    employee_id: String(r.employee_id || ''),
    employee_name: r.employee_name || '',
    employee_code: r.employee_code || '',
    position: r.position || '',
    store_id: r.store_id || undefined,
    work_days: num(r.work_days),
    total_hours: num(r.total_hours),
    standard_days: num(r.standard_days),
    base_salary: num(r.base_salary),
    total_allowances: num(r.total_allowances),
    total_bonuses: num(r.total_bonuses),
    total_deductions: num(r.total_deductions),
    late_deduction: num(r.late_deduction),
    gross_salary: num(r.gross_salary),
    total_insurance: num(r.total_insurance),
    tax: num(r.tax),
    net_salary: num(r.net_salary),
  }
}

export const payrollPeriodAdapter = {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  async fetchPayrollPeriod(thang: number, nam: number, _orgId?: string) {
    const period = toPeriod(thang, nam)
    try {
      const res = await fetch(`/api/payroll?period=${period}`, { cache: 'no-store' })
      if (!res.ok) return null
      const data = await res.json()
      const slips: Array<{ status?: string }> = Array.isArray(data?.salary_slips) ? data.salary_slips : []
      const locked = (Array.isArray(data?.summaries)
        && data.summaries.some((s: { status?: string }) => s.status === 'locked'))
        || (slips.length > 0 && slips.every(s => s.status === 'locked'))
      return locked ? { id: period, thang, nam, trang_thai: PAYROLL_PERIOD_STATUS.CONFIRMED } : null
    } catch (err) {
      console.error('[payrollPeriodAdapter] Lỗi đọc kỳ lương từ máy chủ:', err)
      return null
    }
  },

  // eslint-disable-next-line @typescript-eslint/no-explicit-any, @typescript-eslint/no-unused-vars
  async savePayrollPeriod(thang: number, nam: number, results: any[], _policySnapshot?: any, _orgId?: string) {
    try {
      const res = await fetch('/api/payroll/lock', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ period: toPeriod(thang, nam), rows: (results || []).map(toLockRow) }),
      })
      if (!res.ok) return { success: false, error: await readError(res, 'Lỗi khóa sổ kỳ lương') }
      return { success: true }
    } catch (err) {
      console.error('[payrollPeriodAdapter] Lỗi khóa sổ kỳ lương:', err)
      return { success: false, error: 'Không kết nối được máy chủ' }
    }
  },

  /** Phiếu đã chốt được trang Bảng lương đọc trực tiếp qua /api/payroll; giữ hàm để tương thích. */
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  async fetchPayrollSlips(_kyLuongId: string) {
    return []
  },

  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  async unlockPayrollPeriod(thang: number, nam: number, _orgId?: string) {
    try {
      const res = await fetch('/api/payroll/lock', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ period: toPeriod(thang, nam), action: 'unlock' }),
      })
      if (!res.ok) return { success: false, error: await readError(res, 'Lỗi mở khóa kỳ lương') }
      return { success: true }
    } catch (err) {
      console.error('[payrollPeriodAdapter] Lỗi mở khóa kỳ lương:', err)
      return { success: false, error: 'Không kết nối được máy chủ' }
    }
  },
}
