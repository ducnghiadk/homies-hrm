// Mã thiết bị chấm công (chạy trên trình duyệt).
// Mỗi điện thoại tự tạo 1 cặp khóa ECDSA P-256, khóa bí mật không xuất ra ngoài được
// và nằm trong IndexedDB của trình duyệt. Khi chấm công, trình duyệt ký thử thách
// do máy chủ cấp; máy chủ kiểm tra chữ ký và nhận ra điện thoại qua khóa công khai.

const DB_NAME = 'homies-checkin'
const STORE = 'device-key'
const KEY_ID = 'primary'

interface StoredKey {
  privateKey: CryptoKey
  publicJwk: JsonWebKey
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1)
    req.onupgradeneeded = () => req.result.createObjectStore(STORE)
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
}

async function readKey(): Promise<StoredKey | null> {
  const db = await openDb()
  return new Promise((resolve, reject) => {
    const req = db.transaction(STORE, 'readonly').objectStore(STORE).get(KEY_ID)
    req.onsuccess = () => resolve((req.result as StoredKey) || null)
    req.onerror = () => reject(req.error)
  })
}

async function writeKey(value: StoredKey): Promise<void> {
  const db = await openDb()
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, 'readwrite')
    tx.objectStore(STORE).put(value, KEY_ID)
    tx.oncomplete = () => resolve()
    tx.onerror = () => reject(tx.error)
  })
}

async function getOrCreateKey(): Promise<StoredKey> {
  const existing = await readKey()
  if (existing?.privateKey && existing.publicJwk) return existing
  const pair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign', 'verify'])
  const publicJwk = await crypto.subtle.exportKey('jwk', pair.publicKey)
  const stored = { privateKey: pair.privateKey, publicJwk }
  await writeKey(stored)
  return stored
}

function toBase64(buf: ArrayBuffer): string {
  let s = ''
  const bytes = new Uint8Array(buf)
  for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i])
  return btoa(s)
}

/** Tên máy ngắn gọn để quản lý nhận ra khi duyệt đổi điện thoại. */
function deviceLabel(): string {
  const ua = navigator.userAgent
  const os = /iPhone/.test(ua) ? 'iPhone' : /iPad/.test(ua) ? 'iPad' : /Android/.test(ua) ? (ua.match(/Android[^;)]*;\s*([^;)]+)/)?.[1] || 'Android') : 'Máy tính'
  const browser = /CriOS|Chrome/.test(ua) ? 'Chrome' : /Safari/.test(ua) ? 'Safari' : /Firefox/.test(ua) ? 'Firefox' : 'Trình duyệt'
  return `${os.trim()} · ${browser}`.slice(0, 120)
}

export interface DeviceProof {
  public_key_jwk: { kty: string; crv: string; x: string; y: string }
  challenge: string
  signature: string
  label: string
}

/** Ký thử thách của máy chủ bằng khóa của điện thoại này. */
export async function signDeviceChallenge(challenge: string): Promise<DeviceProof> {
  if (typeof indexedDB === 'undefined' || !crypto?.subtle) {
    throw new Error('Trình duyệt không hỗ trợ mã thiết bị. Vui lòng dùng Chrome hoặc Safari bản mới.')
  }
  const key = await getOrCreateKey()
  const sig = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key.privateKey, new TextEncoder().encode(challenge))
  const jwk = key.publicJwk
  return {
    public_key_jwk: { kty: 'EC', crv: 'P-256', x: String(jwk.x), y: String(jwk.y) },
    challenge,
    signature: toBase64(sig),
    label: deviceLabel(),
  }
}
