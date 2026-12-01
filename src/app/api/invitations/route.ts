import { NextRequest, NextResponse } from 'next/server'
import { randomBytes } from 'crypto'
import { requireAuth, MANAGER_ROLES, canAccessStore } from '@/lib/server/auth-helper'
import { getServerDb, saveServerDb, ServerInvitation } from '@/lib/server/db'
import { checkInvitationPermission, getInvitationSettings } from '@/lib/server/invitation-access'
import { canRoleManageInvitations } from '@/lib/invitations/invitation-settings'

export async function GET(req: NextRequest) {
  const gate = await requireAuth(req, MANAGER_ROLES)
  if (!gate.ok) return gate.response
  try {
    const { searchParams } = new URL(req.url)
    const storeId = searchParams.get('store_id')
    const status = searchParams.get('status')

    const db = await getServerDb()
    // Chỉ người có quyền mời hoặc duyệt mới xem được hồ sơ ứng viên (CCCD, tài khoản ngân hàng)
    const settings = getInvitationSettings(db)
    if (!canRoleManageInvitations(gate.user.role, 'invite', settings) && !canRoleManageInvitations(gate.user.role, 'approve', settings)) {
      return NextResponse.json(
        { success: false, error: 'Tài khoản của bạn chưa được cấp quyền xem lời mời nhân viên mới' },
        { status: 403 }
      )
    }
    // Quản lý cửa hàng chỉ thấy lời mời của chi nhánh mình
    let list = (db.invitations || []).filter((item) => canAccessStore(gate.user, item.store_id))

    if (storeId) {
      list = list.filter((item) => item.store_id === storeId)
    }

    if (status && status !== 'all') {
      list = list.filter((item) => item.status === status)
    }

    return NextResponse.json({
      ok: true,
      success: true,
      count: list.length,
      data: list,
    })
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Lỗi hệ thống'
    return NextResponse.json({ success: false, error: message }, { status: 500 })
  }
}

const OPEN_STATUSES = ['pending', 'sent', 'submitted', 'needs_revision']

function toPositiveNumber(value: unknown): number | undefined {
  if (value === null || value === undefined || value === '') return undefined
  const n = Number(value)
  return Number.isFinite(n) && n > 0 ? n : undefined
}

function trimOrUndefined(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() ? value.trim() : undefined
}

export async function POST(req: NextRequest) {
  const gate = await requireAuth(req, MANAGER_ROLES)
  if (!gate.ok) return gate.response
  try {
    const body = await req.json()
    const db = await getServerDb()
    if (!db.invitations) {
      db.invitations = []
    }

    const {
      full_name,
      phone,
      email,
      store_id,
      position_id,
      role = 'employee',
      employee_type,
    } = body

    if (!full_name || !phone || !email || !store_id || !position_id) {
      return NextResponse.json(
        { success: false, error: 'Thiếu thông tin bắt buộc (họ tên, số điện thoại, email, chi nhánh, vị trí)' },
        { status: 400 }
      )
    }

    const denied = checkInvitationPermission(gate.user, 'invite', db, store_id)
    if (denied) return denied

    // Bắt buộc chọn bán thời gian / toàn thời gian và nhập lương tương ứng
    if (employee_type !== 'part_time' && employee_type !== 'full_time') {
      return NextResponse.json(
        { success: false, error: 'Vui lòng chọn Bán thời gian (Part-time) hoặc Toàn thời gian (Full-time)' },
        { status: 400 }
      )
    }
    const officialSalary = toPositiveNumber(body.official_salary)
    const hourlyRate = toPositiveNumber(body.hourly_rate)
    if (employee_type === 'full_time' && !officialSalary) {
      return NextResponse.json(
        { success: false, error: 'Nhân viên toàn thời gian cần nhập lương tháng' },
        { status: 400 }
      )
    }
    if (employee_type === 'part_time' && !hourlyRate) {
      return NextResponse.json(
        { success: false, error: 'Nhân viên bán thời gian cần nhập lương theo giờ' },
        { status: 400 }
      )
    }

    const normEmail = String(email).trim().toLowerCase()
    const normPhone = String(phone).replace(/\D/g, '')
    const samePerson = (e?: string, p?: string) =>
      (e || '').trim().toLowerCase() === normEmail ||
      (normPhone.length >= 9 && (p || '').replace(/\D/g, '') === normPhone)
    const existingEmployee = (db.employees || []).find((emp) => emp.status !== 'resigned' && samePerson(emp.email, emp.phone))
    if (existingEmployee) {
      return NextResponse.json(
        { success: false, error: `Email hoặc số điện thoại đã thuộc về nhân viên ${existingEmployee.full_name}` },
        { status: 409 }
      )
    }
    const openInvitation = db.invitations.find((inv) => OPEN_STATUSES.includes(inv.status) && samePerson(inv.email, inv.phone))
    if (openInvitation) {
      return NextResponse.json(
        { success: false, error: `Đã có lời mời đang chờ xử lý cho ${openInvitation.full_name}` },
        { status: 409 }
      )
    }

    // Mã link ngẫu nhiên khó đoán; id không còn đánh số liên tiếp để tránh trùng
    const token = `inv_${randomBytes(24).toString('base64url')}`
    const id = `inv-${Date.now().toString(36)}-${randomBytes(3).toString('hex')}`

    const newInvitation: ServerInvitation = {
      id,
      token,
      full_name: String(full_name).trim(),
      phone: String(phone).trim(),
      email: normEmail,
      store_id,
      position_id,
      role: role === 'shift_leader' ? 'shift_leader' : 'employee',
      status: 'pending',
      employee_type,
      // Toàn thời gian: lương tháng; bán thời gian: lương giờ. Không lưu ô còn lại để tránh nhầm.
      official_salary: employee_type === 'full_time' ? officialSalary : undefined,
      hourly_rate: employee_type === 'part_time' ? hourlyRate : undefined,
      kpi_salary: toPositiveNumber(body.kpi_salary),
      is_probationary: body.is_probationary === true,
      probation_end_date: body.is_probationary === true ? trimOrUndefined(body.probation_end_date) : undefined,
      probation_salary_mode: body.probation_salary_mode === 'fixed_amount' ? 'fixed_amount' : body.is_probationary === true ? 'percent_of_official' : undefined,
      probation_salary_value: body.is_probationary === true ? toPositiveNumber(body.probation_salary_value) : undefined,
      department_name: trimOrUndefined(body.department_name),
      job_level: trimOrUndefined(body.job_level),
      hire_date: trimOrUndefined(body.hire_date),
      notes: trimOrUndefined(body.notes),
      email_subject: trimOrUndefined(body.email_subject),
      email_personal_note: trimOrUndefined(body.email_personal_note),
      email_deadline: trimOrUndefined(body.email_deadline),
      email_support_name: trimOrUndefined(body.email_support_name),
      email_support_info: trimOrUndefined(body.email_support_info),
      send_status: 'not_sent',
      send_attempt_count: 0,
      invited_by: gate.user.userId,
      created_at: new Date().toISOString(),
    }

    db.invitations.unshift(newInvitation)
    await saveServerDb(db)

    return NextResponse.json({
      ok: true,
      success: true,
      invitation: newInvitation,
      data: newInvitation,
    })
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Lỗi hệ thống'
    return NextResponse.json({ success: false, error: message }, { status: 500 })
  }
}
