import { NextRequest, NextResponse } from 'next/server'
import { requireAuth, MANAGER_ROLES } from '@/lib/server/auth-helper'
import { checkInvitationPermission } from '@/lib/server/invitation-access'
import { getServerDb, saveServerDb, ServerEmployee } from '@/lib/server/db'

export async function POST(
  req: NextRequest,
  props: { params: Promise<{ id: string }> }
) {
  const gate = await requireAuth(req, MANAGER_ROLES)
  if (!gate.ok) return gate.response
  try {
    const { id } = await props.params
    const db = await getServerDb()
    if (!db.invitations) {
      db.invitations = []
    }
    if (!db.employees) {
      db.employees = []
    }

    const invIndex = db.invitations.findIndex((item) => item.id === id)
    if (invIndex === -1) {
      return NextResponse.json(
        { success: false, error: 'Không tìm thấy thông tin lời mời để phê duyệt' },
        { status: 404 }
      )
    }

    const inv = db.invitations[invIndex]

    if (inv.status === 'approved') {
      return NextResponse.json(
        { success: false, error: 'Lời mời này đã được phê duyệt trước đó' },
        { status: 400 }
      )
    }

    const denied = checkInvitationPermission(gate.user, 'approve', db, inv.store_id)
    if (denied) return denied

    if (inv.status !== 'submitted') {
      return NextResponse.json(
        { success: false, error: 'Ứng viên chưa nộp hồ sơ hoặc lời mời đã bị hủy, chưa thể duyệt' },
        { status: 400 }
      )
    }

    if (!inv.store_id) {
      return NextResponse.json(
        { success: false, error: 'Lời mời chưa có chi nhánh làm việc, vui lòng bổ sung trước khi duyệt' },
        { status: 400 }
      )
    }

    // Chặn tạo trùng: email hoặc số điện thoại đã thuộc về một nhân viên khác
    const normEmail = (inv.email || '').trim().toLowerCase()
    const normPhone = (inv.phone || '').replace(/\D/g, '')
    const duplicate = db.employees.find((emp) => {
      const empEmail = (emp.email || '').trim().toLowerCase()
      const empPhone = (emp.phone || '').replace(/\D/g, '')
      return (normEmail && empEmail === normEmail) || (normPhone.length >= 9 && empPhone === normPhone)
    })
    if (duplicate) {
      return NextResponse.json(
        {
          success: false,
          error: `Email hoặc số điện thoại đã thuộc về nhân viên ${duplicate.full_name} (${duplicate.employee_code || duplicate.id}). Vui lòng kiểm tra lại trước khi duyệt.`,
        },
        { status: 409 }
      )
    }

    // Tạo mã nhân viên tự động NVxxxx
    let maxNum = 28
    for (const emp of db.employees) {
      const match = emp.employee_code?.match(/NV0*(\d+)/i)
      if (match) {
        const num = parseInt(match[1], 10)
        if (!isNaN(num) && num > maxNum) maxNum = num
      }
    }
    const nextNum = maxNum + 1
    const newCode = `NV${nextNum.toString().padStart(4, '0')}`
    const newEmpId = `emp-${Date.now()}`

    const newEmployee: ServerEmployee = {
      id: newEmpId,
      full_name: inv.full_name,
      email: inv.email,
      password: '123456', // Mật khẩu mặc định theo yêu cầu Founder
      role: (inv.role as ServerEmployee['role']) || 'employee',
      store_id: inv.store_id,
      position_id: inv.position_id || 'pos-pha-che',
      phone: inv.phone,
      employee_code: newCode,
      status: 'active',
      account_status: 'dang_hoat_dong',
      department_name: inv.department_name || 'Vận hành cửa hàng',
      // Không tự đặt mức lương mặc định: chưa nhập thì để 0, bảng lương sẽ báo thiếu đơn giá
      base_salary: inv.official_salary || 0,
      hourly_rate: inv.hourly_rate || 0,
      hire_date: inv.hire_date || new Date().toISOString().split('T')[0],
      uniform_size: inv.uniform_size,
      bank_name: inv.bank_name,
      bank_account_no: inv.bank_account_number,
      bank_account_holder: inv.bank_account_name,
      id_card_front_url: inv.id_card_front_url,
      id_card_back_url: inv.id_card_back_url,
      health_cert_expiry: inv.health_cert_expiry,
      employee_type: inv.employee_type,
    }

    // Thêm vào danh sách nhân sự chính thức
    db.employees.unshift(newEmployee)

    // Cập nhật trạng thái lời mời sang approved
    inv.status = 'approved'
    inv.approved_at = new Date().toISOString()
    inv.confirmed_employee_id = newEmpId
    db.invitations[invIndex] = inv

    await saveServerDb(db)

    return NextResponse.json({
      ok: true,
      success: true,
      message: `Đã phê duyệt hồ sơ và kích hoạt tài khoản nhân viên ${inv.full_name} (${newCode})`,
      employee: newEmployee,
      invitation: inv,
    })
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Lỗi hệ thống'
    return NextResponse.json({ success: false, error: message }, { status: 500 })
  }
}
