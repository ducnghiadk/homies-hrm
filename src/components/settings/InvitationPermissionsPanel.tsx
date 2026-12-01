'use client'

import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import { Card } from '@/components/ui/Card'
import {
  fetchInvitationSettings,
  saveInvitationSettings,
} from '@/lib/services/employees/invitation-server-client'

type ToggleKey = 'manager_can_invite' | 'manager_can_approve'

const TOGGLES: { key: ToggleKey; title: string; hint: string }[] = [
  {
    key: 'manager_can_invite',
    title: 'Quản lý cửa hàng được mời nhân viên mới',
    hint: 'Chỉ mời cho chi nhánh mình. Tắt thì chỉ CEO mời.',
  },
  {
    key: 'manager_can_approve',
    title: 'Quản lý cửa hàng được duyệt hồ sơ nhân viên mới',
    hint: 'Chỉ duyệt hồ sơ của chi nhánh mình. Tắt thì chỉ CEO duyệt.',
  },
]

/** Bật/tắt quyền mời và duyệt nhân viên mới của quản lý cửa hàng. Chỉ CEO/HR sửa được. */
export function InvitationPermissionsPanel({ canEdit }: { canEdit: boolean }) {
  const [values, setValues] = useState<Record<ToggleKey, boolean>>({
    manager_can_invite: false,
    manager_can_approve: false,
  })
  const [loaded, setLoaded] = useState(false)
  const [savingKey, setSavingKey] = useState<ToggleKey | null>(null)

  useEffect(() => {
    let active = true
    void fetchInvitationSettings().then((res) => {
      if (!active) return
      if (res.ok && res.data) {
        setValues({
          manager_can_invite: res.data.manager_can_invite,
          manager_can_approve: res.data.manager_can_approve,
        })
      }
      setLoaded(true)
    })
    return () => {
      active = false
    }
  }, [])

  const handleToggle = async (key: ToggleKey) => {
    const next = !values[key]
    setSavingKey(key)
    const res = await saveInvitationSettings({ [key]: next })
    setSavingKey(null)
    if (!res.ok) {
      toast.error(res.error || 'Không lưu được quyền.')
      return
    }
    setValues((prev) => ({ ...prev, [key]: next }))
    toast.success('Đã lưu quyền mời và duyệt nhân viên mới.')
  }

  return (
    <Card className="p-4 mb-4">
      <p className="font-semibold text-gray-900">Quyền mời và duyệt nhân viên mới</p>
      <p className="mt-1 text-sm text-gray-500">CEO luôn có đủ quyền. Hai ô dưới đây dành cho quản lý cửa hàng.</p>
      <div className="mt-3 space-y-2">
        {TOGGLES.map((item) => (
          <label
            key={item.key}
            className="flex items-start justify-between gap-3 rounded-xl border border-gray-100 px-3 py-3"
          >
            <span>
              <span className="block text-sm font-medium text-gray-900">{item.title}</span>
              <span className="block text-xs text-gray-500">{item.hint}</span>
            </span>
            <input
              type="checkbox"
              className="mt-1 h-5 w-5"
              checked={values[item.key]}
              disabled={!canEdit || !loaded || savingKey !== null}
              onChange={() => void handleToggle(item.key)}
            />
          </label>
        ))}
      </div>
      {!canEdit ? <p className="mt-2 text-xs text-gray-400">Chỉ CEO được thay đổi.</p> : null}
    </Card>
  )
}
