import { NextResponse } from 'next/server'
import type { AuthenticatedUser } from '@/lib/server/auth-helper'
import { canAccessStore } from '@/lib/server/auth-helper'
import type { ServerDatabaseSchema } from '@/lib/server/db'
import {
  canRoleManageInvitations,
  normalizeInvitationSettings,
  type InvitationAction,
  type InvitationSettings,
} from '@/lib/invitations/invitation-settings'

export function getInvitationSettings(db: ServerDatabaseSchema): InvitationSettings {
  return normalizeInvitationSettings(db.invitation_settings)
}

/**
 * Kiểm tra quyền mời / duyệt theo Cài đặt phân quyền và phạm vi chi nhánh.
 * Trả về response lỗi khi không có quyền, null khi được phép.
 */
export function checkInvitationPermission(
  user: AuthenticatedUser,
  action: InvitationAction,
  db: ServerDatabaseSchema,
  storeId?: string | null,
): NextResponse | null {
  const settings = getInvitationSettings(db)
  if (!canRoleManageInvitations(user.role, action, settings)) {
    const what = action === 'invite' ? 'mời nhân viên mới' : 'duyệt hồ sơ nhân viên mới'
    return NextResponse.json(
      { success: false, error: `Tài khoản của bạn chưa được cấp quyền ${what}. CEO có thể bật quyền này trong Cài đặt > Phân quyền.` },
      { status: 403 },
    )
  }
  if (storeId !== undefined && !canAccessStore(user, storeId)) {
    return NextResponse.json(
      { success: false, error: 'Bạn chỉ thao tác được lời mời của chi nhánh mình' },
      { status: 403 },
    )
  }
  return null
}
