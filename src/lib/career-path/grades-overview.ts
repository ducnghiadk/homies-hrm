// Tóm tắt dễ đọc cho tab "Bậc & lương" trong Cài đặt lộ trình (chỉ để hiển thị, không đổi cách tính).
import type { CareerGradeCode, CareerGradeConfig, CareerPathSettings } from './settings.ts'

/** Cộng lương/giờ so với T0 = cộng dồn "cộng thêm so với bậc liền trước" (giống pay.ts). */
export function hourlyTotalUpTo(settings: CareerPathSettings, code: CareerGradeCode): number {
  let sum = 0
  for (const g of settings.grades) {
    sum += Number(g.hourly_step_vnd) || 0
    if (g.code === code) break
  }
  return sum
}

export interface GradeChecklistItem {
  code: CareerGradeCode
  label: string
  done: boolean
}

const hasSkillRequirement = (g: CareerGradeConfig) => {
  const r = g.requirement
  return r.common_required || [r.main_min_level, r.support_min_level, r.second_min_level, r.advanced_min_level].some((v) => v !== null)
}

/**
 * Danh sách việc cần điền ở tab "Bậc & lương".
 * G1 không bắt buộc cộng lương (là mốc gốc). Full-time cộng cố định chỉ cần khi chọn cách "Cố định mỗi tháng".
 */
export function gradeSetupChecklist(settings: CareerPathSettings): GradeChecklistItem[] {
  const items: GradeChecklistItem[] = []
  for (const g of settings.grades) {
    if (g.code === 'T0') continue
    items.push({ code: g.code, label: `${g.code}: số tháng và số giờ tối thiểu`, done: g.min_months > 0 && g.min_hours > 0 })
    if (g.code !== 'G1') {
      items.push({ code: g.code, label: `${g.code}: lương giờ cộng thêm (Part-time)`, done: g.hourly_step_vnd > 0 })
      if (settings.ft_pay_method === 'fixed_monthly') {
        items.push({ code: g.code, label: `${g.code}: tiền cộng mỗi tháng (Full-time)`, done: g.ft_monthly_vs_g1_vnd > 0 })
      }
    }
    items.push({ code: g.code, label: `${g.code}: kỹ năng cần đạt`, done: hasSkillRequirement(g) })
  }
  return items
}

const vnd = (n: number) => `${Math.round(n).toLocaleString('vi-VN')}đ`

const LEVEL_SHORT: Record<number, string> = { 0: 'mức 0', 1: 'mức 1', 2: 'mức 2', 3: 'mức 3' }

/** Một câu tóm tắt cho mỗi bậc, ví dụ: "Làm ít nhất 2 tháng và 240 giờ · Việc chính mức 3 · ... → Part-time +3.500đ/giờ". */
export function describeGrade(settings: CareerPathSettings, g: CareerGradeConfig): string {
  if (g.code === 'T0') return 'Bậc khởi đầu khi mới vào làm. Không cần điều kiện, chưa cộng lương.'
  const parts: string[] = []
  parts.push(g.min_months > 0 || g.min_hours > 0
    ? `Làm ít nhất ${g.min_months || '?'} tháng và ${g.min_hours || '?'} giờ`
    : 'Chưa nhập số tháng, số giờ')
  const r = g.requirement
  const skills: string[] = []
  if (r.main_min_level !== null) skills.push(`việc chính ${LEVEL_SHORT[r.main_min_level]}`)
  if (r.support_min_level !== null) skills.push(`phụ giúp vị trí kia ${LEVEL_SHORT[r.support_min_level]}`)
  if (r.second_min_level !== null) skills.push(`vị trí thứ hai ${LEVEL_SHORT[r.second_min_level]}`)
  if (r.advanced_min_level !== null) skills.push(`nâng cao ${LEVEL_SHORT[r.advanced_min_level]}`)
  if (r.common_required) skills.push('đạt SOP / ATTP')
  parts.push(skills.length ? `Kỹ năng: ${skills.join(', ')}` : 'Chưa chọn kỹ năng cần đạt')

  const pay: string[] = []
  const hourly = hourlyTotalUpTo(settings, g.code)
  pay.push(hourly > 0 ? `Part-time +${vnd(hourly)}/giờ so với T0` : 'Part-time chưa cộng')
  if (settings.ft_pay_method === 'fixed_monthly') {
    pay.push(g.ft_monthly_vs_g1_vnd > 0 ? `Full-time +${vnd(g.ft_monthly_vs_g1_vnd)}/tháng so với G1` : 'Full-time chưa cộng')
  } else {
    pay.push('Full-time cộng theo giờ như Part-time')
  }
  return `${parts.join(' · ')} → ${pay.join(', ')}.`
}
