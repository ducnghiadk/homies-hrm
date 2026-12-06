export interface SupportContact {
  name: string
  info: string
}

export interface SupportHistoryPayload {
  recent: SupportContact[]
  lastSubject?: string
  lastPersonalNote?: string
}

const STORAGE_KEY = 'homies_invitation_support_history_v1'
const MAX_RECENT_CONTACTS = 5
const LEGACY_SHORT_NOTE =
  'Chúng tôi rất ấn tượng với hồ sơ của bạn và mong muốn bạn đồng hành cùng đội ngũ Homies.'

/** Detect the old 1-sentence default personal note so returning users get upgraded to the fuller template. */
export function isLegacyShortPersonalNote(note?: string | null): boolean {
  return (note || '').trim() === LEGACY_SHORT_NOTE
}

function normalizePlainText(value?: string | null): string {
  return (value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .trim()
}

/** Detect legacy hardcoded seed contacts so they are never suggested or persisted. */
export function isLegacySeedSupportContact(name?: string, info?: string): boolean {
  const normalizedName = normalizePlainText(name)
  const normalizedInfo = (info || '').toLowerCase().trim()
  return (
    normalizedName.includes('hoang thi yen') ||
    normalizedInfo.includes('yen@bobahouse.vn') ||
    normalizedInfo.includes('0956677889')
  )
}

/** Trim and filter out empty or legacy seed contacts. */
export function normalizeSupportContact(input?: Partial<SupportContact> | null): SupportContact | null {
  const name = (input?.name || '').trim()
  const info = (input?.info || '').trim()
  if (!name && !info) return null
  if (isLegacySeedSupportContact(name, info)) return null
  return { name, info }
}

/** Build a support contact entry from the currently logged-in user profile. */
export function buildContactFromUser(
  user?: { full_name?: string; phone?: string; email?: string } | null,
): SupportContact | null {
  const name = (user?.full_name || '').trim()
  if (!name) return null
  const info = [(user?.phone || '').trim(), (user?.email || '').trim()].filter(Boolean).join(' / ')
  return normalizeSupportContact({ name, info })
}

function contactIdentityKey(contact: SupportContact): string {
  return (contact.name || contact.info).toLowerCase().trim()
}

/** Prepend or move a support contact to the top of the recent list (capped at maxItems). */
export function upsertSupportContact(
  list: SupportContact[],
  contact: Partial<SupportContact> | null | undefined,
  maxItems = MAX_RECENT_CONTACTS,
): SupportContact[] {
  const normalized = normalizeSupportContact(contact)
  if (!normalized) return list

  const key = contactIdentityKey(normalized)
  const filtered = list.filter((item) => contactIdentityKey(item) !== key)
  return [normalized, ...filtered].slice(0, maxItems)
}

/** Remove a support contact entry matching name and info. */
export function removeSupportContact(
  list: SupportContact[],
  target: Partial<SupportContact>,
): SupportContact[] {
  const targetName = (target.name || '').toLowerCase().trim()
  const targetInfo = (target.info || '').toLowerCase().trim()
  return list.filter(
    (item) =>
      !(
        item.name.toLowerCase().trim() === targetName &&
        item.info.toLowerCase().trim() === targetInfo
      ),
  )
}

/** Merge two contact lists keeping primary order and deduplicating by identity key. */
export function mergeSupportContactLists(
  primary: SupportContact[],
  secondary: SupportContact[],
  maxItems = MAX_RECENT_CONTACTS,
): SupportContact[] {
  const seen = new Set<string>()
  const merged: SupportContact[] = []

  for (const item of [...primary, ...secondary]) {
    const normalized = normalizeSupportContact(item)
    if (!normalized) continue
    const key = contactIdentityKey(normalized)
    if (seen.has(key)) continue
    seen.add(key)
    merged.push(normalized)
    if (merged.length >= maxItems) break
  }

  return merged
}

/** Extract recent non-legacy support contacts from server invitations ordered newest-first. */
export function extractRecentContactsFromInvitations(
  invitations: Array<{
    email_support_name?: string
    email_support_info?: string
    invited_at?: string
  }>,
  maxItems = MAX_RECENT_CONTACTS,
): SupportContact[] {
  const sorted = [...invitations].sort((left, right) => {
    const leftTs = left.invited_at ? Date.parse(left.invited_at) : 0
    const rightTs = right.invited_at ? Date.parse(right.invited_at) : 0
    return (Number.isNaN(rightTs) ? 0 : rightTs) - (Number.isNaN(leftTs) ? 0 : leftTs)
  })

  const seen = new Set<string>()
  const contacts: SupportContact[] = []

  for (const item of sorted) {
    const normalized = normalizeSupportContact({
      name: item.email_support_name,
      info: item.email_support_info,
    })
    if (!normalized) continue
    const key = contactIdentityKey(normalized)
    if (seen.has(key)) continue
    seen.add(key)
    contacts.push(normalized)
    if (contacts.length >= maxItems) break
  }

  return contacts
}

/** Pick initial support contact: local recent > server recent > logged-in user > empty. */
export function pickInitialSupportContact(options: {
  localRecent: SupportContact[]
  serverRecent: SupportContact[]
  currentUserContact: SupportContact | null
}): SupportContact {
  return (
    options.localRecent[0] ||
    options.serverRecent[0] ||
    options.currentUserContact || { name: '', info: '' }
  )
}

/** Load remembered support contacts and last used email subject/note from localStorage. */
export function loadSupportHistoryFromStorage(): SupportHistoryPayload {
  if (typeof window === 'undefined') return { recent: [] }
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY)
    if (!raw) return { recent: [] }
    const parsed = JSON.parse(raw) as Partial<SupportHistoryPayload>
    const recent = Array.isArray(parsed.recent)
      ? mergeSupportContactLists(parsed.recent, [], MAX_RECENT_CONTACTS)
      : []
    return {
      recent,
      lastSubject: typeof parsed.lastSubject === 'string' && parsed.lastSubject.trim() ? parsed.lastSubject : undefined,
      lastPersonalNote:
        typeof parsed.lastPersonalNote === 'string' &&
        parsed.lastPersonalNote.trim() &&
        !isLegacyShortPersonalNote(parsed.lastPersonalNote)
          ? parsed.lastPersonalNote
          : undefined,
    }
  } catch {
    return { recent: [] }
  }
}

/** Persist remembered support contacts and email copy preferences to localStorage. */
export function saveSupportHistoryToStorage(payload: SupportHistoryPayload): void {
  if (typeof window === 'undefined') return
  try {
    const cleanRecent = mergeSupportContactLists(payload.recent || [], [], MAX_RECENT_CONTACTS)
    window.localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        recent: cleanRecent,
        lastSubject: payload.lastSubject?.trim() || undefined,
        lastPersonalNote: payload.lastPersonalNote?.trim() || undefined,
      }),
    )
  } catch {
    // Ignore storage quota / privacy mode errors
  }
}
