export const ROLE_OPTIONS = [
  { value: 'employee', label: 'Nhân viên' },
  { value: 'shift_leader', label: 'Trưởng ca' },
  { value: 'store_manager', label: 'Quản lý cửa hàng' },
]

export const LEGACY_DEFAULT_EMAIL_PERSONAL_NOTE =
  'Chúng tôi rất ấn tượng với hồ sơ của bạn và mong muốn bạn đồng hành cùng đội ngũ Homies.'

export const EMAIL_NOTE_TEMPLATES = [
  {
    id: 'standard_fb',
    label: 'Chuẩn F&B đầy đủ',
    content: [
      'Chúc mừng bạn đã vượt qua vòng tuyển chọn! Homies Milk Tea rất vui được chào đón bạn gia nhập đội ngũ cửa hàng.',
      '',
      'Để bộ phận nhân sự hoàn tất hồ sơ nhận việc đúng lịch, bạn vui lòng chuẩn bị sẵn các thông tin sau trước khi bấm vào đường dẫn bên dưới:',
      '• Ảnh chụp CCCD 2 mặt rõ nét (còn hạn sử dụng)',
      '• Số tài khoản ngân hàng chính chủ để nhận lương',
      '• Size áo đồng phục & thông tin người liên hệ khẩn cấp',
      '',
      'Sau khi bạn gửi thông tin, quản lý cửa hàng và bộ phận nhân sự sẽ xác nhận lại lịch nhận ca và hướng dẫn buổi đầu tiên.',
    ].join('\n'),
  },
  {
    id: 'friendly_parttime',
    label: 'Thân thiện (Part-time)',
    content: [
      'Chào mừng bạn đến với gia đình Homies Milk Tea! Team cửa hàng rất háo hức được làm việc cùng bạn trong thời gian tới.',
      '',
      'Bạn dành 2 phút bấm nút bên dưới để điền hồ sơ nhận việc nhé (chuẩn bị sẵn ảnh CCCD 2 mặt, số tài khoản ngân hàng chính chủ và size áo đồng phục). Xong xuôi tụi mình sẽ xếp ca và gửi lịch làm tuần đầu cho bạn ngay!',
    ].join('\n'),
  },
  {
    id: 'concise',
    label: 'Ngắn gọn',
    content: [
      'Chúc mừng bạn đã trúng tuyển vị trí tại Homies Milk Tea. Vui lòng chuẩn bị ảnh CCCD 2 mặt và số tài khoản ngân hàng chính chủ rồi hoàn tất hồ sơ theo nút bên dưới trước thời hạn.',
    ].join('\n'),
  },
] as const

export const DEFAULT_EMAIL_SUBJECT = '[Homies Milk Tea] Thư mời nhận việc và hoàn tất hồ sơ nhân sự'
export const DEFAULT_EMAIL_PERSONAL_NOTE = EMAIL_NOTE_TEMPLATES[0].content
export const DEFAULT_EMAIL_SUPPORT_NAME = ''
export const DEFAULT_EMAIL_SUPPORT_INFO = ''

export function getDefaultEmailDeadline() {
  const date = new Date()
  date.setDate(date.getDate() + 3)
  return date.toISOString().split('T')[0]
}
