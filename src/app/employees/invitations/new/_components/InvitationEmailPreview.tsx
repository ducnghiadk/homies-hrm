'use client'

import { ArrowRight, Clock3, Eye, MapPin, ShieldCheck, Sparkles } from 'lucide-react'
import { mockPositions, mockStores, type Store } from '@/lib/mock-data'
import { EmployeeService } from '@/lib/services/employee-service'
import {
  formatProbationSalarySummary,
  formatSalaryWithUnit,
  formatStoreDisplayName,
  formatVnd,
  getActiveBaseSalary,
  getEmploymentTypeLabel,
} from './invitation-salary'
import type { InvitationEmailConfig, InvitationFormData } from './invitation-types'

interface InvitationEmailPreviewProps {
  stores: Store[]
  form: InvitationFormData
  emailConfig: InvitationEmailConfig
}

export function InvitationEmailPreview({ stores, form, emailConfig }: InvitationEmailPreviewProps) {
  const positionLabel = mockPositions.find((position) => position.id === form.position_id)?.name || '[Chưa chọn]'
  const matchedStore = stores.find((store) => store.id === form.store_id) || mockStores.find((store) => store.id === form.store_id)
  const storeLabel = matchedStore ? formatStoreDisplayName(matchedStore.name) : '[Chưa chọn]'
  const probationLabel = formatProbationSalarySummary({
    is_probationary: form.is_probationary,
    employee_type: form.employee_type,
    official_salary: form.official_salary,
    hourly_rate: form.hourly_rate,
    probation_salary_mode: form.probation_salary_mode,
    probation_salary_value: form.probation_salary_value,
    probation_end_date: form.probation_end_date,
  })
  const baseSalary = getActiveBaseSalary(form)
  const previewLink = EmployeeService.getInvitationPublicFormUrl('preview-link')
  const deadlineLabel = emailConfig.deadline
    ? new Date(emailConfig.deadline).toLocaleDateString('vi-VN')
    : '[Chưa chọn]'

  return (
    <div className="w-full rounded-2xl border border-gray-200/80 bg-white p-3 shadow-2xs xl:max-h-[calc(100vh-11.5rem)] xl:overflow-y-auto">
      <div className="mb-2.5 flex items-center justify-between gap-2">
        <h3 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[#001D3D]">
          <Eye size={14} className="text-[#2F6FA8]" />
          Xem trước email ứng viên nhận
        </h3>
        <span className="rounded-full bg-gray-100 px-2 py-0.5 text-[10px] font-semibold text-gray-600">
          Live preview
        </span>
      </div>

      <div className="overflow-hidden rounded-xl border border-gray-200 bg-slate-50 text-xs">
        <div className="border-b border-gray-200 bg-white px-3 py-2 space-y-0.5">
          <p className="text-[11px] text-gray-500">
            <span className="font-semibold text-gray-700">Từ:</span> Homies Milk Tea HR &lt;no-reply@homies.vn&gt;
          </p>
          <p className="text-[11px] text-gray-500">
            <span className="font-semibold text-gray-700">Đến:</span> {form.email || '[Chưa nhập email]'}
          </p>
          <p className="border-t border-gray-100 pt-1 text-[11px] font-semibold text-gray-900">
            <span className="font-normal text-gray-500">Tiêu đề:</span> {emailConfig.subject || '(Chưa nhập tiêu đề)'}
          </p>
        </div>

        <div className="bg-[#FFFAF2] p-3 text-gray-800 space-y-3">
          <div className="rounded-xl border border-amber-200 bg-[linear-gradient(135deg,#7c2d12_0%,#b45309_55%,#d97706_100%)] px-4 py-3 text-white">
            <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.2em] text-amber-100">
              <Sparkles size={12} />
              Welcome Onboard
            </div>
            <h4 className="mt-1.5 text-base font-bold leading-snug">
              Thư mời hoàn tất hồ sơ nhận việc tại Homies Milk Tea
            </h4>
          </div>

          <div className="space-y-3 rounded-xl border border-gray-200 bg-white p-3.5">
            <div>
              <p className="text-[13px]">
                Kính gửi <strong className="text-[#001D3D]">{form.full_name || '[Tên ứng viên]'}</strong>,
              </p>
              <p className="mt-1.5 whitespace-pre-line text-xs leading-5 text-gray-600">
                {emailConfig.personalNote || '[Lời nhắn cá nhân từ HR]'}
              </p>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div className="rounded-lg border border-gray-200 bg-gray-50 p-2.5">
                <p className="text-[10px] font-bold uppercase tracking-wider text-gray-500">Vai trò dự kiến</p>
                <p className="mt-1 text-[13px] font-bold text-[#001D3D]">{positionLabel}</p>
                <p className="mt-1 flex items-center gap-1 text-[11px] text-gray-600">
                  <MapPin size={12} className="shrink-0 text-[#2F6FA8]" />
                  <span className="truncate">{storeLabel}</span>
                </p>
              </div>

              <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-2.5">
                <p className="text-[10px] font-bold uppercase tracking-wider text-emerald-700">Hạn hoàn tất</p>
                <p className="mt-1 flex items-center gap-1 font-mono text-[13px] font-bold tabular-nums text-[#001D3D]">
                  <Clock3 size={12} className="shrink-0 text-emerald-600" />
                  {deadlineLabel}
                </p>
                <p className="mt-1 text-[11px] text-gray-600">HR xác nhận ngay sau khi gửi.</p>
              </div>
            </div>

            <div className="rounded-lg border border-gray-200 bg-gray-50/70 p-2.5">
              <p className="text-[10px] font-bold uppercase tracking-wider text-gray-500">Thông tin nhận việc dự kiến</p>
              <div className="mt-2 grid grid-cols-2 gap-2 text-[11px]">
                <div className="rounded-md bg-white px-2.5 py-1.5 border border-gray-100">
                  <span className="block text-gray-500">Bộ phận</span>
                  <strong className="mt-0.5 block text-gray-900">{form.department_name || '[Chưa chọn]'}</strong>
                </div>
                <div className="rounded-md bg-white px-2.5 py-1.5 border border-gray-100">
                  <span className="block text-gray-500">Ngày gia nhập</span>
                  <strong className="mt-0.5 block font-mono tabular-nums text-gray-900">{form.hire_date || '[Chưa chọn]'}</strong>
                </div>
                <div className="rounded-md bg-white px-2.5 py-1.5 border border-gray-100">
                  <span className="block text-gray-500">Hình thức / Cấp bậc</span>
                  <strong className="mt-0.5 block text-gray-900">
                    {getEmploymentTypeLabel(form.employee_type)} · {form.job_level || '[Chưa chọn]'}
                  </strong>
                </div>
                <div className="rounded-md bg-white px-2.5 py-1.5 border border-gray-100">
                  <span className="block text-gray-500">
                    {form.employee_type === 'part_time' ? 'Lương theo giờ' : 'Lương tháng'}
                  </span>
                  <strong className="mt-0.5 block font-mono tabular-nums font-bold text-[#001D3D]">
                    {formatSalaryWithUnit(baseSalary, form.employee_type)}
                  </strong>
                </div>
                <div className="col-span-2 rounded-md bg-white px-2.5 py-1.5 border border-gray-100 flex items-center justify-between">
                  <span className="text-gray-500">Lương KPI dự kiến</span>
                  <strong className="font-mono tabular-nums font-bold text-[#001D3D]">
                    {formatVnd(form.kpi_salary)}
                  </strong>
                </div>
              </div>
            </div>

            <div className="rounded-lg border border-blue-100 bg-[#F4F8FC] p-2.5 text-xs text-gray-700">
              <div className="flex items-center gap-1.5 font-semibold text-[#2F6FA8]">
                <ShieldCheck size={14} />
                Chính sách thử việc
              </div>
              <p className="mt-1 font-mono text-[11px] font-bold tabular-nums text-[#001D3D]">{probationLabel}</p>
              {form.is_probationary && (
                <p className="mt-1 text-[11px] text-gray-500">
                  {form.probation_salary_mode === 'percent_of_official' ? 'Tính theo % lương chính thức' : 'Mức lương cố định'}
                  {form.auto_complete_probation ? ' · Tự động hoàn thành khi đủ điều kiện' : ''}
                </p>
              )}
            </div>

            <div className="pt-1 text-center">
              <a
                href={previewLink}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 rounded-full bg-[#001D3D] px-4 py-2 text-[11px] font-bold uppercase tracking-wider text-white transition-colors hover:bg-[#1D3E61]"
              >
                Hoàn tất thông tin nhận việc
                <ArrowRight size={13} />
              </a>
            </div>

            <div className="rounded-lg bg-gray-50 px-3 py-2 text-[11px] text-gray-500">
              Hỗ trợ: <strong className="text-gray-700">{emailConfig.supportName || '[Chưa nhập]'}</strong> ·{' '}
              <strong className="text-gray-700">{emailConfig.supportInfo || '[Chưa nhập]'}</strong>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
