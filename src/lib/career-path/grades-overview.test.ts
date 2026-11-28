import test from 'node:test'
import assert from 'node:assert/strict'
import { getDefaultCareerPathSettings } from './settings.ts'
import { applyPlaybookV7Suggestion } from './settings-suggestion.ts'
import { describeGrade, gradeSetupChecklist, hourlyTotalUpTo } from './grades-overview.ts'

test('cài đặt trống: mọi việc ở tab Bậc & lương đều chưa xong', () => {
  const s = getDefaultCareerPathSettings()
  const list = gradeSetupChecklist(s)
  assert.ok(list.length > 0)
  assert.equal(list.filter((i) => i.done).length, 0)
  assert.ok(list.every((i) => i.code !== 'T0'))
  assert.ok(!list.some((i) => i.code === 'G1' && i.label.includes('lương')))
})

test('điền gợi ý Playbook V7: đủ hết, tổng cộng giờ cộng dồn đúng', () => {
  const s = applyPlaybookV7Suggestion(getDefaultCareerPathSettings())
  assert.ok(gradeSetupChecklist(s).every((i) => i.done))
  assert.equal(hourlyTotalUpTo(s, 'G1'), 0)
  assert.equal(hourlyTotalUpTo(s, 'G2'), 1500)
  assert.equal(hourlyTotalUpTo(s, 'G4'), 5000)
  const g2 = s.grades.find((g) => g.code === 'G2')!
  const text = describeGrade(s, g2)
  assert.match(text, /2 tháng và 240 giờ/)
  assert.match(text, /1\.500đ\/giờ/)
})

test('Full-time tính theo giờ thì không cần ô tiền cộng mỗi tháng', () => {
  const s = { ...getDefaultCareerPathSettings(), ft_pay_method: 'hourly_x_hours' as const }
  assert.ok(!gradeSetupChecklist(s).some((i) => i.label.includes('Full-time')))
})
