import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import {
  buildContactFromUser,
  extractRecentContactsFromInvitations,
  isLegacySeedSupportContact,
  isLegacyShortPersonalNote,
  mergeSupportContactLists,
  pickInitialSupportContact,
  removeSupportContact,
  upsertSupportContact,
} from './invitation-support-history.ts'

describe('invitation-support-history helpers', () => {
  it('filters out legacy hardcoded Hoang Thi Yen seed contact', () => {
    assert.equal(isLegacySeedSupportContact('Hoàng Thị Yến (HR Dept)', '0956677889 / yen@bobahouse.vn'), true)
    assert.equal(isLegacySeedSupportContact('Hoang Thi Yen', ''), true)
    assert.equal(isLegacySeedSupportContact('Nguyễn Đức Nghĩa', '0981998122'), false)
  })

  it('upserts most recent contact to top, deduplicates by name, and caps at 5', () => {
    let list = upsertSupportContact([], { name: 'A', info: '0901' })
    list = upsertSupportContact(list, { name: 'B', info: '0902' })
    list = upsertSupportContact(list, { name: 'C', info: '0903' })
    list = upsertSupportContact(list, { name: 'D', info: '0904' })
    list = upsertSupportContact(list, { name: 'E', info: '0905' })
    list = upsertSupportContact(list, { name: 'F', info: '0906' })
    assert.equal(list.length, 5)
    assert.equal(list[0].name, 'F')

    // Re-selecting B with updated info moves B to front
    list = upsertSupportContact(list, { name: 'b', info: '0999' })
    assert.equal(list.length, 5)
    assert.equal(list[0].info, '0999')
  })

  it('removes a specific support contact cleanly', () => {
    const list = [
      { name: 'Nguyễn Đức Nghĩa', info: '0981998122' },
      { name: 'Huỳnh Lê Kiều Linh', info: '0901234567' },
    ]
    const next = removeSupportContact(list, { name: 'Nguyễn Đức Nghĩa', info: '0981998122' })
    assert.deepEqual(next, [{ name: 'Huỳnh Lê Kiều Linh', info: '0901234567' }])
  })

  it('extracts recent contacts newest-first from server invitations while skipping legacy seed', () => {
    const contacts = extractRecentContactsFromInvitations([
      {
        email_support_name: 'Hoàng Thị Yến (HR Dept)',
        email_support_info: '0956677889 / yen@bobahouse.vn',
        invited_at: '2026-12-06T10:00:00Z',
      },
      {
        email_support_name: 'Kiều Linh',
        email_support_info: '0902222333',
        invited_at: '2026-12-05T10:00:00Z',
      },
      {
        email_support_name: 'Nguyễn Đức Nghĩa',
        email_support_info: '0981998122',
        invited_at: '2026-12-06T09:00:00Z',
      },
    ])
    assert.deepEqual(contacts, [
      { name: 'Nguyễn Đức Nghĩa', info: '0981998122' },
      { name: 'Kiều Linh', info: '0902222333' },
    ])
  })

  it('picks initial contact with priority local > server > logged-in user > empty', () => {
    const userContact = buildContactFromUser({
      full_name: 'Trần Công Huy',
      phone: '0911222333',
      email: 'huy@homies.vn',
    })
    assert.deepEqual(userContact, { name: 'Trần Công Huy', info: '0911222333 / huy@homies.vn' })

    assert.deepEqual(
      pickInitialSupportContact({
        localRecent: [{ name: 'Local One', info: '0901' }],
        serverRecent: [{ name: 'Server One', info: '0902' }],
        currentUserContact: userContact,
      }),
      { name: 'Local One', info: '0901' },
    )

    assert.deepEqual(
      pickInitialSupportContact({
        localRecent: [],
        serverRecent: [{ name: 'Server One', info: '0902' }],
        currentUserContact: userContact,
      }),
      { name: 'Server One', info: '0902' },
    )

    assert.deepEqual(
      pickInitialSupportContact({
        localRecent: [],
        serverRecent: [],
        currentUserContact: userContact,
      }),
      { name: 'Trần Công Huy', info: '0911222333 / huy@homies.vn' },
    )

    const merged = mergeSupportContactLists(
      [{ name: 'A', info: '1' }],
      [{ name: 'a', info: 'old' }, { name: 'B', info: '2' }],
    )
    assert.deepEqual(merged, [
      { name: 'A', info: '1' },
      { name: 'B', info: '2' },
    ])
  })

  it('detects legacy 1-sentence personal note while preserving custom notes', () => {
    assert.equal(
      isLegacyShortPersonalNote('Chúng tôi rất ấn tượng với hồ sơ của bạn và mong muốn bạn đồng hành cùng đội ngũ Homies.'),
      true,
    )
    assert.equal(isLegacyShortPersonalNote('Chào mừng bạn đến với Homies Hồ Bá Phấn!'), false)
  })
})
