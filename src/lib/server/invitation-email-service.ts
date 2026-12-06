import nodemailer from 'nodemailer'
import type { EmployeeInvitation } from '@/lib/mock-data-employee-ext'
import { mockPositions, mockStores } from '@/lib/mock-data'
import {
  formatProbationSalarySummary,
  formatVnd,
} from '@/app/employees/invitations/new/_components/invitation-salary'
import { DEFAULT_EMAIL_PERSONAL_NOTE } from '@/app/employees/invitations/new/_components/invitation-constants'
import { getSmtpEmailConfig, validateSmtpEmailConfig } from './email-config'

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

export interface SendInvitationEmailInput {
  /** Mã link bí mật của lời mời trên máy chủ; link trong email chỉ dùng mã này. */
  token: string
  /** Tên chi nhánh đọc từ máy chủ (gồm cả quán mới thêm). */
  storeName?: string
  /** Địa chỉ trang web dùng làm link khi chưa cài APP_BASE_URL. */
  fallbackAppBaseUrl?: string
  invitation: Pick<
    EmployeeInvitation,
    'id' | 'full_name' | 'email' | 'store_id' | 'position_id' | 'email_subject' | 'email_personal_note' | 'email_deadline' | 'email_support_name' | 'email_support_info' | 'hire_date' | 'department_name' | 'employee_type' | 'job_level' | 'official_salary' | 'kpi_salary' | 'is_probationary' | 'probation_end_date' | 'probation_salary_mode' | 'probation_salary_value'
  >
}

function resolveStoreLabel(storeId: string, storeName?: string) {
  const name = storeName || mockStores.find((store) => store.id === storeId)?.name || storeId
  return name.replace('Homies Milk Tea - ', '')
}

/** Đổi lỗi kỹ thuật khi gửi mail thành câu dễ hiểu cho người quản lý. */
export function describeEmailSendError(message: string) {
  const text = message.toLowerCase()
  if (text.includes('invalid login') || text.includes('username and password not accepted') || text.includes('535') || text.includes('badcredentials')) {
    return 'Gmail từ chối đăng nhập: SMTP_USER hoặc SMTP_PASS (mật khẩu ứng dụng 16 ký tự) trên Vercel chưa đúng.'
  }
  if (text.includes('timeout') || text.includes('econnrefused') || text.includes('enotfound') || text.includes('econnection')) {
    return 'Không kết nối được máy chủ gửi mail. Kiểm tra SMTP_HOST (smtp.gmail.com) và SMTP_PORT (587) trên Vercel.'
  }
  if (text.includes('recipient') || text.includes('550') || text.includes('553')) {
    return 'Địa chỉ email người nhận không hợp lệ hoặc bị từ chối. Kiểm tra lại email ứng viên.'
  }
  return `Gửi email chưa thành công: ${message}`
}

function buildFormUrl(appBaseUrl: string, token: string) {
  return `${appBaseUrl.replace(/\/$/, '')}/employees/invitations/form?token=${encodeURIComponent(token)}`
}

function formatSalaryLine(invitation: SendInvitationEmailInput['invitation'] & { hourly_rate?: number }) {
  if (invitation.employee_type === 'part_time') {
    return `Lương theo giờ: ${formatVnd(invitation.hourly_rate)}/giờ`
  }
  return `Lương tháng: ${formatVnd(invitation.official_salary)}`
}

function formatEmployeeType(type?: string) {
  if (type === 'part_time') return 'Bán thời gian (Part-time)'
  if (type === 'full_time') return 'Toàn thời gian (Full-time)'
  return 'Chưa thiết lập'
}

function buildInvitationEmailHtml(invitation: SendInvitationEmailInput['invitation'] & { hourly_rate?: number }, appBaseUrl: string, token: string, expiresAt?: string, storeName?: string) {
  const storeLabel = resolveStoreLabel(invitation.store_id, storeName)
  const positionLabel = mockPositions.find((position) => position.id === invitation.position_id)?.name || invitation.position_id
  const shareUrl = buildFormUrl(appBaseUrl, token)
  const expiryLine = expiresAt ? `<div><strong>Link dùng được đến:</strong> ${new Date(expiresAt).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' })}</div>` : ''
  const probationSummary = formatProbationSalarySummary({
    is_probationary: invitation.is_probationary,
    employee_type: invitation.employee_type,
    official_salary: invitation.official_salary,
    hourly_rate: invitation.hourly_rate,
    probation_salary_mode: invitation.probation_salary_mode,
    probation_salary_value: invitation.probation_salary_value,
    probation_end_date: invitation.probation_end_date,
  })

  return `
    <div style="font-family: Arial, sans-serif; background:#f8fafc; padding:24px; color:#1f2937;">
      <div style="max-width:640px; margin:0 auto; background:#ffffff; border:1px solid #e5e7eb; border-radius:16px; overflow:hidden;">
        <div style="padding:20px; background:#fff7ed; border-bottom:1px solid #fde68a; text-align:center;">
          <div style="font-size:12px; font-weight:700; letter-spacing:.08em; text-transform:uppercase; color:#b45309;">Homies Milk Tea</div>
          <h1 style="margin:8px 0 0; font-size:20px; color:#111827;">Thư mời hoàn tất hồ sơ nhận việc</h1>
        </div>
        <div style="padding:24px; line-height:1.7;">
          <p>Kính gửi <strong>${escapeHtml(invitation.full_name || 'Ứng viên')}</strong>,</p>
          <p style="white-space: pre-line; margin: 12px 0;">${escapeHtml(invitation.email_personal_note || DEFAULT_EMAIL_PERSONAL_NOTE)}</p>
          <div style="background:#f9fafb; border:1px solid #e5e7eb; border-radius:12px; padding:16px; margin:16px 0;">
            <div><strong>Vị trí dự kiến:</strong> ${positionLabel}</div>
            <div><strong>Chi nhánh dự kiến:</strong> ${storeLabel}</div>
            <div><strong>Bộ phận:</strong> ${invitation.department_name || 'Chưa thiết lập'}</div>
            <div><strong>Ngày gia nhập:</strong> ${invitation.hire_date || 'Chưa thiết lập'}</div>
            <div><strong>Hình thức:</strong> ${formatEmployeeType(invitation.employee_type)}</div>
            <div><strong>${formatSalaryLine(invitation).split(': ')[0]}:</strong> ${formatSalaryLine(invitation).split(': ')[1]}</div>
            <div><strong>Lương KPI:</strong> ${formatVnd(invitation.kpi_salary)}</div>
            <div><strong>Thử việc:</strong> ${probationSummary}</div>
            <div><strong>Hạn hoàn tất hồ sơ:</strong> ${invitation.email_deadline || 'Chưa thiết lập'}</div>
            ${expiryLine}
          </div>
          <p>Vui lòng hoàn tất thông tin nhận việc theo liên kết bên dưới để bộ phận nhân sự tiếp tục xác nhận hồ sơ của bạn.</p>
          <div style="text-align:center; margin:24px 0;">
            <a href="${shareUrl}" style="display:inline-block; background:#0ea5e9; color:#ffffff; text-decoration:none; padding:12px 20px; border-radius:10px; font-weight:700;">
              Hoàn tất thông tin nhận việc
            </a>
          </div>
          <p>Nếu cần hỗ trợ, vui lòng liên hệ <strong>${invitation.email_support_name || 'Bộ phận HR'}</strong> - ${invitation.email_support_info || 'Chưa thiết lập thông tin liên hệ'}.</p>
          <p style="font-size:12px; color:#6b7280; margin-top:24px;">
            Lưu ý: Đây chưa phải là xác nhận trở thành nhân viên chính thức. Sau khi bạn gửi hồ sơ, HR sẽ xem xét và phản hồi lại.
          </p>
        </div>
      </div>
    </div>
  `
}

export async function sendInvitationEmail(input: SendInvitationEmailInput & { invitation: { hourly_rate?: number }; expiresAt?: string }) {
  const config = getSmtpEmailConfig()
  if (!config.appBaseUrl && input.fallbackAppBaseUrl) config.appBaseUrl = input.fallbackAppBaseUrl
  const validation = validateSmtpEmailConfig(config)

  if (!validation.ok) {
    return {
      ok: false as const,
      error: `Máy chủ chưa cài email gửi thư (thiếu ${validation.missing.join(', ')} trong Vercel > Settings > Environment Variables). Trong lúc chờ, bấm "Sao chép link" ở danh sách lời mời và gửi link cho ứng viên qua Zalo.`,
    }
  }

  const transporter = nodemailer.createTransport({
    host: config.host,
    port: config.port,
    secure: config.secure,
    auth: {
      user: config.user,
      pass: config.pass,
    },
  })

  const probationSummary = formatProbationSalarySummary({
    is_probationary: input.invitation.is_probationary,
    employee_type: input.invitation.employee_type,
    official_salary: input.invitation.official_salary,
    hourly_rate: input.invitation.hourly_rate,
    probation_salary_mode: input.invitation.probation_salary_mode,
    probation_salary_value: input.invitation.probation_salary_value,
    probation_end_date: input.invitation.probation_end_date,
  })
  const html = buildInvitationEmailHtml(input.invitation, config.appBaseUrl, input.token, input.expiresAt, input.storeName)
  const text = [
    `Kính gửi ${input.invitation.full_name || 'Ứng viên'},`,
    '',
    input.invitation.email_personal_note || DEFAULT_EMAIL_PERSONAL_NOTE,
    '',
    `Vị trí dự kiến: ${mockPositions.find((position) => position.id === input.invitation.position_id)?.name || input.invitation.position_id}`,
    `Chi nhánh dự kiến: ${resolveStoreLabel(input.invitation.store_id, input.storeName)}`,
    `Bộ phận: ${input.invitation.department_name || 'Chưa thiết lập'}`,
    `Ngày gia nhập: ${input.invitation.hire_date || 'Chưa thiết lập'}`,
    `Hình thức: ${formatEmployeeType(input.invitation.employee_type)}`,
    formatSalaryLine(input.invitation),
    `Lương KPI: ${formatVnd(input.invitation.kpi_salary)}`,
    `Thử việc: ${probationSummary}`,
    `Hạn hoàn tất hồ sơ: ${input.invitation.email_deadline || 'Chưa thiết lập'}`,
    '',
    `Link hoàn tất hồ sơ: ${buildFormUrl(config.appBaseUrl, input.token)}`,
    input.expiresAt ? `Link dùng được đến: ${new Date(input.expiresAt).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' })}` : '',
    '',
    `Liên hệ hỗ trợ: ${input.invitation.email_support_name || 'Bộ phận HR'} - ${input.invitation.email_support_info || 'Chưa thiết lập thông tin liên hệ'}`,
  ].join('\n')

  try {
    await transporter.sendMail({
      from: config.from,
      to: input.invitation.email,
      subject: input.invitation.email_subject || '[Homies Milk Tea] Thư mời nhận việc và hoàn tất hồ sơ',
      text,
      html,
      replyTo: config.user,
    })

    return { ok: true as const }
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Không thể gửi email qua Gmail SMTP.'
    console.error('[invitations/send] Gửi email lỗi:', message)
    return {
      ok: false as const,
      error: describeEmailSendError(message),
    }
  }
}
