import { EmployeeService } from '@/lib/services/employee-service'
import { sanitizeNumericInput, validateProbationSalaryValue } from './invitation-salary'
import type { InvitationFormData, InvitationFormErrors } from './invitation-types'

export function validateInvitationForm(form: InvitationFormData): InvitationFormErrors {
  const errors: InvitationFormErrors = {}

  if (!form.full_name.trim()) {
    errors.full_name = 'Vui lòng nhập họ và tên'
  }

  if (!form.email.trim()) {
    errors.email = 'Vui lòng nhập email để gửi lời mời'
  }

  if (form.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email)) {
    errors.email = 'Email không hợp lệ'
  }

  if (form.email && EmployeeService.isInvitationEmailDuplicate(form.email)) {
    errors.email = 'Email đã có lời mời đang chờ xử lý'
  }

  if (form.email && EmployeeService.isEmailDuplicate(form.email)) {
    errors.email = 'Email này đã tồn tại trong danh sách nhân viên'
  }

  if (form.phone && EmployeeService.isInvitationPhoneDuplicate(form.phone)) {
    errors.phone = 'Số điện thoại đã có lời mời đang chờ xử lý'
  }

  if (form.phone && EmployeeService.isPhoneDuplicate(form.phone)) {
    errors.phone = 'Số điện thoại này đã tồn tại trong danh sách nhân viên'
  }

  if (!form.hire_date) {
    errors.hire_date = 'Vui lòng chọn ngày gia nhập'
  }

  if (!form.store_id) {
    errors.store_id = 'Vui lòng chọn cửa hàng'
  }

  if (!form.position_id) {
    errors.position_id = 'Vui lòng chọn vị trí'
  }

  if (!form.department_name.trim()) {
    errors.department_name = 'Vui lòng chọn bộ phận'
  }

  if (form.employee_type !== 'part_time' && form.employee_type !== 'full_time') {
    errors.employee_type = 'Vui lòng chọn Part-time (bán thời gian) hoặc Full-time (toàn thời gian)'
  }

  if (!form.job_level.trim()) {
    errors.job_level = 'Vui lòng chọn level'
  }

  const officialSalaryNum = Number(sanitizeNumericInput(form.official_salary || '') || 0)
  const hourlyRateNum = Number(sanitizeNumericInput(form.hourly_rate || '') || 0)
  const kpiSalaryNum = Number(sanitizeNumericInput(form.kpi_salary || '') || 0)

  if (form.employee_type === 'full_time' && (!form.official_salary || officialSalaryNum <= 0)) {
    errors.official_salary = 'Vui lòng nhập lương tháng cho nhân viên Full-time'
  }

  if (form.employee_type === 'part_time' && (!form.hourly_rate || hourlyRateNum <= 0)) {
    errors.hourly_rate = 'Vui lòng nhập lương theo giờ cho nhân viên Part-time'
  }

  if (kpiSalaryNum < 0) {
    errors.kpi_salary = 'Lương KPI không hợp lệ'
  }

  if (form.is_probationary) {
    if (!form.probation_end_date) {
      errors.probation_end_date = 'Vui lòng chọn ngày kết thúc thử việc'
    }

    const probationError = validateProbationSalaryValue(form.probation_salary_mode, form.probation_salary_value)
    if (probationError) {
      errors.probation_salary_value = probationError
    }
  }

  if (!form.role) {
    errors.role = 'Vui lòng chọn vai trò'
  }

  return errors
}
