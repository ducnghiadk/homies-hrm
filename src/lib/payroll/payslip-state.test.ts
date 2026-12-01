import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  PAYSLIP_STATUS,
  getCurrentPayslipStatus,
  payPayslip,
  reversePayslipPayment,
  savePayslipState,
  summarizePeriodStates,
  type PayslipStateStore,
} from './payslip-state.ts'

const NOW = '2026-12-01T10:00:00.000Z'
const empty = (): PayslipStateStore => ({ payroll_payslip_states: [], payroll_payments: [] })

function sent(): PayslipStateStore {
  const res = savePayslipState(empty(), { period: '2026-11', employee_id: 'emp-1', status: PAYSLIP_STATUS.SENT }, 'CEO', NOW)
  assert.ok(res.ok)
  return res.ok ? res.store : empty()
}

test('lưu trạng thái gửi phiếu và phiếu cộng/trừ, giữ số cũ khi không gửi lên', () => {
  const a = savePayslipState(empty(), { period: '2026-11', employee_id: 'emp-1', bonus_tickets: 200_000 }, 'CEO', NOW)
  assert.ok(a.ok)
  if (!a.ok) return
  const b = savePayslipState(a.store, { period: '2026-11', employee_id: 'emp-1', status: PAYSLIP_STATUS.SENT, deduction_tickets: 0 }, 'CEO', NOW)
  assert.ok(b.ok)
  if (!b.ok) return
  assert.equal(b.state.bonus_tickets, 200_000)
  assert.equal(b.state.deduction_tickets, 0)
  assert.equal(getCurrentPayslipStatus(b.store, '2026-11', 'emp-1'), PAYSLIP_STATUS.SENT)
})

test('không cho tự đặt "Đã thanh toán", số âm hoặc trạng thái lạ', () => {
  assert.equal(savePayslipState(empty(), { period: '2026-11', employee_id: 'emp-1', status: PAYSLIP_STATUS.PAID }, 'CEO', NOW).ok, false)
  assert.equal(savePayslipState(empty(), { period: '2026-11', employee_id: 'emp-1', bonus_tickets: -1 }, 'CEO', NOW).ok, false)
  assert.equal(savePayslipState(empty(), { period: '2026-11', employee_id: 'emp-1', status: 'abc' }, 'CEO', NOW).ok, false)
})

test('chỉ thanh toán được phiếu đã gửi; sau đó khóa đổi trạng thái cho đến khi hoàn tác', () => {
  const pay = { period: '2026-11', employee_id: 'emp-1', amount: 2_000_000, payment_method: 'Tiền mặt' }
  assert.equal(payPayslip(empty(), pay, 'CEO', NOW, 'tx-1').ok, false)

  const paid = payPayslip(sent(), pay, 'CEO', NOW, 'tx-1')
  assert.ok(paid.ok)
  if (!paid.ok) return
  assert.equal(getCurrentPayslipStatus(paid.store, '2026-11', 'emp-1'), PAYSLIP_STATUS.PAID)
  assert.equal(payPayslip(paid.store, pay, 'CEO', NOW, 'tx-2').ok, false)
  assert.equal(savePayslipState(paid.store, { period: '2026-11', employee_id: 'emp-1', status: PAYSLIP_STATUS.NOT_SENT }, 'CEO', NOW).ok, false)
  // Lưu phiếu cộng tiền kèm trạng thái hiện tại vẫn được
  assert.ok(savePayslipState(paid.store, { period: '2026-11', employee_id: 'emp-1', status: PAYSLIP_STATUS.PAID, bonus_tickets: 1 }, 'CEO', NOW).ok)

  const reversed = reversePayslipPayment(paid.store, { period: '2026-11', employee_id: 'emp-1' }, 'CEO', NOW, 'tx-3')
  assert.ok(reversed.ok)
  if (!reversed.ok) return
  assert.equal(getCurrentPayslipStatus(reversed.store, '2026-11', 'emp-1'), PAYSLIP_STATUS.SENT)
  assert.equal(reversed.store.payroll_payments.length, 2)
  assert.equal(reversePayslipPayment(reversed.store, { period: '2026-11', employee_id: 'emp-1' }, 'CEO', NOW, 'tx-4').ok, false)
})

test('thanh toán ngân hàng cần đủ tài khoản; tổng hợp kỳ lọc theo người được xem', () => {
  assert.equal(payPayslip(sent(), { period: '2026-11', employee_id: 'emp-1', amount: 1, payment_method: 'Ngân hàng' }, 'CEO', NOW, 'tx').ok, false)
  const paid = payPayslip(sent(), { period: '2026-11', employee_id: 'emp-1', amount: 1, payment_method: 'Tiền mặt' }, 'CEO', NOW, 'tx')
  assert.ok(paid.ok)
  if (!paid.ok) return
  const extra = savePayslipState(paid.store, { period: '2026-11', employee_id: 'emp-2', deduction_tickets: 50_000 }, 'CEO', NOW)
  assert.ok(extra.ok)
  if (!extra.ok) return
  const all = summarizePeriodStates(extra.store, '2026-11', () => true)
  assert.equal(all.statuses['emp-1'], PAYSLIP_STATUS.PAID)
  assert.equal(all.deduction['emp-2'], 50_000)
  const own = summarizePeriodStates(extra.store, '2026-11', id => id === 'emp-2')
  assert.deepEqual(Object.keys(own.statuses), [])
  assert.equal(own.deduction['emp-2'], 50_000)
  assert.equal(own.bonus['emp-1'], undefined)
})
