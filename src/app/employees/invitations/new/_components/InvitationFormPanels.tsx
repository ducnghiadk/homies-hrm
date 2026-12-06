'use client'

import { useState } from 'react'
import { Briefcase, Calendar, ChevronDown, ChevronUp, Landmark, Mail, MapPin, Phone, User, Wallet, X } from 'lucide-react'
import { mockPositions, type Store } from '@/lib/mock-data'
import { EMAIL_NOTE_TEMPLATES, ROLE_OPTIONS } from './invitation-constants'
import {
  computeProbationSalaryAmount,
  formatNumberWithDots,
  formatStoreDisplayName,
  formatVnd,
  getActiveBaseSalary,
  sanitizeNumericInput,
} from './invitation-salary'
import type { SupportContact } from './invitation-support-history'
import type {
  InvitationEmailConfig,
  InvitationFormData,
  InvitationFormErrors,
} from './invitation-types'

interface InvitationFormPanelsProps {
  stores: Store[]
  form: InvitationFormData
  errors: InvitationFormErrors
  emailConfig: InvitationEmailConfig
  recentSupportContacts?: SupportContact[]
  currentUserContact?: SupportContact | null
  onUpdate: (key: keyof InvitationFormData, value: string | boolean) => void
  onEmailConfigChange: (key: keyof InvitationEmailConfig, value: string) => void
  onSelectSupportContact?: (contact: SupportContact) => void
  onRemoveSupportContact?: (contact: SupportContact) => void
}

const DEPARTMENT_OPTIONS = [
  'Vận hành cửa hàng',
  'Quản lý cửa hàng',
  'Nhân sự - Điều hành',
  'Đào tạo nội bộ',
]

const EMPLOYEE_TYPE_OPTIONS = [
  { value: '', label: 'Chọn hình thức...' },
  { value: 'part_time', label: 'Part-time (lương theo giờ)' },
  { value: 'full_time', label: 'Full-time (lương tháng)' },
]

const JOB_LEVEL_OPTIONS = ['L0', 'L1', 'L2', 'L3', 'L4', 'L5']

const PROBATION_POLICY_OPTIONS = [
  { value: 'time_based', label: 'Theo thời gian' },
  { value: 'milestone_based', label: 'Theo mốc đánh giá' },
]

const PROBATION_SALARY_MODE_OPTIONS = [
  { value: 'percent_of_official', label: 'Theo % lương chính thức' },
  { value: 'fixed_amount', label: 'Mức lương cố định' },
]

const PROBATION_PERCENT_QUICK_PICKS = ['85', '90', '100'] as const

const BASE_INPUT_CLASS =
  'h-9 w-full rounded-[10px] border bg-white px-3 text-[13px] text-gray-800 transition-all focus:outline-none focus:border-[#2F6FA8] focus:ring-2 focus:ring-[#2F6FA8]/15'

function getInputClass(hasError?: string, extra = '') {
  return `${BASE_INPUT_CLASS} ${hasError ? 'border-rose-300 bg-rose-50/50' : 'border-gray-200'} ${extra}`
}

export function InvitationFormPanels({
  stores,
  form,
  errors,
  emailConfig,
  recentSupportContacts = [],
  currentUserContact = null,
  onUpdate,
  onEmailConfigChange,
  onSelectSupportContact,
  onRemoveSupportContact,
}: InvitationFormPanelsProps) {
  const [isEmailConfigOpen, setIsEmailConfigOpen] = useState(false)

  const baseSalaryNum = getActiveBaseSalary(form)
  const isPercentMode = form.probation_salary_mode === 'percent_of_official'
  const isPartTime = form.employee_type === 'part_time'
  const unitSuffix = isPartTime ? '/giờ' : form.employee_type === 'full_time' ? '/tháng' : ''
  const computedProbationVnd = computeProbationSalaryAmount(
    baseSalaryNum,
    form.probation_salary_mode,
    form.probation_salary_value,
  )
  const fixedEquivalentPercent =
    !isPercentMode && baseSalaryNum > 0 && computedProbationVnd > 0
      ? Math.round((computedProbationVnd / baseSalaryNum) * 100)
      : 0

  return (
    <div className="space-y-3">
      {/* 1. Thông tin ứng viên */}
      <section className="rounded-2xl border border-gray-100 bg-white p-3.5 shadow-2xs">
        <h3 className="mb-2.5 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[#001D3D]">
          <User size={15} className="text-[#2F6FA8]" />
          Thông tin ứng viên
        </h3>

        <div className="grid grid-cols-1 gap-2.5 md:grid-cols-3">
          <div>
            <label className="mb-1 block text-xs font-medium text-gray-600">
              Họ và tên <span className="text-rose-500">*</span>
            </label>
            <input
              type="text"
              value={form.full_name}
              onChange={(event) => onUpdate('full_name', event.target.value)}
              placeholder="Nhập họ và tên"
              className={getInputClass(errors.full_name)}
            />
            {errors.full_name && <p className="mt-1 text-[11px] text-rose-600">{errors.full_name}</p>}
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-gray-600">
              Email <span className="text-rose-500">*</span>
            </label>
            <div className="relative">
              <Mail size={14} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-gray-400" />
              <input
                type="email"
                value={form.email}
                onChange={(event) => onUpdate('email', event.target.value)}
                placeholder="email@example.com"
                className={getInputClass(errors.email, 'pl-8')}
              />
            </div>
            {errors.email && <p className="mt-1 text-[11px] text-rose-600">{errors.email}</p>}
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-gray-600">Số điện thoại</label>
            <div className="relative">
              <Phone size={14} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-gray-400" />
              <input
                type="tel"
                value={form.phone}
                onChange={(event) => onUpdate('phone', event.target.value)}
                placeholder="0901234567"
                className={getInputClass(errors.phone, 'pl-8 font-mono tabular-nums')}
              />
            </div>
            {errors.phone && <p className="mt-1 text-[11px] text-rose-600">{errors.phone}</p>}
          </div>
        </div>

        <div className="mt-2.5">
          <input
            type="text"
            value={form.notes}
            onChange={(event) => onUpdate('notes', event.target.value)}
            placeholder="Ghi chú nội bộ (nếu có): lưu ý ca làm, nhận xét sơ bộ..."
            className={getInputClass(undefined, 'bg-gray-50/60')}
          />
        </div>
      </section>

      {/* 2. Thông tin công việc dự kiến */}
      <section className="rounded-2xl border border-gray-100 bg-white p-3.5 shadow-2xs">
        <h3 className="mb-2.5 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[#001D3D]">
          <Briefcase size={15} className="text-[#2F6FA8]" />
          Thông tin công việc dự kiến
        </h3>

        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 xl:grid-cols-4">
          <div>
            <label className="mb-1 block text-xs font-medium text-gray-600">
              Chi nhánh <span className="text-rose-500">*</span>
            </label>
            <div className="relative">
              <MapPin size={14} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-gray-400" />
              <select
                value={form.store_id}
                onChange={(event) => onUpdate('store_id', event.target.value)}
                className={getInputClass(errors.store_id, 'appearance-none pl-8 pr-7')}
              >
                <option value="">Chọn chi nhánh...</option>
                {stores.map((store) => (
                  <option key={store.id} value={store.id}>
                    {formatStoreDisplayName(store.name)}
                  </option>
                ))}
              </select>
              <ChevronDown size={14} className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-gray-400" />
            </div>
            {errors.store_id && <p className="mt-1 text-[11px] text-rose-600">{errors.store_id}</p>}
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-gray-600">
              Chức vụ <span className="text-rose-500">*</span>
            </label>
            <div className="relative">
              <Briefcase size={14} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-gray-400" />
              <select
                value={form.position_id}
                onChange={(event) => onUpdate('position_id', event.target.value)}
                className={getInputClass(errors.position_id, 'appearance-none pl-8 pr-7')}
              >
                <option value="">Chọn vị trí...</option>
                {mockPositions.map((position) => (
                  <option key={position.id} value={position.id}>
                    {position.name}
                  </option>
                ))}
              </select>
              <ChevronDown size={14} className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-gray-400" />
            </div>
            {errors.position_id && <p className="mt-1 text-[11px] text-rose-600">{errors.position_id}</p>}
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-gray-600">
              Bộ phận <span className="text-rose-500">*</span>
            </label>
            <div className="relative">
              <Landmark size={14} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-gray-400" />
              <select
                value={form.department_name}
                onChange={(event) => onUpdate('department_name', event.target.value)}
                className={getInputClass(errors.department_name, 'appearance-none pl-8 pr-7')}
              >
                <option value="">Chọn bộ phận...</option>
                {DEPARTMENT_OPTIONS.map((option) => (
                  <option key={option} value={option}>{option}</option>
                ))}
              </select>
              <ChevronDown size={14} className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-gray-400" />
            </div>
            {errors.department_name && <p className="mt-1 text-[11px] text-rose-600">{errors.department_name}</p>}
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-gray-600">
              Ngày gia nhập <span className="text-rose-500">*</span>
            </label>
            <div className="relative">
              <Calendar size={14} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-gray-400" />
              <input
                type="date"
                value={form.hire_date}
                onChange={(event) => onUpdate('hire_date', event.target.value)}
                className={getInputClass(errors.hire_date, 'pl-8 font-mono tabular-nums')}
              />
            </div>
            {errors.hire_date && <p className="mt-1 text-[11px] text-rose-600">{errors.hire_date}</p>}
          </div>
        </div>

        <div className="mt-2.5 grid grid-cols-1 gap-2.5 sm:grid-cols-3">
          <div>
            <label className="mb-1 block text-xs font-medium text-gray-600">
              Hình thức làm việc <span className="text-rose-500">*</span>
            </label>
            <div className="relative">
              <select
                value={form.employee_type}
                onChange={(event) => onUpdate('employee_type', event.target.value)}
                className={getInputClass(errors.employee_type, 'appearance-none pr-7')}
              >
                {EMPLOYEE_TYPE_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>{option.label}</option>
                ))}
              </select>
              <ChevronDown size={14} className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-gray-400" />
            </div>
            {errors.employee_type && <p className="mt-1 text-[11px] text-rose-600">{errors.employee_type}</p>}
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-gray-600">
              Level <span className="text-rose-500">*</span>
            </label>
            <div className="relative">
              <select
                value={form.job_level}
                onChange={(event) => onUpdate('job_level', event.target.value)}
                className={getInputClass(errors.job_level, 'appearance-none pr-7')}
              >
                {JOB_LEVEL_OPTIONS.map((option) => (
                  <option key={option} value={option}>{option}</option>
                ))}
              </select>
              <ChevronDown size={14} className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-gray-400" />
            </div>
            {errors.job_level && <p className="mt-1 text-[11px] text-rose-600">{errors.job_level}</p>}
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-gray-600">
              Quyền hệ thống <span className="text-rose-500">*</span>
            </label>
            <div className="relative">
              <select
                value={form.role}
                onChange={(event) => onUpdate('role', event.target.value)}
                className={getInputClass(errors.role, 'appearance-none pr-7')}
              >
                {ROLE_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>{option.label}</option>
                ))}
              </select>
              <ChevronDown size={14} className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-gray-400" />
            </div>
            {errors.role && <p className="mt-1 text-[11px] text-rose-600">{errors.role}</p>}
          </div>
        </div>
      </section>

      {/* 3. Đề xuất lương & thử việc */}
      <section className="rounded-2xl border border-gray-100 bg-white p-3.5 shadow-2xs">
        <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
          <h3 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[#001D3D]">
            <Wallet size={15} className="text-[#2F6FA8]" />
            Đề xuất lương &amp; thử việc
          </h3>

          <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-gray-200 bg-gray-50/80 px-2.5 py-1 text-xs font-semibold text-gray-700 hover:bg-gray-100">
            <input
              type="checkbox"
              checked={form.is_probationary}
              onChange={(event) => onUpdate('is_probationary', event.target.checked)}
              className="h-3.5 w-3.5 rounded border-gray-300 text-[#2F6FA8] focus:ring-[#2F6FA8]"
            />
            Áp dụng thử việc
          </label>
        </div>

        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
          {isPartTime ? (
            <div>
              <label className="mb-1 block text-xs font-medium text-gray-600">
                Lương theo giờ <span className="text-rose-500">*</span>
              </label>
              <div className="relative">
                <input
                  type="text"
                  inputMode="numeric"
                  value={formatNumberWithDots(form.hourly_rate)}
                  onChange={(event) => onUpdate('hourly_rate', sanitizeNumericInput(event.target.value))}
                  placeholder="25.000"
                  className={getInputClass(errors.hourly_rate, 'pr-14 font-mono tabular-nums font-semibold text-[#001D3D]')}
                />
                <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs font-semibold text-gray-400">
                  đ/giờ
                </span>
              </div>
              {errors.hourly_rate && <p className="mt-1 text-[11px] text-rose-600">{errors.hourly_rate}</p>}
            </div>
          ) : form.employee_type === 'full_time' ? (
            <div>
              <label className="mb-1 block text-xs font-medium text-gray-600">
                Lương tháng chính thức <span className="text-rose-500">*</span>
              </label>
              <div className="relative">
                <input
                  type="text"
                  inputMode="numeric"
                  value={formatNumberWithDots(form.official_salary)}
                  onChange={(event) => onUpdate('official_salary', sanitizeNumericInput(event.target.value))}
                  placeholder="6.600.000"
                  className={getInputClass(errors.official_salary, 'pr-16 font-mono tabular-nums font-semibold text-[#001D3D]')}
                />
                <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs font-semibold text-gray-400">
                  đ/tháng
                </span>
              </div>
              {errors.official_salary && <p className="mt-1 text-[11px] text-rose-600">{errors.official_salary}</p>}
            </div>
          ) : (
            <div className="flex h-9 items-center rounded-[10px] border border-amber-200 bg-amber-50/80 px-3 text-xs font-medium text-amber-800">
              Chọn Part-time hoặc Full-time ở trên để nhập lương.
            </div>
          )}

          <div>
            <label className="mb-1 block text-xs font-medium text-gray-600">Mức lương KPI (nếu có)</label>
            <div className="relative">
              <input
                type="text"
                inputMode="numeric"
                value={formatNumberWithDots(form.kpi_salary)}
                onChange={(event) => onUpdate('kpi_salary', sanitizeNumericInput(event.target.value))}
                placeholder="0"
                className={getInputClass(errors.kpi_salary, 'pr-8 font-mono tabular-nums font-semibold text-[#001D3D]')}
              />
              <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs font-semibold text-gray-400">
                đ
              </span>
            </div>
            {errors.kpi_salary && <p className="mt-1 text-[11px] text-rose-600">{errors.kpi_salary}</p>}
          </div>
        </div>

        {form.is_probationary && (
          <div className="mt-2.5 space-y-2.5 rounded-xl border border-amber-200/80 bg-amber-50/40 p-3">
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 xl:grid-cols-4">
              <div>
                <label className="mb-1 block text-xs font-medium text-gray-600">Thử việc theo</label>
                <div className="relative">
                  <select
                    value={form.probation_policy}
                    onChange={(event) => onUpdate('probation_policy', event.target.value)}
                    className={getInputClass(undefined, 'appearance-none pr-7')}
                  >
                    {PROBATION_POLICY_OPTIONS.map((option) => (
                      <option key={option.value} value={option.value}>{option.label}</option>
                    ))}
                  </select>
                  <ChevronDown size={14} className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-gray-400" />
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-gray-600">
                  Ngày kết thúc <span className="text-rose-500">*</span>
                </label>
                <input
                  type="date"
                  value={form.probation_end_date}
                  onChange={(event) => onUpdate('probation_end_date', event.target.value)}
                  className={getInputClass(errors.probation_end_date, 'font-mono tabular-nums')}
                />
                {errors.probation_end_date && <p className="mt-1 text-[11px] text-rose-600">{errors.probation_end_date}</p>}
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-gray-600">Kiểu tính lương</label>
                <div className="relative">
                  <select
                    value={form.probation_salary_mode}
                    onChange={(event) => onUpdate('probation_salary_mode', event.target.value)}
                    className={getInputClass(undefined, 'appearance-none pr-7')}
                  >
                    {PROBATION_SALARY_MODE_OPTIONS.map((option) => (
                      <option key={option.value} value={option.value}>{option.label}</option>
                    ))}
                  </select>
                  <ChevronDown size={14} className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-gray-400" />
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-gray-600">
                  {isPercentMode ? 'Tỷ lệ lương thử việc (%)' : 'Mức lương thử việc'}{' '}
                  <span className="text-rose-500">*</span>
                </label>
                {isPercentMode ? (
                  <div className="relative">
                    <input
                      type="text"
                      inputMode="numeric"
                      maxLength={3}
                      value={form.probation_salary_value}
                      onChange={(event) => {
                        const digits = sanitizeNumericInput(event.target.value)
                        onUpdate('probation_salary_value', digits ? String(Math.min(100, Number(digits))) : '')
                      }}
                      placeholder="85"
                      className={getInputClass(
                        errors.probation_salary_value,
                        'pr-8 font-mono tabular-nums font-bold text-[#2F6FA8]',
                      )}
                    />
                    <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs font-bold text-[#2F6FA8]">
                      %
                    </span>
                  </div>
                ) : (
                  <div className="relative">
                    <input
                      type="text"
                      inputMode="numeric"
                      value={formatNumberWithDots(form.probation_salary_value)}
                      onChange={(event) => onUpdate('probation_salary_value', sanitizeNumericInput(event.target.value))}
                      placeholder={isPartTime ? '21.250' : '5.610.000'}
                      className={getInputClass(
                        errors.probation_salary_value,
                        'pr-14 font-mono tabular-nums font-semibold text-[#001D3D]',
                      )}
                    />
                    <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs font-semibold text-gray-400">
                      đ{unitSuffix}
                    </span>
                  </div>
                )}
                {errors.probation_salary_value && (
                  <p className="mt-1 text-[11px] text-rose-600">{errors.probation_salary_value}</p>
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-amber-200/60 pt-2">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                {isPercentMode ? (
                  <>
                    <div className="flex items-center gap-1">
                      {PROBATION_PERCENT_QUICK_PICKS.map((pct) => (
                        <button
                          key={pct}
                          type="button"
                          onClick={() => onUpdate('probation_salary_value', pct)}
                          className={`rounded-md px-2 py-0.5 font-mono text-[11px] font-bold transition-colors ${
                            form.probation_salary_value === pct
                              ? 'bg-[#2F6FA8] text-white'
                              : 'border border-amber-200 bg-white text-gray-700 hover:bg-amber-100/70'
                          }`}
                        >
                          {pct}%
                        </button>
                      ))}
                    </div>
                    <span className="text-gray-600">
                      Quy đổi:{' '}
                      <strong className="font-mono tabular-nums text-[#001D3D]">
                        {computedProbationVnd > 0
                          ? `${formatVnd(computedProbationVnd)}${unitSuffix}`
                          : 'Nhập mức lương chính thức để quy đổi'}
                      </strong>
                    </span>
                  </>
                ) : (
                  <span className="text-gray-600">
                    {fixedEquivalentPercent > 0 ? (
                      <>
                        Tương đương{' '}
                        <strong className="font-mono tabular-nums text-[#001D3D]">{fixedEquivalentPercent}%</strong> lương chính thức
                      </>
                    ) : (
                      'Áp dụng mức lương cố định trong thời gian thử việc'
                    )}
                  </span>
                )}
              </div>

              <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-gray-700">
                <input
                  type="checkbox"
                  checked={form.auto_complete_probation}
                  onChange={(event) => onUpdate('auto_complete_probation', event.target.checked)}
                  className="h-3.5 w-3.5 rounded border-gray-300 text-[#2F6FA8] focus:ring-[#2F6FA8]"
                />
                Tự động hoàn thành khi đủ điều kiện
              </label>
            </div>
          </div>
        )}
      </section>

      {/* 4. Cấu hình email gửi đi (thu gọn mặc định) */}
      <section className="rounded-2xl border border-gray-100 bg-white shadow-2xs">
        <button
          type="button"
          onClick={() => setIsEmailConfigOpen((prev) => !prev)}
          className="flex w-full items-center justify-between gap-3 px-3.5 py-2.5 text-left"
        >
          <div className="min-w-0">
            <h3 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[#001D3D]">
              <Mail size={15} className="text-[#2F6FA8]" />
              Cấu hình email gửi đi
            </h3>
            <p className="mt-0.5 truncate text-[11px] text-gray-500">
              Hạn hoàn tất: <span className="font-mono font-medium text-gray-700">{emailConfig.deadline || 'Chưa đặt'}</span>
              {' · '}
              Hỗ trợ:{' '}
              <span className="font-medium text-gray-700">
                {emailConfig.supportName || 'Chưa đặt'}
                {emailConfig.supportInfo ? ` (${emailConfig.supportInfo})` : ''}
              </span>
            </p>
          </div>
          <span className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-gray-200 bg-gray-50 px-2.5 py-1 text-xs font-semibold text-gray-700 hover:bg-gray-100">
            {isEmailConfigOpen ? (
              <>
                Thu gọn <ChevronUp size={14} />
              </>
            ) : (
              <>
                Chỉnh sửa <ChevronDown size={14} />
              </>
            )}
          </span>
        </button>

        {isEmailConfigOpen && (
          <div className="space-y-2.5 border-t border-gray-100 p-3.5">
            <div>
              <label className="mb-1 block text-xs font-medium text-gray-600">
                Tiêu đề Email <span className="text-rose-500">*</span>
              </label>
              <input
                type="text"
                value={emailConfig.subject}
                onChange={(event) => onEmailConfigChange('subject', event.target.value)}
                placeholder="Nhập tiêu đề email"
                className={getInputClass()}
              />
            </div>

            <div>
              <div className="mb-1.5 flex flex-wrap items-center justify-between gap-1.5">
                <label className="text-xs font-medium text-gray-600">Lời nhắn từ bộ phận tuyển dụng</label>
                <div className="flex flex-wrap items-center gap-1">
                  <span className="text-[11px] font-medium text-gray-400">Mẫu:</span>
                  {EMAIL_NOTE_TEMPLATES.map((tpl) => {
                    const isSelected = emailConfig.personalNote.trim() === tpl.content.trim()
                    return (
                      <button
                        key={tpl.id}
                        type="button"
                        onClick={() => onEmailConfigChange('personalNote', tpl.content)}
                        className={`rounded-md border px-2 py-0.5 text-[11px] font-semibold transition-colors ${
                          isSelected
                            ? 'border-[#2F6FA8] bg-[#2F6FA8] text-white'
                            : 'border-gray-200 bg-gray-50 text-gray-700 hover:bg-gray-100'
                        }`}
                      >
                        {tpl.label}
                      </button>
                    )
                  })}
                </div>
              </div>
              <textarea
                value={emailConfig.personalNote}
                onChange={(event) => onEmailConfigChange('personalNote', event.target.value)}
                placeholder="Nhập lời chào mừng và lưu ý chuẩn bị hồ sơ cho ứng viên..."
                rows={5}
                className="w-full resize-y rounded-[10px] border border-gray-200 bg-white px-3 py-2 text-[13px] leading-5 text-gray-800 transition-all focus:border-[#2F6FA8] focus:outline-none focus:ring-2 focus:ring-[#2F6FA8]/15"
              />
            </div>

            <div className="grid grid-cols-1 gap-2.5 md:grid-cols-3">
              <div>
                <label className="mb-1 block text-xs font-medium text-gray-600">
                  Hạn hoàn tất hồ sơ <span className="text-rose-500">*</span>
                </label>
                <input
                  type="date"
                  value={emailConfig.deadline}
                  onChange={(event) => onEmailConfigChange('deadline', event.target.value)}
                  className={getInputClass(undefined, 'font-mono tabular-nums')}
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-gray-600">Người hỗ trợ</label>
                <input
                  type="text"
                  value={emailConfig.supportName}
                  onChange={(event) => onEmailConfigChange('supportName', event.target.value)}
                  placeholder="Nhập tên người hỗ trợ"
                  className={getInputClass()}
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-gray-600">Liên hệ hỗ trợ</label>
                <input
                  type="text"
                  value={emailConfig.supportInfo}
                  onChange={(event) => onEmailConfigChange('supportInfo', event.target.value)}
                  placeholder="Nhập SĐT hoặc email liên hệ"
                  className={getInputClass()}
                />
              </div>
            </div>

            {(currentUserContact || recentSupportContacts.length > 0) && (
              <div className="flex flex-wrap items-center gap-1.5 rounded-xl border border-gray-100 bg-gray-50/70 px-2.5 py-2">
                <span className="text-[11px] font-semibold text-gray-500">Chọn nhanh:</span>
                {currentUserContact && (
                  <button
                    type="button"
                    onClick={() => onSelectSupportContact?.(currentUserContact)}
                    className={`rounded-lg border px-2 py-1 text-[11px] font-semibold transition-colors ${
                      emailConfig.supportName.trim().toLowerCase() === currentUserContact.name.toLowerCase() &&
                      emailConfig.supportInfo.trim().toLowerCase() === currentUserContact.info.toLowerCase()
                        ? 'border-[#2F6FA8] bg-[#2F6FA8] text-white'
                        : 'border-gray-200 bg-white text-gray-700 hover:bg-gray-100'
                    }`}
                  >
                    Dùng thông tin của tôi
                  </button>
                )}

                {recentSupportContacts.map((contact) => {
                  const isActive =
                    emailConfig.supportName.trim().toLowerCase() === contact.name.toLowerCase() &&
                    emailConfig.supportInfo.trim().toLowerCase() === contact.info.toLowerCase()

                  return (
                    <div
                      key={`${contact.name}-${contact.info}`}
                      className={`inline-flex items-center overflow-hidden rounded-lg border text-[11px] transition-colors ${
                        isActive
                          ? 'border-[#2F6FA8] bg-blue-50 text-[#001D3D]'
                          : 'border-gray-200 bg-white text-gray-700'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => onSelectSupportContact?.(contact)}
                        className="px-2 py-1 font-medium hover:bg-gray-100/70"
                        title={contact.info ? `${contact.name} · ${contact.info}` : contact.name}
                      >
                        <span className="font-semibold">{contact.name || contact.info}</span>
                        {contact.name && contact.info ? (
                          <span className="ml-1 text-gray-500">· {contact.info}</span>
                        ) : null}
                      </button>
                      {onRemoveSupportContact && (
                        <button
                          type="button"
                          aria-label={`Xóa ${contact.name || contact.info} khỏi danh sách gần đây`}
                          onClick={() => onRemoveSupportContact(contact)}
                          className="border-l border-gray-200/80 px-1.5 py-1 text-gray-400 hover:bg-rose-50 hover:text-rose-600"
                        >
                          <X size={11} />
                        </button>
                      )}
                    </div>
                  )
                })}
              </div>
            )}
          </div>
        )}
      </section>
    </div>
  )
}
