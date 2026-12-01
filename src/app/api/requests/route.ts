import { NextRequest, NextResponse } from 'next/server'
import { getServerDb, saveServerDb, ServerRequest } from '@/lib/server/db'
import { OPERATOR_ROLES, canAccessStore, getActiveUser, hasRequiredRole, isChainWideRole, requireAuth } from '@/lib/server/auth-helper'

const ALLOWED_APPROVER_ROLES = ['ceo', 'hr_admin', 'store_manager', 'area_manager', 'shift_leader']
/** Ảnh/giấy tờ đính kèm gửi dạng chuỗi; giới hạn để kho dữ liệu không phình to. */
const MAX_DOCUMENT_URL_LENGTH = 400_000

type RequestStatus = ServerRequest['status']

function toStatus(value: unknown): RequestStatus | null {
  const upper = String(value || '').toUpperCase()
  if (upper === 'APPROVED' || upper === 'REJECTED' || upper === 'PENDING' || upper === 'CANCELLED') return upper
  return null
}

function optionalString(value: unknown, max = 2000): string | undefined {
  if (typeof value !== 'string') return undefined
  const trimmed = value.trim()
  return trimmed ? trimmed.slice(0, max) : undefined
}

function saveFailed() {
  return NextResponse.json(
    { success: false, error: 'Không lưu được dữ liệu lên máy chủ, vui lòng thử lại.' },
    { status: 503 }
  )
}

export async function GET(req: NextRequest) {
  const gate = await requireAuth(req)
  if (!gate.ok) return gate.response
  try {
    const { searchParams } = new URL(req.url)
    const storeId = searchParams.get('store_id')
    // Nhân viên thường chỉ xem đơn của chính mình
    const isOperator = hasRequiredRole(gate.user.role, OPERATOR_ROLES)
    const employeeId = isOperator ? searchParams.get('employee_id') : gate.user.userId
    const status = searchParams.get('status')
    const type = searchParams.get('type')

    const db = await getServerDb()
    let list = db.requests || []

    // Quản lý cửa hàng / trưởng ca chỉ thấy đơn trong chi nhánh mình (và đơn của chính mình)
    if (isOperator && !isChainWideRole(gate.user.role)) {
      list = list.filter((r) => r.employee_id === gate.user.userId || canAccessStore(gate.user, r.store_id))
    }

    if (storeId) {
      list = list.filter((r) => r.store_id === storeId)
    }

    if (employeeId) {
      list = list.filter((r) => r.employee_id === employeeId)
    }

    if (status) {
      list = list.filter((r) => r.status.toUpperCase() === status.toUpperCase())
    }

    if (type) {
      list = list.filter((r) => r.type === type)
    }

    return NextResponse.json({
      success: true,
      count: list.length,
      data: list,
    })
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Lỗi hệ thống'
    return NextResponse.json({ success: false, error: message }, { status: 500 })
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json()
    const { id, request_id, action, employee_id, type, title, reason, amount, date, notes } = body
    const targetId = id || request_id

    const db = await getServerDb()
    if (!db.requests) db.requests = []

    // 1. Hủy đơn: chính người tạo (khi đơn còn chờ duyệt) hoặc người có quyền duyệt
    if (targetId && action === 'cancel') {
      const auth = await getActiveUser(req)
      if (!auth) {
        return NextResponse.json({ success: false, error: 'Vui lòng đăng nhập để hủy đơn' }, { status: 401 })
      }
      const idx = db.requests.findIndex((r) => r.id === targetId)
      if (idx < 0) {
        return NextResponse.json({ success: false, error: 'Không tìm thấy đơn yêu cầu' }, { status: 404 })
      }
      const current = db.requests[idx]
      const isOwner = current.employee_id === auth.userId
      const isApprover = ALLOWED_APPROVER_ROLES.includes(auth.role) && canAccessStore(auth, current.store_id)
      if (!isOwner && !isApprover) {
        return NextResponse.json({ success: false, error: 'Bạn không có quyền hủy đơn này' }, { status: 403 })
      }
      if (current.status !== 'PENDING' && !isApprover) {
        return NextResponse.json({ success: false, error: 'Đơn đã được xử lý, không thể tự hủy' }, { status: 409 })
      }
      const now = new Date().toISOString()
      db.requests[idx] = { ...current, status: 'CANCELLED', updated_at: now, notes: optionalString(notes) || current.notes }
      const saved = await saveServerDb(db)
      if (!saved.ok) return saveFailed()
      return NextResponse.json({ success: true, message: 'Đã hủy đơn', data: { ...db.requests[idx], status: 'cancelled' } })
    }

    // 2. Phê duyệt hoặc Từ chối đơn có sẵn (nếu có action = 'approve' | 'reject' hoặc có status)
    // Gửi kèm `status` khi tạo đơn mới (mã đơn chưa có) thì không coi là duyệt đơn.
    const targetExists = Boolean(targetId) && db.requests.some((r) => r.id === targetId)
    if (targetId && (action === 'approve' || action === 'reject' || (body.status && targetExists))) {
      const auth = await getActiveUser(req)
      if (!auth) {
        return NextResponse.json(
          { success: false, error: 'Vui lòng đăng nhập để phê duyệt đơn từ' },
          { status: 401 }
        )
      }

      if (!ALLOWED_APPROVER_ROLES.includes(auth.role)) {
        return NextResponse.json(
          { success: false, error: 'Không đủ thẩm quyền: Bạn không có quyền phê duyệt hoặc từ chối đơn' },
          { status: 403 }
        )
      }

      const idx = db.requests.findIndex((r) => r.id === targetId)
      if (idx < 0) {
        return NextResponse.json({ success: false, error: 'Không tìm thấy đơn yêu cầu' }, { status: 404 })
      }

      if (!canAccessStore(auth, db.requests[idx].store_id)) {
        return NextResponse.json(
          { success: false, error: 'Bạn chỉ được duyệt đơn của nhân viên trong chi nhánh mình' },
          { status: 403 }
        )
      }

      const statusFromAction: RequestStatus | null = action === 'approve' ? 'APPROVED' : action === 'reject' ? 'REJECTED' : null
      const newStatus: RequestStatus = statusFromAction || toStatus(body.status) || 'PENDING'
      if (newStatus === 'CANCELLED') {
        return NextResponse.json({ success: false, error: 'Dùng thao tác hủy đơn để hủy' }, { status: 400 })
      }
      const approverName = auth.employee?.full_name || auth.userId || 'Quản lý'
      const now = new Date().toISOString()

      db.requests[idx] = {
        ...db.requests[idx],
        status: newStatus,
        approved_by: approverName,
        approver_id: auth.userId,
        approved_at: now,
        updated_at: now,
        approver_comment: optionalString(body.approver_comment) ?? db.requests[idx].approver_comment,
        notes: notes || db.requests[idx].notes,
      }

      const saved = await saveServerDb(db)
      if (!saved.ok) return saveFailed()
      return NextResponse.json({
        success: true,
        message: `Đã ${newStatus === 'APPROVED' ? 'duyệt' : newStatus === 'REJECTED' ? 'từ chối' : 'cập nhật'} đơn thành công`,
        data: {
          ...db.requests[idx],
          status: newStatus.toLowerCase(), // hỗ trợ client kiểm tra lowercase
        },
      })
    }

    // 3. Tạo đơn mới: phải đăng nhập; nhân viên chỉ tạo đơn cho chính mình
    const creator = await requireAuth(req)
    if (!creator.ok) return creator.response
    if (employee_id && employee_id !== creator.user.userId && !hasRequiredRole(creator.user.role, OPERATOR_ROLES)) {
      return NextResponse.json({ success: false, error: 'Bạn chỉ được tạo đơn cho chính mình' }, { status: 403 })
    }

    if (!employee_id || !type || !reason) {
      return NextResponse.json(
        { success: false, error: 'Thiếu thông tin bắt buộc (employee_id, type, reason)' },
        { status: 400 }
      )
    }

    const emp = db.employees.find((e) => e.id === employee_id)
    if (employee_id !== creator.user.userId && emp && !canAccessStore(creator.user, emp.store_id)) {
      return NextResponse.json({ success: false, error: 'Bạn chỉ được tạo đơn cho nhân viên trong chi nhánh mình' }, { status: 403 })
    }

    const documentUrl = optionalString(body.document_url, MAX_DOCUMENT_URL_LENGTH + 1)
    if (documentUrl && documentUrl.length > MAX_DOCUMENT_URL_LENGTH) {
      return NextResponse.json({ success: false, error: 'Tệp đính kèm quá lớn, vui lòng chọn tệp nhỏ hơn.' }, { status: 400 })
    }

    const now = new Date().toISOString()
    const isLeave = type === 'leave'
    const days = Number(body.days)
    const newRequest: ServerRequest = {
      id: typeof id === 'string' && /^[A-Za-z0-9_-]{3,80}$/.test(id) && !targetExists
        ? id
        : `req-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      employee_id,
      employee_name: emp?.full_name || body.employee_name || 'Nhân sự',
      store_id: emp?.store_id || body.store_id || 'store-001',
      type,
      title: title || (type === 'leave' ? 'Đơn xin nghỉ phép' : type === 'salary_advance' ? 'Đề nghị tạm ứng lương' : type === 'shift_swap' ? 'Yêu cầu đổi ca' : 'Giải trình chấm công'),
      reason,
      amount: amount ? Number(amount) : undefined,
      date: date || body.start_date || now.slice(0, 10),
      status: 'PENDING',
      created_at: now,
      updated_at: now,
      notes: notes || '',
      ...(isLeave ? {
        leave_type: optionalString(body.leave_type, 50),
        start_date: optionalString(body.start_date, 10),
        end_date: optionalString(body.end_date, 10),
        days: Number.isFinite(days) && days > 0 ? days : undefined,
        is_half_day: Boolean(body.is_half_day),
        half_day_period: body.half_day_period === 'afternoon' ? 'afternoon' : body.half_day_period === 'morning' ? 'morning' : undefined,
        document_url: documentUrl,
      } : {}),
    }

    db.requests.unshift(newRequest)
    const saved = await saveServerDb(db)
    if (!saved.ok) return saveFailed()

    return NextResponse.json({
      success: true,
      message: 'Tạo đơn yêu cầu thành công',
      data: newRequest,
    })
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Lỗi hệ thống'
    return NextResponse.json({ success: false, error: message }, { status: 500 })
  }
}
