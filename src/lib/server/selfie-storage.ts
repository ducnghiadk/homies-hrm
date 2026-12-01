// ============================================================================
// Lưu ảnh selfie chấm công ở kho riêng tư.
// - Có SUPABASE_SERVICE_ROLE_KEY: lưu vào Supabase Storage, bucket riêng tư (tự tạo lần đầu).
// - Không có: lưu file trên máy chủ (thư mục data/selfies; trên Vercel là thư mục tạm, sẽ mất).
// Ảnh chỉ được xem qua /api/attendance/selfie (CEO / quản lý chi nhánh).
// ============================================================================

import fs from 'fs/promises'
import os from 'os'
import path from 'path'
import { getSupabaseStorageAccess } from '@/lib/server/supabase-store'

export const SELFIE_BUCKET = 'attendance-selfies'
export const MAX_SELFIE_BYTES = 600 * 1024

const LOCAL_DIR = process.env.VERCEL
  ? path.join(os.tmpdir(), 'homies-data', 'selfies')
  : path.join(process.cwd(), 'data', 'selfies')

let bucketReady = false

/** Đọc ảnh JPEG/PNG dạng data URL; trả về null nếu sai định dạng hoặc quá lớn. */
export function decodeSelfieDataUrl(value: unknown): Buffer | null {
  if (typeof value !== 'string') return null
  const match = /^data:image\/(jpeg|jpg);base64,([A-Za-z0-9+/=]+)$/.exec(value)
  if (!match) return null
  const buf = Buffer.from(match[2], 'base64')
  if (buf.length < 1000 || buf.length > MAX_SELFIE_BYTES) return null
  // Chỉ nhận ảnh JPEG thật (3 byte đầu FF D8 FF)
  if (buf[0] !== 0xff || buf[1] !== 0xd8 || buf[2] !== 0xff) return null
  return buf
}

function isSafePath(p: string): boolean {
  return /^[A-Za-z0-9_-]+(\/[A-Za-z0-9_.-]+)+$/.test(p) && !p.includes('..')
}

async function ensureBucket(url: string, key: string): Promise<void> {
  if (bucketReady) return
  const res = await fetch(`${url}/storage/v1/bucket`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${key}`, apikey: key, 'Content-Type': 'application/json' },
    body: JSON.stringify({ id: SELFIE_BUCKET, name: SELFIE_BUCKET, public: false }),
  })
  // 409 / 400 "already exists" đều coi như đã có bucket.
  if (res.ok || res.status === 409 || res.status === 400) bucketReady = true
}

export function getSelfieStorageProvider(): 'supabase' | 'local' {
  return getSupabaseStorageAccess() ? 'supabase' : 'local'
}

export async function saveSelfie(objectPath: string, data: Buffer): Promise<void> {
  if (!isSafePath(objectPath)) throw new Error('Đường dẫn ảnh không hợp lệ')
  const access = getSupabaseStorageAccess()
  if (access) {
    await ensureBucket(access.url, access.key)
    const res = await fetch(`${access.url}/storage/v1/object/${SELFIE_BUCKET}/${objectPath}`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${access.key}`,
        apikey: access.key,
        'Content-Type': 'image/jpeg',
        'x-upsert': 'true',
      },
      body: new Uint8Array(data),
    })
    if (!res.ok) throw new Error(`Không lưu được ảnh lên kho (${res.status})`)
    return
  }
  const file = path.join(LOCAL_DIR, objectPath)
  await fs.mkdir(path.dirname(file), { recursive: true })
  await fs.writeFile(file, data)
}

export async function readSelfie(objectPath: string): Promise<Buffer | null> {
  if (!isSafePath(objectPath)) return null
  const access = getSupabaseStorageAccess()
  if (access) {
    const res = await fetch(`${access.url}/storage/v1/object/${SELFIE_BUCKET}/${objectPath}`, {
      headers: { Authorization: `Bearer ${access.key}`, apikey: access.key },
    })
    if (!res.ok) return null
    return Buffer.from(await res.arrayBuffer())
  }
  try {
    return await fs.readFile(path.join(LOCAL_DIR, objectPath))
  } catch {
    return null
  }
}

export async function deleteSelfies(objectPaths: string[]): Promise<void> {
  const safe = objectPaths.filter(isSafePath)
  if (!safe.length) return
  const access = getSupabaseStorageAccess()
  if (access) {
    await fetch(`${access.url}/storage/v1/object/${SELFIE_BUCKET}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${access.key}`, apikey: access.key, 'Content-Type': 'application/json' },
      body: JSON.stringify({ prefixes: safe }),
    }).catch(() => undefined)
    return
  }
  await Promise.all(safe.map((p) => fs.unlink(path.join(LOCAL_DIR, p)).catch(() => undefined)))
}
