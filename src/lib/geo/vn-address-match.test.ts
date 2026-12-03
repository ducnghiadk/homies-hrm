import test from 'node:test'
import assert from 'node:assert/strict'
import { matchVietnamAddress, normalizeAreaName } from './vn-address-match.ts'

const provinces = [
  {
    id: 'hcm',
    name: 'TP. Hồ Chí Minh',
    districts: [
      { id: 'thu-duc', name: 'TP. Thủ Đức', wards: ['Phường Phước Long A', 'Phường Phước Long B'] },
      { id: 'q1', name: 'Quận 1', wards: ['Phường Bến Nghé', 'Phường Tân Định'] },
      { id: 'q3', name: 'Quận 3', wards: ['Phường 1', 'Phường 2'] },
    ],
  },
  { id: 'hn', name: 'TP. Hà Nội', districts: [{ id: 'hk', name: 'Quận Hoàn Kiếm', wards: ['Phường Hàng Bạc'] }] },
]

test('bỏ dấu và tiền tố hành chính', () => {
  assert.deepEqual(normalizeAreaName('Thành phố Hồ Chí Minh'), { type: 'tp', core: 'ho chi minh' })
  assert.deepEqual(normalizeAreaName('TP. Thủ Đức'), { type: 'tp', core: 'thu duc' })
  assert.deepEqual(normalizeAreaName('Phường 01'), { type: 'phuong', core: '1' })
})

test('ghép đủ tỉnh, quận, phường từ tên bản đồ', () => {
  const r = matchVietnamAddress(
    { street: '49 Hồ Bá Phấn', areaNames: ['Phường Phước Long A', 'Thành phố Thủ Đức', 'Thành phố Hồ Chí Minh'] },
    provinces
  )
  assert.deepEqual(r, { provinceId: 'hcm', districtId: 'thu-duc', wardName: 'Phường Phước Long A', street: '49 Hồ Bá Phấn' })
})

test('Phường 1 không bị nhầm thành Quận 1', () => {
  const r = matchVietnamAddress({ areaNames: ['Phường 1', 'Quận 3', 'Hồ Chí Minh'] }, provinces)
  assert.equal(r.districtId, 'q3')
  assert.equal(r.wardName, 'Phường 1')
})

test('thiếu trong danh sách thì để trống phần đó', () => {
  const r = matchVietnamAddress({ areaNames: ['Phường 12', 'Quận 5', 'Thành phố Hồ Chí Minh'] }, provinces)
  assert.deepEqual(r, { provinceId: 'hcm', districtId: null, wardName: null, street: '' })
  assert.equal(matchVietnamAddress({ areaNames: ['Tỉnh Cà Mau'] }, provinces).provinceId, null)
})
