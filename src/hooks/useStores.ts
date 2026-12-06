'use client'

import { useEffect, useMemo, useSyncExternalStore } from 'react'
import { getStoresVersion, mockStores, subscribeStores, type Store } from '@/lib/mock-data'
import { storeAdapter } from '@/lib/adapters/store-adapter'

let loadedOnce = false

/**
 * Danh sách chi nhánh thật từ máy chủ, dùng chung cho mọi màn hình.
 * - `stores`: quán đang hoạt động (dùng cho ô chọn chi nhánh mới).
 * - `allStores`: gồm cả quán tạm dừng (dùng để hiện tên ở dữ liệu cũ).
 */
export function useStores(): { stores: Store[]; allStores: Store[]; version: number } {
  const version = useSyncExternalStore(subscribeStores, getStoresVersion, () => 0)

  useEffect(() => {
    if (loadedOnce) return
    loadedOnce = true
    void storeAdapter.getStores({ includeInactive: true }).catch(() => {
      loadedOnce = false
    })
  }, [])

  return useMemo(() => {
    const allStores = [...mockStores]
    return {
      allStores,
      stores: allStores.filter((s) => s.is_active !== false),
      version,
    }
  }, [version])
}

/** Ô chọn chi nhánh: quán đang hoạt động, giữ thêm quán hiện tại nếu quán đó đã tạm dừng. */
export function storeOptionsWithCurrent(activeStores: Store[], allStores: Store[], currentId?: string): Store[] {
  if (!currentId || activeStores.some((s) => s.id === currentId)) return activeStores
  const current = allStores.find((s) => s.id === currentId)
  return current ? [...activeStores, current] : activeStores
}
