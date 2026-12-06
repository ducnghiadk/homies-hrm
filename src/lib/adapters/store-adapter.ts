// ============================================
// HRM Trà Sữa 🧋 — Store Data Adapter
// Real Supabase DB & Mock Stores Synchronization
// ============================================

import { isRealDbMode } from './repository-config'
import { supabase } from '../supabase'
import { mockStores, replaceStoresFromServer, type Store } from '../mock-data'

const STORE_ID_MAP: Record<string, string> = {
  'store-001': 'c0000000-0000-0000-0000-000000000001',
  'store-002': 'c0000000-0000-0000-0000-000000000002',
  'store-003': 'c0000000-0000-0000-0000-000000000003',
}

const REVERSE_STORE_MAP: Record<string, string> = {
  'c0000000-0000-0000-0000-000000000001': 'store-001',
  'c0000000-0000-0000-0000-000000000002': 'store-002',
  'c0000000-0000-0000-0000-000000000003': 'store-003',
}

export type StoreWithWifi = Store & {
  wifi_ssid?: string
  wifi_bssid?: string
}

function mapStoreRow(row: Record<string, unknown>): StoreWithWifi {
  const rawId = String(row.id || '')
  const storeId = REVERSE_STORE_MAP[rawId] || rawId
  const lat = Number(row.vi_do || row.latitude || 10.8)
  const lng = Number(row.kinh_do || row.longitude || 106.7)
  const radius = Number(row.ban_kinh_met || row.ban_kinh_checkin || row.checkin_radius_meters || 100)
  // Máy chủ trả `is_active`; Supabase cũ trả `trang_thai`
  const isActive =
    typeof row.is_active === 'boolean'
      ? row.is_active
      : typeof row.trang_thai === 'string'
        ? row.trang_thai !== 'ngung_hoat_dong'
        : true

  return {
    id: storeId,
    org_id: String(row.to_chuc_id || 'a0000000-0000-0000-0000-000000000001'),
    name: String(row.ten || row.ten_cua_hang || row.name || ''),
    address: String(row.dia_chi || row.address || ''),
    latitude: lat,
    longitude: lng,
    checkin_radius_meters: radius,
    phone: String(row.phone || row.so_dien_thoai || ''),
    is_active: isActive,
    pin_code: typeof row.pin_code === 'string' ? row.pin_code : (typeof row.ma_pin === 'string' ? row.ma_pin : undefined),
    wifi_ssid: typeof row.wifi_ssid === 'string' && row.wifi_ssid.trim() ? row.wifi_ssid : undefined,
    wifi_bssid: typeof row.wifi_bssid === 'string' && row.wifi_bssid.trim() ? row.wifi_bssid : undefined,
  }
}

let inflightAllStores: Promise<StoreWithWifi[]> | null = null

/** Tải toàn bộ chi nhánh (kể cả quán tạm dừng) và cập nhật danh sách dùng chung trong trình duyệt. */
async function loadAllStores(): Promise<StoreWithWifi[]> {
  if (typeof window !== 'undefined') {
    try {
      const res = await fetch('/api/stores?include_inactive=1', { cache: 'no-store' })
      if (res.ok) {
        const json = await res.json()
        const list = Array.isArray(json) ? json : (Array.isArray(json?.data) ? json.data : [])
        if (list.length > 0) {
          const mapped = list.map((row: Record<string, unknown>) => mapStoreRow(row))
          replaceStoresFromServer(mapped)
          return mapped
        }
      }
    } catch {
      // API error, proceed to Supabase / mockStores fallback
    }
  }

  if (isRealDbMode()) {
    try {
      const { data, error } = await supabase.from('cua_hang').select('*').order('ngay_tao', { ascending: true })
      if (!error && data && data.length > 0) {
        const list = data.map((row: Record<string, unknown>) => mapStoreRow(row))
        replaceStoresFromServer(list)
        return list
      }
    } catch {
      // Supabase error, proceed to fallback
    }
  }

  return mockStores
}

export const storeAdapter = {
  /** Danh sách chi nhánh. Mặc định chỉ quán đang hoạt động; `includeInactive` để lấy cả quán tạm dừng. */
  async getStores(options: { includeInactive?: boolean } = {}): Promise<StoreWithWifi[]> {
    if (!inflightAllStores) {
      inflightAllStores = loadAllStores().finally(() => {
        inflightAllStores = null
      })
    }
    const all = await inflightAllStores
    return options.includeInactive ? all : all.filter((s) => s.is_active !== false)
  },

  async getStoreById(id: string): Promise<StoreWithWifi | null> {
    if (typeof window !== 'undefined') {
      const stores = await this.getStores({ includeInactive: true })
      const legacyId = REVERSE_STORE_MAP[id] || id
      const found = stores.find(s => s.id === legacyId || s.id === id)
      if (found) return found
    }

    if (isRealDbMode()) {
      const dbId = STORE_ID_MAP[id] || id
      try {
        const { data, error } = await supabase.from('cua_hang').select('*').eq('id', dbId).maybeSingle()
        if (error) throw new Error(error.message || 'Không truy vấn được cửa hàng')
        if (data) return mapStoreRow(data as Record<string, unknown>)
      } catch (error) {
        throw error
      }
    }

    const stores = await this.getStores({ includeInactive: true })
    const legacyId = REVERSE_STORE_MAP[id] || id
    return stores.find(s => s.id === legacyId || s.id === id) || null
  },

  async upsertStore(store: Partial<Store>): Promise<Store | null> {
    if (isRealDbMode() && store.id) {
      try {
        const payload = {
          id: store.id,
          ten: store.name,
          dia_chi: store.address,
          so_dien_thoai: store.phone,
          vi_do: store.latitude,
          kinh_do: store.longitude,
          ban_kinh_met: store.checkin_radius_meters,
          trang_thai: store.is_active ? 'hoat_dong' : 'ngung_hoat_dong',
        }
        await supabase.from('cua_hang').upsert([payload])
      } catch (err) {
        console.warn('[StoreAdapter] Upsert fallback:', err)
      }
    }

    if (typeof window !== 'undefined' && store.id) {
      try {
        let userRole = 'store_manager'
        try {
          const authUser = localStorage.getItem('hrm-auth') || localStorage.getItem('homies_user')
          if (authUser) {
            const parsed = JSON.parse(authUser)
            userRole = parsed?.role || parsed?.state?.user?.role || 'store_manager'
          }
        } catch {}

        await fetch('/api/stores', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ ...store, user_role: userRole }),
        })
      } catch (err) {
        console.warn('[StoreAdapter] Server API fallback:', err)
      }
    }

    return (await this.getStoreById(store.id || '')) || null
  }
}
