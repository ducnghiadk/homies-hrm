/**
 * Trạng thái phiếu lương (chưa gửi / đã gửi / đã thanh toán), tổng phiếu cộng/trừ tiền
 * và sổ thanh toán lương lưu trên máy chủ (hàm thuần, có test).
 *
 * Trước đây trình duyệt ghi thẳng vào bảng Supabase `phieu_luong` và gọi hàm thanh toán trên Supabase;
 * nay máy chủ là nơi lưu duy nhất. Không thay đổi cách tính lương.
 */
import {
  recordPayment,
  reversePayment,
  getActivePayment,
  type PaymentLedgerTransaction,
  type PayrollPaymentMethod,
} from '../payroll-payment-ledger.ts'

export const PAYSLIP_STATUS = {
  NOT_SENT: 'Chưa gửi phiếu lương',
  SENT: 'Đã gửi phiếu lương',
  PAID: 'Đã thanh toán',
} as const

const EDITABLE_STATUSES: string[] = [PAYSLIP_STATUS.NOT_SENT, PAYSLIP_STATUS.SENT]
const ORGANIZATION_ID = 'homies'
/** Ảnh chứng từ gửi dạng chuỗi; giới hạn để kho dữ liệu không phình to. */
export const MAX_PROOF_URL_LENGTH = 400_000

export interface PayslipState {
  period: string
  employee_id: string
  status?: string
  bonus_tickets?: number
  deduction_tickets?: number
  updated_by?: string
  updated_at?: string
}

export interface PayslipStateStore {
  payroll_payslip_states: PayslipState[]
  payroll_payments: PaymentLedgerTransaction[]
}

export type PayslipStateResult =
  | { ok: true; store: PayslipStateStore; state: PayslipState }
  | { ok: false; error: string }

export interface PayslipSaveInput {
  period: string
  employee_id: string
  status?: unknown
  bonus_tickets?: unknown
  deduction_tickets?: unknown
}

export interface PayslipPayInput {
  period: string
  employee_id: string
  amount: unknown
  payment_method: unknown
  bank_name?: string
  account_number?: string
  account_name?: string
  note?: string
  proof_url?: string
}

function payslipId(period: string, employeeId: string): string {
  return `${period}:${employeeId}`
}

function findState(store: PayslipStateStore, period: string, employeeId: string): PayslipState | undefined {
  return store.payroll_payslip_states.find(s => s.period === period && s.employee_id === employeeId)
}

function upsertState(store: PayslipStateStore, next: PayslipState): PayslipStateStore {
  const others = store.payroll_payslip_states.filter(s => !(s.period === next.period && s.employee_id === next.employee_id))
  return { ...store, payroll_payslip_states: [...others, next] }
}

function hasActivePayment(store: PayslipStateStore, period: string, employeeId: string): boolean {
  return Boolean(getActivePayment(store.payroll_payments, {
    organizationId: ORGANIZATION_ID,
    periodId: period,
    payslipId: payslipId(period, employeeId),
    employeeId,
    payslipStatus: PAYSLIP_STATUS.PAID,
  }))
}

function optionalMoney(value: unknown): number | undefined | null {
  if (value === undefined || value === null || value === '') return undefined
  const num = Number(value)
  if (!Number.isFinite(num) || num < 0) return null
  return Math.round(num)
}

/** Trạng thái hiện tại: có giao dịch thanh toán đang hiệu lực thì luôn là "Đã thanh toán". */
export function getCurrentPayslipStatus(store: PayslipStateStore, period: string, employeeId: string): string {
  if (hasActivePayment(store, period, employeeId)) return PAYSLIP_STATUS.PAID
  const status = findState(store, period, employeeId)?.status
  return status && EDITABLE_STATUSES.includes(status) ? status : PAYSLIP_STATUS.NOT_SENT
}

/**
 * Lưu trạng thái gửi phiếu và tổng phiếu cộng/trừ tiền.
 * Không cho đổi sang/ra khỏi "Đã thanh toán" ở đây (chỉ qua thanh toán / hoàn tác).
 */
export function savePayslipState(
  store: PayslipStateStore,
  input: PayslipSaveInput,
  actor: string,
  now: string,
): PayslipStateResult {
  if (!input.employee_id) return { ok: false, error: 'Thiếu mã nhân viên.' }
  const bonus = optionalMoney(input.bonus_tickets)
  const deduction = optionalMoney(input.deduction_tickets)
  if (bonus === null || deduction === null) return { ok: false, error: 'Số tiền phiếu cộng/trừ không hợp lệ.' }

  const existing = findState(store, input.period, input.employee_id)
  const paid = hasActivePayment(store, input.period, input.employee_id)
  let status = existing?.status
  if (typeof input.status === 'string' && input.status) {
    if (paid) {
      if (input.status !== PAYSLIP_STATUS.PAID) {
        return { ok: false, error: 'Phiếu lương đã thanh toán. Hãy dùng chức năng hoàn tác thanh toán để đổi trạng thái.' }
      }
    } else if (EDITABLE_STATUSES.includes(input.status)) {
      status = input.status
    } else if (input.status === PAYSLIP_STATUS.PAID) {
      return { ok: false, error: 'Chỉ đổi sang "Đã thanh toán" bằng chức năng xác nhận thanh toán.' }
    } else {
      return { ok: false, error: 'Trạng thái phiếu lương không hợp lệ.' }
    }
  }

  const next: PayslipState = {
    period: input.period,
    employee_id: input.employee_id,
    ...(status && status !== PAYSLIP_STATUS.PAID ? { status } : {}),
    ...(bonus !== undefined ? { bonus_tickets: bonus } : existing?.bonus_tickets !== undefined ? { bonus_tickets: existing.bonus_tickets } : {}),
    ...(deduction !== undefined ? { deduction_tickets: deduction } : existing?.deduction_tickets !== undefined ? { deduction_tickets: existing.deduction_tickets } : {}),
    updated_by: actor,
    updated_at: now,
  }
  return { ok: true, store: upsertState(store, next), state: next }
}

/** Xác nhận thanh toán: phiếu phải ở trạng thái "Đã gửi phiếu lương" theo dữ liệu máy chủ. */
export function payPayslip(
  store: PayslipStateStore,
  input: PayslipPayInput,
  actor: string,
  now: string,
  transactionId: string,
): PayslipStateResult {
  if (!input.employee_id) return { ok: false, error: 'Thiếu mã nhân viên.' }
  if (input.proof_url && input.proof_url.length > MAX_PROOF_URL_LENGTH) {
    return { ok: false, error: 'Ảnh chứng từ quá lớn, vui lòng chọn ảnh nhỏ hơn.' }
  }
  const result = recordPayment(store.payroll_payments, {
    organizationId: ORGANIZATION_ID,
    periodId: input.period,
    payslipId: payslipId(input.period, input.employee_id),
    employeeId: input.employee_id,
    payslipStatus: getCurrentPayslipStatus(store, input.period, input.employee_id),
    amount: Number(input.amount),
    paymentMethod: input.payment_method as PayrollPaymentMethod,
    bankName: input.bank_name,
    accountNumber: input.account_number,
    accountName: input.account_name,
    note: input.note,
    proofUrl: input.proof_url,
    executorId: actor,
  }, now, transactionId)
  if (!result.ok) return { ok: false, error: result.error }

  const existing = findState(store, input.period, input.employee_id)
  const next: PayslipState = { ...existing, period: input.period, employee_id: input.employee_id, status: PAYSLIP_STATUS.SENT, updated_by: actor, updated_at: now }
  return { ok: true, store: upsertState({ ...store, payroll_payments: result.state }, next), state: { ...next, status: PAYSLIP_STATUS.PAID } }
}

/** Hoàn tác thanh toán: ghi thêm giao dịch hoàn tác, phiếu quay về "Đã gửi phiếu lương". */
export function reversePayslipPayment(
  store: PayslipStateStore,
  input: { period: string; employee_id: string; note?: string },
  actor: string,
  now: string,
  transactionId: string,
): PayslipStateResult {
  const result = reversePayment(store.payroll_payments, {
    organizationId: ORGANIZATION_ID,
    periodId: input.period,
    payslipId: payslipId(input.period, input.employee_id),
    employeeId: input.employee_id,
    payslipStatus: getCurrentPayslipStatus(store, input.period, input.employee_id),
    note: input.note,
    executorId: actor,
  }, now, transactionId)
  if (!result.ok) return { ok: false, error: result.error }

  const existing = findState(store, input.period, input.employee_id)
  const next: PayslipState = { ...existing, period: input.period, employee_id: input.employee_id, status: PAYSLIP_STATUS.SENT, updated_by: actor, updated_at: now }
  return { ok: true, store: upsertState({ ...store, payroll_payments: result.state }, next), state: next }
}

/** Tổng hợp trạng thái/phiếu cộng trừ của một kỳ cho các nhân viên được phép xem. */
export function summarizePeriodStates(
  store: PayslipStateStore,
  period: string,
  canSee: (employeeId: string) => boolean,
): { statuses: Record<string, string>; bonus: Record<string, number>; deduction: Record<string, number> } {
  const statuses: Record<string, string> = {}
  const bonus: Record<string, number> = {}
  const deduction: Record<string, number> = {}
  const employeeIds = new Set([
    ...store.payroll_payslip_states.filter(s => s.period === period).map(s => s.employee_id),
    ...store.payroll_payments.filter(t => t.periodId === period).map(t => t.employeeId),
  ])
  for (const employeeId of employeeIds) {
    if (!canSee(employeeId)) continue
    const state = findState(store, period, employeeId)
    if (state?.status || hasActivePayment(store, period, employeeId)) {
      statuses[employeeId] = getCurrentPayslipStatus(store, period, employeeId)
    }
    if (typeof state?.bonus_tickets === 'number') bonus[employeeId] = state.bonus_tickets
    if (typeof state?.deduction_tickets === 'number') deduction[employeeId] = state.deduction_tickets
  }
  return { statuses, bonus, deduction }
}
