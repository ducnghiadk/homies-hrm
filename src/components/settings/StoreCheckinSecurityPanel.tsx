'use client'

// Cài đặt "Chấm công nhiều lớp" cho 1 chi nhánh: bật/tắt từng lớp cho vào ca và tan ca,
// số người xác nhận để tự thêm Wi-Fi mới, số ngày tự gỡ Wi-Fi cũ, số ngày giữ ảnh, sai số GPS.
// Các ô số để trống = không dùng. Lưu qua POST /api/stores/checkin-method (action "save_security").

import { useState } from 'react'
import {
  CHECKIN_LAYERS,
  defaultLayerToggles,
  type CheckinDirection,
  type CheckinLayer,
  type CheckinSecurityMode,
  type LayerToggles,
} from '@/lib/attendance/checkin-layers'

export interface StoreSecurityView {
  security_mode: CheckinSecurityMode
  layers: LayerToggles
  ip_learn_confirmations: number | null
  ip_expire_days: number | null
  selfie_retention_days: number | null
  gps_min_accuracy_m: number | null
  wifi_ip_last_used?: Record<string, string>
  ip_candidates?: { ip: string; confirmations: number; last_seen_at: string }[]
}

const LAYER_LABELS: Record<CheckinLayer, { label: string; hint: string }> = {
  device: { label: 'Điện thoại của nhân viên', hint: 'Mỗi người 1 điện thoại; đổi máy cần quản lý duyệt.' },
  wifi: { label: 'Wi-Fi của quán', hint: 'Phải dùng Wi-Fi quán. Nhà mạng đổi địa chỉ thì hệ thống tự học.' },
  gps: { label: 'Vị trí GPS', hint: 'Phải ở trong bán kính của quán.' },
  qr: { label: 'Quét mã QR trên Kiosk', hint: 'Quét trong trang Chấm công, mã đổi mỗi 10 giây, mỗi người dùng 1 lần.' },
  selfie: { label: 'Chụp ảnh khi chấm công', hint: 'Chỉ lưu lại để quản lý xem khi cần đối soát.' },
}

const DIRECTIONS: { key: CheckinDirection; label: string }[] = [
  { key: 'in', label: 'Vào ca' },
  { key: 'out', label: 'Tan ca' },
]

const toText = (v: number | null | undefined) => (v == null ? '' : String(v))

export default function StoreCheckinSecurityPanel({
  storeName,
  security,
  busy,
  selfieStorage,
  onSave,
}: {
  storeName: string
  security: StoreSecurityView
  busy: boolean
  selfieStorage: 'supabase' | 'local' | ''
  onSave: (payload: Record<string, unknown>) => Promise<void>
}) {
  const [layers, setLayers] = useState<LayerToggles>(security.layers || defaultLayerToggles())
  const [mode, setMode] = useState<CheckinSecurityMode>(security.security_mode)
  const [numbers, setNumbers] = useState({
    ip_learn_confirmations: toText(security.ip_learn_confirmations),
    ip_expire_days: toText(security.ip_expire_days),
    selfie_retention_days: toText(security.selfie_retention_days),
    gps_min_accuracy_m: toText(security.gps_min_accuracy_m),
  })

  const toggle = (dir: CheckinDirection, layer: CheckinLayer) =>
    setLayers((prev) => ({ ...prev, [dir]: { ...prev[dir], [layer]: !prev[dir][layer] } }))

  const submit = () => void onSave({ security_mode: mode, security_layers: layers, ...numbers })

  const numberField = (key: keyof typeof numbers, label: string, hint: string, unit: string) => (
    <label className="block">
      <span className="block text-sm font-medium text-gray-900">{label}</span>
      <span className="block text-xs text-gray-500">{hint}</span>
      <span className="mt-1 flex items-center gap-2">
        <input
          inputMode="numeric"
          value={numbers[key]}
          placeholder="Để trống = không dùng"
          onChange={(e) => setNumbers((n) => ({ ...n, [key]: e.target.value.replace(/[^0-9]/g, '') }))}
          className="w-40 rounded-xl border border-gray-200 px-3 py-2 text-sm"
        />
        <span className="text-xs text-gray-500">{unit}</span>
      </span>
    </label>
  )

  return (
    <section className="rounded-2xl border border-gray-200 bg-white p-5">
      <h2 className="text-base font-semibold text-gray-900">Chấm công nhiều lớp (chống chấm hộ)</h2>
      <p className="mt-1 text-xs text-gray-500">
        Khi bật, mỗi lần chấm công tại {storeName} phải qua đủ các lớp đã chọn bên dưới. Khi tắt, chi nhánh dùng cách chấm công ở trên như cũ.
      </p>

      <div className="mt-4 grid gap-2 sm:grid-cols-2">
        {([
          { value: 'basic', label: 'Tắt (cách cũ)', hint: 'Wi-Fi quán hoặc mã QR, kèm GPS nếu bật.' },
          { value: 'multi_layer', label: 'Bật chấm công nhiều lớp', hint: 'Kiểm tra theo các lớp đã chọn.' },
        ] as const).map((opt) => (
          <label
            key={opt.value}
            className={`flex cursor-pointer items-start gap-3 rounded-xl border p-3 ${mode === opt.value ? 'border-primary-500 bg-primary-50' : 'border-gray-200'}`}
          >
            <input type="radio" className="mt-1" checked={mode === opt.value} onChange={() => setMode(opt.value)} />
            <span>
              <span className="block text-sm font-medium text-gray-900">{opt.label}</span>
              <span className="block text-xs text-gray-500">{opt.hint}</span>
            </span>
          </label>
        ))}
      </div>

      {mode === 'multi_layer' && (
        <>
          <div className="mt-4 overflow-x-auto">
            <table className="w-full min-w-[420px] text-sm">
              <thead>
                <tr className="text-left text-xs text-gray-500">
                  <th className="py-2 font-medium">Lớp kiểm tra</th>
                  {DIRECTIONS.map((d) => (
                    <th key={d.key} className="w-20 py-2 text-center font-medium">{d.label}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {CHECKIN_LAYERS.map((layer) => (
                  <tr key={layer} className="border-t border-gray-100">
                    <td className="py-2 pr-2">
                      <span className="block font-medium text-gray-900">{LAYER_LABELS[layer].label}</span>
                      <span className="block text-xs text-gray-500">{LAYER_LABELS[layer].hint}</span>
                    </td>
                    {DIRECTIONS.map((d) => (
                      <td key={d.key} className="py-2 text-center">
                        <input
                          type="checkbox"
                          aria-label={`${LAYER_LABELS[layer].label} - ${d.label}`}
                          checked={layers[d.key][layer]}
                          onChange={() => toggle(d.key, layer)}
                        />
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="mt-5 grid gap-4 sm:grid-cols-2">
            {numberField('ip_learn_confirmations', 'Tự thêm Wi-Fi mới sau', 'Khi nhà mạng đổi địa chỉ, cần bấy nhiêu nhân viên khác nhau chấm công thành công (có quét QR) thì tự thêm.', 'người')}
            {numberField('ip_expire_days', 'Tự gỡ Wi-Fi không dùng sau', 'Địa chỉ Wi-Fi cũ không ai dùng quá số ngày này thì tự gỡ.', 'ngày')}
            {numberField('selfie_retention_days', 'Giữ ảnh chấm công trong', 'Quá số ngày này ảnh tự xóa. Để trống = giữ mãi.', 'ngày')}
            {numberField('gps_min_accuracy_m', 'Sai số GPS tối đa', 'Điện thoại báo vị trí kém chính xác hơn mức này thì yêu cầu thử lại.', 'mét')}
          </div>

          {selfieStorage === 'local' && (
            <p className="mt-4 rounded-xl bg-amber-50 px-3 py-2 text-xs text-amber-800">
              Chưa cài kho lưu ảnh riêng tư (thiếu khóa SUPABASE_SERVICE_ROLE_KEY trên máy chủ). Ảnh chấm công đang lưu tạm và có thể bị mất.
            </p>
          )}

          {(security.ip_candidates || []).length > 0 && (
            <div className="mt-4 rounded-xl bg-gray-50 p-3 text-xs text-gray-600">
              <p className="font-medium text-gray-800">Wi-Fi đang chờ xác nhận</p>
              <ul className="mt-1 space-y-1">
                {(security.ip_candidates || []).map((c) => (
                  <li key={c.ip}>
                    <span className="font-mono">{c.ip}</span>: {c.confirmations} người đã chấm công
                  </li>
                ))}
              </ul>
            </div>
          )}
        </>
      )}

      <div className="mt-5 flex justify-end">
        <button
          type="button"
          disabled={busy}
          onClick={submit}
          className="rounded-xl bg-primary-600 px-4 py-2 text-sm font-medium text-white disabled:opacity-50"
        >
          Lưu chấm công nhiều lớp
        </button>
      </div>
    </section>
  )
}
