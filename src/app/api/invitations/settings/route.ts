import { NextRequest, NextResponse } from 'next/server'
import { requireAuth, ADMIN_ROLES, MANAGER_ROLES } from '@/lib/server/auth-helper'
import { getServerDb, saveServerDb } from '@/lib/server/db'
import { normalizeInvitationSettings } from '@/lib/invitations/invitation-settings'
import { getInvitationSettings } from '@/lib/server/invitation-access'

/** GET: quản lý trở lên đọc cài đặt lời mời (để biết mình có quyền mời/duyệt không). */
export async function GET(req: NextRequest) {
  const gate = await requireAuth(req, MANAGER_ROLES)
  if (!gate.ok) return gate.response
  const db = await getServerDb()
  return NextResponse.json({ success: true, data: getInvitationSettings(db) })
}

/**
 * PUT: CEO/HR lưu cài đặt. Chỉ ghi các ô được gửi lên, ô không gửi giữ nguyên
 * (màn Lời mời chỉ gửi hạn link, màn Phân quyền chỉ gửi quyền của quản lý).
 */
export async function PUT(req: NextRequest) {
  const gate = await requireAuth(req, ADMIN_ROLES)
  if (!gate.ok) return gate.response
  try {
    const body = (await req.json()) as Record<string, unknown>
    const db = await getServerDb()
    const current = getInvitationSettings(db)
    const merged: Record<string, unknown> = { ...current }
    for (const key of ['link_expiry_days', 'manager_can_invite', 'manager_can_approve']) {
      if (key in body) merged[key] = body[key]
    }
    const next = normalizeInvitationSettings({
      ...merged,
      updated_at: new Date().toISOString(),
      updated_by: gate.user.userId,
    })
    db.invitation_settings = next
    await saveServerDb(db)
    return NextResponse.json({ success: true, data: next })
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Lỗi hệ thống'
    return NextResponse.json({ success: false, error: message }, { status: 500 })
  }
}
