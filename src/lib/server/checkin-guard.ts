// ============================================================================
// Kiểm tra chung khi nhân viên tự chấm công (vào ca và tan ca), dùng cho cả
// /api/attendance/checkin và /api/attendance. Chi nhánh "basic" giữ cách cũ
// (Wi-Fi hoặc QR + GPS); chi nhánh "multi_layer" kiểm tra từng lớp đã bật:
// thiết bị, Wi-Fi quán (tự học IP), GPS (bán kính + sai số), QR động, selfie.
// ============================================================================

import crypto from 'crypto'
import {
  calculateDistance,
  type ServerDatabaseSchema,
  type ServerEmployee,
  type ServerNotification,
  type ServerStore,
} from '@/lib/server/db'
import { signQrPayload, verifyQrPayload } from '@/lib/security/token-signer'
import { verifyStorePresence } from '@/lib/server/attendance-schedule'
import { getStoreCheckinConfig, isIpAllowed, MAX_WIFI_IPS } from '@/lib/attendance/checkin-method'
import {
  checkGpsAccuracy,
  decideDevice,
  decideIp,
  expireUnusedIps,
  getStoreSecurityConfig,
  isLayerOn,
  isQrAlreadyUsed,
  isSelfieExpired,
  pruneQrUses,
  QR_EXPIRY_SECONDS,
  recordIpCandidate,
  type CheckinDirection,
  type CheckinEvidence,
  type EmployeeDevice,
  type IpStatus,
} from '@/lib/attendance/checkin-layers'
import { decodeSelfieDataUrl, deleteSelfies, saveSelfie } from '@/lib/server/selfie-storage'

const DEVICE_CHALLENGE_TTL_MS = 5 * 60 * 1000

export interface DevicePayload {
  public_key_jwk?: { kty?: string; crv?: string; x?: string; y?: string }
  challenge?: string
  signature?: string
  label?: string
}

export interface GuardInput {
  db: ServerDatabaseSchema
  store: ServerStore
  employee: ServerEmployee | undefined
  employeeId: string
  direction: CheckinDirection
  body: Record<string, unknown>
  clientIp: string
  nowMs?: number
}

export type GuardResult =
  | { ok: true; distance: number | null; method: 'wifi' | 'qr' | 'multi_layer'; evidence: CheckinEvidence; ipStatus?: IpStatus }
  | { ok: false; status: number; error: string; code?: string; distance?: number; saveNeeded?: boolean }

// ─── Thử thách ký thiết bị ─────────────────────────────────────────────────

export function createDeviceChallenge(employeeId: string, nowMs = Date.now()): string {
  const rand = crypto.randomBytes(8).toString('hex')
  const sig = signQrPayload(`DEV:${employeeId}:${nowMs}:${rand}`)
  return `${nowMs}.${rand}.${sig}`
}

function verifyDeviceChallenge(challenge: string, employeeId: string, nowMs: number): boolean {
  const [ts, rand, sig] = challenge.split('.')
  if (!ts || !rand || !sig) return false
  if (nowMs - Number(ts) > DEVICE_CHALLENGE_TTL_MS || Number(ts) > nowMs + 60_000) return false
  return verifyQrPayload(`DEV:${employeeId}:${ts}:${rand}`, sig)
}

function deviceIdFromJwk(jwk: { x: string; y: string }): string {
  return crypto.createHash('sha256').update(`${jwk.x}.${jwk.y}`).digest('hex').slice(0, 32)
}

function verifyDeviceSignature(jwk: { kty: string; crv: string; x: string; y: string }, data: string, signatureB64: string): boolean {
  try {
    const key = crypto.createPublicKey({ key: { kty: jwk.kty, crv: jwk.crv, x: jwk.x, y: jwk.y }, format: 'jwk' })
    return crypto.verify('sha256', Buffer.from(data), { key, dsaEncoding: 'ieee-p1363' }, Buffer.from(signatureB64, 'base64'))
  } catch {
    return false
  }
}

// ─── QR động ────────────────────────────────────────────────────────────────

export function parseDynamicQr(
  code: unknown,
  storeId: string,
  expirySeconds: number,
  nowMs: number
): { ok: true; nonce: string } | { ok: false; error: string } {
  if (typeof code !== 'string' || !code) return { ok: false, error: 'Vui lòng quét mã QR trên màn hình Kiosk tại quầy.' }
  const match = /^HOMIES_DYN_(.+)_([0-9a-f]{64})$/.exec(code.trim())
  if (!match) return { ok: false, error: 'Mã QR không đúng. Vui lòng quét mã trên màn hình Kiosk của quán (không dùng mã PIN).' }
  let decoded = ''
  try {
    decoded = Buffer.from(match[1], 'base64url').toString('utf-8')
  } catch {
    return { ok: false, error: 'Mã QR không đúng định dạng an toàn của hệ thống.' }
  }
  if (!verifyQrPayload(decoded, match[2])) return { ok: false, error: 'Mã QR không hợp lệ hoặc đã bị can thiệp.' }
  const [tokenStore, ts, nonce] = decoded.split(':')
  if (tokenStore !== storeId) return { ok: false, error: 'Mã QR không thuộc cơ sở này. Vui lòng quét đúng mã của quán.' }
  const age = nowMs - Number(ts)
  if (!Number.isFinite(age) || age > expirySeconds * 1000 || age < -30_000) {
    return { ok: false, error: `Mã QR đã hết hạn (${expirySeconds} giây). Vui lòng quét lại mã mới trên màn hình Kiosk.` }
  }
  return { ok: true, nonce: `${ts}:${nonce || ''}` }
}

// ─── Thông báo cho quản lý ─────────────────────────────────────────────────

export function notifyStoreManagers(db: ServerDatabaseSchema, storeId: string, title: string, message: string, metadata: Record<string, unknown> = {}) {
  if (!db.notifications) db.notifications = []
  const now = new Date()
  const targets = (db.employees || []).filter(
    (e) => e.role === 'store_manager' && e.status !== 'resigned' && (e.store_id === storeId || e.secondary_store_ids?.includes(storeId))
  )
  const base = { title, message, type: 'attendance_security', created_at: now.toISOString(), is_read: false, metadata: { store_id: storeId, ...metadata } }
  const list: ServerNotification[] = [
    { ...base, id: `att-sec-${now.getTime()}-ceo-${crypto.randomBytes(3).toString('hex')}`, target_role: 'ceo' },
    ...targets.map((t) => ({ ...base, id: `att-sec-${now.getTime()}-${t.id}-${crypto.randomBytes(3).toString('hex')}`, target_user_id: t.id })),
  ]
  db.notifications = [...list, ...db.notifications].slice(0, 500)
}

// ─── Dọn dẹp định kỳ (chạy kèm lượt chấm công, tối đa 1 lần/ngày cho ảnh) ──

async function pruneExpiredSelfies(db: ServerDatabaseSchema, nowMs: number) {
  const meta = db.checkin_security_meta || {}
  if (meta.last_selfie_prune_at && nowMs - Date.parse(meta.last_selfie_prune_at) < 86_400_000) return
  db.checkin_security_meta = { ...meta, last_selfie_prune_at: new Date(nowMs).toISOString() }
  const retention = new Map((db.stores || []).map((s) => [s.id, getStoreSecurityConfig(s).selfie_retention_days]))
  const toDelete: string[] = []
  for (const log of db.attendance || []) {
    for (const key of ['check_in_evidence', 'check_out_evidence'] as const) {
      const ev = log[key]
      if (!ev?.selfie_path) continue
      if (isSelfieExpired(ev.at, retention.get(log.store_id) ?? null, nowMs)) {
        toDelete.push(ev.selfie_path)
        log[key] = { ...ev, selfie_path: null, selfie_deleted_at: new Date(nowMs).toISOString() }
      }
    }
  }
  if (toDelete.length) await deleteSelfies(toDelete)
}

function touchKnownIp(store: ServerStore, ip: string, nowMs: number) {
  store.wifi_ip_last_used = { ...(store.wifi_ip_last_used || {}), [ip]: new Date(nowMs).toISOString() }
}

/** Học IP mới khi lượt chấm công đã qua QR + GPS tại quầy (dùng cho cả chế độ cũ khi đã điền số người xác nhận). */
function learnIp(db: ServerDatabaseSchema, store: ServerStore, ip: string, employeeId: string, nowMs: number) {
  const config = getStoreSecurityConfig(store)
  const result = recordIpCandidate({
    candidates: db.store_ip_candidates || [],
    storeId: store.id,
    ip,
    employeeId,
    nowMs,
    confirmationsNeeded: config.ip_learn_confirmations,
    ipKnownAtOtherStore: (db.stores || []).some((s) => s.id !== store.id && getStoreCheckinConfig(s).wifi_public_ips.includes(ip)),
  })
  db.store_ip_candidates = result.candidates
  if (!result.promote) return
  const ips = getStoreCheckinConfig(store).wifi_public_ips
  if (ips.includes(ip)) return
  if (ips.length >= MAX_WIFI_IPS) {
    notifyStoreManagers(db, store.id, 'Không tự thêm được Wi-Fi mới', `Wi-Fi của ${store.name} có thể đã đổi địa chỉ (${ip}) nhưng danh sách đã đủ ${MAX_WIFI_IPS} mạng. Vui lòng xóa bớt mạng cũ trong Cài đặt > Cách chấm công.`)
    return
  }
  store.wifi_public_ips = [...ips, ip]
  touchKnownIp(store, ip, nowMs)
  notifyStoreManagers(db, store.id, 'Đã tự thêm Wi-Fi mới của quán', `Nhà mạng đã đổi địa chỉ Wi-Fi của ${store.name}. Hệ thống đã tự thêm địa chỉ ${ip} sau khi ${config.ip_learn_confirmations} nhân viên chấm công thành công tại quầy.`, { ip })
}

// ─── Kiểm tra chính ────────────────────────────────────────────────────────

export async function runCheckinGuard(input: GuardInput): Promise<GuardResult> {
  const { db, store, employee, employeeId, direction, body, clientIp } = input
  const nowMs = input.nowMs ?? Date.now()
  const nowIso = new Date(nowMs).toISOString()
  const config = getStoreSecurityConfig(store)
  const lat = body.latitude ?? body.check_out_lat ?? body.check_in_lat
  const lng = body.longitude ?? body.check_out_lng ?? body.check_in_lng

  // ── Chế độ cũ: giữ nguyên Wi-Fi hoặc QR + GPS ──
  if (config.security_mode !== 'multi_layer') {
    const presence = verifyStorePresence(store, body.qr_code, lat, lng, nowMs, clientIp)
    if (!presence.ok) return { ok: false, status: 400, error: presence.error, distance: presence.distance }
    const known = isIpAllowed(clientIp, getStoreCheckinConfig(store).wifi_public_ips)
    if (known) touchKnownIp(store, clientIp, nowMs)
    else if (presence.method === 'qr' && clientIp && config.ip_learn_confirmations) learnIp(db, store, clientIp, employeeId, nowMs)
    // Ảnh cũ vẫn phải tự xóa đúng hạn dù chi nhánh đã chuyển về cách cũ
    await pruneExpiredSelfies(db, nowMs).catch((err) => console.warn('[checkin-guard] prune selfies', err))
    return {
      ok: true,
      distance: presence.distance,
      method: presence.method,
      evidence: {
        method: 'basic',
        at: nowIso,
        ip: clientIp,
        ip_status: known ? 'known' : 'skipped',
        latitude: Number(lat) || null,
        longitude: Number(lng) || null,
        accuracy_m: Number(body.accuracy) || null,
        distance_m: presence.distance,
        radius_m: store.checkin_radius_meters || 100,
        face_analysis: null,
      },
    }
  }

  const evidence: CheckinEvidence = { method: 'multi_layer', at: nowIso, ip: clientIp, face_analysis: null }

  // 1. QR động (quét trong trang, hết hạn 20 giây, mỗi người dùng 1 lần)
  let qrVerified = false
  if (isLayerOn(config, direction, 'qr')) {
    const qr = parseDynamicQr(body.qr_code, store.id, QR_EXPIRY_SECONDS.multi_layer, nowMs)
    if (!qr.ok) return { ok: false, status: 400, error: qr.error, code: 'QR_REQUIRED' }
    if (isQrAlreadyUsed(db.checkin_qr_uses || [], qr.nonce, employeeId)) {
      return { ok: false, status: 400, error: 'Mã QR này bạn đã dùng rồi. Vui lòng quét mã mới trên màn hình Kiosk.', code: 'QR_REQUIRED' }
    }
    qrVerified = true
    evidence.qr_nonce = qr.nonce
  }

  // 2. GPS: trong bán kính + sai số đủ nhỏ
  let distance: number | null = null
  if (isLayerOn(config, direction, 'gps')) {
    const la = Number(lat)
    const ln = Number(lng)
    if (lat == null || lng == null || !Number.isFinite(la) || !Number.isFinite(ln) || (la === 0 && ln === 0)) {
      return { ok: false, status: 400, error: 'Không lấy được vị trí GPS. Vui lòng bật định vị để chấm công.' }
    }
    const acc = checkGpsAccuracy(body.accuracy, config.gps_min_accuracy_m)
    if (!acc.ok) return { ok: false, status: 400, error: acc.error }
    distance = Math.round(calculateDistance(la, ln, store.latitude, store.longitude))
    const radius = store.checkin_radius_meters || 100
    if (distance > radius) {
      return { ok: false, status: 400, distance, error: `Vị trí chấm công không hợp lệ: bạn đang cách ${store.name} ${distance}m (cho phép tối đa ${radius}m).` }
    }
    Object.assign(evidence, { latitude: la, longitude: ln, accuracy_m: Number(body.accuracy) || null, distance_m: distance, radius_m: radius })
  }

  // 3. Wi-Fi quán (IP), tự học khi IP đổi
  let ipStatus: IpStatus | undefined
  if (isLayerOn(config, direction, 'wifi')) {
    const decision = decideIp({
      clientIp,
      knownIps: getStoreCheckinConfig(store).wifi_public_ips,
      candidates: db.store_ip_candidates || [],
      storeId: store.id,
      direction,
      qrVerified,
      nowMs,
      learnEnabled: Boolean(config.ip_learn_confirmations),
    })
    if (!decision.ok) return { ok: false, status: 400, error: decision.error, code: 'WIFI_REQUIRED' }
    ipStatus = decision.status
    evidence.ip_status = decision.status
  }

  // 4. Thiết bị: 1 người = 1 điện thoại
  let evidenceDevNonce: string | null = null
  let deviceAction: { kind: 'register' | 'use'; record: EmployeeDevice } | null = null
  if (isLayerOn(config, direction, 'device')) {
    const dev = (body.device || {}) as DevicePayload
    const jwk = dev.public_key_jwk
    if (!jwk || jwk.kty !== 'EC' || jwk.crv !== 'P-256' || !jwk.x || !jwk.y || !dev.challenge || !dev.signature) {
      return { ok: false, status: 400, error: 'Trình duyệt chưa gửi được mã thiết bị. Vui lòng tải lại trang và thử lại.', code: 'DEVICE_REQUIRED' }
    }
    const cleanJwk = { kty: 'EC', crv: 'P-256', x: jwk.x, y: jwk.y }
    if (!verifyDeviceChallenge(dev.challenge, employeeId, nowMs) || !verifyDeviceSignature(cleanJwk, dev.challenge, dev.signature)) {
      return { ok: false, status: 400, error: 'Không xác thực được điện thoại. Vui lòng tải lại trang và thử lại.', code: 'DEVICE_REQUIRED' }
    }
    const devNonce = `dev:${dev.challenge.split('.')[1]}`
    if (isQrAlreadyUsed(db.checkin_qr_uses || [], devNonce, employeeId)) {
      return { ok: false, status: 400, error: 'Mã xác thực điện thoại đã dùng rồi. Vui lòng tải lại trang và thử lại.', code: 'DEVICE_REQUIRED' }
    }
    evidenceDevNonce = devNonce
    const deviceId = deviceIdFromJwk(cleanJwk)
    const label = String(dev.label || '').slice(0, 120)
    const devices = db.employee_devices || []
    const decision = decideDevice(devices, employeeId, deviceId)
    if (decision.action === 'reject_other_account') return { ok: false, status: 403, error: decision.error, code: 'DEVICE_OTHER_ACCOUNT' }
    if (decision.action === 'reject_new_device') {
      if (!decision.alreadyPending) {
        db.employee_devices = [
          ...devices,
          { id: `dev-${nowMs}-${crypto.randomBytes(3).toString('hex')}`, employee_id: employeeId, device_id: deviceId, public_key_jwk: cleanJwk, label, status: 'pending', created_at: nowIso },
        ]
        notifyStoreManagers(db, store.id, 'Nhân viên đổi điện thoại', `${employee?.full_name || 'Nhân viên'} đang chấm công bằng điện thoại mới (${label || 'không rõ tên máy'}). Vào "Kiểm tra chấm công" để duyệt.`, { employee_id: employeeId })
      }
      return { ok: false, status: 403, error: decision.error, code: 'DEVICE_PENDING', saveNeeded: !decision.alreadyPending }
    }
    if (decision.action === 'register_first') {
      deviceAction = {
        kind: 'register',
        record: { id: `dev-${nowMs}-${crypto.randomBytes(3).toString('hex')}`, employee_id: employeeId, device_id: deviceId, public_key_jwk: cleanJwk, label, status: 'active', created_at: nowIso, last_used_at: nowIso },
      }
    } else {
      deviceAction = { kind: 'use', record: devices.find((d) => d.device_id === deviceId && d.employee_id === employeeId && d.status === 'active')! }
    }
    evidence.device_id = deviceId
    evidence.device_label = label || deviceAction.record.label
    evidence.device_status = deviceAction.kind === 'register' ? 'first_registered' : 'active'
  }

  // 5. Selfie: chỉ lưu lại để đối soát sau
  let selfieBuffer: Buffer | null = null
  if (isLayerOn(config, direction, 'selfie')) {
    if (!employee?.selfie_consent_at) {
      return { ok: false, status: 400, error: 'Bạn cần đồng ý chụp ảnh khi chấm công trước.', code: 'SELFIE_CONSENT_REQUIRED' }
    }
    selfieBuffer = decodeSelfieDataUrl(body.selfie)
    if (!selfieBuffer) return { ok: false, status: 400, error: 'Chưa có ảnh chụp khi chấm công. Vui lòng chụp ảnh rồi thử lại.', code: 'SELFIE_REQUIRED' }
  }

  // ── Đã qua mọi lớp: lưu ảnh rồi mới ghi nhận ──
  if (selfieBuffer) {
    const day = new Date(nowMs).toISOString().slice(0, 10)
    const objectPath = `${store.id}/${day}/${employeeId}-${direction}-${nowMs}-${crypto.randomBytes(3).toString('hex')}.jpg`
    try {
      await saveSelfie(objectPath, selfieBuffer)
    } catch (err) {
      console.error('[checkin-guard] selfie save failed', err)
      return { ok: false, status: 503, error: 'Không lưu được ảnh chấm công. Vui lòng thử lại sau ít phút.' }
    }
    evidence.selfie_path = objectPath
  }

  if (evidence.qr_nonce || evidenceDevNonce) {
    const used = pruneQrUses(db.checkin_qr_uses || [], nowMs, 6 * 60 * 1000) // giữ lâu hơn hạn mã điện thoại (5 phút)
    if (evidence.qr_nonce) used.push({ nonce: evidence.qr_nonce, employee_id: employeeId, used_at: nowIso })
    if (evidenceDevNonce) used.push({ nonce: evidenceDevNonce, employee_id: employeeId, used_at: nowIso })
    db.checkin_qr_uses = used
  }
  if (deviceAction) {
    const list = db.employee_devices || []
    db.employee_devices =
      deviceAction.kind === 'register'
        ? [...list, deviceAction.record]
        : list.map((d) => (d.id === deviceAction!.record.id ? { ...d, last_used_at: nowIso } : d))
  }
  if (ipStatus === 'known') touchKnownIp(store, clientIp, nowMs)
  if (ipStatus === 'pending' && qrVerified) learnIp(db, store, clientIp, employeeId, nowMs)

  const expired = expireUnusedIps({ ips: getStoreCheckinConfig(store).wifi_public_ips, lastUsed: store.wifi_ip_last_used || {}, expireDays: config.ip_expire_days, nowMs })
  store.wifi_public_ips = expired.ips
  store.wifi_ip_last_used = expired.lastUsed
  if (expired.removed.length) {
    notifyStoreManagers(db, store.id, 'Đã gỡ Wi-Fi cũ', `Đã tự gỡ ${expired.removed.join(', ')} khỏi Wi-Fi chấm công của ${store.name} vì quá ${config.ip_expire_days} ngày không ai dùng.`)
  }
  await pruneExpiredSelfies(db, nowMs).catch((err) => console.warn('[checkin-guard] prune selfies', err))

  return { ok: true, distance, method: 'multi_layer', evidence, ipStatus }
}

/** Bằng chứng cho lượt quản lý ghi công hộ. */
export function manualEvidence(managerId: string, reason: string, nowMs = Date.now()): CheckinEvidence {
  return { method: 'manual', at: new Date(nowMs).toISOString(), manual_by: managerId, manual_reason: reason, face_analysis: null }
}
