import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  mapServerEmployeeToPayrollRow,
  resolveEmploymentType,
  sanitizePayrollProfilePatch,
} from './server-employee-payroll.ts'

test('hình thức làm việc lấy từ hồ sơ, hồ sơ cũ suy theo lương tháng', () => {
  assert.equal(resolveEmploymentType({ employee_type: 'part_time', base_salary: 6600000 }), 'part_time')
  assert.equal(resolveEmploymentType({ employee_type: 'full_time', base_salary: 0 }), 'full_time')
  assert.equal(resolveEmploymentType({ base_salary: 6600000 }), 'full_time')
  assert.equal(resolveEmploymentType({ base_salary: 0 }), 'part_time')
})

test('bán thời gian dùng đơn giá giờ, toàn thời gian dùng lương tháng', () => {
  const pt = mapServerEmployeeToPayrollRow({ id: 'emp-1', employee_type: 'part_time', hourly_rate: 20000, base_salary: 0, status: 'active', role: 'employee' })
  assert.equal(pt.loai_hop_dong, 'ban_thoi_gian')
  assert.equal(pt.muc_luong_co_ban, 20000)
  assert.equal(pt.trang_thai, 'hoat_dong')
  assert.equal(pt.vai_tro, 'nhan_vien')
  assert.equal(pt.tham_gia_bao_hiem, null)

  const ft = mapServerEmployeeToPayrollRow({ id: 'emp-2', employee_type: 'full_time', hourly_rate: 31730, base_salary: 6600000, status: 'resigned', role: 'store_manager' })
  assert.equal(ft.loai_hop_dong, 'toan_thoi_gian')
  assert.equal(ft.muc_luong_co_ban, 6600000)
  assert.equal(ft.trang_thai, 'da_nghi_viec')
  assert.equal(ft.vai_tro, 'quan_ly_cua_hang')
})

test('thông tin thuế / bảo hiểm riêng được mang sang bảng lương', () => {
  const row = mapServerEmployeeToPayrollRow({
    id: 'emp-3', base_salary: 6600000,
    has_insurance: false, dependents_count: 2, pit_contract_term: 'duoi_3_thang', pit_commitment_08: true,
    insurance_salary: 5000000, contract_insurance_allowances: 300000, weekly_rest_days: [3, 1, 9],
  })
  assert.equal(row.tham_gia_bao_hiem, false)
  assert.equal(row.so_nguoi_phu_thuoc, 2)
  assert.deepEqual(row.payroll_profile, {
    has_insurance: false, dependents_count: 2, pit_contract_term: 'duoi_3_thang', pit_commitment_08: true,
    insurance_salary: 5000000, contract_insurance_allowances: 300000, weekly_rest_days: [1, 3],
  })
})

test('ô để trống khi lưu thì xóa giá trị cũ, ô không gửi thì giữ nguyên', () => {
  const out = sanitizePayrollProfilePatch({ insurance_salary: null, dependents_count: 1, pit_contract_term: 'sai', full_name: 'A' })
  assert.deepEqual(out, { insurance_salary: null, dependents_count: 1, pit_contract_term: null })
})
