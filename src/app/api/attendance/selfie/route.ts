import { NextRequest, NextResponse } from 'next/server'
import { getServerDb } from '@/lib/server/db'
import { canAccessStore, MANAGER_ROLES, requireAuth } from '@/lib/server/auth-helper'
import { readSelfie } from '@/lib/server/selfie-storage'

/**
 * GET ?path=...: xem ảnh chụp lúc chấm công. Chỉ CEO / HR / quản lý của đúng chi nhánh.
 * Ảnh chỉ được tìm qua bản ghi chấm công có tham chiếu tới nó (không mở ảnh tùy ý).
 */
export async function GET(req: NextRequest) {
  const gate = await requireAuth(req, MANAGER_ROLES)
  if (!gate.ok) return gate.response
  const path = new URL(req.url).searchParams.get('path') || ''
  if (!path) return NextResponse.json({ success: false, error: 'Thiếu đường dẫn ảnh.' }, { status: 400 })
  const db = await getServerDb()
  const log = (db.attendance || []).find(
    (l) => l.check_in_evidence?.selfie_path === path || l.check_out_evidence?.selfie_path === path
  )
  if (!log || !canAccessStore(gate.user, log.store_id)) {
    return NextResponse.json({ success: false, error: 'Không tìm thấy ảnh hoặc bạn không có quyền xem.' }, { status: 404 })
  }
  const data = await readSelfie(path)
  if (!data) return NextResponse.json({ success: false, error: 'Ảnh không còn (đã quá hạn lưu hoặc bị mất).' }, { status: 404 })
  return new NextResponse(new Uint8Array(data), {
    headers: { 'Content-Type': 'image/jpeg', 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' },
  })
}
