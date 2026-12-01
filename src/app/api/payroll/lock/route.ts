import { NextRequest, NextResponse } from 'next/server'
import { getServerDb, saveServerDb } from '@/lib/server/db'
import { getActiveUser } from '@/lib/server/auth-helper'
import {
  isValidPayrollPeriod,
  lockPayrollPeriod,
  unlockPayrollPeriod,
  type LockableSlip,
  type PayrollLockRow,
} from '@/lib/payroll/payroll-lock'

// Chỉ CEO hoặc HR Admin mới có quyền khóa sổ lương
const ALLOWED_PAYROLL_LOCK_ROLES = ['ceo', 'hr_admin']

export async function POST(req: NextRequest) {
  try {
    const auth = await getActiveUser(req)
    if (!auth) {
      return NextResponse.json(
        { success: false, error: 'Vui lòng đăng nhập để thực hiện khóa bảng lương' },
        { status: 401 }
      )
    }

    if (!ALLOWED_PAYROLL_LOCK_ROLES.includes(auth.role)) {
      return NextResponse.json(
        {
          success: false,
          error: 'Thao tác bị từ chối: Bảng lương chỉ có thể được khóa sổ bởi CEO hoặc HR Admin.',
        },
        { status: 403 }
      )
    }

    const body = await req.json().catch(() => ({}))
    const { period, store_id, action, rows } = body
    const locker = auth.employee?.full_name || auth.userId || 'CEO'

    if (!period) {
      return NextResponse.json(
        { success: false, error: 'Vui lòng cung cấp kỳ lương cần khóa (ví dụ: 2026-08)' },
        { status: 400 }
      )
    }
    if (!isValidPayrollPeriod(period)) {
      return NextResponse.json({ success: false, error: 'Kỳ lương không hợp lệ (định dạng YYYY-MM).' }, { status: 400 })
    }

    const db = await getServerDb()

    // Mở khóa kỳ lương: chỉ CEO (người chịu trách nhiệm cuối cùng về số liệu lương).
    if (action === 'unlock') {
      if (auth.role !== 'ceo') {
        return NextResponse.json({ success: false, error: 'Chỉ CEO được mở khóa kỳ lương.' }, { status: 403 })
      }
      const result = unlockPayrollPeriod(
        { salary_slips: db.salary_slips as LockableSlip[], payroll_summaries: db.payroll_summaries },
        period,
        locker,
        new Date().toISOString(),
      )
      if (!result.ok) {
        return NextResponse.json({ success: false, error: result.error }, { status: 409 })
      }
      db.salary_slips = result.state.salary_slips as typeof db.salary_slips
      db.payroll_summaries = result.state.payroll_summaries
      await saveServerDb(db)
      return NextResponse.json({ success: true, status: 'draft', period, unlocked_slip_count: result.slipCount })
    }

    // Khóa sổ kèm bảng lương vừa tính: lưu số chốt lên máy chủ rồi khóa.
    if (Array.isArray(rows)) {
      const alreadyLocked = db.payroll_summaries.some(s => s.period === period && s.status === 'locked')
      if (alreadyLocked) {
        return NextResponse.json({ success: false, error: 'Kỳ lương này đã khóa sổ. Mở khóa trước nếu cần tính lại.' }, { status: 409 })
      }
      const now = new Date().toISOString()
      const result = lockPayrollPeriod(
        { salary_slips: db.salary_slips as LockableSlip[], payroll_summaries: db.payroll_summaries },
        rows as PayrollLockRow[],
        {
          period,
          locker,
          now,
          employeeStoreIds: Object.fromEntries(db.employees.map(e => [e.id, e.store_id])),
          storeNames: Object.fromEntries(db.stores.map(st => [st.id, st.name])),
        },
      )
      if (!result.ok) {
        return NextResponse.json({ success: false, error: result.error }, { status: 400 })
      }
      db.salary_slips = result.state.salary_slips as typeof db.salary_slips
      db.payroll_summaries = result.state.payroll_summaries
      await saveServerDb(db)
      return NextResponse.json({
        success: true,
        status: 'locked',
        message: `Đã khóa sổ thành công bảng lương kỳ ${period}`,
        period,
        locked_slip_count: result.slipCount,
        locked_store_count: result.storeCount,
        locked_at: now,
        locked_by: locker,
      })
    }

    const now = new Date().toISOString()
    let lockedCount = 0

    // Khóa các bản tổng hợp chi nhánh
    db.payroll_summaries = db.payroll_summaries.map((summary) => {
      if (summary.period === period && (!store_id || summary.store_id === store_id)) {
        lockedCount++
        return {
          ...summary,
          status: 'locked',
          locked_by: locker,
          locked_at: now,
        }
      }
      return summary
    })

    // Khóa phiếu lương từng nhân viên
    db.salary_slips = db.salary_slips.map((slip) => {
      if (slip.period === period && (!store_id || slip.store_id === store_id)) {
        return {
          ...slip,
          status: 'locked',
        }
      }
      return slip
    })

    await saveServerDb(db)

    return NextResponse.json({
      success: true,
      status: 'locked',
      message: `Đã khóa sổ thành công bảng lương kỳ ${period}`,
      period,
      locked_store_count: lockedCount,
      locked_at: now,
      locked_by: locker,
      data: {
        status: 'locked',
        period,
        locked_store_count: lockedCount,
      },
    })
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Lỗi hệ thống'
    return NextResponse.json({ success: false, error: message }, { status: 500 })
  }
}
