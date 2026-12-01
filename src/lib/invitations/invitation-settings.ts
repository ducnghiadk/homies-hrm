/**
 * Cài đặt lời mời nhân viên mới (lưu trên máy chủ, CEO/HR sửa).
 * - Hạn dùng link mời: để trống = link không hết hạn.
 * - Quyền của quản lý cửa hàng / quản lý vùng: mời nhân viên mới, duyệt hồ sơ.
 *   CEO và HR luôn có quyền; mặc định quản lý chưa có quyền cho đến khi CEO bật trong Phân quyền.
 */

export interface InvitationSettings {
  /** Số ngày link mời còn dùng được, tính từ lần gửi email gần nhất. null = không hết hạn. */
  link_expiry_days: number | null
  /** Quản lý cửa hàng / quản lý vùng được tạo và gửi lời mời cho chi nhánh mình. */
  manager_can_invite: boolean
  /** Quản lý cửa hàng / quản lý vùng được duyệt, yêu cầu bổ sung, từ chối hồ sơ của chi nhánh mình. */
  manager_can_approve: boolean
  updated_at?: string
  updated_by?: string
}

export const DEFAULT_INVITATION_SETTINGS: InvitationSettings = {
  link_expiry_days: null,
  manager_can_invite: false,
  manager_can_approve: false,
}

const ALWAYS_ALLOWED_ROLES = ['ceo', 'hr_admin']
const MANAGER_ROLES = ['store_manager', 'area_manager']

export function normalizeInvitationSettings(input: unknown): InvitationSettings {
  const raw = (input && typeof input === 'object' ? input : {}) as Record<string, unknown>
  const days = raw.link_expiry_days
  let linkExpiryDays: number | null = null
  if (days !== null && days !== undefined && days !== '') {
    const n = Number(days)
    if (Number.isFinite(n) && n >= 1) linkExpiryDays = Math.min(Math.floor(n), 365)
  }
  return {
    link_expiry_days: linkExpiryDays,
    manager_can_invite: raw.manager_can_invite === true,
    manager_can_approve: raw.manager_can_approve === true,
    updated_at: typeof raw.updated_at === 'string' ? raw.updated_at : undefined,
    updated_by: typeof raw.updated_by === 'string' ? raw.updated_by : undefined,
  }
}

export type InvitationAction = 'invite' | 'approve'

/** Vai trò này có được mời (invite) hoặc duyệt (approve) nhân viên mới không. */
export function canRoleManageInvitations(role: string, action: InvitationAction, settings: InvitationSettings): boolean {
  if (ALWAYS_ALLOWED_ROLES.includes(role)) return true
  if (!MANAGER_ROLES.includes(role)) return false
  return action === 'invite' ? settings.manager_can_invite : settings.manager_can_approve
}

/** Tính hạn dùng link từ thời điểm gửi. Trả undefined khi cài đặt để trống (không hết hạn). */
export function computeInvitationExpiry(sentAt: Date, settings: InvitationSettings): string | undefined {
  if (!settings.link_expiry_days) return undefined
  return new Date(sentAt.getTime() + settings.link_expiry_days * 24 * 60 * 60 * 1000).toISOString()
}

export function isInvitationExpired(expiresAt: string | undefined | null, now: Date = new Date()): boolean {
  if (!expiresAt) return false
  const t = Date.parse(expiresAt)
  if (Number.isNaN(t)) return false
  return t < now.getTime()
}
