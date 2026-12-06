import { NextRequest, NextResponse } from 'next/server'
import { requireAuth, MANAGER_ROLES } from '@/lib/server/auth-helper'
import { getServerDb, saveServerDb } from '@/lib/server/db'
import { sendInvitationEmail } from '@/lib/server/invitation-email-service'
import { checkInvitationPermission, getInvitationSettings } from '@/lib/server/invitation-access'
import { computeInvitationExpiry } from '@/lib/invitations/invitation-settings'

const SENDABLE_STATUSES = ['pending', 'sent', 'needs_revision']

/**
 * Gửi (hoặc gửi lại) email mời cho một lời mời đã lưu trên máy chủ.
 * Link trong email dùng mã bí mật của lời mời; hạn link tính lại từ lần gửi này theo Cài đặt lời mời.
 */
export async function POST(request: NextRequest) {
  const gate = await requireAuth(request, MANAGER_ROLES)
  if (!gate.ok) return gate.response
  try {
    const body = (await request.json()) as { id?: string; invitation?: { id?: string } }
    const id = body.id || body.invitation?.id
    if (!id) {
      return NextResponse.json({ ok: false, error: 'Thiếu mã lời mời để gửi email.' }, { status: 400 })
    }

    const db = await getServerDb()
    const list = db.invitations || []
    const index = list.findIndex((item) => item.id === id)
    if (index === -1) {
      return NextResponse.json({ ok: false, error: 'Không tìm thấy lời mời trên máy chủ.' }, { status: 404 })
    }
    const invitation = list[index]

    const denied = checkInvitationPermission(gate.user, 'invite', db, invitation.store_id)
    if (denied) return denied

    if (!SENDABLE_STATUSES.includes(invitation.status)) {
      return NextResponse.json(
        { ok: false, error: 'Lời mời đã được nộp, duyệt, từ chối hoặc hủy nên không gửi lại được.' },
        { status: 400 },
      )
    }

    const now = new Date()
    const expiresAt = computeInvitationExpiry(now, getInvitationSettings(db))

    const result = await sendInvitationEmail({
      token: invitation.token,
      expiresAt,
      storeName: (db.stores || []).find((store) => store.id === invitation.store_id)?.name,
      fallbackAppBaseUrl: request.nextUrl.origin,
      invitation: {
        id: invitation.id,
        full_name: invitation.full_name,
        email: invitation.email,
        store_id: invitation.store_id,
        position_id: invitation.position_id,
        email_subject: invitation.email_subject,
        email_personal_note: invitation.email_personal_note,
        email_deadline: invitation.email_deadline,
        email_support_name: invitation.email_support_name,
        email_support_info: invitation.email_support_info,
        hire_date: invitation.hire_date,
        department_name: invitation.department_name,
        employee_type: invitation.employee_type,
        job_level: invitation.job_level,
        official_salary: invitation.official_salary,
        hourly_rate: invitation.hourly_rate,
        kpi_salary: invitation.kpi_salary,
        is_probationary: invitation.is_probationary,
        probation_end_date: invitation.probation_end_date,
        probation_salary_mode: invitation.probation_salary_mode,
        probation_salary_value: invitation.probation_salary_value,
      },
    })

    invitation.send_attempt_count = (invitation.send_attempt_count || 0) + 1
    if (!result.ok) {
      invitation.send_status = 'sent_failed'
      invitation.last_send_error = result.error
      list[index] = invitation
      await saveServerDb(db)
      return NextResponse.json({ ok: false, error: result.error, invitation }, { status: 400 })
    }

    invitation.send_status = 'sent_success'
    invitation.last_send_error = undefined
    invitation.last_sent_at = now.toISOString()
    invitation.expires_at = expiresAt
    if (invitation.status === 'pending') invitation.status = 'sent'
    list[index] = invitation
    await saveServerDb(db)

    return NextResponse.json({ ok: true, invitation })
  } catch {
    return NextResponse.json(
      { ok: false, error: 'Không thể xử lý yêu cầu gửi email lời mời.' },
      { status: 500 },
    )
  }
}
