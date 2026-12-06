import { NextRequest, NextResponse } from 'next/server'
import { getServerDb, saveServerDb } from '@/lib/server/db'
import { canAccessStore, MANAGER_ROLES, requireAuth } from '@/lib/server/auth-helper'
import { approveDevice, getSuspicionReasons, SUSPICION_LABELS } from '@/lib/attendance/checkin-layers'
import type { CheckinEvidence } from '@/lib/attendance/checkin-layers'

/**
 * Kiểm tra chấm công (quản lý chi nhánh, CEO, HR).
 * GET ?store_id=&from=YYYY-MM-DD&to=YYYY-MM-DD: lượt chấm công kèm bằng chứng (ảnh, thiết bị, IP, GPS)
 *   và lý do nghi vấn; danh sách điện thoại mới đang chờ duyệt.
 * POST { action: 'approve_device' | 'reject_device', device_record_id }: duyệt / từ chối điện thoại mới.
 */
function evidenceView(ev: CheckinEvidence | undefined) {
  if (!ev) return null
  return { ...ev, suspicions: getSuspicionReasons(ev).map((r) => ({ code: r, label: SUSPICION_LABELS[r] })) }
}

export async function GET(req: NextRequest) {
  const gate = await requireAuth(req, MANAGER_ROLES)
  if (!gate.ok) return gate.response
  const params = new URL(req.url).searchParams
  const storeFilter = params.get('store_id') || ''
  const to = params.get('to') || new Date().toISOString().slice(0, 10)
  const from = params.get('from') || new Date(Date.now() - 13 * 86_400_000).toISOString().slice(0, 10)

  const db = await getServerDb()
  const stores = (db.stores || []).filter((s) => s.is_active !== false && canAccessStore(gate.user, s.id))
  const storeIds = new Set(stores.map((s) => s.id).filter((id) => !storeFilter || id === storeFilter))

  const records = (db.attendance || [])
    .filter((l) => storeIds.has(l.store_id) && l.date >= from && l.date <= to)
    .filter((l) => l.check_in_evidence || l.check_out_evidence || l.manual_by)
    .map((l) => ({
      id: l.id,
      date: l.date,
      employee_id: l.employee_id,
      employee_name: l.employee_name,
      store_id: l.store_id,
      store_name: l.store_name,
      check_in_time: l.check_in_time,
      check_out_time: l.check_out_time || null,
      manual_by: l.manual_by || null,
      manual_reason: l.manual_reason || null,
      check_in: evidenceView(l.check_in_evidence),
      check_out: evidenceView(l.check_out_evidence),
    }))
    .sort((a, b) => (a.check_in_time < b.check_in_time ? 1 : -1))

  const employeeStore = new Map((db.employees || []).map((e) => [e.id, e]))
  const pendingDevices = (db.employee_devices || [])
    .filter((d) => d.status === 'pending')
    .map((d) => ({ d, emp: employeeStore.get(d.employee_id) }))
    .filter(({ emp }) => emp && storeIds.has(emp.store_id))
    .map(({ d, emp }) => ({
      id: d.id,
      employee_id: d.employee_id,
      employee_name: emp?.full_name || d.employee_id,
      store_id: emp?.store_id || '',
      label: d.label,
      created_at: d.created_at,
    }))

  return NextResponse.json({
    success: true,
    data: { from, to, stores: stores.map((s) => ({ id: s.id, name: s.name })), records, pending_devices: pendingDevices },
  })
}

export async function POST(req: NextRequest) {
  const gate = await requireAuth(req, MANAGER_ROLES)
  if (!gate.ok) return gate.response
  const body = await req.json().catch(() => ({}))
  const recordId = typeof body.device_record_id === 'string' ? body.device_record_id : ''
  const db = await getServerDb()
  const devices = db.employee_devices || []
  const target = devices.find((d) => d.id === recordId && d.status === 'pending')
  const emp = target ? db.employees.find((e) => e.id === target.employee_id) : undefined
  if (!target || !emp || !canAccessStore(gate.user, emp.store_id)) {
    return NextResponse.json({ success: false, error: 'Không tìm thấy yêu cầu đổi điện thoại.' }, { status: 404 })
  }
  const nowIso = new Date().toISOString()
  if (body.action === 'approve_device') {
    if (devices.some((d) => d.device_id === target.device_id && d.employee_id !== target.employee_id && d.status === 'active')) {
      return NextResponse.json({ success: false, error: 'Điện thoại này đang chấm công cho tài khoản khác, không thể duyệt.' }, { status: 400 })
    }
    db.employee_devices = approveDevice(devices, recordId, gate.user.userId, nowIso)
    await saveServerDb(db)
    return NextResponse.json({ success: true, message: `Đã duyệt điện thoại mới cho ${emp.full_name}. Điện thoại cũ không còn chấm công được.` })
  }
  if (body.action === 'reject_device') {
    db.employee_devices = devices.map((d) => (d.id === recordId ? { ...d, status: 'revoked' as const, approved_by: gate.user.userId, approved_at: nowIso } : d))
    await saveServerDb(db)
    return NextResponse.json({ success: true, message: `Đã từ chối điện thoại mới của ${emp.full_name}.` })
  }
  return NextResponse.json({ success: false, error: 'Thao tác không hợp lệ.' }, { status: 400 })
}
