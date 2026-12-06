import type { ProbationSalaryMode } from '@/lib/mock-data-employee-ext'

export const DEFAULT_PROBATION_PERCENT = '85'

/** Strip all non-digits and leading zeros while keeping single '0'. */
export function sanitizeNumericInput(raw: string): string {
  const digits = raw.replace(/\D/g, '')
  if (!digits) return ''
  return digits.replace(/^0+(?=\d)/, '')
}

/** Format an integer string/number with Vietnamese dot thousand separators (e.g. 5500000 -> 5.500.000). */
export function formatNumberWithDots(raw: string | number | undefined | null): string {
  if (raw === undefined || raw === null || raw === '') return ''
  const cleaned = sanitizeNumericInput(String(raw))
  if (!cleaned) return ''
  return cleaned.replace(/\B(?=(\d{3})+(?!\d))/g, '.')
}

/** Format a numeric salary value as Vietnamese Dong with dot thousand separators. */
export function formatVnd(value: string | number | undefined | null): string {
  const num = Number(sanitizeNumericInput(String(value ?? '')) || 0)
  const rounded = Math.max(0, Math.round(num))
  return `${formatNumberWithDots(rounded) || '0'} đ`
}

/** Resolve active base salary depending on employment type (hourly for part_time, monthly for full_time). */
export function getActiveBaseSalary(input: {
  employee_type?: string
  official_salary?: string | number
  hourly_rate?: string | number
}): number {
  const raw = input.employee_type === 'part_time' ? input.hourly_rate : input.official_salary
  return Number(sanitizeNumericInput(String(raw ?? '')) || 0)
}

/** Format salary with unit suffix (`đ/giờ` for part_time, `đ/tháng` for full_time). */
export function formatSalaryWithUnit(
  value: string | number | undefined | null,
  employeeType?: string,
): string {
  const formatted = formatVnd(value)
  if (employeeType === 'part_time') return `${formatted}/giờ`
  if (employeeType === 'full_time') return `${formatted}/tháng`
  return formatted
}

/** Compute the actual VND probation amount from base salary, mode, and input value. */
export function computeProbationSalaryAmount(
  baseSalary: string | number | undefined,
  mode: ProbationSalaryMode | undefined,
  value: string | number | undefined,
): number {
  const base = Number(sanitizeNumericInput(String(baseSalary ?? '')) || 0)
  const val = Number(sanitizeNumericInput(String(value ?? '')) || 0)
  if (mode === 'percent_of_official') {
    return base > 0 && val > 0 ? Math.round((base * val) / 100) : 0
  }
  return Math.max(0, Math.round(val))
}

/** Convert probation salary value cleanly when toggling between % and fixed amount modes. */
export function convertProbationValueOnModeChange(
  baseSalary: string | number | undefined,
  nextMode: ProbationSalaryMode,
  currentValue: string | number | undefined,
): string {
  const base = Number(sanitizeNumericInput(String(baseSalary ?? '')) || 0)
  const current = Number(sanitizeNumericInput(String(currentValue ?? '')) || 0)

  if (nextMode === 'percent_of_official') {
    if (current >= 1 && current <= 100) {
      return String(Math.round(current))
    }
    if (base > 0 && current > 0) {
      return String(Math.min(100, Math.max(1, Math.round((current / base) * 100))))
    }
    return DEFAULT_PROBATION_PERCENT
  }

  if (current >= 1 && current <= 100 && base > 0) {
    return String(Math.round((base * current) / 100))
  }
  if (current > 100) {
    return String(Math.round(current))
  }
  if (base > 0) {
    return String(Math.round(base * 0.85))
  }
  return ''
}

/** Validate probation salary input according to the selected mode. */
export function validateProbationSalaryValue(
  mode: ProbationSalaryMode | undefined,
  rawValue: string | number | undefined,
): string | undefined {
  const num = Number(sanitizeNumericInput(String(rawValue ?? '')))
  if (mode === 'percent_of_official') {
    if (!num || num < 1 || num > 100) {
      return 'Tỷ lệ lương thử việc phải từ 1% đến 100%'
    }
    return undefined
  }
  if (!num || num <= 0) {
    return 'Vui lòng nhập mức lương thử việc'
  }
  return undefined
}

/** Format human-readable probation salary summary for email previews, emails, and success cards. */
export function formatProbationSalarySummary(input: {
  is_probationary?: boolean
  employee_type?: string
  official_salary?: string | number
  hourly_rate?: string | number
  probation_salary_mode?: ProbationSalaryMode
  probation_salary_value?: string | number
  probation_end_date?: string
}): string {
  if (!input.is_probationary) {
    return 'Không áp dụng thử việc'
  }

  const endText = input.probation_end_date ? ` · đến ${input.probation_end_date}` : ''
  const unitSuffix = input.employee_type === 'part_time' ? '/giờ' : input.employee_type === 'full_time' ? '/tháng' : ''
  const baseSalary = getActiveBaseSalary(input)

  if (input.probation_salary_mode === 'percent_of_official') {
    const pct = Number(sanitizeNumericInput(String(input.probation_salary_value ?? '')))
    const amount = computeProbationSalaryAmount(baseSalary, 'percent_of_official', pct)
    const amountText = amount > 0 ? ` (${formatVnd(amount)}${unitSuffix})` : ''
    return `${pct}% lương chính thức${amountText}${endText}`
  }

  return `${formatVnd(input.probation_salary_value)}${unitSuffix}${endText}`
}

/** Remove brand prefix from store display names for concise dropdowns and previews. */
export function formatStoreDisplayName(name?: string | null): string {
  return (name || '').replace(/^Homies Milk Tea\s*-\s*/i, '').trim()
}

/** Map internal employment type code to a clean Vietnamese label. */
export function getEmploymentTypeLabel(type?: string): string {
  switch (type) {
    case 'full_time':
      return 'Full-time'
    case 'part_time':
      return 'Part-time'
    case 'seasonal':
      return 'Thời vụ'
    case 'intern':
      return 'Thực tập'
    default:
      return '[Chưa chọn]'
  }
}
