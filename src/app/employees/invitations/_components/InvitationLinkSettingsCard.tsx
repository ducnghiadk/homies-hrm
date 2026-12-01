'use client'

import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import {
  fetchInvitationSettings,
  saveInvitationSettings,
} from '@/lib/services/employees/invitation-server-client'

/** Ô cài đặt hạn dùng link mời. Để trống = link không hết hạn. Chỉ CEO/HR thấy. */
export function InvitationLinkSettingsCard() {
  const [value, setValue] = useState('')
  const [saved, setSaved] = useState<number | null>(null)
  const [loaded, setLoaded] = useState(false)
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    let active = true
    void fetchInvitationSettings().then((res) => {
      if (!active) return
      const days = res.ok ? res.data?.link_expiry_days ?? null : null
      setSaved(days)
      setValue(days ? String(days) : '')
      setLoaded(true)
    })
    return () => {
      active = false
    }
  }, [])

  const handleSave = async () => {
    const trimmed = value.trim()
    let days: number | null = null
    if (trimmed) {
      const parsed = Number(trimmed)
      if (!Number.isInteger(parsed) || parsed < 1 || parsed > 365) {
        toast.info('Số ngày phải là số nguyên từ 1 đến 365, hoặc để trống.')
        return
      }
      days = parsed
    }
    setSaving(true)
    const res = await saveInvitationSettings({ link_expiry_days: days })
    setSaving(false)
    if (!res.ok) {
      toast.error(res.error || 'Không lưu được cài đặt.')
      return
    }
    setSaved(res.data?.link_expiry_days ?? null)
    toast.success(days ? `Link mời mới sẽ hết hạn sau ${days} ngày.` : 'Link mời không còn giới hạn thời gian.')
  }

  return (
    <section className="rounded-2xl border border-gray-100 bg-white p-4 shadow-sm">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0 flex-1">
          <p className="text-sm font-bold text-gray-900">Hạn dùng link mời</p>
          <p className="mt-1 text-xs text-gray-500">
            Tính từ lúc gửi lời mời. Để trống nghĩa là link không hết hạn.
            {loaded ? ` Hiện tại: ${saved ? `${saved} ngày` : 'không hết hạn'}.` : ''}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <input
            type="number"
            min={1}
            max={365}
            inputMode="numeric"
            value={value}
            onChange={(event) => setValue(event.target.value)}
            placeholder="Số ngày"
            aria-label="Hạn dùng link mời (ngày)"
            className="h-10 w-28 rounded-xl border border-gray-200 px-3 text-sm"
          />
          <button
            type="button"
            onClick={() => void handleSave()}
            disabled={saving || !loaded}
            className="inline-flex h-10 items-center rounded-xl bg-primary-600 px-4 text-sm font-semibold text-white hover:bg-primary-700 disabled:opacity-50"
          >
            {saving ? 'Đang lưu…' : 'Lưu'}
          </button>
        </div>
      </div>
    </section>
  )
}
