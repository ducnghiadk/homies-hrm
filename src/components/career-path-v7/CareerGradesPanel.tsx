'use client'

import type { CareerGradeConfig, CareerGradeRequirement, CareerPathSettings, FullTimePayMethod } from '@/lib/career-path/settings'
import { describeGrade, gradeSetupChecklist, hourlyTotalUpTo } from '@/lib/career-path/grades-overview'
import { GRADE_BADGE, cardClass, inputClass } from './career-ui'

interface Props {
  settings: CareerPathSettings
  readOnly: boolean
  onChange: (next: CareerPathSettings) => void
}

type NumField = 'min_months' | 'min_hours' | 'hourly_step_vnd' | 'ft_monthly_vs_g1_vnd'
type LevelField = 'main_min_level' | 'support_min_level' | 'second_min_level' | 'advanced_min_level'

const SKILL_COLUMNS: { key: LevelField; title: string; hint: string }[] = [
  { key: 'main_min_level', title: 'Việc chính của mình', hint: 'VD: Thu ngân làm POS, thanh toán' },
  { key: 'support_min_level', title: 'Phụ giúp vị trí kia', hint: 'VD: Thu ngân chuẩn bị ly, topping' },
  { key: 'second_min_level', title: 'Làm được vị trí thứ hai', hint: 'Tự đứng được cả vị trí còn lại' },
  { key: 'advanced_min_level', title: 'Năng lực nâng cao', hint: 'Phòng lỗi, xử lý sự cố, kèm người' },
]

const LEVELS: { value: number; short: string; long: string }[] = [
  { value: 0, short: 'Mức 0', long: 'Chưa làm được' },
  { value: 1, short: 'Mức 1', long: 'Làm được khi có người kèm' },
  { value: 2, short: 'Mức 2', long: 'Tự làm đúng' },
  { value: 3, short: 'Mức 3', long: 'Thành thạo, kèm được người khác' },
]

const fmt = (n: number) => (n ? n.toLocaleString('vi-VN') : '')
const toNum = (raw: string) => {
  const digits = raw.replace(/\D/g, '')
  return digits === '' ? 0 : Math.round(Number(digits))
}

function StepTitle({ step, title, hint }: { step: number; title: string; hint: string }) {
  return (
    <div className="flex items-start gap-3">
      <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#001D3D] text-sm font-bold text-white">{step}</span>
      <div>
        <h2 className="text-base font-bold text-[#001D3D]">{title}</h2>
        <p className="mt-0.5 text-sm text-gray-500">{hint}</p>
      </div>
    </div>
  )
}

function GradeName({ g }: { g: CareerGradeConfig }) {
  return (
    <div className="flex items-center gap-2">
      <span className={`rounded-md px-2 py-0.5 text-xs font-bold ${GRADE_BADGE[g.code]}`}>{g.code}</span>
      <span className="text-sm font-semibold text-[#001D3D]">{g.label}</span>
    </div>
  )
}

export default function CareerGradesPanel({ settings, readOnly, onChange }: Props) {
  const updateGrade = (code: string, patch: (g: CareerGradeConfig) => CareerGradeConfig) =>
    onChange({ ...settings, grades: settings.grades.map((g) => (g.code === code ? patch(g) : g)) })
  const setNum = (code: string, key: NumField, raw: string) => updateGrade(code, (g) => ({ ...g, [key]: toNum(raw) }))
  const setReq = (code: string, patch: Partial<CareerGradeRequirement>) =>
    updateGrade(code, (g) => ({ ...g, requirement: { ...g.requirement, ...patch } }))
  const setPayMethod = (m: FullTimePayMethod) => onChange({ ...settings, ft_pay_method: m })

  const targets = settings.grades.filter((g) => g.code !== 'T0')
  const t0 = settings.grades.find((g) => g.code === 'T0')
  const fixedFt = settings.ft_pay_method === 'fixed_monthly'
  const checklist = gradeSetupChecklist(settings)
  const doneCount = checklist.filter((i) => i.done).length
  const missing = checklist.filter((i) => !i.done)

  const numInput = (g: CareerGradeConfig, key: NumField, unit: string, label: string) => (
    <div className="relative">
      <input
        type="text"
        inputMode="numeric"
        aria-label={`${g.code} ${label}`}
        className={`${inputClass} pr-14 text-right tabular-nums`}
        placeholder="Trống"
        value={fmt(g[key])}
        disabled={readOnly}
        onChange={(e) => setNum(g.code, key, e.target.value)}
      />
      <span className="pointer-events-none absolute inset-y-0 right-2.5 flex items-center text-xs text-gray-400">{unit}</span>
    </div>
  )

  return (
    <div className="space-y-4">
      {/* Giải thích + việc còn thiếu */}
      <section className={cardClass}>
        <h2 className="text-base font-bold text-[#001D3D]">Tab này để làm gì?</h2>
        <p className="mt-1 text-sm text-[#001D3D]">
          Mỗi bậc cần <b>làm đủ bao lâu</b> và <b>giỏi kỹ năng tới đâu</b> thì mới được đề xuất lên; lên rồi thì <b>được cộng thêm bao nhiêu lương</b>.
        </p>
        <p className="mt-1 text-sm text-gray-500">Anh/chị điền lần lượt 3 bước bên dưới. Ô nào để trống là chưa áp dụng. Nhân viên mới vào luôn bắt đầu ở T0.</p>

        <div className="mt-4">
          <div className="flex items-center justify-between text-sm">
            <span className="font-semibold text-[#001D3D]">Đã điền {doneCount}/{checklist.length} mục</span>
            {missing.length === 0 && <span className="text-xs font-semibold text-emerald-700">Đã đủ, nhớ bấm “Lưu cài đặt”</span>}
          </div>
          <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-gray-100">
            <div className="h-full rounded-full bg-emerald-500 transition-all" style={{ width: `${checklist.length ? (doneCount / checklist.length) * 100 : 0}%` }} />
          </div>
          {missing.length > 0 && (
            <div className="mt-2 flex flex-wrap gap-1.5">
              <span className="text-xs text-gray-500">Còn trống:</span>
              {missing.map((i) => (
                <span key={i.label} className="rounded-full bg-orange-50 px-2 py-0.5 text-xs text-orange-800">{i.label}</span>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* Bước 1: thời gian */}
      <section className={cardClass}>
        <StepTitle step={1} title="Làm bao lâu thì được xét lên bậc" hint="Đếm từ ngày vào làm. Phải đủ cả số tháng và số giờ. Ví dụ: G2 cần 2 tháng và 240 giờ." />
        <div className="mt-4 overflow-x-auto">
          <table className="w-full min-w-[520px] text-sm">
            <thead>
              <tr className="text-left text-xs text-gray-500">
                <th className="py-2 pr-3 font-semibold">Bậc</th>
                <th className="w-40 py-2 pr-3 font-semibold">Làm ít nhất</th>
                <th className="w-40 py-2 font-semibold">Tổng giờ làm ít nhất</th>
              </tr>
            </thead>
            <tbody>
              {t0 && (
                <tr className="border-t border-gray-100">
                  <td className="py-2 pr-3"><GradeName g={t0} /></td>
                  <td colSpan={2} className="py-2 text-xs text-gray-500">Bậc khởi đầu khi mới vào làm, không cần điều kiện.</td>
                </tr>
              )}
              {targets.map((g) => (
                <tr key={g.code} className="border-t border-gray-100">
                  <td className="py-2 pr-3">
                    <GradeName g={g} />
                    <div className="mt-0.5 text-xs text-gray-500">{g.description}</div>
                  </td>
                  <td className="py-2 pr-3">{numInput(g, 'min_months', 'tháng', 'số tháng')}</td>
                  <td className="py-2">{numInput(g, 'min_hours', 'giờ', 'số giờ')}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Bước 2: kỹ năng */}
      <section className={cardClass}>
        <StepTitle step={2} title="Kỹ năng cần đạt" hint="Chọn mức thấp nhất nhân viên phải đạt ở mỗi nhóm kỹ năng. “Không xét” là không cần nhóm đó." />
        <div className="mt-3 grid gap-2 rounded-xl bg-gray-50 p-3 text-xs text-gray-700 sm:grid-cols-4">
          {LEVELS.map((l) => (
            <div key={l.value}><b className="text-[#001D3D]">{l.short}:</b> {l.long}</div>
          ))}
        </div>
        <div className="mt-3 overflow-x-auto">
          <table className="w-full min-w-[820px] text-sm">
            <thead>
              <tr className="text-left align-bottom text-xs text-gray-500">
                <th className="py-2 pr-3 font-semibold">Lên bậc</th>
                {SKILL_COLUMNS.map((c) => (
                  <th key={c.key} className="py-2 pr-3">
                    <span className="block font-semibold text-[#001D3D]">{c.title}</span>
                    <span className="block font-normal">{c.hint}</span>
                  </th>
                ))}
                <th className="py-2">
                  <span className="block font-semibold text-[#001D3D]">SOP / ATTP</span>
                  <span className="block font-normal">Vệ sinh, tác phong</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {targets.map((g) => (
                <tr key={g.code} className="border-t border-gray-100">
                  <td className="py-2 pr-3"><GradeName g={g} /></td>
                  {SKILL_COLUMNS.map((c) => (
                    <td key={c.key} className="py-2 pr-3">
                      <select
                        aria-label={`${g.code} ${c.title}`}
                        className={inputClass}
                        disabled={readOnly}
                        value={g.requirement[c.key] ?? ''}
                        onChange={(e) => setReq(g.code, { [c.key]: e.target.value === '' ? null : Number(e.target.value) })}
                      >
                        <option value="">Không xét</option>
                        {LEVELS.map((l) => <option key={l.value} value={l.value}>Từ {l.short.toLowerCase()}</option>)}
                      </select>
                    </td>
                  ))}
                  <td className="py-2">
                    <label className="flex items-center gap-2 text-xs text-gray-700">
                      <input type="checkbox" disabled={readOnly} checked={g.requirement.common_required} onChange={(e) => setReq(g.code, { common_required: e.target.checked })} />
                      Bắt buộc đạt
                    </label>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mt-2 text-xs text-gray-500">
          “Vị trí chính” là việc nhân viên được xếp làm chủ yếu (Thu ngân hoặc Pha chế); “vị trí kia / vị trí thứ hai” là vị trí còn lại. Danh sách kỹ năng cụ thể sửa ở tab Kỹ năng.
        </p>
      </section>

      {/* Bước 3: lương */}
      <section className={cardClass}>
        <StepTitle step={3} title="Lên bậc thì được cộng thêm bao nhiêu" hint="Chỉ nhập phần cộng thêm của bậc đó, hệ thống tự cộng dồn. Ví dụ: G2 nhập 1.500đ/giờ, G3 nhập 2.000đ/giờ → người G3 được +3.500đ/giờ." />

        <div className="mt-4">
          <div className="text-sm font-semibold text-[#001D3D]">Nhân viên Full-time được cộng theo cách nào?</div>
          <div className="mt-2 grid gap-2 sm:grid-cols-2">
            {([
              ['fixed_monthly', 'Một số tiền cố định mỗi tháng', 'Nhập ở cột “Full-time: cộng mỗi tháng” bên dưới.'],
              ['hourly_x_hours', 'Theo giờ làm thực tế', 'Giống Part-time: tiền cộng/giờ × số giờ làm.'],
            ] as [FullTimePayMethod, string, string][]).map(([value, title, hint]) => (
              <label
                key={value}
                className={`flex cursor-pointer gap-3 rounded-xl border p-3 ${settings.ft_pay_method === value ? 'border-[#2F6FA8] bg-[#2F6FA8]/5' : 'border-gray-200'}`}
              >
                <input type="radio" name="ft_pay_method" checked={settings.ft_pay_method === value} disabled={readOnly} onChange={() => setPayMethod(value)} className="mt-1" />
                <span>
                  <span className="block text-sm font-semibold text-[#001D3D]">{title}</span>
                  <span className="block text-xs text-gray-500">{hint}</span>
                </span>
              </label>
            ))}
          </div>
        </div>

        <div className="mt-4 overflow-x-auto">
          <table className="w-full min-w-[640px] text-sm">
            <thead>
              <tr className="text-left align-bottom text-xs text-gray-500">
                <th className="py-2 pr-3 font-semibold">Bậc</th>
                <th className="w-44 py-2 pr-3">
                  <span className="block font-semibold text-[#001D3D]">Part-time: cộng thêm</span>
                  <span className="block font-normal">so với bậc ngay dưới</span>
                </th>
                <th className="py-2 pr-3">
                  <span className="block font-semibold text-[#001D3D]">Tổng được cộng</span>
                  <span className="block font-normal">so với T0 (tự tính)</span>
                </th>
                {fixedFt && (
                  <th className="w-48 py-2">
                    <span className="block font-semibold text-[#001D3D]">Full-time: cộng mỗi tháng</span>
                    <span className="block font-normal">so với lương G1</span>
                  </th>
                )}
              </tr>
            </thead>
            <tbody>
              {targets.map((g) => {
                const total = hourlyTotalUpTo(settings, g.code)
                const isBase = g.code === 'G1'
                return (
                  <tr key={g.code} className="border-t border-gray-100">
                    <td className="py-2 pr-3"><GradeName g={g} /></td>
                    <td className="py-2 pr-3">
                      {isBase && !g.hourly_step_vnd ? (
                        <span className="text-xs text-gray-500">Mốc gốc, thường không cộng</span>
                      ) : numInput(g, 'hourly_step_vnd', 'đ/giờ', 'cộng thêm mỗi giờ')}
                    </td>
                    <td className="py-2 pr-3 tabular-nums text-[#001D3D]">{total > 0 ? `+${total.toLocaleString('vi-VN')}đ/giờ` : <span className="text-gray-400">—</span>}</td>
                    {fixedFt && (
                      <td className="py-2">
                        {isBase && !g.ft_monthly_vs_g1_vnd ? (
                          <span className="text-xs text-gray-500">Mốc so sánh (0đ)</span>
                        ) : numInput(g, 'ft_monthly_vs_g1_vnd', 'đ/tháng', 'Full-time cộng mỗi tháng')}
                      </td>
                    )}
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>

        <label className={`mt-4 flex cursor-pointer items-start gap-3 rounded-xl border p-3 ${settings.payroll_link_enabled ? 'border-emerald-300 bg-emerald-50/60' : 'border-gray-200'}`}>
          <input
            type="checkbox"
            className="mt-1"
            checked={settings.payroll_link_enabled}
            disabled={readOnly}
            onChange={(e) => onChange({ ...settings, payroll_link_enabled: e.target.checked })}
          />
          <span>
            <span className="block text-sm font-semibold text-[#001D3D]">Tự đưa tiền cộng theo bậc vào bảng lương</span>
            <span className="block text-xs text-gray-500">Tắt thì chỉ hiển thị để tham khảo. Chỉ áp dụng cho kỳ lương chưa khóa. Hệ thống không bao giờ tự hạ lương hay hạ bậc.</span>
          </span>
        </label>
      </section>

      {/* Tóm tắt */}
      <section className={cardClass}>
        <h2 className="text-base font-bold text-[#001D3D]">Tóm tắt lộ trình đang điền</h2>
        <p className="mt-1 text-sm text-gray-500">Đọc lại cho chắc trước khi bấm Lưu.</p>
        <ol className="mt-3 space-y-2">
          {settings.grades.map((g) => (
            <li key={g.code} className="flex gap-3 rounded-xl border border-gray-100 p-3">
              <span className={`h-fit rounded-md px-2 py-0.5 text-xs font-bold ${GRADE_BADGE[g.code]}`}>{g.code}</span>
              <span className="text-sm text-[#001D3D]"><b>{g.label}.</b> {describeGrade(settings, g)}</span>
            </li>
          ))}
        </ol>
      </section>
    </div>
  )
}
