'use client'

import type {
  EmployeeInvitation,
  InvitationFormData,
  InvitationStatus,
} from '@/lib/mock-data-employee-ext'
import type { InvitationSettings } from '@/lib/invitations/invitation-settings'
import { isInvitationExpired } from '@/lib/invitations/invitation-settings'
import { EmployeeService } from '@/lib/services/employees/employee-service'

/**
 * Lời mời nhân viên mới lưu trên máy chủ (nguồn chính).
 * Trình duyệt chỉ giữ bản sao để các màn hình cũ hiển thị.
 */

type ServerInvitationStatus = 'pending' | 'sent' | 'submitted' | 'needs_revision' | 'approved' | 'rejected' | 'cancelled'

type ServerInvitationRecord = Omit<EmployeeInvitation, 'status' | 'invited_at' | 'public_access_token' | 'emergency_contact' | 'gender'> & {
  status: ServerInvitationStatus
  token: string
  created_at: string
  gender?: string
  emergency_contact_name?: string
  emergency_contact_phone?: string
}

export type InvitationStatusAction = 'reject' | 'request_revision' | 'cancel' | 'mark_shared'

interface ApiResult<T> {
  ok: boolean
  data?: T
  error?: string
}

async function readJson(res: Response): Promise<Record<string, unknown>> {
  try {
    return (await res.json()) as Record<string, unknown>
  } catch {
    return {}
  }
}

function errorOf(body: Record<string, unknown>, fallback: string): string {
  return typeof body.error === 'string' && body.error ? body.error : fallback
}

function mapStatus(item: ServerInvitationRecord): InvitationStatus {
  const open = ['pending', 'sent', 'needs_revision'].includes(item.status)
  if (open && isInvitationExpired(item.expires_at)) return 'expired'
  switch (item.status) {
    case 'pending':
      return item.send_status === 'sent_success' ? 'sent' : 'draft'
    case 'submitted':
      return 'pending_approval'
    default:
      return item.status
  }
}

export function mapServerInvitation(item: ServerInvitationRecord): EmployeeInvitation {
  const gender = item.gender === 'male' || item.gender === 'female' || item.gender === 'other' ? item.gender : undefined
  const emergency = [item.emergency_contact_name, item.emergency_contact_phone].filter(Boolean).join(' - ')
  return {
    ...item,
    status: mapStatus(item),
    invited_at: item.created_at,
    invited_by: item.invited_by || '',
    public_access_token: item.token,
    gender,
    emergency_contact: emergency || undefined,
    hr_notes: item.notes,
  }
}

/** Tải danh sách lời mời từ máy chủ và cập nhật bản sao trên trình duyệt. */
export async function syncInvitationsFromServer(): Promise<ApiResult<EmployeeInvitation[]>> {
  try {
    const res = await fetch('/api/invitations', { cache: 'no-store' })
    const body = await readJson(res)
    if (!res.ok) return { ok: false, error: errorOf(body, 'Không tải được danh sách lời mời.') }
    const list = Array.isArray(body.data) ? (body.data as ServerInvitationRecord[]).map(mapServerInvitation) : []
    EmployeeService.replaceInvitationsFromServer(list)
    return { ok: true, data: list }
  } catch {
    return { ok: false, error: 'Không kết nối được máy chủ để tải lời mời.' }
  }
}

export async function createServerInvitation(
  form: InvitationFormData,
): Promise<ApiResult<EmployeeInvitation>> {
  try {
    const res = await fetch('/api/invitations', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(form),
    })
    const body = await readJson(res)
    if (!res.ok) return { ok: false, error: errorOf(body, 'Không tạo được lời mời.') }
    const record = (body.data || body.invitation) as ServerInvitationRecord | undefined
    return { ok: true, data: record ? mapServerInvitation(record) : undefined }
  } catch {
    return { ok: false, error: 'Không kết nối được máy chủ để tạo lời mời.' }
  }
}

export async function sendServerInvitationEmail(id: string): Promise<ApiResult<EmployeeInvitation>> {
  try {
    const res = await fetch('/api/invitations/send', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id }),
    })
    const body = await readJson(res)
    if (!res.ok || body.ok === false) return { ok: false, error: errorOf(body, 'Gửi email thất bại.') }
    const record = body.invitation as ServerInvitationRecord | undefined
    return { ok: true, data: record ? mapServerInvitation(record) : undefined }
  } catch {
    return { ok: false, error: 'Không kết nối được máy chủ để gửi email.' }
  }
}

export async function updateServerInvitationStatus(
  id: string,
  action: InvitationStatusAction,
  note?: string,
): Promise<ApiResult<EmployeeInvitation>> {
  try {
    const res = await fetch(`/api/invitations/${encodeURIComponent(id)}/status`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action, note }),
    })
    const body = await readJson(res)
    if (!res.ok) return { ok: false, error: errorOf(body, 'Không cập nhật được lời mời.') }
    const record = body.invitation as ServerInvitationRecord | undefined
    return { ok: true, data: record ? mapServerInvitation(record) : undefined }
  } catch {
    return { ok: false, error: 'Không kết nối được máy chủ.' }
  }
}

export async function approveServerInvitation(id: string): Promise<ApiResult<{ message: string }>> {
  try {
    const res = await fetch(`/api/invitations/${encodeURIComponent(id)}/approve`, { method: 'POST' })
    const body = await readJson(res)
    if (!res.ok) return { ok: false, error: errorOf(body, 'Không duyệt được hồ sơ.') }
    return { ok: true, data: { message: typeof body.message === 'string' ? body.message : 'Đã duyệt hồ sơ.' } }
  } catch {
    return { ok: false, error: 'Không kết nối được máy chủ để duyệt hồ sơ.' }
  }
}

export async function fetchInvitationSettings(): Promise<ApiResult<InvitationSettings>> {
  try {
    const res = await fetch('/api/invitations/settings', { cache: 'no-store' })
    const body = await readJson(res)
    if (!res.ok) return { ok: false, error: errorOf(body, 'Không tải được cài đặt lời mời.') }
    return { ok: true, data: body.data as InvitationSettings }
  } catch {
    return { ok: false, error: 'Không kết nối được máy chủ.' }
  }
}

export async function saveInvitationSettings(
  patch: Partial<Pick<InvitationSettings, 'link_expiry_days' | 'manager_can_invite' | 'manager_can_approve'>>,
): Promise<ApiResult<InvitationSettings>> {
  try {
    const res = await fetch('/api/invitations/settings', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(patch),
    })
    const body = await readJson(res)
    if (!res.ok) return { ok: false, error: errorOf(body, 'Không lưu được cài đặt lời mời.') }
    return { ok: true, data: body.data as InvitationSettings }
  } catch {
    return { ok: false, error: 'Không kết nối được máy chủ.' }
  }
}
