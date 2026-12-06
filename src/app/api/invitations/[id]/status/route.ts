import { NextRequest, NextResponse } from 'next/server'
import { requireAuth, MANAGER_ROLES } from '@/lib/server/auth-helper'
import { getServerDb, saveServerDb } from '@/lib/server/db'
import { checkInvitationPermission, getInvitationSettings } from '@/lib/server/invitation-access'
import { computeInvitationExpiry } from '@/lib/invitations/invitation-settings'

type StatusAction = 'reject' | 'request_revision' | 'cancel' | 'mark_shared'

const ACTION_RULES: Record<StatusAction, { permission: 'invite' | 'approve'; from: string[] }> = {
  // Từ chối / yêu cầu bổ sung chỉ khi ứng viên đã nộp hồ sơ
  reject: { permission: 'approve', from: ['submitted'] },
  request_revision: { permission: 'approve', from: ['submitted'] },
  // Hủy lời mời khi chưa duyệt / chưa xử lý xong
  cancel: { permission: 'invite', from: ['pending', 'sent', 'needs_revision', 'submitted'] },
  // Quản lý tự gửi link (Zalo, tin nhắn) khi chưa cấu hình email
  mark_shared: { permission: 'invite', from: ['pending', 'sent', 'needs_revision'] },
}

/**
 * Đổi trạng thái lời mời trên máy chủ: từ chối, yêu cầu bổ sung, hủy,
 * hoặc đánh dấu đã tự gửi link cho ứng viên.
 */
export async function POST(req: NextRequest, props: { params: Promise<{ id: string }> }) {
  const gate = await requireAuth(req, MANAGER_ROLES)
  if (!gate.ok) return gate.response
  try {
    const { id } = await props.params
    const body = (await req.json()) as { action?: string; note?: string }
    const action = body.action as StatusAction
    const rule = ACTION_RULES[action]
    if (!rule) {
      return NextResponse.json({ success: false, error: 'Thao tác không hợp lệ.' }, { status: 400 })
    }

    const db = await getServerDb()
    const list = db.invitations || []
    const index = list.findIndex((item) => item.id === id)
    if (index === -1) {
      return NextResponse.json({ success: false, error: 'Không tìm thấy lời mời.' }, { status: 404 })
    }
    const invitation = list[index]

    const denied = checkInvitationPermission(gate.user, rule.permission, db, invitation.store_id)
    if (denied) return denied

    if (!rule.from.includes(invitation.status)) {
      return NextResponse.json(
        { success: false, error: 'Trạng thái hiện tại của lời mời không cho phép thao tác này.' },
        { status: 400 },
      )
    }

    const note = (body.note || '').trim()
    const now = new Date()

    if (action === 'request_revision') {
      if (!note) {
        return NextResponse.json({ success: false, error: 'Vui lòng ghi rõ cần ứng viên bổ sung gì.' }, { status: 400 })
      }
      invitation.status = 'needs_revision'
      invitation.revision_request_note = note
      // Mở lại hạn link để ứng viên kịp bổ sung
      invitation.expires_at = computeInvitationExpiry(now, getInvitationSettings(db))
    } else if (action === 'reject') {
      invitation.status = 'rejected'
      invitation.rejected_at = now.toISOString()
      if (note) invitation.notes = note
    } else if (action === 'cancel') {
      invitation.status = 'cancelled'
      invitation.cancelled_at = now.toISOString()
    } else if (action === 'mark_shared') {
      invitation.status = invitation.status === 'needs_revision' ? 'needs_revision' : 'sent'
      invitation.last_sent_at = now.toISOString()
      invitation.expires_at = computeInvitationExpiry(now, getInvitationSettings(db))
    }

    list[index] = invitation
    db.invitations = list
    await saveServerDb(db)
    return NextResponse.json({ success: true, invitation })
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Lỗi hệ thống'
    return NextResponse.json({ success: false, error: message }, { status: 500 })
  }
}
