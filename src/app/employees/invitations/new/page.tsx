'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { AlertCircle, ArrowLeft, Check, ChevronRight, Eye, ListChecks, Save, Send, Sparkles } from 'lucide-react'
import { useRouter } from 'next/navigation'
import AppShell from '@/components/layout/AppShell'
import { storeOptionsWithCurrent, useStores } from '@/hooks/useStores'
import { canRoleManageInvitations, type InvitationSettings } from '@/lib/invitations/invitation-settings'
import { mockPositions } from '@/lib/mock-data'
import type { ProbationSalaryMode } from '@/lib/mock-data-employee-ext'
import {
  createServerInvitation,
  fetchInvitationSettings,
  sendServerInvitationEmail,
  syncInvitationsFromServer,
} from '@/lib/services/employees/invitation-server-client'
import { useAuthStore } from '@/store/auth-store'
import { INVITATION_COPY } from './_components/invitation-copy'
import { InvitationEmailPreview } from './_components/InvitationEmailPreview'
import { InvitationFormPanels } from './_components/InvitationFormPanels'
import {
  convertProbationValueOnModeChange,
  DEFAULT_PROBATION_PERCENT,
  formatProbationSalarySummary,
  formatSalaryWithUnit,
  formatStoreDisplayName,
  getActiveBaseSalary,
  sanitizeNumericInput,
} from './_components/invitation-salary'
import { createInitialEmailConfig, INITIAL_FORM } from './_components/invitation-state'
import {
  buildContactFromUser,
  extractRecentContactsFromInvitations,
  loadSupportHistoryFromStorage,
  mergeSupportContactLists,
  pickInitialSupportContact,
  removeSupportContact,
  saveSupportHistoryToStorage,
  upsertSupportContact,
  type SupportContact,
} from './_components/invitation-support-history'
import { InvitationSuccessView } from './_components/InvitationSuccessView'
import type {
  CreatedInvitationState,
  InvitationEmailConfig,
  InvitationFormData,
  InvitationFormErrors,
} from './_components/invitation-types'
import { validateInvitationForm } from './_components/invitation-validation'

const INVITATION_PRESETS = [
  {
    id: 'barista_fulltime',
    label: 'Barista full-time',
    position_id: 'pos-001',
    employee_type: 'full_time' as const,
    role: 'employee',
    is_probationary: true,
  },
  {
    id: 'cashier_parttime',
    label: 'Thu ngân part-time',
    position_id: 'pos-002',
    employee_type: 'part_time' as const,
    role: 'employee',
    is_probationary: true,
  },
  {
    id: 'shift_leader',
    label: 'Trưởng ca',
    position_id: 'pos-004',
    employee_type: 'full_time' as const,
    role: 'shift_leader',
    is_probationary: false,
  },
] as const

export default function NewInvitationPage() {
  const { user, isAuthenticated, hasHydrated } = useAuthStore()
  const { stores, allStores } = useStores()
  const router = useRouter()
  const [selectedPreset, setSelectedPreset] = useState<string>('')
  const [form, setForm] = useState<InvitationFormData>(INITIAL_FORM)
  const [emailConfig, setEmailConfig] = useState<InvitationEmailConfig>(() => createInitialEmailConfig())
  const [errors, setErrors] = useState<InvitationFormErrors>({})
  const [saving, setSaving] = useState(false)
  const [createdInvitation, setCreatedInvitation] = useState<CreatedInvitationState | null>(null)
  const [settings, setSettings] = useState<InvitationSettings | null>(null)
  const [submitError, setSubmitError] = useState('')
  const [rightTab, setRightTab] = useState<'preview' | 'summary'>('preview')
  const [recentSupportContacts, setRecentSupportContacts] = useState<SupportContact[]>([])
  const hasManuallyEditedSupportRef = useRef(false)

  const currentUserContact = useMemo(() => buildContactFromUser(user), [user])

  const selectableStores = useMemo(
    () => storeOptionsWithCurrent(stores, allStores, form.store_id),
    [stores, allStores, form.store_id],
  )

  const getDefaultDepartment = (positionId: string) => {
    const position = mockPositions.find((item) => item.id === positionId)
    if (!position) return ''
    if (position.level >= 3) return 'Quản lý cửa hàng'
    return 'Vận hành cửa hàng'
  }

  const getDefaultSalary = (positionId: string) => {
    const position = mockPositions.find((item) => item.id === positionId)
    return position?.base_salary?.toString() || ''
  }

  const getDefaultProbationEndDate = (hireDate: string) => {
    if (!hireDate) return ''
    const date = new Date(`${hireDate}T00:00:00`)
    if (Number.isNaN(date.getTime())) return ''
    date.setDate(date.getDate() + 60)
    return date.toISOString().split('T')[0]
  }

  useEffect(() => {
    if (hasHydrated && !isAuthenticated) {
      router.push('/login?redirect=/employees/invitations/new')
    }
  }, [hasHydrated, isAuthenticated, router])

  useEffect(() => {
    if (!hasHydrated || !isAuthenticated) return
    let active = true

    fetchInvitationSettings().then((result) => {
      if (active && result.ok && result.data) setSettings(result.data)
    })

    const localHistory = loadSupportHistoryFromStorage()
    Promise.resolve().then(() => {
      if (!active) return
      setRecentSupportContacts(localHistory.recent)
      if (!hasManuallyEditedSupportRef.current) {
        const picked = pickInitialSupportContact({
          localRecent: localHistory.recent,
          serverRecent: [],
          currentUserContact,
        })
        setEmailConfig((prev) => ({
          ...prev,
          subject: localHistory.lastSubject || prev.subject,
          personalNote: localHistory.lastPersonalNote || prev.personalNote,
          supportName: picked.name || prev.supportName,
          supportInfo: picked.info || prev.supportInfo,
        }))
      }
    })

    syncInvitationsFromServer().then((result) => {
      if (!active || !result.ok || !Array.isArray(result.data)) return
      const serverRecent = extractRecentContactsFromInvitations(result.data)
      if (serverRecent.length === 0) return

      setRecentSupportContacts((prev) => mergeSupportContactLists(prev, serverRecent))
      if (!hasManuallyEditedSupportRef.current && localHistory.recent.length === 0) {
        const picked = pickInitialSupportContact({
          localRecent: [],
          serverRecent,
          currentUserContact,
        })
        setEmailConfig((prev) => ({
          ...prev,
          supportName: picked.name,
          supportInfo: picked.info,
        }))
      }
    })

    return () => {
      active = false
    }
  }, [hasHydrated, isAuthenticated, currentUserContact])

  const readinessChecks = useMemo(() => {
    const officialNum = Number(sanitizeNumericInput(form.official_salary || '') || 0)
    const hourlyNum = Number(sanitizeNumericInput(form.hourly_rate || '') || 0)
    return [
      { label: 'Có tên ứng viên', done: Boolean(form.full_name.trim()) },
      { label: 'Có email liên hệ', done: Boolean(form.email.trim()) },
      { label: 'Có chi nhánh và vị trí', done: Boolean(form.store_id && form.position_id) },
      {
        label: 'Đã chọn Part-time/Full-time và nhập lương',
        done: form.employee_type === 'part_time' ? hourlyNum > 0 : form.employee_type === 'full_time' && officialNum > 0,
      },
      { label: 'Đã đặt ngày vào làm', done: Boolean(form.hire_date) },
      { label: 'Nội dung email hoàn chỉnh', done: Boolean(emailConfig.subject.trim() && emailConfig.deadline.trim()) },
    ]
  }, [
    emailConfig.deadline,
    emailConfig.subject,
    form.email,
    form.employee_type,
    form.full_name,
    form.hire_date,
    form.hourly_rate,
    form.official_salary,
    form.position_id,
    form.store_id,
  ])

  const completedChecks = readinessChecks.filter((item) => item.done).length
  const readinessPercent = Math.round((completedChecks / readinessChecks.length) * 100)

  if (!hasHydrated || !isAuthenticated || !user) {
    return (
      <AppShell title={INVITATION_COPY.pageTitle}>
        <div className="flex items-center justify-center min-h-[50vh]">
          <div className="animate-spin rounded-full h-8 w-8 border-2 border-[#2F6FA8] border-t-transparent" />
        </div>
      </AppShell>
    )
  }

  // CEO luôn được mời; quản lý cửa hàng theo Cài đặt > Phân quyền
  const canAccess = ['ceo', 'hr_admin'].includes(user.role)
    || (settings ? canRoleManageInvitations(user.role, 'invite', settings) : false)

  if (!canAccess) {
    return (
      <AppShell title={INVITATION_COPY.accessDeniedTitle}>
        <div className="py-20 text-center text-gray-500">
          {INVITATION_COPY.accessDeniedMessage}
        </div>
      </AppShell>
    )
  }

  const updateForm = (key: keyof InvitationFormData, value: string | boolean) => {
    setForm((current) => {
      const next = { ...current, [key]: value }

      if (key === 'position_id') {
        const positionId = String(value)
        next.department_name = current.department_name || getDefaultDepartment(positionId)
        if (current.employee_type === 'full_time' && !current.official_salary) {
          next.official_salary = getDefaultSalary(positionId)
        }
      }

      if (key === 'employee_type') {
        const nextType = String(value)
        if (nextType === 'full_time' && !current.official_salary && current.position_id) {
          next.official_salary = getDefaultSalary(current.position_id)
        }
        if (next.probation_salary_mode === 'percent_of_official' && !next.probation_salary_value) {
          next.probation_salary_value = DEFAULT_PROBATION_PERCENT
        }
      }

      if (key === 'probation_salary_mode') {
        const nextMode = value as ProbationSalaryMode
        next.probation_salary_value = convertProbationValueOnModeChange(
          getActiveBaseSalary(current),
          nextMode,
          current.probation_salary_value,
        )
      }

      if (key === 'hire_date') {
        const hireDate = String(value)
        next.probation_end_date = current.probation_end_date || getDefaultProbationEndDate(hireDate)
      }

      return next
    })

    if (errors[key as keyof InvitationFormErrors]) {
      setErrors((current) => ({ ...current, [key]: undefined }))
    }
  }

  const updateEmailConfig = (key: keyof InvitationEmailConfig, value: string) => {
    if (key === 'supportName' || key === 'supportInfo') {
      hasManuallyEditedSupportRef.current = true
    }
    setEmailConfig((current) => ({ ...current, [key]: value }))
  }

  const handleSelectSupportContact = (contact: SupportContact) => {
    hasManuallyEditedSupportRef.current = true
    setEmailConfig((current) => ({
      ...current,
      supportName: contact.name,
      supportInfo: contact.info,
    }))
  }

  const handleRemoveSupportContact = (contact: SupportContact) => {
    setRecentSupportContacts((prev) => {
      const next = removeSupportContact(prev, contact)
      saveSupportHistoryToStorage({
        recent: next,
        lastSubject: emailConfig.subject,
        lastPersonalNote: emailConfig.personalNote,
      })
      return next
    })
  }

  const persistCurrentEmailPreferences = () => {
    const nextRecent = upsertSupportContact(recentSupportContacts, {
      name: emailConfig.supportName,
      info: emailConfig.supportInfo,
    })
    setRecentSupportContacts(nextRecent)
    saveSupportHistoryToStorage({
      recent: nextRecent,
      lastSubject: emailConfig.subject,
      lastPersonalNote: emailConfig.personalNote,
    })
  }

  const applyPreset = (presetId: string) => {
    const preset = INVITATION_PRESETS.find((item) => item.id === presetId)
    if (!preset) return

    setSelectedPreset(presetId)
    setForm((current) => {
      const defaultSalary = preset.employee_type === 'full_time' ? getDefaultSalary(preset.position_id) : ''
      const nextProbationValue =
        current.probation_salary_mode === 'percent_of_official'
          ? DEFAULT_PROBATION_PERCENT
          : preset.employee_type === 'full_time'
            ? String(Math.round(Number(defaultSalary || 0) * 0.85))
            : current.hourly_rate
              ? String(Math.round(Number(sanitizeNumericInput(current.hourly_rate)) * 0.85))
              : ''

      const next: InvitationFormData = {
        ...current,
        // Mẫu nhanh chỉ điền vị trí/loại hình; chi nhánh giữ theo lựa chọn hiện tại
        position_id: preset.position_id,
        employee_type: preset.employee_type,
        role: preset.role,
        is_probationary: preset.is_probationary,
        department_name: getDefaultDepartment(preset.position_id),
        official_salary: preset.employee_type === 'full_time' ? (current.official_salary || defaultSalary) : current.official_salary,
        probation_salary_value: nextProbationValue,
      }

      if (current.hire_date) {
        next.probation_end_date = getDefaultProbationEndDate(current.hire_date)
      }

      return next
    })
    setErrors({})
  }

  const buildInvitationPayload = () => {
    const officialNum = Number(sanitizeNumericInput(form.official_salary || '') || 0)
    const hourlyNum = Number(sanitizeNumericInput(form.hourly_rate || '') || 0)
    const kpiNum = Number(sanitizeNumericInput(form.kpi_salary || '') || 0)
    const probationNum = Number(sanitizeNumericInput(form.probation_salary_value || '') || 0)

    return {
      full_name: form.full_name.trim(),
      email: form.email.trim(),
      phone: form.phone.trim(),
      hire_date: form.hire_date,
      store_id: form.store_id,
      position_id: form.position_id,
      department_name: form.department_name.trim(),
      employee_type: form.employee_type || undefined,
      job_level: form.job_level,
      official_salary: form.employee_type === 'full_time' ? officialNum : undefined,
      hourly_rate: form.employee_type === 'part_time' ? hourlyNum : undefined,
      kpi_salary: kpiNum,
      is_probationary: form.is_probationary,
      probation_policy: form.probation_policy,
      probation_end_date: form.probation_end_date,
      probation_salary_mode: form.probation_salary_mode,
      probation_salary_value: probationNum,
      auto_complete_probation: form.auto_complete_probation,
      role: form.role,
      notes: form.notes.trim() || undefined,
      email_subject: emailConfig.subject,
      email_personal_note: emailConfig.personalNote,
      email_deadline: emailConfig.deadline,
      email_support_name: emailConfig.supportName,
      email_support_info: emailConfig.supportInfo,
    }
  }

  const validateCurrentForm = () => {
    const nextErrors = validateInvitationForm(form)
    setErrors(nextErrors)
    if (Object.keys(nextErrors).length > 0) {
      setRightTab('summary')
    }
    return Object.keys(nextErrors).length === 0
  }

  const createOnServer = async () => {
    setSubmitError('')
    const created = await createServerInvitation(buildInvitationPayload())
    if (!created.ok || !created.data) {
      setSubmitError(created.error || INVITATION_COPY.sendFailedMessage)
      return null
    }
    return created.data
  }

  const handleSaveDraft = async () => {
    if (!validateCurrentForm()) return

    setSaving(true)
    const created = await createOnServer()
    if (!created) {
      setSaving(false)
      return
    }
    persistCurrentEmailPreferences()
    await syncInvitationsFromServer()
    setSaving(false)
    setCreatedInvitation({
      id: created.id,
      full_name: created.full_name,
      email: created.email,
      status: 'draft',
      send_status: 'sent_failed',
      last_send_error: 'Lời mời đang được lưu ở trạng thái nháp, chưa gửi email.',
    })
  }

  const handleSaveAndSend = async () => {
    if (!validateCurrentForm()) return

    setSaving(true)
    const created = await createOnServer()
    if (!created) {
      setSaving(false)
      return
    }
    persistCurrentEmailPreferences()
    const sendResult = await sendServerInvitationEmail(created.id)
    await syncInvitationsFromServer()
    setSaving(false)
    setCreatedInvitation({
      id: created.id,
      full_name: created.full_name,
      email: created.email,
      status: sendResult.ok ? 'sent' : 'draft',
      send_status: sendResult.ok ? 'sent_success' : 'sent_failed',
      last_send_error: sendResult.ok ? undefined : sendResult.error || INVITATION_COPY.sendFailedMessage,
    })
  }

  const handleCreateAnother = () => {
    const preferredContact = recentSupportContacts[0] || currentUserContact || { name: '', info: '' }
    hasManuallyEditedSupportRef.current = false
    setForm(INITIAL_FORM)
    setEmailConfig(
      createInitialEmailConfig({
        subject: emailConfig.subject,
        personalNote: emailConfig.personalNote,
        supportName: preferredContact.name,
        supportInfo: preferredContact.info,
      }),
    )
    setErrors({})
    setCreatedInvitation(null)
    setSubmitError('')
    setSelectedPreset('')
    setRightTab('preview')
  }

  if (createdInvitation) {
    return (
      <InvitationSuccessView
        stores={allStores}
        createdInvitation={createdInvitation}
        form={form}
        onBack={() => router.back()}
        onOpenList={() => router.push('/employees/invitations')}
        onCreateAnother={handleCreateAnother}
      />
    )
  }

  const selectedStoreObj = allStores.find((store) => store.id === form.store_id)
  const selectedStoreLabel = selectedStoreObj ? formatStoreDisplayName(selectedStoreObj.name) : 'Chưa chọn'
  const selectedPositionLabel = mockPositions.find((position) => position.id === form.position_id)?.name || 'Chưa chọn'
  const baseSalary = getActiveBaseSalary(form)
  const probationSummary = formatProbationSalarySummary({
    is_probationary: form.is_probationary,
    employee_type: form.employee_type,
    official_salary: form.official_salary,
    hourly_rate: form.hourly_rate,
    probation_salary_mode: form.probation_salary_mode,
    probation_salary_value: form.probation_salary_value,
    probation_end_date: form.probation_end_date,
  })

  return (
    <AppShell>
      <div className="animate-fade-in w-full max-w-none space-y-3 pb-10">
        {/* Sticky compact Executive Header */}
        <header className="sticky top-0 z-20 rounded-2xl border border-gray-100 bg-white px-4 py-2.5 shadow-2xs">
          <div className="flex flex-col gap-2.5 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={() => router.push('/employees/invitations')}
                className="inline-flex h-8 items-center gap-1 rounded-lg border border-gray-200 bg-gray-50 px-2.5 text-xs font-semibold text-gray-700 transition-colors hover:bg-gray-100"
              >
                <ArrowLeft size={14} />
                Danh sách
              </button>

              <div className="flex items-center gap-1 text-xs text-gray-400">
                <span>Lời mời</span>
                <ChevronRight size={12} />
              </div>

              <h1 className="text-lg font-bold tracking-tight text-[#001D3D]">Tạo lời mời nhân sự</h1>

              <span
                className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 font-mono text-[11px] font-bold tabular-nums ${
                  completedChecks === readinessChecks.length
                    ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                    : 'border-amber-200 bg-amber-50 text-amber-800'
                }`}
              >
                {completedChecks}/{readinessChecks.length} · {readinessPercent}%
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="hidden xl:flex items-center gap-1 rounded-xl border border-gray-200 bg-gray-50/80 p-1">
                <span className="inline-flex items-center gap-1 px-2 text-[11px] font-semibold text-gray-500">
                  <Sparkles size={12} className="text-[#2F6FA8]" />
                  Mẫu nhanh:
                </span>
                {INVITATION_PRESETS.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => applyPreset(preset.id)}
                    className={`rounded-lg px-2.5 py-1 text-xs font-semibold transition-colors ${
                      selectedPreset === preset.id
                        ? 'bg-[#2F6FA8] text-white shadow-2xs'
                        : 'text-gray-700 hover:bg-white'
                    }`}
                  >
                    {preset.label}
                  </button>
                ))}
              </div>

              <button
                type="button"
                onClick={() => void handleSaveDraft()}
                disabled={saving}
                className="inline-flex h-9 items-center justify-center gap-1.5 rounded-xl border border-gray-200 bg-white px-3.5 text-xs font-bold text-gray-700 transition-colors hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-50"
              >
                <Save size={14} />
                Lưu nháp
              </button>

              <button
                type="submit"
                form="new-invitation-form"
                disabled={saving}
                className="inline-flex h-9 items-center justify-center gap-1.5 rounded-xl bg-[#2F6FA8] px-4 text-xs font-bold text-white shadow-2xs transition-colors hover:bg-[#1D3E61] disabled:cursor-not-allowed disabled:opacity-50"
              >
                {saving ? (
                  <>
                    <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-white border-t-transparent" />
                    {INVITATION_COPY.savingLabel}
                  </>
                ) : (
                  <>
                    <Send size={14} />
                    {INVITATION_COPY.submitLabel}
                  </>
                )}
              </button>
            </div>
          </div>

          <div className="mt-2 flex flex-wrap items-center gap-1.5 border-t border-gray-100 pt-2 xl:hidden">
            <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-gray-500">
              <Sparkles size={12} className="text-[#2F6FA8]" />
              Mẫu nhanh:
            </span>
            {INVITATION_PRESETS.map((preset) => (
              <button
                key={preset.id}
                type="button"
                onClick={() => applyPreset(preset.id)}
                className={`rounded-lg border px-2.5 py-0.5 text-xs font-semibold transition-colors ${
                  selectedPreset === preset.id
                    ? 'border-[#2F6FA8] bg-[#2F6FA8] text-white'
                    : 'border-gray-200 bg-gray-50 text-gray-700 hover:bg-gray-100'
                }`}
              >
                {preset.label}
              </button>
            ))}
          </div>
        </header>

        {submitError && (
          <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-800">
            {submitError}
          </div>
        )}

        <form
          id="new-invitation-form"
          onSubmit={(event) => {
            event.preventDefault()
            void handleSaveAndSend()
          }}
        >
          <div className="grid grid-cols-1 items-start gap-3.5 lg:grid-cols-[minmax(0,1.35fr)_400px] xl:grid-cols-[minmax(0,1.45fr)_430px]">
            <div className="min-w-0">
              <InvitationFormPanels
                stores={selectableStores}
                form={form}
                errors={errors}
                emailConfig={emailConfig}
                recentSupportContacts={recentSupportContacts}
                currentUserContact={currentUserContact}
                onUpdate={updateForm}
                onEmailConfigChange={updateEmailConfig}
                onSelectSupportContact={handleSelectSupportContact}
                onRemoveSupportContact={handleRemoveSupportContact}
              />
            </div>

            <aside className="min-w-0 space-y-2.5 lg:sticky lg:top-[68px] lg:self-start">
              {/* Compact live summary strip + tab switcher */}
              <div className="rounded-2xl border border-gray-100 bg-white p-3 shadow-2xs space-y-2.5">
                <div className="grid grid-cols-3 gap-2 text-[11px]">
                  <div className="rounded-lg bg-gray-50 px-2.5 py-1.5">
                    <span className="block text-gray-500">Chi nhánh</span>
                    <strong className="mt-0.5 block truncate text-gray-900">{selectedStoreLabel}</strong>
                  </div>
                  <div className="rounded-lg bg-gray-50 px-2.5 py-1.5">
                    <span className="block text-gray-500">
                      {form.employee_type === 'part_time' ? 'Lương giờ' : 'Lương tháng'}
                    </span>
                    <strong className="mt-0.5 block truncate font-mono tabular-nums font-bold text-[#001D3D]">
                      {formatSalaryWithUnit(baseSalary, form.employee_type)}
                    </strong>
                  </div>
                  <div className="rounded-lg bg-gray-50 px-2.5 py-1.5">
                    <span className="block text-gray-500">Thử việc</span>
                    <strong className="mt-0.5 block truncate font-mono tabular-nums font-bold text-[#2F6FA8]">
                      {form.is_probationary
                        ? form.probation_salary_mode === 'percent_of_official'
                          ? `${form.probation_salary_value || 0}%`
                          : formatSalaryWithUnit(form.probation_salary_value, form.employee_type)
                        : 'Không'}
                    </strong>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-1 rounded-xl bg-gray-100 p-1">
                  <button
                    type="button"
                    onClick={() => setRightTab('preview')}
                    className={`inline-flex items-center justify-center gap-1.5 rounded-lg py-1.5 text-xs font-bold transition-colors ${
                      rightTab === 'preview'
                        ? 'bg-white text-[#2F6FA8] shadow-2xs'
                        : 'text-gray-600 hover:text-gray-900'
                    }`}
                  >
                    <Eye size={13} />
                    Xem trước email
                  </button>
                  <button
                    type="button"
                    onClick={() => setRightTab('summary')}
                    className={`inline-flex items-center justify-center gap-1.5 rounded-lg py-1.5 text-xs font-bold transition-colors ${
                      rightTab === 'summary'
                        ? 'bg-white text-[#2F6FA8] shadow-2xs'
                        : 'text-gray-600 hover:text-gray-900'
                    }`}
                  >
                    <ListChecks size={13} />
                    Kiểm tra ({completedChecks}/{readinessChecks.length})
                  </button>
                </div>
              </div>

              {rightTab === 'preview' ? (
                <InvitationEmailPreview stores={allStores} form={form} emailConfig={emailConfig} />
              ) : (
                <div className="rounded-2xl border border-gray-100 bg-white p-3.5 shadow-2xs space-y-3">
                  <div>
                    <p className="text-xs font-bold uppercase tracking-wider text-[#001D3D]">Tóm tắt Offer</p>
                    <div className="mt-2 space-y-1.5 text-xs text-gray-600">
                      <div className="flex justify-between gap-2">
                        <span>Ứng viên:</span>
                        <strong className="text-gray-900">{form.full_name || 'Chưa nhập'}</strong>
                      </div>
                      <div className="flex justify-between gap-2">
                        <span>Chi nhánh · Vị trí:</span>
                        <strong className="text-gray-900">{selectedStoreLabel} · {selectedPositionLabel}</strong>
                      </div>
                      <div className="flex justify-between gap-2">
                        <span>{form.employee_type === 'part_time' ? 'Lương theo giờ:' : 'Lương tháng:'}</span>
                        <strong className="font-mono tabular-nums font-bold text-[#001D3D]">
                          {formatSalaryWithUnit(baseSalary, form.employee_type)}
                        </strong>
                      </div>
                      <div className="flex justify-between gap-2">
                        <span>Thử việc:</span>
                        <strong className="text-right font-mono tabular-nums font-semibold text-gray-900">
                          {probationSummary}
                        </strong>
                      </div>
                      <div className="flex justify-between gap-2">
                        <span>Hạn phản hồi:</span>
                        <strong className="font-mono tabular-nums text-gray-900">
                          {emailConfig.deadline || 'Chưa đặt'}
                        </strong>
                      </div>
                    </div>
                  </div>

                  <div className="border-t border-gray-100 pt-3">
                    <div className="flex items-center justify-between mb-2">
                      <p className="text-xs font-bold uppercase tracking-wider text-[#001D3D]">
                        Checklist sẵn sàng gửi
                      </p>
                      <span className="font-mono text-xs font-bold tabular-nums text-[#2F6FA8]">
                        {readinessPercent}%
                      </span>
                    </div>
                    <div className="space-y-1.5">
                      {readinessChecks.map((item) => (
                        <div
                          key={item.label}
                          className={`flex items-center gap-2 rounded-lg px-2.5 py-2 text-xs ${
                            item.done ? 'bg-emerald-50/70 text-gray-800' : 'bg-amber-50/70 text-amber-900'
                          }`}
                        >
                          <span
                            className={`inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full ${
                              item.done ? 'bg-emerald-100 text-emerald-700' : 'bg-amber-100 text-amber-700'
                            }`}
                          >
                            {item.done ? <Check size={12} /> : <AlertCircle size={12} />}
                          </span>
                          <span className="font-medium">{item.label}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              )}
            </aside>
          </div>
        </form>
      </div>
    </AppShell>
  )
}
