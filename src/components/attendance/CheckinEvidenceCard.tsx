'use client'

// Thẻ hiển thị bằng chứng của 1 lần vào ca / tan ca: ảnh, thời gian, điện thoại, Wi-Fi, GPS, cách chấm công.
// Dùng ở trang Kiểm tra chấm công (/attendance/review).

export interface EvidenceView {
  method: 'multi_layer' | 'basic' | 'manual'
  at: string
  selfie_path?: string | null
  selfie_deleted_at?: string
  device_label?: string
  device_status?: 'active' | 'first_registered'
  ip?: string
  ip_status?: 'known' | 'pending' | 'skipped'
  accuracy_m?: number | null
  distance_m?: number | null
  radius_m?: number
  manual_reason?: string
  suspicions: { code: string; label: string }[]
}

const METHOD_LABEL: Record<EvidenceView['method'], string> = {
  multi_layer: 'Chấm công nhiều lớp',
  basic: 'Cách cũ (Wi-Fi hoặc QR)',
  manual: 'Quản lý ghi công hộ',
}

const IP_LABEL: Record<NonNullable<EvidenceView['ip_status']>, string> = {
  known: 'Wi-Fi của quán',
  pending: 'Wi-Fi chờ xác nhận',
  skipped: 'Không kiểm tra Wi-Fi',
}

const fmtTime = (iso: string) => {
  const d = new Date(iso)
  return Number.isNaN(d.getTime())
    ? iso
    : d.toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh', hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit' })
}

export default function CheckinEvidenceCard({ title, evidence }: { title: string; evidence: EvidenceView | null }) {
  if (!evidence) {
    return (
      <div className="rounded-xl border border-dashed border-gray-200 p-3 text-xs text-gray-400">
        {title}: chưa có bằng chứng
      </div>
    )
  }
  const rows: [string, string][] = [
    ['Thời gian', fmtTime(evidence.at)],
    ['Cách chấm công', METHOD_LABEL[evidence.method]],
  ]
  if (evidence.device_label) {
    rows.push(['Điện thoại', `${evidence.device_label}${evidence.device_status === 'first_registered' ? ' (mới đăng ký)' : ''}`])
  }
  if (evidence.ip) rows.push(['Mạng', `${evidence.ip}${evidence.ip_status ? ` · ${IP_LABEL[evidence.ip_status]}` : ''}`])
  if (evidence.distance_m != null) {
    const acc = evidence.accuracy_m != null ? `, sai số ${Math.round(evidence.accuracy_m)} m` : ''
    const radius = evidence.radius_m ? ` / bán kính ${evidence.radius_m} m` : ''
    rows.push(['Vị trí', `Cách quán ${Math.round(evidence.distance_m)} m${radius}${acc}`])
  }
  if (evidence.manual_reason) rows.push(['Lý do ghi hộ', evidence.manual_reason])

  return (
    <div className={`rounded-xl border p-3 ${evidence.suspicions.length ? 'border-amber-300 bg-amber-50/40' : 'border-gray-200'}`}>
      <p className="text-xs font-semibold text-gray-700">{title}</p>
      <div className="mt-2 flex gap-3">
        <div className="h-24 w-20 shrink-0 overflow-hidden rounded-lg bg-gray-100">
          {evidence.selfie_path ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={`/api/attendance/selfie?path=${encodeURIComponent(evidence.selfie_path)}`}
              alt={`Ảnh ${title.toLowerCase()}`}
              className="h-full w-full object-cover"
              loading="lazy"
            />
          ) : (
            <span className="flex h-full items-center justify-center px-1 text-center text-[10px] text-gray-400">
              {evidence.selfie_deleted_at ? 'Ảnh đã tự xóa' : 'Không có ảnh'}
            </span>
          )}
        </div>
        <dl className="min-w-0 flex-1 space-y-1 text-xs">
          {rows.map(([k, v]) => (
            <div key={k} className="flex gap-2">
              <dt className="w-24 shrink-0 text-gray-500">{k}</dt>
              <dd className="min-w-0 break-words text-gray-900">{v}</dd>
            </div>
          ))}
        </dl>
      </div>
      {evidence.suspicions.length > 0 && (
        <div className="mt-2 flex flex-wrap gap-1">
          {evidence.suspicions.map((s) => (
            <span key={s.code} className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-medium text-amber-800">
              {s.label}
            </span>
          ))}
        </div>
      )}
    </div>
  )
}
