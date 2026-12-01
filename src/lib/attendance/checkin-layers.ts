// ============================================================================
// Chấm công nhiều lớp (thiết bị + Wi-Fi quán + GPS + QR động + selfie).
// Hàm thuần, không đọc/ghi CSDL: dùng chung cho máy chủ, màn Cài đặt và kiểm thử.
// Chi nhánh để chế độ "basic" thì giữ nguyên cách chấm công cũ (Wi-Fi hoặc QR + GPS).
// ============================================================================

export type CheckinLayer = 'device' | 'wifi' | 'gps' | 'qr' | 'selfie'
export type CheckinDirection = 'in' | 'out'
export type CheckinSecurityMode = 'basic' | 'multi_layer'

export const CHECKIN_LAYERS: CheckinLayer[] = ['device', 'wifi', 'gps', 'qr', 'selfie']

export type LayerToggles = Record<CheckinDirection, Record<CheckinLayer, boolean>>

/** Thời hạn mã QR (giây) và chu kỳ đổi mã ở màn Kiosk. */
export const QR_EXPIRY_SECONDS = { basic: 60, multi_layer: 20 } as const
export const QR_REFRESH_SECONDS = { basic: 30, multi_layer: 10 } as const
/** Ứng viên IP quá thời gian này mà chưa đủ người xác nhận thì bị bỏ. */
export const IP_CANDIDATE_WINDOW_MS = 24 * 60 * 60 * 1000

export interface StoreSecurityConfig {
  security_mode: CheckinSecurityMode
  layers: LayerToggles
  /** Số nhân viên khác nhau cần chấm công thành công từ 1 IP mới để tự thêm IP. Trống = không tự học. */
  ip_learn_confirmations: number | null
  /** IP không ai dùng quá số ngày này thì tự gỡ. Trống = không tự gỡ. */
  ip_expire_days: number | null
  /** Số ngày giữ ảnh selfie. Trống = giữ mãi. */
  selfie_retention_days: number | null
  /** Sai số GPS tối đa (mét). Trống = không kiểm tra sai số. */
  gps_min_accuracy_m: number | null
}

export interface StoreSecurityFields {
  security_mode?: CheckinSecurityMode
  security_layers?: Partial<Record<CheckinDirection, Partial<Record<CheckinLayer, boolean>>>>
  ip_learn_confirmations?: number | null
  ip_expire_days?: number | null
  selfie_retention_days?: number | null
  gps_min_accuracy_m?: number | null
}

/** Mặc định khi bật chế độ nhiều lớp: vào ca bật đủ 5 lớp, tan ca bật đủ trừ quét QR. */
export function defaultLayerToggles(): LayerToggles {
  return {
    in: { device: true, wifi: true, gps: true, qr: true, selfie: true },
    out: { device: true, wifi: true, gps: true, qr: false, selfie: true },
  }
}

function positiveIntOrNull(value: unknown): number | null {
  if (value === null || value === undefined || value === '') return null
  const n = Number(value)
  if (!Number.isFinite(n) || n <= 0) return null
  return Math.round(n)
}

export function normalizeLayerToggles(raw: StoreSecurityFields['security_layers']): LayerToggles {
  const base = defaultLayerToggles()
  for (const dir of ['in', 'out'] as CheckinDirection[]) {
    const src = raw?.[dir]
    if (!src) continue
    for (const layer of CHECKIN_LAYERS) {
      if (typeof src[layer] === 'boolean') base[dir][layer] = src[layer] as boolean
    }
  }
  return base
}

export function getStoreSecurityConfig(store: StoreSecurityFields | null | undefined): StoreSecurityConfig {
  return {
    security_mode: store?.security_mode === 'multi_layer' ? 'multi_layer' : 'basic',
    layers: normalizeLayerToggles(store?.security_layers),
    ip_learn_confirmations: positiveIntOrNull(store?.ip_learn_confirmations),
    ip_expire_days: positiveIntOrNull(store?.ip_expire_days),
    selfie_retention_days: positiveIntOrNull(store?.selfie_retention_days),
    gps_min_accuracy_m: positiveIntOrNull(store?.gps_min_accuracy_m),
  }
}

/** Chuẩn hóa dữ liệu Cài đặt gửi lên (ô để trống = null). */
export function normalizeSecurityInput(body: Record<string, unknown>): StoreSecurityFields {
  return {
    security_mode: body.security_mode === 'multi_layer' ? 'multi_layer' : 'basic',
    security_layers: normalizeLayerToggles(body.security_layers as StoreSecurityFields['security_layers']),
    ip_learn_confirmations: positiveIntOrNull(body.ip_learn_confirmations),
    ip_expire_days: positiveIntOrNull(body.ip_expire_days),
    selfie_retention_days: positiveIntOrNull(body.selfie_retention_days),
    gps_min_accuracy_m: positiveIntOrNull(body.gps_min_accuracy_m),
  }
}

export function isLayerOn(config: StoreSecurityConfig, direction: CheckinDirection, layer: CheckinLayer): boolean {
  return config.security_mode === 'multi_layer' && config.layers[direction][layer]
}

// ─── QR động ────────────────────────────────────────────────────────────────

export interface QrUse {
  nonce: string
  employee_id: string
  used_at: string
}

/** Mỗi mã QR chỉ dùng 1 lần cho mỗi nhân viên. */
export function isQrAlreadyUsed(uses: QrUse[], nonce: string, employeeId: string): boolean {
  return uses.some((u) => u.nonce === nonce && u.employee_id === employeeId)
}

/** Bỏ lượt dùng QR đã cũ (mã đã hết hạn thì không cần nhớ nữa). */
export function pruneQrUses(uses: QrUse[], nowMs: number, keepMs = 5 * 60 * 1000): QrUse[] {
  return uses.filter((u) => nowMs - Date.parse(u.used_at) < keepMs)
}

// ─── Wi-Fi quán tự học IP ───────────────────────────────────────────────────

export interface IpCandidate {
  store_id: string
  ip: string
  employee_ids: string[]
  first_seen_at: string
  last_seen_at: string
}

export type IpStatus = 'known' | 'pending' | 'skipped'

export type IpDecision =
  | { ok: true; status: IpStatus }
  | { ok: false; error: string }

/**
 * Quyết định lớp Wi-Fi:
 * - IP nằm trong danh sách Wi-Fi quán: hợp lệ.
 * - Chỉ khi quán bật tự học Wi-Fi (đã điền số người xác nhận):
 *   + Vào ca có quét QR hợp lệ tại quầy: nhận và gắn nhãn "Wi-Fi chờ xác nhận" (IP mới của quán).
 *   + Tan ca: chỉ nhận IP lạ nếu IP đó vừa được ghi nhận (qua QR) tại chính quán trong 24 giờ.
 * - Không bật tự học: IP lạ luôn bị từ chối (Wi-Fi quán là bắt buộc thật).
 */
export function decideIp(params: {
  clientIp: string
  knownIps: string[]
  candidates: IpCandidate[]
  storeId: string
  direction: CheckinDirection
  qrVerified: boolean
  nowMs: number
  /** Quán có bật tự học Wi-Fi mới không (ô "số người xác nhận" đã điền). */
  learnEnabled: boolean
}): IpDecision {
  const { clientIp, knownIps, candidates, storeId, direction, qrVerified, nowMs, learnEnabled } = params
  if (clientIp && knownIps.includes(clientIp)) return { ok: true, status: 'known' }
  if (!clientIp) {
    return { ok: false, error: 'Không xác định được mạng đang dùng. Vui lòng bắt Wi-Fi của quán và tắt 4G.' }
  }
  if (!learnEnabled) {
    return {
      ok: false,
      error: knownIps.length
        ? 'Điện thoại chưa kết nối Wi-Fi của quán. Vui lòng bắt Wi-Fi quán, tắt 4G rồi thử lại.'
        : 'Quán chưa lưu Wi-Fi chấm công. Vui lòng báo quản lý vào Cài đặt > Wi-Fi chấm công bấm "Dùng mạng hiện tại".',
    }
  }
  if (direction === 'in' && qrVerified) return { ok: true, status: 'pending' }
  const recent = candidates.find(
    (c) => c.store_id === storeId && c.ip === clientIp && nowMs - Date.parse(c.last_seen_at) < IP_CANDIDATE_WINDOW_MS
  )
  if (recent) return { ok: true, status: 'pending' }
  return {
    ok: false,
    error: 'Điện thoại chưa kết nối Wi-Fi của quán. Vui lòng bắt Wi-Fi quán, tắt 4G rồi thử lại.',
  }
}

/**
 * Ghi nhận 1 lượt chấm công thành công (đã qua QR + GPS) từ IP lạ.
 * Trả về danh sách ứng viên mới và có nên thêm IP vào Wi-Fi quán không.
 * Không học nếu IP đã xuất hiện ở chi nhánh khác (thường là 4G / mạng công cộng).
 */
export function recordIpCandidate(params: {
  candidates: IpCandidate[]
  storeId: string
  ip: string
  employeeId: string
  nowMs: number
  confirmationsNeeded: number | null
  ipKnownAtOtherStore: boolean
}): { candidates: IpCandidate[]; promote: boolean; blockedReason?: string } {
  const { storeId, ip, employeeId, nowMs, confirmationsNeeded, ipKnownAtOtherStore } = params
  const nowIso = new Date(nowMs).toISOString()
  const fresh = params.candidates.filter((c) => nowMs - Date.parse(c.last_seen_at) < IP_CANDIDATE_WINDOW_MS)
  const idx = fresh.findIndex((c) => c.store_id === storeId && c.ip === ip)
  let entry: IpCandidate
  if (idx >= 0) {
    const prev = fresh[idx]
    entry = {
      ...prev,
      employee_ids: prev.employee_ids.includes(employeeId) ? prev.employee_ids : [...prev.employee_ids, employeeId],
      last_seen_at: nowIso,
    }
    fresh[idx] = entry
  } else {
    entry = { store_id: storeId, ip, employee_ids: [employeeId], first_seen_at: nowIso, last_seen_at: nowIso }
    fresh.push(entry)
  }
  const seenAtOtherStore = ipKnownAtOtherStore || fresh.some((c) => c.ip === ip && c.store_id !== storeId)
  if (seenAtOtherStore) return { candidates: fresh, promote: false, blockedReason: 'ip_seen_at_other_store' }
  if (!confirmationsNeeded) return { candidates: fresh, promote: false }
  const promote = entry.employee_ids.length >= confirmationsNeeded
  return {
    candidates: promote ? fresh.filter((c) => !(c.store_id === storeId && c.ip === ip)) : fresh,
    promote,
  }
}

/** Gỡ IP không ai dùng quá N ngày. IP chưa có mốc dùng thì lấy mốc hiện tại (không gỡ ngay). */
export function expireUnusedIps(params: {
  ips: string[]
  lastUsed: Record<string, string>
  expireDays: number | null
  nowMs: number
}): { ips: string[]; lastUsed: Record<string, string>; removed: string[] } {
  const { ips, expireDays, nowMs } = params
  const lastUsed: Record<string, string> = {}
  const nowIso = new Date(nowMs).toISOString()
  for (const ip of ips) lastUsed[ip] = params.lastUsed[ip] || nowIso
  if (!expireDays) return { ips, lastUsed, removed: [] }
  const limit = expireDays * 86_400_000
  const removed = ips.filter((ip) => nowMs - Date.parse(lastUsed[ip]) > limit)
  for (const ip of removed) delete lastUsed[ip]
  return { ips: ips.filter((ip) => !removed.includes(ip)), lastUsed, removed }
}

// ─── GPS ────────────────────────────────────────────────────────────────────

export function checkGpsAccuracy(accuracy: unknown, maxAccuracyM: number | null): { ok: true } | { ok: false; error: string } {
  if (!maxAccuracyM) return { ok: true }
  const acc = Number(accuracy)
  if (accuracy === null || accuracy === undefined || !Number.isFinite(acc) || acc <= 0) {
    return { ok: false, error: 'Không đọc được độ chính xác vị trí. Vui lòng bật định vị chính xác rồi thử lại.' }
  }
  if (acc > maxAccuracyM) {
    return {
      ok: false,
      error: `Vị trí chưa đủ chính xác (sai số ${Math.round(acc)}m, cho phép tối đa ${maxAccuracyM}m). Vui lòng ra gần cửa/khu thoáng và thử lại.`,
    }
  }
  return { ok: true }
}

// ─── Thiết bị ───────────────────────────────────────────────────────────────

export interface EmployeeDevice {
  id: string
  employee_id: string
  device_id: string
  public_key_jwk: { kty: string; crv: string; x: string; y: string }
  label: string
  status: 'active' | 'pending' | 'revoked'
  created_at: string
  last_used_at?: string
  approved_by?: string
  approved_at?: string
}

export type DeviceDecision =
  | { action: 'use_active' }
  | { action: 'register_first' }
  | { action: 'reject_other_account'; error: string }
  | { action: 'reject_new_device'; error: string; alreadyPending: boolean }

/** 1 nhân viên = 1 điện thoại; 1 điện thoại không chấm công cho 2 tài khoản. */
export function decideDevice(devices: EmployeeDevice[], employeeId: string, deviceId: string): DeviceDecision {
  const usedByOther = devices.some(
    (d) => d.device_id === deviceId && d.employee_id !== employeeId && d.status === 'active'
  )
  if (usedByOther) {
    return {
      action: 'reject_other_account',
      error: 'Điện thoại này đã đăng ký chấm công cho tài khoản khác. Mỗi điện thoại chỉ chấm công cho 1 người.',
    }
  }
  const mine = devices.filter((d) => d.employee_id === employeeId)
  if (mine.some((d) => d.device_id === deviceId && d.status === 'active')) return { action: 'use_active' }
  if (!mine.some((d) => d.status === 'active')) return { action: 'register_first' }
  return {
    action: 'reject_new_device',
    alreadyPending: mine.some((d) => d.device_id === deviceId && d.status === 'pending'),
    error: 'Bạn đang dùng điện thoại mới. Đã gửi yêu cầu đổi điện thoại cho quản lý duyệt; duyệt xong bạn chấm công lại.',
  }
}

/** Duyệt điện thoại mới: máy được duyệt thành máy chính, máy cũ của người đó bị gỡ. */
export function approveDevice(devices: EmployeeDevice[], deviceRecordId: string, approverId: string, nowIso: string): EmployeeDevice[] {
  const target = devices.find((d) => d.id === deviceRecordId)
  if (!target) return devices
  return devices.map((d) => {
    if (d.id === deviceRecordId) return { ...d, status: 'active', approved_by: approverId, approved_at: nowIso }
    if (d.employee_id === target.employee_id && d.status !== 'revoked') return { ...d, status: 'revoked' }
    return d
  })
}

// ─── Bằng chứng & lọc nghi vấn ─────────────────────────────────────────────

export interface CheckinEvidence {
  method: 'multi_layer' | 'basic' | 'manual'
  at: string
  selfie_path?: string | null
  selfie_deleted_at?: string
  device_id?: string
  device_label?: string
  device_status?: 'active' | 'first_registered'
  ip?: string
  ip_status?: IpStatus
  latitude?: number | null
  longitude?: number | null
  accuracy_m?: number | null
  distance_m?: number | null
  radius_m?: number
  qr_nonce?: string
  manual_by?: string
  manual_reason?: string
  /** Ô trống chờ tích hợp nhận diện gương mặt sau này (kể cả phân tích lại ảnh cũ). */
  face_analysis: null | Record<string, unknown>
}

export type SuspicionReason = 'new_device' | 'pending_ip' | 'gps_near_edge' | 'manual_entry' | 'no_selfie'

export const SUSPICION_LABELS: Record<SuspicionReason, string> = {
  new_device: 'Điện thoại mới đăng ký',
  pending_ip: 'Wi-Fi chờ xác nhận',
  gps_near_edge: 'Vị trí sát mép bán kính',
  manual_entry: 'Quản lý ghi công hộ',
  no_selfie: 'Không có ảnh',
}

export function getSuspicionReasons(evidence: CheckinEvidence | undefined | null): SuspicionReason[] {
  if (!evidence) return []
  const out: SuspicionReason[] = []
  if (evidence.method === 'manual') out.push('manual_entry')
  if (evidence.device_status === 'first_registered') out.push('new_device')
  if (evidence.ip_status === 'pending') out.push('pending_ip')
  if (
    typeof evidence.distance_m === 'number' &&
    typeof evidence.radius_m === 'number' &&
    evidence.radius_m > 0 &&
    evidence.distance_m >= evidence.radius_m * 0.8
  ) {
    out.push('gps_near_edge')
  }
  if (evidence.method === 'multi_layer' && !evidence.selfie_path && !evidence.selfie_deleted_at) out.push('no_selfie')
  return out
}

/** Ảnh selfie quá hạn lưu (theo ngày chụp). */
export function isSelfieExpired(takenAtIso: string, retentionDays: number | null, nowMs: number): boolean {
  if (!retentionDays) return false
  const t = Date.parse(takenAtIso)
  return Number.isFinite(t) && nowMs - t > retentionDays * 86_400_000
}
