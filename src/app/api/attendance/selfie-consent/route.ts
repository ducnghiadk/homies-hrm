import { NextRequest, NextResponse } from 'next/server'
import { getServerDb, saveServerDb } from '@/lib/server/db'
import { getActiveUser } from '@/lib/server/auth-helper'

/**
 * POST: nhân viên đồng ý (1 lần) để hệ thống chụp và lưu ảnh khi chấm công.
 * Ảnh chỉ để quản lý đối soát, tự xóa sau số ngày cài đặt của chi nhánh.
 */
export async function POST(req: NextRequest) {
  const auth = await getActiveUser(req)
  if (!auth) return NextResponse.json({ success: false, error: 'Bạn cần đăng nhập.' }, { status: 401 })
  const db = await getServerDb()
  const idx = db.employees.findIndex((e) => e.id === auth.userId)
  if (idx < 0) return NextResponse.json({ success: false, error: 'Không tìm thấy hồ sơ nhân viên.' }, { status: 404 })
  if (!db.employees[idx].selfie_consent_at) {
    db.employees[idx] = { ...db.employees[idx], selfie_consent_at: new Date().toISOString() }
    await saveServerDb(db)
  }
  return NextResponse.json({ success: true, data: { selfie_consent_at: db.employees[idx].selfie_consent_at } })
}
