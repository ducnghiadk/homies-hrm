'use client'

// Kiểm tra chấm công (quản lý chi nhánh, CEO): xem ảnh và bằng chứng từng lượt chấm công,
// lọc lượt nghi vấn, duyệt / từ chối điện thoại mới của nhân viên.

import { useCallback, useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import AppShell from '@/components/layout/AppShell'
import CheckinEvidenceCard, { type EvidenceView } from '@/components/attendance/CheckinEvidenceCard'

interface ReviewRecord {
  id: string
  date: string
  employee_name: string
  store_name: string
  check_in_time: string
  check_out_time: string | null
  manual_reason: string | null
  check_in: EvidenceView | null
  check_out: EvidenceView | null
}

interface PendingDevice {
  id: string
  employee_name: string
  label?: string
  created_at: string
}

interface ReviewData {
  from: string
  to: string
  stores: { id: string; name: string }[]
  records: ReviewRecord[]
  pending_devices: PendingDevice[]
}

const daysAgo = (n: number) => new Date(Date.now() + 7 * 3_600_000 - n * 86_400_000).toISOString().slice(0, 10)

export default function AttendanceReviewPage() {
  const [storeId, setStoreId] = useState('')
  const [from, setFrom] = useState(daysAgo(13))
  const [to, setTo] = useState(daysAgo(0))
  const [onlySuspicious, setOnlySuspicious] = useState(false)
  const [data, setData] = useState<ReviewData | null>(null)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const [busyId, setBusyId] = useState('')

  const load = useCallback(async () => {
    setError('')
    try {
      const qs = new URLSearchParams({ from, to })
      if (storeId) qs.set('store_id', storeId)
      const res = await fetch(`/api/attendance/review?${qs.toString()}`, { cache: 'no-store' })
      const json = await res.json()
      if (!res.ok || !json.success) throw new Error(json.error || 'Không tải được dữ liệu chấm công.')
      setData(json.data)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Không tải được dữ liệu chấm công.')
    }
  }, [from, to, storeId])

  useEffect(() => {
    const t = setTimeout(() => void load(), 0)
    return () => clearTimeout(t)
  }, [load])

  const records = useMemo(() => {
    const list = data?.records || []
    if (!onlySuspicious) return list
    return list.filter((r) => (r.check_in?.suspicions.length || 0) + (r.check_out?.suspicions.length || 0) > 0 || !!r.manual_reason)
  }, [data, onlySuspicious])

  const decideDevice = async (id: string, action: 'approve_device' | 'reject_device') => {
    setBusyId(id)
    setMessage('')
    try {
      const res = await fetch('/api/attendance/review', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action, device_record_id: id }),
      })
      const json = await res.json()
      setMessage(json.message || json.error || '')
      if (json.success) await load()
    } finally {
      setBusyId('')
    }
  }

  return (
    <AppShell title="Kiểm tra chấm công">
      <div className="mx-auto max-w-5xl space-y-4 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h1 className="text-lg font-semibold text-gray-900">Kiểm tra chấm công</h1>
            <p className="text-xs text-gray-500">Xem ảnh, điện thoại, Wi-Fi và vị trí của từng lượt chấm công để đối soát khi cần.</p>
          </div>
          <Link href="/attendance" className="text-sm font-medium text-primary-600">Về bảng chấm công</Link>
        </div>

        {(data?.pending_devices.length || 0) > 0 && (
          <section className="rounded-2xl border border-amber-200 bg-amber-50 p-4">
            <h2 className="text-sm font-semibold text-amber-900">Điện thoại chờ duyệt</h2>
            <p className="text-xs text-amber-800">Nhân viên đổi điện thoại mới. Duyệt thì điện thoại cũ không chấm công được nữa.</p>
            <ul className="mt-3 space-y-2">
              {data!.pending_devices.map((d) => (
                <li key={d.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-white p-3">
                  <span className="text-sm">
                    <span className="font-medium text-gray-900">{d.employee_name}</span>
                    <span className="text-gray-500"> · {d.label || 'Điện thoại mới'}</span>
                  </span>
                  <span className="flex gap-2">
                    <button
                      type="button"
                      disabled={busyId === d.id}
                      onClick={() => void decideDevice(d.id, 'reject_device')}
                      className="rounded-lg border border-gray-200 px-3 py-1.5 text-xs font-medium text-gray-700 disabled:opacity-50"
                    >
                      Từ chối
                    </button>
                    <button
                      type="button"
                      disabled={busyId === d.id}
                      onClick={() => void decideDevice(d.id, 'approve_device')}
                      className="rounded-lg bg-primary-600 px-3 py-1.5 text-xs font-medium text-white disabled:opacity-50"
                    >
                      Duyệt
                    </button>
                  </span>
                </li>
              ))}
            </ul>
          </section>
        )}

        <section className="flex flex-wrap items-end gap-3 rounded-2xl border border-gray-200 bg-white p-4">
          <label className="text-xs text-gray-600">
            Chi nhánh
            <select value={storeId} onChange={(e) => setStoreId(e.target.value)} className="mt-1 block rounded-xl border border-gray-200 px-3 py-2 text-sm">
              <option value="">Tất cả chi nhánh</option>
              {(data?.stores || []).map((s) => (
                <option key={s.id} value={s.id}>{s.name}</option>
              ))}
            </select>
          </label>
          <label className="text-xs text-gray-600">
            Từ ngày
            <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className="mt-1 block rounded-xl border border-gray-200 px-3 py-2 text-sm" />
          </label>
          <label className="text-xs text-gray-600">
            Đến ngày
            <input type="date" value={to} onChange={(e) => setTo(e.target.value)} className="mt-1 block rounded-xl border border-gray-200 px-3 py-2 text-sm" />
          </label>
          <label className="flex items-center gap-2 pb-2 text-sm text-gray-700">
            <input type="checkbox" checked={onlySuspicious} onChange={(e) => setOnlySuspicious(e.target.checked)} />
            Chỉ hiện lượt nghi vấn
          </label>
        </section>

        {message && <p className="rounded-xl bg-blue-50 px-3 py-2 text-sm text-blue-800">{message}</p>}
        {error && <p className="rounded-xl bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
        {!data && !error && <p className="text-sm text-gray-500">Đang tải...</p>}
        {data && records.length === 0 && (
          <p className="rounded-xl bg-gray-50 px-3 py-6 text-center text-sm text-gray-500">
            {onlySuspicious ? 'Không có lượt chấm công nghi vấn trong khoảng ngày này.' : 'Chưa có lượt chấm công nào có bằng chứng trong khoảng ngày này.'}
          </p>
        )}

        <div className="space-y-3">
          {records.map((r) => (
            <article key={r.id} className="rounded-2xl border border-gray-200 bg-white p-4">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <p className="text-sm font-semibold text-gray-900">{r.employee_name}</p>
                <p className="text-xs text-gray-500">{r.date} · {r.store_name}</p>
              </div>
              {r.manual_reason && <p className="mt-1 text-xs text-amber-800">Ghi công hộ: {r.manual_reason}</p>}
              <div className="mt-3 grid gap-3 sm:grid-cols-2">
                <CheckinEvidenceCard title="Vào ca" evidence={r.check_in} />
                <CheckinEvidenceCard title="Tan ca" evidence={r.check_out} />
              </div>
            </article>
          ))}
        </div>
      </div>
    </AppShell>
  )
}
