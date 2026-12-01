import { NextRequest, NextResponse } from 'next/server'
import crypto from 'crypto'
import { getServerDb, saveServerDb } from '@/lib/server/db'
import { ADMIN_ROLES, canAccessStore, isChainWideRole, requireAuth } from '@/lib/server/auth-helper'
import { isValidPayrollPeriod } from '@/lib/payroll/payroll-lock'
import {
  payPayslip,
  reversePayslipPayment,
  savePayslipState,
  summarizePeriodStates,
  type PayslipStateStore,
} from '@/lib/payroll/payslip-state'

/**
 * Trạng thái phiếu lương, phiếu cộng/trừ tiền và thanh toán lương lưu trên máy chủ.
 * GET  ?period=YYYY-MM : trạng thái của những nhân viên người xem được phép thấy.
 * POST {action: 'save' | 'pay' | 'reverse', period, employee_id, ...}: chỉ CEO / HR Admin.
 */

function readStore(db: Awaited<ReturnType<typeof getServerDb>>): PayslipStateStore {
  return {
    payroll_payslip_states: db.payroll_payslip_states || [],
    payroll_payments: db.payroll_payments || [],
  }
}

export async function GET(req: NextRequest) {
  const gate = await requireAuth(req)
  if (!gate.ok) return gate.response
  const user = gate.user

  const period = req.nextUrl.searchParams.get('period')
  if (!isValidPayrollPeriod(period)) {
    return NextResponse.json({ success: false, error: 'Kỳ lương không hợp lệ (định dạng YYYY-MM).' }, { status: 400 })
  }

  const db = await getServerDb()
  const storeByEmployee = new Map(db.employees.map(e => [e.id, e.store_id]))
  const canSee = (employeeId: string) => {
    if (isChainWideRole(user.role)) return true
    if (user.role === 'store_manager') return canAccessStore(user, storeByEmployee.get(employeeId))
    return employeeId === user.userId
  }

  return NextResponse.json({ success: true, period, ...summarizePeriodStates(readStore(db), period, canSee) })
}

export async function POST(req: NextRequest) {
  const gate = await requireAuth(req, ADMIN_ROLES)
  if (!gate.ok) return gate.response
  const actor = gate.user.employee?.full_name || gate.user.userId

  const body = await req.json().catch(() => ({}))
  const { action, period, employee_id } = body || {}
  if (!isValidPayrollPeriod(period)) {
    return NextResponse.json({ success: false, error: 'Kỳ lương không hợp lệ (định dạng YYYY-MM).' }, { status: 400 })
  }
  if (typeof employee_id !== 'string' || !employee_id) {
    return NextResponse.json({ success: false, error: 'Thiếu mã nhân viên.' }, { status: 400 })
  }

  const db = await getServerDb()
  const store = readStore(db)
  const now = new Date().toISOString()
  const text = (value: unknown) => (typeof value === 'string' ? value : undefined)

  let result
  if (action === 'save') {
    result = savePayslipState(store, {
      period,
      employee_id,
      status: body.status,
      bonus_tickets: body.bonus_tickets,
      deduction_tickets: body.deduction_tickets,
    }, actor, now)
  } else if (action === 'pay') {
    result = payPayslip(store, {
      period,
      employee_id,
      amount: body.amount,
      payment_method: body.payment_method,
      bank_name: text(body.bank_name),
      account_number: text(body.account_number),
      account_name: text(body.account_name),
      note: text(body.note),
      proof_url: text(body.proof_url),
    }, actor, now, `pay-${crypto.randomUUID()}`)
  } else if (action === 'reverse') {
    result = reversePayslipPayment(store, { period, employee_id, note: text(body.note) }, actor, now, `rev-${crypto.randomUUID()}`)
  } else {
    return NextResponse.json({ success: false, error: 'Thao tác không hợp lệ.' }, { status: 400 })
  }

  if (!result.ok) {
    return NextResponse.json({ success: false, error: result.error }, { status: 409 })
  }

  db.payroll_payslip_states = result.store.payroll_payslip_states
  db.payroll_payments = result.store.payroll_payments
  const saved = await saveServerDb(db)
  if (!saved.ok) {
    return NextResponse.json({ success: false, error: 'Chưa lưu được lên máy chủ, vui lòng thử lại.' }, { status: 503 })
  }
  return NextResponse.json({ success: true, state: result.state })
}
