import test from 'node:test'
import assert from 'node:assert/strict'
import {
  computeShiftHours,
  ensureShiftTemplatesSeeded,
  findMissingDefaultShiftTemplates,
  DEFAULT_SHIFT_TEMPLATES,
} from './default-shift-templates.ts'

test('tính số giờ ca, kể cả ca qua đêm', () => {
  assert.equal(computeShiftHours('08:30', '12:00'), 3.5)
  assert.equal(computeShiftHours('17:00', '22:00'), 5)
  assert.equal(computeShiftHours('22:00', '01:30'), 3.5)
})

test('máy chủ chưa có mẫu ca: lần lưu đầu giữ lại đủ ca mặc định', () => {
  const seeded = ensureShiftTemplatesSeeded(undefined)
  assert.equal(seeded.length, DEFAULT_SHIFT_TEMPLATES.length)
  assert.deepEqual(seeded.map(t => t.id), ['shift-001', 'shift-002', 'shift-003', 'shift-004'])
  assert.equal(ensureShiftTemplatesSeeded([]).length, 4)
})

test('máy chủ đã có mẫu ca: không tự thêm lại', () => {
  const list = [{ id: 'shift-001', code: 'MORNING' }]
  assert.equal(ensureShiftTemplatesSeeded(list), list)
})

test('tìm ca mặc định còn thiếu theo mã ca hoặc code', () => {
  const missing = findMissingDefaultShiftTemplates([
    { id: 'shift-001', code: 'MORNING' },
    { id: 'custom-1', code: 'noon' },
  ])
  assert.deepEqual(missing.map(t => t.id), ['shift-003', 'shift-004'])
})
