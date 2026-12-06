'use client'

// Các bước chấm công nhiều lớp trên điện thoại: đồng ý chụp ảnh (1 lần) → quét QR Kiosk
// → chụp ảnh → ký mã thiết bị. Xong thì trả về dữ liệu để trang chấm công gửi lên máy chủ.

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Loader2, X } from 'lucide-react'
import CameraQrScanner from '@/components/checkin/CameraQrScanner'
import SelfieCapture from '@/components/checkin/SelfieCapture'
import { signDeviceChallenge, type DeviceProof } from '@/lib/attendance/device-key-client'
import type { CheckinLayer } from '@/lib/attendance/checkin-layers'

export interface MultiLayerExtras {
  qr_code?: string
  selfie?: string
  device?: DeviceProof
}

type Step = 'consent' | 'qr' | 'selfie' | 'device'

export default function MultiLayerCheckinFlow({
  direction,
  layers,
  consentGiven,
  storeId,
  storeName,
  onCancel,
  onDone,
}: {
  direction: 'in' | 'out'
  layers: Record<CheckinLayer, boolean>
  consentGiven: boolean
  storeId: string
  storeName: string
  onCancel: () => void
  onDone: (extras: MultiLayerExtras) => void
}) {
  const steps = useMemo(() => {
    const list: Step[] = []
    if (layers.selfie && !consentGiven) list.push('consent')
    // Chụp ảnh trước, quét QR sau cùng để mã QR (hết hạn 20 giây) không bị hết hạn khi đang chụp
    if (layers.selfie) list.push('selfie')
    if (layers.qr) list.push('qr')
    list.push('device')
    return list
  }, [layers, consentGiven])

  const [index, setIndex] = useState(0)
  const [extras, setExtras] = useState<MultiLayerExtras>({})
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const step = steps[index]

  const finish = useCallback(
    async (current: MultiLayerExtras) => {
      if (!layers.device) {
        onDone(current)
        return
      }
      setBusy(true)
      setError('')
      try {
        const res = await fetch(`/api/attendance/checkin?store_id=${encodeURIComponent(storeId)}`, { cache: 'no-store', credentials: 'include' })
        const json = await res.json().catch(() => null)
        const challenge = json?.data?.device_challenge
        if (!challenge) throw new Error(json?.error || 'Không lấy được mã xác thực điện thoại.')
        onDone({ ...current, device: await signDeviceChallenge(challenge) })
      } catch (e) {
        setError(e instanceof Error ? e.message : 'Không xác thực được điện thoại.')
      } finally {
        setBusy(false)
      }
    },
    [layers.device, onDone, storeId]
  )

  const next = useCallback(
    (patch: MultiLayerExtras) => {
      const merged = { ...extras, ...patch }
      setExtras(merged)
      if (steps[index + 1] === 'device') {
        setIndex(index + 1)
        void finish(merged)
      } else {
        setIndex(index + 1)
      }
    },
    [extras, finish, index, steps]
  )

  const onQr = useCallback((code: string) => next({ qr_code: code }), [next])

  const giveConsent = async () => {
    setBusy(true)
    setError('')
    try {
      const res = await fetch('/api/attendance/selfie-consent', { method: 'POST', credentials: 'include' })
      const json = await res.json().catch(() => null)
      if (!json?.success) throw new Error(json?.error || 'Chưa lưu được đồng ý.')
      next({})
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Chưa lưu được đồng ý.')
    } finally {
      setBusy(false)
    }
  }

  // Không có bước nào khác (chỉ bật lớp thiết bị): ký luôn khi mở
  const autoStartedRef = useRef(false)
  useEffect(() => {
    if (autoStartedRef.current || steps[0] !== 'device') return
    const t = setTimeout(() => {
      if (autoStartedRef.current) return
      autoStartedRef.current = true
      void finish({})
    }, 0)
    return () => clearTimeout(t)
  }, [finish, steps])

  const title = direction === 'in' ? 'Vào ca' : 'Tan ca'
  const stepTitle: Record<Step, string> = {
    consent: 'Đồng ý chụp ảnh khi chấm công',
    qr: 'Quét mã QR trên màn hình Kiosk',
    selfie: 'Chụp ảnh xác nhận',
    device: 'Đang xác nhận điện thoại',
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 p-0 sm:items-center sm:p-4">
      <div className="max-h-[95vh] w-full max-w-md space-y-4 overflow-y-auto rounded-t-3xl bg-white p-5 sm:rounded-3xl">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-xs text-gray-500">{title} · {storeName} · Bước {Math.min(index + 1, steps.length)}/{steps.length}</p>
            <h3 className="text-base font-bold text-gray-900">{stepTitle[step]}</h3>
          </div>
          <button type="button" onClick={onCancel} className="rounded-full p-1 text-gray-400 hover:bg-gray-100" aria-label="Đóng">
            <X size={18} />
          </button>
        </div>

        {step === 'consent' && (
          <div className="space-y-3 text-sm text-gray-700">
            <p>Mỗi lần chấm công, ứng dụng sẽ chụp 1 ảnh bằng camera trước.</p>
            <ul className="list-disc space-y-1 pl-5 text-xs text-gray-600">
              <li>Ảnh chỉ để quản lý xem lại khi cần đối soát, không dùng vào việc khác.</li>
              <li>Chỉ CEO và quản lý chi nhánh của bạn được xem.</li>
              <li>Ảnh tự xóa sau số ngày quán đã cài đặt.</li>
            </ul>
            <button type="button" disabled={busy} onClick={() => void giveConsent()} className="w-full rounded-xl bg-primary-600 py-3 text-sm font-bold text-white disabled:opacity-50">
              {busy ? 'Đang lưu...' : 'Tôi đồng ý'}
            </button>
          </div>
        )}

        {step === 'qr' && (
          <div className="space-y-2">
            <CameraQrScanner onResult={onQr} />
            <p className="text-xs text-gray-500">Hướng camera vào mã QR trên màn hình Kiosk tại quầy. Mã đổi mỗi 10 giây.</p>
          </div>
        )}

        {step === 'selfie' && <SelfieCapture onCapture={(dataUrl) => next({ selfie: dataUrl })} />}

        {step === 'device' && (
          <div className="flex items-center gap-2 text-sm text-gray-600">
            {busy && <Loader2 size={16} className="animate-spin" />}
            {busy ? 'Đang xác nhận điện thoại và gửi chấm công...' : !error && 'Đang gửi chấm công...'}
          </div>
        )}

        {error && (
          <div className="space-y-2">
            <p className="rounded-xl bg-red-50 p-3 text-sm text-red-700">{error}</p>
            {step === 'device' && (
              <button type="button" onClick={() => void finish(extras)} className="w-full rounded-xl border border-gray-300 py-2.5 text-sm">
                Thử lại
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  )
}
