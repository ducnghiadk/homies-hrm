import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import {
  approveDevice,
  checkGpsAccuracy,
  decideDevice,
  decideIp,
  expireUnusedIps,
  getStoreSecurityConfig,
  getSuspicionReasons,
  isLayerOn,
  isQrAlreadyUsed,
  isSelfieExpired,
  normalizeSecurityInput,
  pruneQrUses,
  recordIpCandidate,
  type EmployeeDevice,
} from './checkin-layers.ts'

const NOW = Date.parse('2026-11-30T10:00:00Z')
const iso = (ms: number) => new Date(ms).toISOString()

describe('cài đặt chi nhánh', () => {
  it('mặc định là chế độ cũ, các con số để trống', () => {
    const c = getStoreSecurityConfig({})
    assert.equal(c.security_mode, 'basic')
    assert.equal(c.ip_learn_confirmations, null)
    assert.equal(c.ip_expire_days, null)
    assert.equal(c.selfie_retention_days, null)
    assert.equal(c.gps_min_accuracy_m, null)
    assert.equal(isLayerOn(c, 'in', 'selfie'), false)
  })
  it('nhiều lớp: tan ca mặc định không quét QR', () => {
    const c = getStoreSecurityConfig({ security_mode: 'multi_layer' })
    assert.equal(isLayerOn(c, 'in', 'qr'), true)
    assert.equal(isLayerOn(c, 'out', 'qr'), false)
    assert.equal(isLayerOn(c, 'out', 'selfie'), true)
  })
  it('ô trống / số âm được lưu là null', () => {
    const f = normalizeSecurityInput({ security_mode: 'multi_layer', ip_learn_confirmations: '', ip_expire_days: -3, selfie_retention_days: '60' })
    assert.equal(f.ip_learn_confirmations, null)
    assert.equal(f.ip_expire_days, null)
    assert.equal(f.selfie_retention_days, 60)
  })
})

describe('QR dùng 1 lần mỗi người', () => {
  it('chặn cùng người dùng lại, cho người khác dùng', () => {
    const uses = [{ nonce: 'n1', employee_id: 'e1', used_at: iso(NOW) }]
    assert.equal(isQrAlreadyUsed(uses, 'n1', 'e1'), true)
    assert.equal(isQrAlreadyUsed(uses, 'n1', 'e2'), false)
  })
  it('bỏ lượt dùng cũ', () => {
    const uses = [{ nonce: 'old', employee_id: 'e1', used_at: iso(NOW - 10 * 60_000) }]
    assert.equal(pruneQrUses(uses, NOW).length, 0)
  })
})

describe('Wi-Fi tự học IP', () => {
  const base = { knownIps: ['1.1.1.1'], candidates: [], storeId: 's1', nowMs: NOW, learnEnabled: true }
  it('IP quen thì hợp lệ', () => {
    assert.deepEqual(decideIp({ ...base, clientIp: '1.1.1.1', direction: 'in', qrVerified: false }), { ok: true, status: 'known' })
  })
  it('IP lạ khi vào ca có QR thì nhận, chờ xác nhận', () => {
    assert.deepEqual(decideIp({ ...base, clientIp: '2.2.2.2', direction: 'in', qrVerified: true }), { ok: true, status: 'pending' })
  })
  it('không bật tự học thì IP lạ luôn bị từ chối, kể cả có QR', () => {
    assert.equal(decideIp({ ...base, learnEnabled: false, clientIp: '2.2.2.2', direction: 'in', qrVerified: true }).ok, false)
    const candidates = [{ store_id: 's1', ip: '2.2.2.2', employee_ids: ['e1'], first_seen_at: iso(NOW - 3600_000), last_seen_at: iso(NOW - 3600_000) }]
    assert.equal(decideIp({ ...base, learnEnabled: false, candidates, clientIp: '2.2.2.2', direction: 'out', qrVerified: false }).ok, false)
    assert.deepEqual(decideIp({ ...base, learnEnabled: false, clientIp: '1.1.1.1', direction: 'out', qrVerified: false }), { ok: true, status: 'known' })
  })
  it('IP lạ khi tan ca chỉ nhận nếu vừa ghi nhận tại quán', () => {
    assert.equal(decideIp({ ...base, clientIp: '2.2.2.2', direction: 'out', qrVerified: false }).ok, false)
    const candidates = [{ store_id: 's1', ip: '2.2.2.2', employee_ids: ['e1'], first_seen_at: iso(NOW - 3600_000), last_seen_at: iso(NOW - 3600_000) }]
    assert.equal(decideIp({ ...base, candidates, clientIp: '2.2.2.2', direction: 'out', qrVerified: false }).ok, true)
  })
  it('đủ X người khác nhau thì thêm IP', () => {
    let r = recordIpCandidate({ candidates: [], storeId: 's1', ip: '2.2.2.2', employeeId: 'e1', nowMs: NOW, confirmationsNeeded: 2, ipKnownAtOtherStore: false })
    assert.equal(r.promote, false)
    r = recordIpCandidate({ candidates: r.candidates, storeId: 's1', ip: '2.2.2.2', employeeId: 'e1', nowMs: NOW, confirmationsNeeded: 2, ipKnownAtOtherStore: false })
    assert.equal(r.promote, false, 'cùng 1 người chấm 2 lần không tính')
    r = recordIpCandidate({ candidates: r.candidates, storeId: 's1', ip: '2.2.2.2', employeeId: 'e2', nowMs: NOW, confirmationsNeeded: 2, ipKnownAtOtherStore: false })
    assert.equal(r.promote, true)
    assert.equal(r.candidates.length, 0)
  })
  it('không học IP xuất hiện ở 2 chi nhánh hoặc khi để trống', () => {
    const other = [{ store_id: 's2', ip: '3.3.3.3', employee_ids: ['e9'], first_seen_at: iso(NOW), last_seen_at: iso(NOW) }]
    const r = recordIpCandidate({ candidates: other, storeId: 's1', ip: '3.3.3.3', employeeId: 'e1', nowMs: NOW, confirmationsNeeded: 1, ipKnownAtOtherStore: false })
    assert.equal(r.promote, false)
    const blank = recordIpCandidate({ candidates: [], storeId: 's1', ip: '4.4.4.4', employeeId: 'e1', nowMs: NOW, confirmationsNeeded: null, ipKnownAtOtherStore: false })
    assert.equal(blank.promote, false)
  })
  it('gỡ IP không dùng quá N ngày, IP chưa có mốc thì giữ', () => {
    const r = expireUnusedIps({ ips: ['a', 'b'], lastUsed: { a: iso(NOW - 20 * 86_400_000) }, expireDays: 14, nowMs: NOW })
    assert.deepEqual(r.ips, ['b'])
    assert.deepEqual(r.removed, ['a'])
    const keep = expireUnusedIps({ ips: ['a'], lastUsed: { a: iso(NOW - 99 * 86_400_000) }, expireDays: null, nowMs: NOW })
    assert.deepEqual(keep.ips, ['a'])
  })
})

describe('GPS', () => {
  it('để trống thì không kiểm tra sai số', () => assert.equal(checkGpsAccuracy(undefined, null).ok, true))
  it('sai số lớn hơn mức cho phép thì chặn', () => {
    assert.equal(checkGpsAccuracy(150, 50).ok, false)
    assert.equal(checkGpsAccuracy(20, 50).ok, true)
    assert.equal(checkGpsAccuracy(undefined, 50).ok, false)
  })
})

describe('thiết bị', () => {
  const dev = (o: Partial<EmployeeDevice>): EmployeeDevice => ({
    id: 'r', employee_id: 'e1', device_id: 'd1', public_key_jwk: { kty: 'EC', crv: 'P-256', x: 'x', y: 'y' },
    label: '', status: 'active', created_at: iso(NOW), ...o,
  })
  it('lần đầu tự đăng ký', () => assert.equal(decideDevice([], 'e1', 'd1').action, 'register_first'))
  it('máy chính thì cho qua', () => assert.equal(decideDevice([dev({})], 'e1', 'd1').action, 'use_active'))
  it('máy mới thì chờ duyệt', () => assert.equal(decideDevice([dev({})], 'e1', 'd2').action, 'reject_new_device'))
  it('1 máy không chấm cho 2 tài khoản', () => assert.equal(decideDevice([dev({})], 'e2', 'd1').action, 'reject_other_account'))
  it('duyệt máy mới thì gỡ máy cũ', () => {
    const list = approveDevice([dev({ id: 'a' }), dev({ id: 'b', device_id: 'd2', status: 'pending' })], 'b', 'mgr', iso(NOW))
    assert.equal(list.find((d) => d.id === 'a')?.status, 'revoked')
    assert.equal(list.find((d) => d.id === 'b')?.status, 'active')
  })
})

describe('lọc nghi vấn & giữ ảnh', () => {
  it('gắn nhãn nghi vấn', () => {
    const r = getSuspicionReasons({ method: 'multi_layer', at: iso(NOW), ip_status: 'pending', distance_m: 90, radius_m: 100, device_status: 'first_registered', selfie_path: 'x', face_analysis: null })
    assert.deepEqual(r.sort(), ['gps_near_edge', 'new_device', 'pending_ip'])
    assert.deepEqual(getSuspicionReasons({ method: 'manual', at: iso(NOW), face_analysis: null }), ['manual_entry'])
  })
  it('ảnh quá hạn', () => {
    assert.equal(isSelfieExpired(iso(NOW - 61 * 86_400_000), 60, NOW), true)
    assert.equal(isSelfieExpired(iso(NOW - 61 * 86_400_000), null, NOW), false)
  })
})
