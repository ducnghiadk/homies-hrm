'use client'

import { isInVietnam } from '@/lib/geo/maps-link'

interface StoreLocationPreviewProps {
  latitude: number
  longitude: number
  /** Tên địa điểm tìm được từ tọa độ (bản đồ OpenStreetMap), có thể trống */
  placeName?: string | null
  isLoading?: boolean
}

/**
 * Bản đồ nhỏ hiện ngay vị trí của tọa độ đang nhập, kèm tên địa điểm.
 * Dùng bản đồ OpenStreetMap nhúng (không cần khóa API). Chỉ hiện khi tọa độ nằm trong Việt Nam.
 */
export function StoreLocationPreview({ latitude, longitude, placeName, isLoading }: StoreLocationPreviewProps) {
  const lat = Number(latitude)
  const lng = Number(longitude)
  const hasValue = Number.isFinite(lat) && Number.isFinite(lng) && !(lat === 0 && lng === 0)
  if (!hasValue) return null

  if (!isInVietnam({ lat, lng })) {
    return (
      <div className="text-[11px] font-semibold text-[#B42318] bg-[#FEE4E2] px-2.5 py-1.5 rounded-lg leading-relaxed">
        Tọa độ {lat}, {lng} nằm ngoài Việt Nam. Kiểm tra lại: vĩ độ thường từ 8 đến 23, kinh độ từ 102 đến 117
        (VD: 10.825123, 106.764512).
      </div>
    )
  }

  // Khung nhìn khoảng vài trăm mét quanh điểm
  const d = 0.004
  const bbox = [lng - d, lat - d, lng + d, lat + d].map(v => v.toFixed(6)).join(',')
  const src = `https://www.openstreetmap.org/export/embed.html?bbox=${bbox}&layer=mapnik&marker=${lat},${lng}`

  return (
    <div className="space-y-1.5">
      <div className="overflow-hidden rounded-xl border border-gray-200 bg-gray-100">
        <iframe
          key={`${lat},${lng}`}
          title="Vị trí theo tọa độ"
          src={src}
          className="block h-40 w-full"
          loading="lazy"
          referrerPolicy="no-referrer"
        />
      </div>
      {(isLoading || placeName) && (
        <p className="text-[11px] leading-relaxed text-gray-600">
          <span className="font-semibold text-[#001D3D]">Vị trí trên bản đồ: </span>
          {isLoading ? 'Đang tìm tên địa điểm...' : placeName}
        </p>
      )}
    </div>
  )
}
