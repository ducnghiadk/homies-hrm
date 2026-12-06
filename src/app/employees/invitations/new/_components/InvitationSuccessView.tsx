'use client'

import { ArrowLeft, ArrowRight, CheckCircle, User, UserPlus, Users } from 'lucide-react'
import AppShell from '@/components/layout/AppShell'
import { mockPositions, mockStores, type Store } from '@/lib/mock-data'
import {
  formatProbationSalarySummary,
  formatSalaryWithUnit,
  formatStoreDisplayName,
  getActiveBaseSalary,
} from './invitation-salary'
import type { CreatedInvitationState, InvitationFormData } from './invitation-types'

interface InvitationSuccessViewProps {
  stores: Store[]
  createdInvitation: CreatedInvitationState
  form: InvitationFormData
  onBack: () => void
  onOpenList: () => void
  onCreateAnother: () => void
}

export function InvitationSuccessView({
  stores,
  createdInvitation,
  form,
  onBack,
  onOpenList,
  onCreateAnother,
}: InvitationSuccessViewProps) {
  const matchedStore = stores.find((store) => store.id === form.store_id) || mockStores.find((store) => store.id === form.store_id)
  const storeName = matchedStore ? formatStoreDisplayName(matchedStore.name) : form.store_id
  const positionName = mockPositions.find((position) => position.id === form.position_id)?.name || form.position_id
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
      <div className="animate-scale-in max-w-2xl mx-auto">
        <button
          onClick={onBack}
          className="flex items-center gap-1 text-sm font-medium text-[#2F6FA8] mb-4 hover:text-[#1D3E61] transition-colors"
        >
          <ArrowLeft size={16} /> Quay lại
        </button>

        <div className="bg-white rounded-2xl shadow-2xs border border-gray-100 p-6 text-center">
          <div className="w-16 h-16 rounded-full mx-auto mb-3 flex items-center justify-center bg-emerald-50">
            <CheckCircle size={32} className="text-emerald-600" />
          </div>

          <h2 className="text-xl font-bold text-[#001D3D] mb-4">
            {createdInvitation.status === 'draft'
              ? 'Đã lưu lời mời ở trạng thái nháp'
              : createdInvitation.send_status === 'sent_success'
                ? 'Đã tạo và gửi lời mời thành công!'
                : 'Đã tạo lời mời, nhưng gửi email chưa thành công'}
          </h2>

          <div className="bg-gray-50/70 rounded-xl border border-gray-100 p-4 text-left mb-5">
            <div className="flex items-center gap-3 mb-3">
              <div className="w-10 h-10 rounded-full bg-blue-50 flex items-center justify-center">
                <User size={20} className="text-[#2F6FA8]" />
              </div>
              <div>
                <p className="font-semibold text-[#001D3D]">{createdInvitation.full_name}</p>
                <p className="text-xs font-mono text-gray-500">{createdInvitation.id} · {createdInvitation.email}</p>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2.5 text-xs">
              <div className="bg-white rounded-lg p-2.5 border border-gray-100">
                <p className="text-gray-500">Ngày gia nhập</p>
                <p className="mt-0.5 font-mono font-semibold tabular-nums text-gray-900">{form.hire_date}</p>
              </div>
              <div className="bg-white rounded-lg p-2.5 border border-gray-100">
                <p className="text-gray-500">Chi nhánh</p>
                <p className="mt-0.5 font-semibold text-gray-900">{storeName}</p>
              </div>
              <div className="bg-white rounded-lg p-2.5 border border-gray-100">
                <p className="text-gray-500">Vị trí · Bộ phận</p>
                <p className="mt-0.5 font-semibold text-gray-900">{positionName} · {form.department_name}</p>
              </div>
              <div className="bg-white rounded-lg p-2.5 border border-gray-100">
                <p className="text-gray-500">{form.employee_type === 'part_time' ? 'Lương theo giờ' : 'Lương tháng'}</p>
                <p className="mt-0.5 font-mono font-bold tabular-nums text-[#001D3D]">
                  {formatSalaryWithUnit(baseSalary, form.employee_type)}
                </p>
              </div>
              <div className="bg-white rounded-lg p-2.5 border border-gray-100 col-span-2">
                <p className="text-gray-500">Thử việc</p>
                <p className="mt-0.5 font-mono font-semibold tabular-nums text-gray-900">{probationSummary}</p>
              </div>
            </div>
          </div>

          {createdInvitation.status === 'draft' ? (
            <div className="bg-amber-50 border border-amber-200 rounded-xl p-3.5 mb-5 text-left">
              <p className="font-semibold text-amber-900 text-sm mb-1 flex items-center gap-1.5">
                <ArrowRight size={15} /> Trạng thái hiện tại
              </p>
              <ul className="text-xs text-amber-800 space-y-1">
                <li>• Lời mời đã được lưu nhưng chưa gửi email cho ứng viên</li>
                <li>• Vào danh sách lời mời để kiểm tra lại preview rồi bấm gửi khi sẵn sàng</li>
              </ul>
            </div>
          ) : createdInvitation.send_status === 'sent_success' ? (
            <div className="bg-blue-50 border border-blue-200 rounded-xl p-3.5 mb-5 text-left">
              <p className="font-semibold text-blue-900 text-sm mb-1 flex items-center gap-1.5">
                <ArrowRight size={15} /> Bước tiếp theo
              </p>
              <ul className="text-xs text-blue-800 space-y-1">
                <li>• Ứng viên đã có thể mở link và tự điền hồ sơ</li>
                <li>• Theo dõi tab Chờ duyệt khi ứng viên hoàn tất thông tin</li>
                <li>• Duyệt hoặc yêu cầu bổ sung trước khi tạo nhân viên chính thức</li>
              </ul>
            </div>
          ) : (
            <div className="bg-rose-50 border border-rose-200 rounded-xl p-3.5 mb-5 text-left">
              <p className="font-semibold text-rose-900 text-sm mb-1 flex items-center gap-1.5">
                <ArrowRight size={15} /> Cần xử lý tiếp
              </p>
              <ul className="text-xs text-rose-800 space-y-1">
                <li>• Lời mời đã được tạo nhưng email chưa gửi được</li>
                <li>• Vào danh sách lời mời để kiểm tra lỗi và bấm gửi lại</li>
                <li>• Không cần chờ email: ở danh sách lời mời bấm &quot;Sao chép link&quot; rồi gửi cho ứng viên qua Zalo</li>
                {createdInvitation.last_send_error && (
                  <li>• Lý do gần nhất: {createdInvitation.last_send_error}</li>
                )}
              </ul>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <button
              onClick={onCreateAnother}
              className="py-2.5 px-4 bg-white border border-gray-200 text-gray-700 rounded-xl text-sm font-semibold hover:bg-gray-50 transition-colors flex items-center justify-center gap-2"
            >
              <UserPlus size={16} /> Tạo lời mời khác
            </button>
            <button
              onClick={onOpenList}
              className="py-2.5 px-4 bg-[#2F6FA8] text-white rounded-xl text-sm font-semibold hover:bg-[#1D3E61] transition-colors flex items-center justify-center gap-2"
            >
              <Users size={16} /> Về danh sách lời mời
            </button>
          </div>
        </div>
      </div>
    </AppShell>
  )
}
