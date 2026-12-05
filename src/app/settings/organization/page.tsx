'use client'

import { useState, useEffect, useRef, Suspense } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import AppShell from '@/components/layout/AppShell'
import { Card } from '@/components/ui/Card'
import { Button } from '@/components/ui/Button'
import { mockOrg, mockStores, type Store } from '@/lib/mock-data'
import { storeAdapter } from '@/lib/adapters'
import { OrganizationGeneralTab } from '@/components/settings/OrganizationGeneralTab'
import { VIETNAM_PROVINCES } from '@/lib/data/vietnam-locations'
import { extractCoordinates, findFirstUrl, isInVietnam } from '@/lib/geo/maps-link'
import { matchVietnamAddress } from '@/lib/geo/vn-address-match'
import { StoreLocationPreview } from '@/components/settings/StoreLocationPreview'
import {
  Building2,
  Store as StoreIcon,
  Plus,
  Edit2,
  MapPin,
  Phone,
  CheckCircle,
  Search,
  Radio,
  ExternalLink,
  Map,
  Loader2,
} from 'lucide-react'

function OrganizationSettingsContent() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const initialTab = searchParams.get('tab') === 'branches' ? 'branches' : 'general'
  const [activeTab, setActiveTab] = useState<'general' | 'branches'>(initialTab)

  // Organization state
  const [orgData, setOrgData] = useState({
    name: 'Homies Milk Tea',
    shortName: 'HOMIES',
    taxCode: '0312345678',
    address: '123 Nguyễn Huệ, Quận 1, TP. Hồ Chí Minh',
    phone: '1900 6868',
    email: 'contact@homiesmilktea.vn',
    signerName: 'Hoàng Thị Yến',
    signerTitle: 'Trưởng phòng Nhân sự',
    timezone: 'Asia/Ho_Chi_Minh (GMT+7)',
    currency: 'VND (₫)',
  })

  // Stores state
  const [stores, setStores] = useState<Store[]>(mockStores)
  const [searchQuery, setSearchQuery] = useState('')

  // Modal state for adding/editing store
  const [isModalOpen, setIsModalOpen] = useState(false)
  const [editingStore, setEditingStore] = useState<Store | null>(null)

  // 4-level Address Form State
  const [storeForm, setStoreForm] = useState({
    name: '',
    phone: '',
    provinceId: 'hcm',
    districtId: 'thu-duc',
    wardName: 'Phường Phước Long A',
    streetAddress: '49 Hồ Bá Phấn',
    latitude: 10.825000,
    longitude: 106.765000,
    checkin_radius_meters: 100,
    pin_code: '3535',
    is_active: true,
  })

  // Google Maps link or raw coordinates input helper
  const [gmapsInput, setGmapsInput] = useState('')

  // Auto coordinate updating states
  const [isAutoUpdatingCoords, setIsAutoUpdatingCoords] = useState(false)
  const [autoCoordStatus, setAutoCoordStatus] = useState<string | null>(null)
  const autoCoordDebounceRef = useRef<NodeJS.Timeout | null>(null)

  // Loading states for GPS
  const [isLocating, setIsLocating] = useState(false)
  const [isResolvingLink, setIsResolvingLink] = useState(false)
  const [coordError, setCoordError] = useState<string | null>(null)
  // Địa chỉ tự điền từ tọa độ GPS
  const [isFillingAddress, setIsFillingAddress] = useState(false)
  const [addressFillStatus, setAddressFillStatus] = useState<string | null>(null)
  // true = tọa độ do người dùng đặt (GPS, link, nhập tay hoặc đã lưu): không tự đổi tọa độ theo địa chỉ nữa
  const coordsLockedRef = useRef(false)
  const lastFilledKeyRef = useRef('')
  // Tên địa điểm trên bản đồ theo tọa độ đang nhập (hiện dưới bản đồ nhỏ)
  const [coordPlaceName, setCoordPlaceName] = useState<string | null>(null)
  const coordTypingDebounceRef = useRef<NodeJS.Timeout | null>(null)

  // Toast
  const [toastMessage, setToastMessage] = useState<string | null>(null)

  const showToast = (msg: string) => {
    setToastMessage(msg)
    setTimeout(() => setToastMessage(null), 3000)
  }

  // Load saved organization & stores on mount
  useEffect(() => {
    if (typeof window !== 'undefined') {
      const savedOrg = localStorage.getItem('homies_org_info')
      if (savedOrg) {
        try {
          setOrgData(JSON.parse(savedOrg))
        } catch (e) {
          console.error('Failed to parse saved org info', e)
        }
      }

      // First check localStorage for immediate render, then refresh from storeAdapter (server API / DB)
      const savedStores = localStorage.getItem('homies_stores')
      if (savedStores) {
        try {
          setStores(JSON.parse(savedStores))
        } catch (e) {
          console.error('Failed to parse saved stores', e)
        }
      }

      // Lấy cả quán tạm dừng để còn bật lại được
      storeAdapter.getStores({ includeInactive: true }).then(res => {
        if (res && res.length > 0) {
          setStores(res)
          localStorage.setItem('homies_stores', JSON.stringify(res))
        }
      })
    }
  }, [])

  // Sync tab with URL
  const handleTabChange = (tab: 'general' | 'branches') => {
    setActiveTab(tab)
    router.replace(`/settings/organization?tab=${tab}`, { scroll: false })
  }

  // Save Organization Info
  const handleSaveOrg = (e: React.FormEvent) => {
    e.preventDefault()
    if (typeof window !== 'undefined') {
      localStorage.setItem('homies_org_info', JSON.stringify(orgData))
    }
    showToast('Đã lưu thông tin doanh nghiệp thành công!')
  }

  // Helper to get selected province object
  const selectedProvince = VIETNAM_PROVINCES.find(p => p.id === storeForm.provinceId) || VIETNAM_PROVINCES[0]
  // Helper to get selected district object
  const selectedDistrict = selectedProvince.districts.find(d => d.id === storeForm.districtId) || selectedProvince.districts[0]

  // Construct Clean Full Address string automatically
  const computedFullAddress = [
    storeForm.streetAddress.trim(),
    storeForm.wardName,
    selectedDistrict?.name,
    selectedProvince?.name,
  ]
    .filter(Boolean)
    .join(', ')

  // Auto-fetch coordinates whenever computedFullAddress changes
  useEffect(() => {
    if (!isModalOpen || !storeForm.streetAddress.trim() || coordsLockedRef.current) return

    if (autoCoordDebounceRef.current) {
      clearTimeout(autoCoordDebounceRef.current)
    }

    autoCoordDebounceRef.current = setTimeout(async () => {
      setIsAutoUpdatingCoords(true)
      try {
        const query = encodeURIComponent(`${computedFullAddress}, Vietnam`)
        const res = await fetch(
          `https://nominatim.openstreetmap.org/search?format=json&countrycodes=vn&limit=1&q=${query}`
        )
        const data = await res.json()
        if (Array.isArray(data) && data.length > 0) {
          const lat = Number(parseFloat(data[0].lat).toFixed(6))
          const lng = Number(parseFloat(data[0].lon).toFixed(6))
          setStoreForm(prev => ({ ...prev, latitude: lat, longitude: lng }))
          setAutoCoordStatus('Tọa độ đã tự động cập nhật theo địa chỉ này!')
        } else {
          setAutoCoordStatus('Đã dùng tọa độ mặc định của khu vực')
        }
      } catch (err) {
        console.warn('Auto geocode error:', err)
      } finally {
        setIsAutoUpdatingCoords(false)
      }
    }, 500)
  }, [computedFullAddress, isModalOpen])

  // Open modal for Add
  const handleOpenAddModal = () => {
    setEditingStore(null)
    setAutoCoordStatus(null)
    setAddressFillStatus(null)
    coordsLockedRef.current = false
    lastFilledKeyRef.current = ''
    setGmapsInput('')
    setStoreForm({
      name: '',
      phone: '',
      provinceId: 'hcm',
      districtId: 'thu-duc',
      wardName: 'Phường Phước Long A',
      streetAddress: '',
      latitude: 10.7736,
      longitude: 106.7024,
      checkin_radius_meters: 100,
      pin_code: '3535',
      is_active: true,
    })
    setIsModalOpen(true)
  }

  // Open modal for Edit
  const handleOpenEditModal = (store: Store) => {
    setEditingStore(store)
    setAutoCoordStatus(null)
    setAddressFillStatus(null)
    coordsLockedRef.current = true
    lastFilledKeyRef.current = `${store.latitude},${store.longitude}`
    setGmapsInput('')

    // Try parsing existing address if formatted as street, ward, district, province
    const parts = store.address.split(',').map(p => p.trim())
    let street = store.address
    let provId = 'hcm'
    let distId = 'thu-duc'
    let ward = 'Phường Phước Long A'

    if (parts.length >= 2) {
      street = parts[0]
      // match province
      const foundProv = VIETNAM_PROVINCES.find(p => store.address.includes(p.name))
      if (foundProv) {
        provId = foundProv.id
        const foundDist = foundProv.districts.find(d => store.address.includes(d.name))
        if (foundDist) {
          distId = foundDist.id
          const foundWard = foundDist.wards.find(w => store.address.includes(w))
          if (foundWard) {
            ward = foundWard
          }
        }
      }
    }

    setStoreForm({
      name: store.name,
      phone: store.phone || '',
      provinceId: provId,
      districtId: distId,
      wardName: ward,
      streetAddress: street,
      latitude: store.latitude,
      longitude: store.longitude,
      checkin_radius_meters: store.checkin_radius_meters,
      pin_code: store.pin_code || '3535',
      is_active: store.is_active,
    })
    setIsModalOpen(true)
  }

  // Handle Province selection change
  const handleProvinceChange = (provinceId: string) => {
    coordsLockedRef.current = false
    const prov = VIETNAM_PROVINCES.find(p => p.id === provinceId) || VIETNAM_PROVINCES[0]
    const firstDist = prov.districts[0]
    const firstWard = firstDist?.wards[0] || ''
    setStoreForm(prev => ({
      ...prev,
      provinceId,
      districtId: firstDist?.id || '',
      wardName: firstWard,
    }))
  }

  // Handle District selection change
  const handleDistrictChange = (districtId: string) => {
    coordsLockedRef.current = false
    const dist = selectedProvince.districts.find(d => d.id === districtId)
    const firstWard = dist?.wards[0] || ''
    setStoreForm(prev => ({
      ...prev,
      districtId,
      wardName: firstWard,
    }))
  }

  // Từ tọa độ tự điền Tỉnh / Quận / Phường / Số nhà - đường (vẫn sửa tay được)
  const fillAddressFromCoordinates = async (lat: number, lng: number) => {
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || (lat === 0 && lng === 0)) return
    const key = `${lat},${lng}`
    if (key === lastFilledKeyRef.current) return
    lastFilledKeyRef.current = key
    if (!isInVietnam({ lat, lng })) {
      setCoordPlaceName(null)
      return
    }
    setCoordPlaceName(null)
    setIsFillingAddress(true)
    setAddressFillStatus('Đang tìm địa chỉ theo tọa độ...')
    try {
      const res = await fetch(`/api/maps/reverse?lat=${lat}&lng=${lng}`, { credentials: 'include' })
      const json = await res.json().catch(() => null)
      if (!res.ok || !json?.success) {
        setAddressFillStatus(json?.error || 'Chưa tìm được địa chỉ cho điểm này. Vui lòng chọn địa chỉ bằng tay.')
        return
      }
      setCoordPlaceName(json.data.displayName || null)
      const match = matchVietnamAddress(
        { street: json.data.street, areaNames: json.data.areaNames || [] },
        VIETNAM_PROVINCES
      )
      const prov = VIETNAM_PROVINCES.find(p => p.id === match.provinceId)
      const dist = prov?.districts.find(d => d.id === match.districtId)
      // Chỉ đổi Tỉnh/Quận/Phường khi khớp đủ cả 3, không tự chọn quận/phường đầu danh sách
      const fullMatch = Boolean(prov && dist && match.wardName)
      setStoreForm(prev => ({
        ...prev,
        ...(fullMatch && prov && dist ? { provinceId: prov.id, districtId: dist.id, wardName: match.wardName || '' } : {}),
        ...(match.street ? { streetAddress: match.street } : {}),
      }))
      const missing: string[] = []
      if (!prov) missing.push('Tỉnh/Thành phố')
      if (!dist) missing.push('Quận/Huyện')
      if (!match.wardName) missing.push('Phường/Xã')
      if (!match.street) missing.push('Số nhà & tên đường')
      const found = json.data.displayName ? ` (bản đồ: ${json.data.displayName})` : ''
      setAddressFillStatus(
        missing.length === 0
          ? `Đã tự điền địa chỉ theo tọa độ${found}. Kiểm tra lại số nhà trước khi lưu.`
          : fullMatch
          ? `Đã điền Tỉnh/Quận/Phường${found}. Vui lòng nhập số nhà & tên đường.`
          : `Chưa khớp được ${missing.join(', ')} trong danh sách${found}. Tỉnh/Quận/Phường giữ nguyên, vui lòng chọn tay.`
      )
    } catch {
      setAddressFillStatus('Không kết nối được để tìm địa chỉ. Vui lòng chọn địa chỉ bằng tay.')
    } finally {
      setIsFillingAddress(false)
    }
  }

  const applyCoordinates = (lat: number, lng: number, source: string) => {
    coordsLockedRef.current = true
    setStoreForm(prev => ({ ...prev, latitude: lat, longitude: lng }))
    void fillAddressFromCoordinates(lat, lng)
    setAutoCoordStatus(`Đã cập nhật ${source}: ${lat}, ${lng}`)
    setCoordError(null)
    showToast(`Đã cập nhật tọa độ: ${lat}, ${lng}`)
  }

  // Đang gõ vĩ độ / kinh độ: đợi người dùng ngừng gõ một chút rồi tìm địa điểm cho bản đồ nhỏ
  const scheduleLookupForTypedCoords = (lat: number, lng: number) => {
    if (coordTypingDebounceRef.current) clearTimeout(coordTypingDebounceRef.current)
    coordTypingDebounceRef.current = setTimeout(() => {
      if (isInVietnam({ lat, lng })) void fillAddressFromCoordinates(lat, lng)
      else setCoordPlaceName(null)
    }, 800)
  }

  // Dán cả cặp "10.82, 106.76" vào ô vĩ độ hoặc kinh độ: tự tách thành 2 ô
  const handlePasteCoordinates = (e: React.ClipboardEvent<HTMLInputElement>) => {
    const text = e.clipboardData.getData('text')
    const pair = extractCoordinates(text)
    if (!pair) return
    e.preventDefault()
    if (!isInVietnam(pair)) {
      setCoordError('Tọa độ này nằm ngoài Việt Nam. Vui lòng kiểm tra lại (VD: 10.825123, 106.764512).')
      return
    }
    applyCoordinates(pair.lat, pair.lng, 'từ tọa độ đã dán')
  }

  // Đọc tọa độ từ link Google Maps (kể cả link rút gọn maps.app.goo.gl) hoặc chữ "10.82, 106.76"
  // silent = true: đang gõ/dán, chỉ cập nhật khi đọc được, không báo lỗi.
  const handleParseGmapsInput = async (inputVal?: string, silent = false) => {
    const text = (inputVal !== undefined ? inputVal : gmapsInput).trim()
    if (!text) {
      if (!silent) setCoordError('Vui lòng dán link Google Maps hoặc tọa độ (VD: 10.825123, 106.764512).')
      return
    }

    const direct = extractCoordinates(text)
    const link = findFirstUrl(text)
    if (direct && isInVietnam(direct)) {
      applyCoordinates(direct.lat, direct.lng, 'từ Google Maps')
      return
    }
    if (direct && !link) {
      if (!silent) setCoordError('Tọa độ này nằm ngoài Việt Nam. Vui lòng kiểm tra lại (VD: 10.825123, 106.764512).')
      return
    }
    // Dán địa chỉ chữ (không có link): chỉ tìm khi người dùng bấm nút, tránh gọi liên tục khi đang gõ
    if (!link && silent) return

    // Link rút gọn: nhờ máy chủ mở link để lấy tọa độ
    setIsResolvingLink(true)
    setCoordError(null)
    try {
      const res = await fetch('/api/maps/resolve', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify(link ? { url: link } : { address: text }),
      })
      const json = await res.json().catch(() => null)
      if (res.ok && json?.success && json.data) {
        applyCoordinates(
          Number(json.data.lat),
          Number(json.data.lng),
          json.data.approximate ? `theo địa chỉ "${json.data.query}" (vị trí gần đúng, hãy kiểm tra lại ghim)` : 'từ link Google Maps'
        )
      } else {
        setCoordError(
          json?.error ||
            'Không đọc được tọa độ từ link này. Mở Google Maps, nhấn giữ đúng vị trí quán, chép dãy số tọa độ rồi dán vào đây.'
        )
      }
    } catch {
      setCoordError('Không kết nối được máy chủ để đọc link. Vui lòng thử lại hoặc nhập tọa độ thủ công.')
    } finally {
      setIsResolvingLink(false)
    }
  }

  // Lấy vị trí GPS của điện thoại (phải đứng tại quán khi bấm)
  const handleGetCurrentLocation = () => {
    setCoordError(null)
    if (typeof window === 'undefined' || !navigator.geolocation) {
      setCoordError('Trình duyệt này không hỗ trợ định vị GPS. Hãy dán link Google Maps hoặc nhập tọa độ thủ công.')
      return
    }
    if (!window.isSecureContext) {
      setCoordError('Chỉ lấy được GPS khi mở trang bằng https://. Hãy mở đúng địa chỉ https://homies-hrm.vercel.app.')
      return
    }
    setIsLocating(true)

    const onSuccess = (pos: GeolocationPosition) => {
      setIsLocating(false)
      const lat = Number(pos.coords.latitude.toFixed(6))
      const lng = Number(pos.coords.longitude.toFixed(6))
      const accuracy = Math.round(pos.coords.accuracy || 0)
      coordsLockedRef.current = true
      setStoreForm(prev => ({ ...prev, latitude: lat, longitude: lng }))
      void fillAddressFromCoordinates(lat, lng)
      setAutoCoordStatus(
        accuracy > 0
          ? `Đã lấy tọa độ GPS (sai số khoảng ${accuracy} m): ${lat}, ${lng}`
          : `Đã lấy tọa độ GPS: ${lat}, ${lng}`
      )
      showToast('Đã lấy tọa độ GPS thực tế!')
    }

    const explain = (err: GeolocationPositionError) => {
      setIsLocating(false)
      console.warn('Geolocation error:', err.code, err.message)
      if (err.code === 1) {
        setCoordError(
          'Điện thoại đang chặn quyền vị trí. Trên iPhone: vào Cài đặt > Quyền riêng tư & Bảo mật > Dịch vụ định vị: bật lên; ' +
            'kéo xuống chọn trình duyệt đang dùng (Safari hoặc Chrome) > chọn "Khi dùng ứng dụng" và bật "Vị trí chính xác". ' +
            'Với Safari, vào Cài đặt > Safari > Vị trí > chọn "Hỏi" hoặc "Cho phép". Sau đó tải lại trang và bấm lại.'
        )
      } else if (err.code === 3) {
        setCoordError('Chờ GPS quá lâu. Hãy ra gần cửa/ngoài trời, bật Wi-Fi để định vị nhanh hơn rồi bấm lại.')
      } else {
        setCoordError('Điện thoại chưa xác định được vị trí. Hãy bật Dịch vụ định vị, bật Wi-Fi rồi bấm lại.')
      }
    }

    // Lần 1: GPS chính xác. Nếu hết giờ / chưa có tín hiệu thì thử lại kiểu nhanh (Wi-Fi, trạm phát sóng).
    navigator.geolocation.getCurrentPosition(
      onSuccess,
      err => {
        if (err.code === 1) {
          explain(err)
          return
        }
        navigator.geolocation.getCurrentPosition(onSuccess, explain, {
          enableHighAccuracy: false,
          timeout: 20000,
          maximumAge: 60000,
        })
      },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 }
    )
  }

  // Save Store (Add / Edit)
  const handleSaveStore = (e: React.FormEvent) => {
    e.preventDefault()
    if (!storeForm.name.trim() || !storeForm.streetAddress.trim()) {
      alert('Vui lòng nhập tên cửa hàng và số nhà / tên đường')
      return
    }

    const fullAddress = computedFullAddress
    const targetStore: Store = editingStore
      ? {
          ...editingStore,
          name: storeForm.name,
          address: fullAddress,
          phone: storeForm.phone,
          latitude: Number(storeForm.latitude),
          longitude: Number(storeForm.longitude),
          checkin_radius_meters: Number(storeForm.checkin_radius_meters),
          pin_code: storeForm.pin_code || '3535',
          is_active: storeForm.is_active,
        }
      : {
          id: `store-${Date.now()}`,
          org_id: mockOrg.id,
          name: storeForm.name,
          address: fullAddress,
          phone: storeForm.phone,
          latitude: Number(storeForm.latitude),
          longitude: Number(storeForm.longitude),
          checkin_radius_meters: Number(storeForm.checkin_radius_meters),
          pin_code: storeForm.pin_code || '3535',
          is_active: storeForm.is_active,
        }

    let updatedStores: Store[] = []
    if (editingStore) {
      updatedStores = stores.map(s => (s.id === editingStore.id ? targetStore : s))
      showToast(`Đã cập nhật cửa hàng ${storeForm.name}!`)
    } else {
      updatedStores = [...stores, targetStore]
      showToast(`Đã thêm cửa hàng ${storeForm.name}!`)
    }

    setStores(updatedStores)
    if (typeof window !== 'undefined') {
      localStorage.setItem('homies_stores', JSON.stringify(updatedStores))
    }
    // Persist to Server DB (data/server-db.json) & Supabase
    void storeAdapter.upsertStore(targetStore)
    setIsModalOpen(false)
  }

  // Toggle Store Active Status
  const handleToggleStoreStatus = (storeId: string) => {
    const updated = stores.map(s => (s.id === storeId ? { ...s, is_active: !s.is_active } : s))
    setStores(updated)
    if (typeof window !== 'undefined') {
      localStorage.setItem('homies_stores', JSON.stringify(updated))
    }
    const changedStore = updated.find(s => s.id === storeId)
    if (changedStore) {
      void storeAdapter.upsertStore(changedStore)
    }
    showToast('Đã cập nhật trạng thái cửa hàng!')
  }

  const filteredStores = stores.filter(
    s =>
      s.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      s.address.toLowerCase().includes(searchQuery.toLowerCase())
  )

  return (
    <AppShell title="Doanh nghiệp & Chi nhánh" backHref="/settings">
      <div className="space-y-5 pb-24">
        {/* Navigation Tabs (HOMIES Design Token: bg-white / primary active) */}
        <div className="flex bg-primary-50 p-1.5 rounded-2xl gap-1">
          <button
            onClick={() => handleTabChange('general')}
            className={`flex-1 py-2.5 rounded-xl font-bold text-xs flex items-center justify-center gap-2 transition-all ${
              activeTab === 'general'
                ? 'bg-white text-[#2F6FA8] shadow-sm'
                : 'text-gray-500 hover:text-gray-700'
            }`}
          >
            <Building2 size={16} />
            <span>Thông tin chung</span>
          </button>

          <button
            onClick={() => handleTabChange('branches')}
            className={`flex-1 py-2.5 rounded-xl font-bold text-xs flex items-center justify-center gap-2 transition-all ${
              activeTab === 'branches'
                ? 'bg-white text-[#2F6FA8] shadow-sm'
                : 'text-gray-500 hover:text-gray-700'
            }`}
          >
            <StoreIcon size={16} />
            <span>Chi nhánh & Cửa hàng ({stores.length})</span>
          </button>
        </div>

        {/* TAB 1: THÔNG TIN CHUNG DOANH NGHIỆP */}
        {activeTab === 'general' && (
          <OrganizationGeneralTab
            orgData={orgData}
            setOrgData={setOrgData}
            onSave={handleSaveOrg}
          />
        )}

        {/* TAB 2: CHI NHÁNH & CỬA HÀNG */}
        {activeTab === 'branches' && (
          <div className="space-y-4 animate-fade-in">
            {/* Action Toolbar & Search */}
            <div className="flex flex-col md:flex-row gap-3 items-stretch md:items-center justify-between">
              <div className="relative flex-1">
                <Search size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400" />
                <input
                  type="text"
                  placeholder="Tìm theo tên hoặc địa chỉ cửa hàng..."
                  value={searchQuery}
                  onChange={e => setSearchQuery(e.target.value)}
                  className="w-full bg-white border border-gray-200 rounded-xl pl-10 pr-4 py-2.5 text-sm text-gray-900 focus:ring-2 focus:ring-[#2F6FA8] outline-none"
                />
              </div>

              <Button onClick={handleOpenAddModal} className="gap-2 shrink-0 bg-[#2F6FA8] hover:bg-[#1D3E61] text-white">
                <Plus size={16} />
                <span>Thêm cửa hàng mới</span>
              </Button>
            </div>

            {/* Stores List */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
              {filteredStores.map(store => {
                const mapsUrl = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
                  `${store.latitude},${store.longitude}`
                )}`

                return (
                  <Card
                    key={store.id}
                    className={`p-4 border transition-all ${
                      store.is_active ? 'border-gray-200 bg-white' : 'border-gray-100 bg-vanilla-50 opacity-70'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-center gap-3">
                        <div className="w-10 h-10 rounded-xl bg-[#E6F0FA] flex items-center justify-center shrink-0">
                          <StoreIcon size={20} className="text-[#2F6FA8]" />
                        </div>
                        <div>
                          <h3 className="font-bold text-sm text-[#001D3D]">{store.name}</h3>
                          <span
                            className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-semibold mt-1 ${
                              store.is_active
                                ? 'bg-[#DDF4EC] text-[#1E9E57]'
                                : 'bg-gray-200 text-gray-600'
                            }`}
                          >
                            {store.is_active ? 'Đang hoạt động' : 'Tạm ngưng'}
                          </span>
                        </div>
                      </div>

                      <button
                        onClick={() => handleOpenEditModal(store)}
                        className="p-2 text-gray-400 hover:text-[#2F6FA8] hover:bg-primary-50 rounded-lg transition-colors"
                        title="Chỉnh sửa"
                      >
                        <Edit2 size={16} />
                      </button>
                    </div>

                    <div className="mt-3.5 space-y-2 text-xs text-gray-600 border-t pt-3">
                      {/* INTERACTIVE GOOGLE MAPS ADDRESS LINK */}
                      <a
                        href={mapsUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="flex items-start gap-2 text-gray-700 hover:text-[#2F6FA8] group transition-colors"
                        title="Bấm để mở bản đồ Google Maps"
                      >
                        <MapPin size={15} className="text-[#2F6FA8] shrink-0 mt-0.5 group-hover:scale-110 transition-transform" />
                        <span className="font-medium underline underline-offset-2 decoration-gray-300 group-hover:decoration-[#2F6FA8] flex-1">
                          {store.address}
                        </span>
                        <ExternalLink size={13} className="text-gray-400 group-hover:text-[#2F6FA8] shrink-0 mt-0.5" />
                      </a>

                      {store.phone && (
                        <div className="flex items-center gap-2">
                          <Phone size={14} className="text-gray-400 shrink-0" />
                          <span>{store.phone}</span>
                        </div>
                      )}

                      <div className="flex items-center justify-between text-[11px] bg-vanilla-50 rounded-lg p-2 mt-1">
                        <div className="flex items-center gap-1.5">
                          <Radio size={13} className="text-[#2F6FA8] shrink-0" />
                          <span>
                            Lat <strong className="font-mono text-gray-800">{store.latitude}</strong>, Lng{' '}
                            <strong className="font-mono text-gray-800">{store.longitude}</strong>
                          </span>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <span className="bg-[#E6F0FA] text-[#2F6FA8] px-2 py-0.5 rounded font-bold">
                            R = {store.checkin_radius_meters}m
                          </span>
                          <span className="bg-amber-50 text-amber-800 border border-amber-200 px-2 py-0.5 rounded font-bold font-mono">
                            PIN: {store.pin_code || '3535'}
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="mt-3 pt-2.5 border-t flex justify-between items-center">
                      <a
                        href={mapsUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-xs font-bold text-[#2F6FA8] hover:underline flex items-center gap-1"
                      >
                        <Map size={13} />
                        <span>Mở Google Maps</span>
                      </a>

                      <button
                        onClick={() => handleToggleStoreStatus(store.id)}
                        className="text-xs font-semibold text-gray-500 hover:text-[#2F6FA8]"
                      >
                        {store.is_active ? 'Tạm ngưng hoạt động' : 'Kích hoạt cửa hàng'}
                      </button>
                    </div>
                  </Card>
                )
              })}

              {filteredStores.length === 0 && (
                <div className="col-span-full text-center py-12 bg-white rounded-2xl border border-dashed border-gray-200">
                  <StoreIcon size={32} className="mx-auto text-gray-300 mb-2" />
                  <p className="text-sm font-medium text-gray-500">Không tìm thấy cửa hàng nào</p>
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {/* MODAL ADD / EDIT STORE WITH 4-LEVEL ADMINISTRATIVE ADDRESS PICKER */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4 animate-fade-in">
          <div className="bg-white rounded-2xl max-w-lg w-full p-5 space-y-4 shadow-2xl max-h-[calc(100dvh-2rem)] overflow-y-auto overscroll-contain">
            <div className="flex items-center justify-between border-b pb-3">
              <h2 className="font-bold text-base text-[#001D3D]">
                {editingStore ? 'Chỉnh sửa Cửa hàng' : 'Thêm Cửa hàng mới'}
              </h2>
              <button
                onClick={() => setIsModalOpen(false)}
                className="text-gray-400 hover:text-gray-600 text-lg font-bold"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleSaveStore} className="space-y-3.5">
              <div>
                <label className="text-xs font-semibold text-gray-600 mb-1 block">Tên cửa hàng / Chi nhánh *</label>
                <input
                  type="text"
                  required
                  placeholder="VD: Homies Milk Tea - Hồ Bá Phấn"
                  value={storeForm.name}
                  onChange={e => setStoreForm({ ...storeForm, name: e.target.value })}
                  className="w-full bg-vanilla-50 border border-gray-200 rounded-xl px-3.5 py-2 text-sm text-[#001D3D] focus:ring-2 focus:ring-[#2F6FA8] outline-none"
                />
              </div>

              {/* 4-LEVEL ADMINISTRATIVE ADDRESS PICKER CONTAINER */}
              <div className="bg-vanilla-50 border border-gray-200 rounded-2xl p-3.5 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-[#001D3D] flex items-center gap-1.5">
                    <MapPin size={14} className="text-[#2F6FA8]" />
                    Cấu trúc địa chỉ 4 cấp (Chuẩn Việt Nam)
                  </span>
                  <span className="text-[10px] bg-[#E6F0FA] text-[#2F6FA8] font-bold px-2 py-0.5 rounded">
                    Chuẩn 100%
                  </span>
                </div>

                {/* ROW 1: TỈNH / THÀNH & QUẬN / HUYỆN */}
                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="text-[11px] font-semibold text-gray-600 mb-1 block">Tỉnh / Thành phố *</label>
                    <select
                      value={storeForm.provinceId}
                      onChange={e => handleProvinceChange(e.target.value)}
                      className="w-full bg-white border border-gray-200 rounded-xl px-2.5 py-2 text-xs font-medium text-[#001D3D] focus:ring-2 focus:ring-[#2F6FA8] outline-none"
                    >
                      {VIETNAM_PROVINCES.map(p => (
                        <option key={p.id} value={p.id}>
                          {p.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="text-[11px] font-semibold text-gray-600 mb-1 block">Quận / Huyện *</label>
                    <select
                      value={storeForm.districtId}
                      onChange={e => handleDistrictChange(e.target.value)}
                      className="w-full bg-white border border-gray-200 rounded-xl px-2.5 py-2 text-xs font-medium text-[#001D3D] focus:ring-2 focus:ring-[#2F6FA8] outline-none"
                    >
                      {selectedProvince.districts.map(d => (
                        <option key={d.id} value={d.id}>
                          {d.name}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {/* ROW 2: PHƯỜNG / XÃ & SỐ NHÀ / ĐƯỜNG */}
                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="text-[11px] font-semibold text-gray-600 mb-1 block">Phường / Xã *</label>
                    <select
                      value={storeForm.wardName}
                      onChange={e => {
                        coordsLockedRef.current = false
                        setStoreForm({ ...storeForm, wardName: e.target.value })
                      }}
                      className="w-full bg-white border border-gray-200 rounded-xl px-2.5 py-2 text-xs font-medium text-[#001D3D] focus:ring-2 focus:ring-[#2F6FA8] outline-none"
                    >
                      {selectedDistrict.wards.map((w, idx) => (
                        <option key={idx} value={w}>
                          {w}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="text-[11px] font-semibold text-gray-600 mb-1 block">Số nhà & Tên đường *</label>
                    <input
                      type="text"
                      required
                      placeholder="VD: 49 Hồ Bá Phấn"
                      value={storeForm.streetAddress}
                      onChange={e => {
                        coordsLockedRef.current = false
                        setStoreForm({ ...storeForm, streetAddress: e.target.value })
                      }}
                      className="w-full bg-white border border-gray-200 rounded-xl px-3 py-2 text-xs text-[#001D3D] focus:ring-2 focus:ring-[#2F6FA8] outline-none"
                    />
                  </div>
                </div>

                {addressFillStatus && (
                  <div className="bg-[#EAF3FB] border border-[#2F6FA8]/30 rounded-xl p-2.5 text-[11px] text-[#001D3D] leading-snug flex items-start gap-1.5">
                    {isFillingAddress && <Loader2 size={12} className="animate-spin mt-0.5 shrink-0" />}
                    <span>{addressFillStatus}</span>
                  </div>
                )}

                {/* LIVE COMPUTED FULL ADDRESS DISPLAY */}
                <div className="bg-[#DDF4EC] border border-[#1E9E57]/30 rounded-xl p-2.5 space-y-1">
                  <span className="text-[10px] font-bold text-[#107C41] flex items-center gap-1 uppercase tracking-wider">
                    Địa chỉ đầy đủ hoàn chỉnh:
                  </span>
                  <p className="text-xs font-bold text-gray-900 leading-snug">{computedFullAddress}</p>
                </div>
              </div>

              <div>
                <label className="text-xs font-semibold text-gray-600 mb-1 block">Số điện thoại liên hệ</label>
                <input
                  type="text"
                  placeholder="VD: 0919246273"
                  value={storeForm.phone}
                  onChange={e => setStoreForm({ ...storeForm, phone: e.target.value })}
                  className="w-full bg-vanilla-50 border border-gray-200 rounded-xl px-3 py-2 text-sm text-[#001D3D] focus:ring-2 focus:ring-[#2F6FA8] outline-none"
                />
              </div>

              {/* SMART GPS HELPER CONTAINER WITH AUTO-COORDINATE & GOOGLE MAPS LINK PARSER */}
              <div className="bg-[#FFF8E8] border border-[#F6C85F]/50 rounded-xl p-3 space-y-2.5">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-1.5">
                    <Radio size={14} className="text-[#2F6FA8]" />
                    <span className="text-xs font-bold text-[#001D3D]">Tọa độ GPS Check-in</span>
                    {isAutoUpdatingCoords && (
                      <Loader2 size={12} className="text-[#2F6FA8] animate-spin ml-1" />
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={handleGetCurrentLocation}
                    disabled={isLocating}
                    className="px-2.5 py-1.5 bg-[#2F6FA8] text-white hover:bg-[#1D3E61] rounded-lg text-xs font-bold flex items-center gap-1 shadow-sm transition-all disabled:opacity-50 shrink-0"
                  >
                    <span>{isLocating ? 'Đang định vị...' : 'Lấy GPS vị trí này'}</span>
                  </button>
                </div>

                {coordError && (
                  <div className="text-[11px] font-semibold text-[#B42318] bg-[#FEE4E2] px-2.5 py-1.5 rounded-lg leading-relaxed">
                    {coordError}
                  </div>
                )}

                {/* Auto coordinate status indicator */}
                {autoCoordStatus && (
                  <div className="text-[11px] font-semibold text-[#107C41] bg-[#DDF4EC] px-2.5 py-1 rounded-lg flex items-center gap-1">
                    <CheckCircle size={12} className="shrink-0" />
                    <span>{autoCoordStatus}</span>
                  </div>
                )}

                {/* SMART GOOGLE MAPS LINK / COORDINATE PASTE INPUT */}
                <div className="space-y-1 bg-white p-2 rounded-xl border border-gray-200">
                  <label className="text-[11px] font-semibold text-gray-600 flex items-center gap-1">
                    Dán Link hoặc Tọa độ từ Google Maps
                  </label>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      placeholder="Dán link Google Maps hoặc tọa độ (VD: 10.825123, 106.764512)..."
                      value={gmapsInput}
                      onChange={e => {
                        setGmapsInput(e.target.value)
                        if (e.target.value.includes('http') || e.target.value.includes(',')) {
                          void handleParseGmapsInput(e.target.value, true)
                        }
                      }}
                      className="flex-1 bg-vanilla-50 border border-gray-200 rounded-lg px-2.5 py-1.5 text-xs text-[#001D3D] outline-none focus:ring-1 focus:ring-[#2F6FA8]"
                    />
                    <button
                      type="button"
                      onClick={() => void handleParseGmapsInput()}
                      disabled={isResolvingLink}
                      className="px-2.5 py-1.5 bg-[#E6F0FA] text-[#2F6FA8] hover:bg-[#2F6FA8] hover:text-white rounded-lg text-xs font-bold shrink-0 transition-colors disabled:opacity-50"
                    >
                      {isResolvingLink ? 'Đang đọc link...' : 'Cập nhật'}
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="text-[11px] font-semibold text-gray-600 mb-1 block">Vĩ độ (Latitude)</label>
                    <input
                      type="number"
                      step="any"
                      value={storeForm.latitude}
                      onChange={e => {
                        coordsLockedRef.current = true
                        const lat = parseFloat(e.target.value) || 0
                        setStoreForm({ ...storeForm, latitude: lat })
                        scheduleLookupForTypedCoords(lat, storeForm.longitude)
                      }}
                      onPaste={handlePasteCoordinates}
                      onBlur={() => void fillAddressFromCoordinates(storeForm.latitude, storeForm.longitude)}
                      className="w-full bg-white border border-gray-200 rounded-lg px-2.5 py-2 text-xs text-[#001D3D] font-mono focus:ring-2 focus:ring-[#2F6FA8] outline-none"
                    />
                  </div>

                  <div>
                    <label className="text-[11px] font-semibold text-gray-600 mb-1 block">Kinh độ (Longitude)</label>
                    <input
                      type="number"
                      step="any"
                      value={storeForm.longitude}
                      onChange={e => {
                        coordsLockedRef.current = true
                        const lng = parseFloat(e.target.value) || 0
                        setStoreForm({ ...storeForm, longitude: lng })
                        scheduleLookupForTypedCoords(storeForm.latitude, lng)
                      }}
                      onPaste={handlePasteCoordinates}
                      onBlur={() => void fillAddressFromCoordinates(storeForm.latitude, storeForm.longitude)}
                      className="w-full bg-white border border-gray-200 rounded-lg px-2.5 py-2 text-xs text-[#001D3D] font-mono focus:ring-2 focus:ring-[#2F6FA8] outline-none"
                    />
                  </div>
                </div>

                <StoreLocationPreview
                  latitude={storeForm.latitude}
                  longitude={storeForm.longitude}
                  placeName={coordPlaceName}
                  isLoading={isFillingAddress}
                />

                <div className="pt-1 flex justify-end">
                  <a
                    href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
                      `${storeForm.latitude},${storeForm.longitude}`
                    )}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-[11px] font-bold text-[#2F6FA8] hover:underline flex items-center gap-1"
                  >
                    <span>Xem thử ghim vị trí này trên Google Maps</span>
                    <ExternalLink size={11} />
                  </a>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="text-xs font-semibold text-gray-600 mb-1 block">
                    Bán kính check-in (Mét)
                  </label>
                  <input
                    type="number"
                    value={storeForm.checkin_radius_meters}
                    onChange={e =>
                      setStoreForm({ ...storeForm, checkin_radius_meters: parseInt(e.target.value) || 100 })
                    }
                    className="w-full bg-vanilla-50 border border-gray-200 rounded-xl px-3 py-2 text-sm text-[#001D3D] focus:ring-2 focus:ring-[#2F6FA8] outline-none font-mono"
                  />
                  <p className="text-[10px] text-gray-500 mt-0.5">Khoảng cách cho phép bấm giờ</p>
                </div>

                <div>
                  <label className="text-xs font-semibold text-gray-600 mb-1 block flex items-center gap-1">
                    Mã PIN cơ sở
                  </label>
                  <input
                    type="text"
                    maxLength={6}
                    placeholder="VD: 3535"
                    value={storeForm.pin_code}
                    onChange={e =>
                      setStoreForm({ ...storeForm, pin_code: e.target.value.replace(/\D/g, '') })
                    }
                    className="w-full bg-vanilla-50 border border-gray-200 rounded-xl px-3 py-2 text-sm text-[#001D3D] focus:ring-2 focus:ring-[#2F6FA8] outline-none font-mono font-bold tracking-widest"
                  />
                  <p className="text-[10px] text-gray-500 mt-0.5">Xác thực ký biên bản tại quán</p>
                </div>
              </div>

              <div className="flex items-center gap-2 pt-1">
                <input
                  type="checkbox"
                  id="store_is_active"
                  checked={storeForm.is_active}
                  onChange={e => setStoreForm({ ...storeForm, is_active: e.target.checked })}
                  className="w-4 h-4 text-[#2F6FA8] rounded border-gray-300"
                />
                <label htmlFor="store_is_active" className="text-xs font-medium text-gray-700">
                  Cửa hàng đang hoạt động
                </label>
              </div>

              <div className="sticky -bottom-5 z-10 -mx-5 -mb-5 flex gap-2 border-t border-gray-100 bg-white px-5 pt-3 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
                <Button
                  type="button"
                  variant="outline"
                  className="flex-1 min-h-[44px]"
                  onClick={() => setIsModalOpen(false)}
                >
                  Hủy
                </Button>
                <Button type="submit" className="flex-1 font-bold bg-[#2F6FA8] hover:bg-[#1D3E61] text-white min-h-[44px]">
                  {editingStore ? 'Cập nhật' : 'Thêm mới'}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* TOAST NOTIFICATION */}
      {toastMessage && (
        <div className="fixed bottom-20 left-1/2 -translate-x-1/2 z-50 bg-[#001D3D] text-white px-5 py-2.5 rounded-2xl shadow-xl text-xs font-medium flex items-center gap-2 animate-fade-in">
          <CheckCircle size={16} className="text-[#1E9E57] shrink-0" />
          <span>{toastMessage}</span>
        </div>
      )}
    </AppShell>
  )
}

export default function OrganizationSettingsPage() {
  return (
    <Suspense fallback={null}>
      <OrganizationSettingsContent />
    </Suspense>
  )
}
