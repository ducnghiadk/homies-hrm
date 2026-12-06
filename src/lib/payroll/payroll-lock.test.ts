import { test } from 'node:test'
import assert from 'node:assert/strict'
import { lockPayrollPeriod, unlockPayrollPeriod, isPayrollPeriodLocked, type PayrollLockState } from './payroll-lock.ts'

const ctx = {
  period: '2026-11',
  locker: 'CEO',
  now: '2026-12-01T10:00:00.000Z',
  employeeStoreIds: { 'emp-1': 'store-001', 'emp-2': 'store-002' },
  storeNames: { 'store-001': 'Hồ Bá Phấn', 'store-002': 'Đường 429' },
}

function emptyState(): PayrollLockState {
  return { salary_slips: [], payroll_summaries: [] }
}

test('khóa sổ lưu phiếu, tổng hợp theo chi nhánh và đánh dấu đã khóa', () => {
  const res = lockPayrollPeriod(emptyState(), [
    { employee_id: 'emp-1', employee_name: 'A', base_salary: 20000, total_hours: 100, gross_salary: 2_000_000, tax: 0, net_salary: 2_000_000 },
    { employee_id: 'emp-2', employee_name: 'B', base_salary: 6_600_000, gross_salary: 6_600_000, total_insurance: 693_000, net_salary: 5_907_000 },
  ], ctx)
  assert.ok(res.ok)
  if (!res.ok) return
  assert.equal(res.slipCount, 2)
  assert.equal(res.storeCount, 2)
  assert.ok(res.state.salary_slips.every(s => s.status === 'locked'))
  assert.equal(res.state.salary_slips.find(s => s.employee_id === 'emp-1')?.store_id, 'store-001')
  assert.equal(res.state.salary_slips.find(s => s.employee_id === 'emp-2')?.insurance, 693_000)
  const hbp = res.state.payroll_summaries.find(s => s.store_id === 'store-001')
  assert.equal(hbp?.store_name, 'Hồ Bá Phấn')
  assert.equal(hbp?.total_net, 2_000_000)
  assert.ok(isPayrollPeriodLocked(res.state, '2026-11'))
})

test('khóa sổ ghi đè phiếu nháp cùng kỳ nhưng giữ thưởng BSC và kỳ khác', () => {
  const state: PayrollLockState = {
    salary_slips: [
      { id: 'old-1', employee_id: 'emp-1', employee_name: 'A', employee_code: 'NV1', position: '', store_id: 'store-001', period: '2026-11', work_days: 0, standard_days: 26, base_salary: 0, allowances: 0, bonus: 0, deductions: 0, net_salary: 0, status: 'draft', bsc_bonus: 300_000 },
      { id: 'oct', employee_id: 'emp-1', employee_name: 'A', employee_code: 'NV1', position: '', store_id: 'store-001', period: '2026-10', work_days: 0, standard_days: 26, base_salary: 0, allowances: 0, bonus: 0, deductions: 0, net_salary: 1, status: 'locked' },
    ],
    payroll_summaries: [],
  }
  const res = lockPayrollPeriod(state, [{ employee_id: 'emp-1', net_salary: 2_300_000 }], ctx)
  assert.ok(res.ok)
  if (!res.ok) return
  const nov = res.state.salary_slips.find(s => s.period === '2026-11')
  assert.equal(nov?.id, 'old-1')
  assert.equal(nov?.bsc_bonus, 300_000)
  assert.equal(nov?.net_salary, 2_300_000)
  assert.equal(res.state.salary_slips.filter(s => s.period === '2026-10').length, 1)
})

test('từ chối bảng lương trống, số âm, nhân viên lặp và kỳ sai', () => {
  assert.equal(lockPayrollPeriod(emptyState(), [], ctx).ok, false)
  assert.equal(lockPayrollPeriod(emptyState(), [{ employee_id: 'emp-1', net_salary: -5 }], ctx).ok, false)
  assert.equal(lockPayrollPeriod(emptyState(), [{ employee_id: 'emp-1', net_salary: Number.NaN }], ctx).ok, false)
  assert.equal(lockPayrollPeriod(emptyState(), [{ employee_id: 'emp-1', net_salary: 1 }, { employee_id: 'emp-1', net_salary: 2 }], ctx).ok, false)
  assert.equal(lockPayrollPeriod(emptyState(), [{ employee_id: 'emp-1', net_salary: 1 }], { ...ctx, period: '2026-13' }).ok, false)
})

test('mở khóa đổi về nháp, không xóa số liệu; kỳ chưa khóa thì báo lỗi', () => {
  const locked = lockPayrollPeriod(emptyState(), [{ employee_id: 'emp-1', net_salary: 2_000_000 }], ctx)
  assert.ok(locked.ok)
  if (!locked.ok) return
  const res = unlockPayrollPeriod(locked.state, '2026-11', 'CEO', ctx.now)
  assert.ok(res.ok)
  if (!res.ok) return
  assert.equal(res.state.salary_slips[0].status, 'draft')
  assert.equal(res.state.salary_slips[0].net_salary, 2_000_000)
  assert.equal(isPayrollPeriodLocked(res.state, '2026-11'), false)
  assert.equal(unlockPayrollPeriod(res.state, '2026-11', 'CEO', ctx.now).ok, false)
})
