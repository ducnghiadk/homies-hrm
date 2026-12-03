import test from 'node:test'
import assert from 'node:assert/strict'
import { extractCoordinates, isAllowedMapsUrl, findFirstUrl } from './maps-link.ts'

test('ưu tiên vị trí ghim !3d!4d hơn tâm bản đồ @', () => {
  const url =
    'https://www.google.com/maps/place/Homies/@10.7901,106.6901,17z/data=!3m1!4b1!4m6!3m5!1s0x0:0x0!8m2!3d10.791234!4d106.691234'
  assert.deepEqual(extractCoordinates(url), { lat: 10.791234, lng: 106.691234 })
})

test('đọc @lat,lng khi không có ghim', () => {
  assert.deepEqual(
    extractCoordinates('https://www.google.com/maps/@10.825123,106.764512,15z'),
    { lat: 10.825123, lng: 106.764512 }
  )
})

test('đọc q= và center= (kể cả đã mã hóa %2C)', () => {
  assert.deepEqual(extractCoordinates('https://maps.google.com/?q=10.8,106.7'), { lat: 10.8, lng: 106.7 })
  assert.deepEqual(
    extractCoordinates('https://maps.google.com/maps/api/staticmap?center=10.79%2C106.69&zoom=15'),
    { lat: 10.79, lng: 106.69 }
  )
})

test('đọc chữ thường dạng "lat, lng"', () => {
  assert.deepEqual(extractCoordinates(' 10.825123, 106.764512 '), { lat: 10.825123, lng: 106.764512 })
})

test('không nhận link rút gọn, địa chỉ hay số vô lý', () => {
  assert.equal(extractCoordinates('https://maps.app.goo.gl/AbCdEf123'), null)
  assert.equal(extractCoordinates('8b Nguyễn Đình Chiểu, Quận 1'), null)
  assert.equal(extractCoordinates('95.1234, 200.5678'), null)
})

test('chỉ cho phép link Google Maps qua https', () => {
  assert.equal(isAllowedMapsUrl('https://maps.app.goo.gl/AbCd'), true)
  assert.equal(isAllowedMapsUrl('https://www.google.com/maps/place/x'), true)
  assert.equal(isAllowedMapsUrl('http://maps.app.goo.gl/AbCd'), false)
  assert.equal(isAllowedMapsUrl('https://evil.com/maps.app.goo.gl'), false)
  assert.equal(isAllowedMapsUrl('https://maps.app.goo.gl.evil.com/x'), false)
  assert.equal(isAllowedMapsUrl('https://169.254.169.254/'), false)
  assert.equal(isAllowedMapsUrl('https://user@www.google.com/maps'), false)
})

test('tách link từ đoạn chữ app Google Maps chia sẻ', () => {
  assert.equal(findFirstUrl('Homies Milk Tea\nhttps://maps.app.goo.gl/AbCd?g_st=ic'), 'https://maps.app.goo.gl/AbCd?g_st=ic')
  assert.equal(findFirstUrl('không có link'), null)
})

test('isInVietnam loại tọa độ nước ngoài', async () => {
  const { isInVietnam } = await import('./maps-link.ts')
  assert.equal(isInVietnam({ lat: 10.79, lng: 106.69 }), true)
  assert.equal(isInVietnam({ lat: 21.03, lng: 105.85 }), true)
  assert.equal(isInVietnam({ lat: 37.42, lng: -122.08 }), false)
  assert.equal(isInVietnam({ lat: 1.35, lng: 103.8 }), false)
  assert.equal(isInVietnam(null), false)
})

test('extractPlaceQuery đọc tên địa điểm trong link', async () => {
  const { extractPlaceQuery } = await import('./maps-link.ts')
  assert.equal(
    extractPlaceQuery('https://www.google.com/maps/place/8B+Nguy%E1%BB%85n+%C4%90%C3%ACnh+Chi%E1%BB%83u,+T%C3%A2n+%C4%90%E1%BB%8Bnh/data=!4m2!3m1!1s0x0:0x0'),
    '8B Nguyễn Đình Chiểu, Tân Định'
  )
  assert.equal(extractPlaceQuery('https://maps.google.com/?q=8B+Nguyễn+Đình+Chiểu'), '8B Nguyễn Đình Chiểu')
  assert.equal(extractPlaceQuery('https://maps.google.com/?q=10.8,106.7'), null)
  assert.equal(extractPlaceQuery('https://www.google.com/maps/@10.8,106.7,15z'), null)
})
