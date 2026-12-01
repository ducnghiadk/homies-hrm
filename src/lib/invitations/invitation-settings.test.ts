import test from 'node:test'
import assert from 'node:assert/strict'
import {
  DEFAULT_INVITATION_SETTINGS,
  normalizeInvitationSettings,
  canRoleManageInvitations,
  computeInvitationExpiry,
  isInvitationExpired,
} from './invitation-settings.ts'

test('mặc định: link không hết hạn, quản lý chưa có quyền', () => {
  const s = normalizeInvitationSettings(undefined)
  assert.equal(s.link_expiry_days, null)
  assert.equal(s.manager_can_invite, false)
  assert.equal(s.manager_can_approve, false)
})

test('chuẩn hóa số ngày: trống / sai / âm = không hết hạn', () => {
  assert.equal(normalizeInvitationSettings({ link_expiry_days: '' }).link_expiry_days, null)
  assert.equal(normalizeInvitationSettings({ link_expiry_days: 'abc' }).link_expiry_days, null)
  assert.equal(normalizeInvitationSettings({ link_expiry_days: -3 }).link_expiry_days, null)
  assert.equal(normalizeInvitationSettings({ link_expiry_days: '7' }).link_expiry_days, 7)
})

test('CEO/HR luôn có quyền, quản lý theo cài đặt, nhân viên không có quyền', () => {
  const off = DEFAULT_INVITATION_SETTINGS
  const on = { ...off, manager_can_invite: true, manager_can_approve: false }
  assert.equal(canRoleManageInvitations('ceo', 'approve', off), true)
  assert.equal(canRoleManageInvitations('hr_admin', 'invite', off), true)
  assert.equal(canRoleManageInvitations('store_manager', 'invite', off), false)
  assert.equal(canRoleManageInvitations('store_manager', 'invite', on), true)
  assert.equal(canRoleManageInvitations('store_manager', 'approve', on), false)
  assert.equal(canRoleManageInvitations('shift_leader', 'invite', { ...on, manager_can_approve: true }), false)
  assert.equal(canRoleManageInvitations('employee', 'invite', on), false)
})

test('hạn link: tính theo số ngày từ lúc gửi, trống thì không hết hạn', () => {
  const sent = new Date('2026-12-01T00:00:00.000Z')
  assert.equal(computeInvitationExpiry(sent, DEFAULT_INVITATION_SETTINGS), undefined)
  const exp = computeInvitationExpiry(sent, { ...DEFAULT_INVITATION_SETTINGS, link_expiry_days: 3 })
  assert.equal(exp, '2026-12-04T00:00:00.000Z')
  assert.equal(isInvitationExpired(exp, new Date('2026-12-03T23:00:00.000Z')), false)
  assert.equal(isInvitationExpired(exp, new Date('2026-12-04T00:00:01.000Z')), true)
  assert.equal(isInvitationExpired(undefined), false)
})
