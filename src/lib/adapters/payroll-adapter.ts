// ============================================
// HRM Trà Sữa 🧋 — Payroll Data Adapter
// Unified 29-Column Payroll Repository
// Swapping seamlessly between Supabase Real DB & Mock Data
// ============================================

import { isRealDbMode } from './repository-config'
import { supabase } from '../supabase'
import { type SalarySlipData, mockSalarySlips } from '../mock-data-payroll'
import { mockEmployees } from '../mock-data'
import type { PayrollPaymentMethod } from '../payroll-payment-ledger'

export interface CustomTicketType {
  id: string
  branch: string
  type: string
  title: string
  amount: number
  note: string
}

export const mockCustomTicketTypes: CustomTicketType[] = [
  { id: '1', branch: 'Tất cả chi nhánh', type: 'Cộng tiền tự định nghĩa', title: 'Thưởng doanh thu', amount: 0, note: '-' },
  { id: '2', branch: 'Tất cả chi nhánh', type: 'Trừ tiền tự định nghĩa', title: 'Phạt Lỗi Vận Hành', amount: 5000, note: '-' },
  { id: '3', branch: 'Tất cả chi nhánh', type: 'Trừ tiền tự định nghĩa', title: 'Lỗi Vận Hành', amount: 10000, note: '-' },
  { id: '4', branch: 'Tất cả chi nhánh', type: 'Cộng tiền tự định nghĩa', title: 'Thưởng chuyên cần', amount: 100000, note: '-' },
  { id: '5', branch: 'Tất cả chi nhánh', type: 'Cộng tiền tự định nghĩa', title: 'Thưởng gương mẫu', amount: 100000, note: '-' },
  { id: '6', branch: 'Tất cả chi nhánh', type: 'Cộng tiền tự định nghĩa', title: 'Team truyền thông', amount: 1200000, note: '1tr + 200k KPI' },
  { id: '7', branch: 'Tất cả chi nhánh', type: 'Cộng tiền tự định nghĩa', title: 'Phụ cấp chức vụ senior', amount: 200000, note: '-' },
  { id: '8', branch: 'Tất cả chi nhánh', type: 'Cộng tiền tự định nghĩa', title: 'Phụ Cấp Hỗ Trợ Vận Hành Quán', amount: 0, note: '-' },
]


export interface PayrollPaymentInput {
  organizationId?: string
  periodId: string
  employeeId: string
  payslipStatus: string
  amount: number
  paymentMethod: PayrollPaymentMethod
  bankName?: string
  accountNumber?: string
  accountName?: string
  note?: string
  proofUrl?: string
}

const MOCK_PAYSLIPS_STORAGE_KEY = 'homies_mock_payslips_v1'

function readMockPayslips(): Record<string, Record<string, unknown>> {
  if (typeof window === 'undefined') return {}
  try {
    const raw = window.localStorage.getItem(MOCK_PAYSLIPS_STORAGE_KEY)
    return raw ? JSON.parse(raw) : {}
  } catch (error) {
    console.error('[PayrollAdapter] Error reading mock payslips:', error)
    return {}
  }
}

/** Bản sao trạng thái phiếu trên trình duyệt (hiện ngay khi mở trang); bản chính thức lưu trên máy chủ. */
function writeMockPayslip(periodId: string, employeeId: string, patch: Record<string, unknown>): void {
  if (typeof window === 'undefined') return
  try {
    const all = readMockPayslips()
    const key = `${periodId}:${employeeId}`
    all[key] = { ...(all[key] || {}), ...patch }
    window.localStorage.setItem(MOCK_PAYSLIPS_STORAGE_KEY, JSON.stringify(all))
  } catch (error) {
    console.error('[PayrollAdapter] Error writing mock payslip:', error)
  }
}

interface PayslipStateResponse {
  success?: boolean
  error?: string
  statuses?: Record<string, string>
  bonus?: Record<string, number>
  deduction?: Record<string, number>
}

/**
 * Trạng thái phiếu lương, phiếu cộng/trừ tiền và thanh toán lương lưu trên máy chủ
 * (/api/payroll/payslip-state). Trình duyệt không còn ghi thẳng bảng Supabase `phieu_luong`.
 */
async function postPayslipState(body: Record<string, unknown>): Promise<{ success: boolean; error?: string }> {
  if (typeof window === 'undefined') return { success: false, error: 'Chỉ dùng trên trình duyệt' }
  try {
    const res = await fetch('/api/payroll/payslip-state', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    })
    const data: PayslipStateResponse | null = await res.json().catch(() => null)
    if (!res.ok || !data?.success) {
      const error = data?.error || 'Không lưu được trạng thái phiếu lương'
      console.warn('[PayrollAdapter]', error)
      return { success: false, error }
    }
    return { success: true }
  } catch (error) {
    console.error('[PayrollAdapter] Không kết nối được máy chủ:', error)
    return { success: false, error: 'Không kết nối được máy chủ' }
  }
}

async function fetchPeriodStates(periodId: string): Promise<PayslipStateResponse | null> {
  if (typeof window === 'undefined') return null
  try {
    const res = await fetch(`/api/payroll/payslip-state?period=${encodeURIComponent(periodId)}`, { cache: 'no-store' })
    if (!res.ok) return null
    return await res.json()
  } catch (error) {
    console.error('[PayrollAdapter] Lỗi đọc trạng thái phiếu lương:', error)
    return null
  }
}

export const payrollAdapter = {
  /** Không màn hình nào còn gọi; giữ để tương thích. Phiếu đã chốt đọc qua /api/payroll. */
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  async getPayslipsByPeriod(_periodId: string, _storeId?: string): Promise<SalarySlipData[]> {
    return mockSalarySlips
  },

  async getPaymentStatuses(periodId: string): Promise<Record<string, string>> {
    const data = await fetchPeriodStates(periodId)
    return data?.statuses || {}
  },

  /** Trạng thái phiếu, phiếu cộng/trừ tiền của kỳ trên máy chủ (null khi không đọc được). */
  async getServerPeriodOverrides(periodId: string): Promise<{
    bonusOverrides: Record<string, number>
    deductionOverrides: Record<string, number>
    statusOverrides: Record<string, string>
  } | null> {
    const data = await fetchPeriodStates(periodId)
    if (!data?.success) return null
    return {
      bonusOverrides: data.bonus || {},
      deductionOverrides: data.deduction || {},
      statusOverrides: data.statuses || {},
    }
  },

  /** Bản sao trên trình duyệt để hiện ngay khi mở trang; số chính thức lấy từ máy chủ. */
  getSavedPeriodOverrides(periodId: string): {
    bonusOverrides: Record<string, number>
    deductionOverrides: Record<string, number>
    statusOverrides: Record<string, string>
  } {
    const mockPayslips = readMockPayslips()
    const bonusOverrides: Record<string, number> = {}
    const deductionOverrides: Record<string, number> = {}
    const statusOverrides: Record<string, string> = {}

    for (const [key, value] of Object.entries(mockPayslips)) {
      if (key.startsWith(`${periodId}:`)) {
        const empId = key.split(':')[1]
        if (typeof value.bonusTickets === 'number') {
          bonusOverrides[empId] = value.bonusTickets
        }
        if (typeof value.deductionTickets === 'number') {
          deductionOverrides[empId] = value.deductionTickets
        }
        const st = String(value.status || value.trang_thai || '')
        if (st) {
          statusOverrides[empId] = st
        }
      }
    }

    return { bonusOverrides, deductionOverrides, statusOverrides }
  },

  async recordPayment(input: PayrollPaymentInput): Promise<boolean> {
    const result = await postPayslipState({
      action: 'pay',
      period: input.periodId,
      employee_id: input.employeeId,
      amount: input.amount,
      payment_method: input.paymentMethod,
      bank_name: input.bankName,
      account_number: input.accountNumber,
      account_name: input.accountName,
      note: input.note,
      proof_url: input.proofUrl,
    })
    return result.success
  },

  async reversePayment(input: {
    organizationId?: string
    periodId: string
    employeeId: string
    payslipStatus: string
    note?: string
  }): Promise<boolean> {
    const result = await postPayslipState({
      action: 'reverse',
      period: input.periodId,
      employee_id: input.employeeId,
      note: input.note,
    })
    return result.success
  },

  async updatePayslipStatus(employeeId: string, periodId: string, status: string): Promise<{ success: boolean; error?: string }> {
    return postPayslipState({ action: 'save', period: periodId, employee_id: employeeId, status })
  },

  async updatePayslipBonus(employeeId: string, periodId: string, bonusAmount: number): Promise<{ success: boolean; error?: string }> {
    return postPayslipState({ action: 'save', period: periodId, employee_id: employeeId, bonus_tickets: bonusAmount })
  },

  async updatePayslipDeduction(employeeId: string, periodId: string, deductionAmount: number): Promise<{ success: boolean; error?: string }> {
    return postPayslipState({ action: 'save', period: periodId, employee_id: employeeId, deduction_tickets: deductionAmount })
  },

  // Lưu phiếu lương: số liệu vào /api/payroll, trạng thái + phiếu cộng/trừ vào /api/payroll/payslip-state
  async savePayslip(slip: Record<string, unknown>): Promise<boolean> {
    const employeeId = String(slip.id || slip.employee_id || slip.nhan_vien_id || '')
    const periodId = String(slip.period || slip.ky_luong_id || '')
    if (!employeeId || !periodId) return false

    if (typeof window !== 'undefined') {
      fetch('/api/payroll', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          employee_id: employeeId,
          period: periodId,
          employee_name: slip.employeeName || slip.name || slip.ho_ten,
          employee_code: slip.employeeCode || slip.ma_nhan_vien,
          position: slip.position || slip.chuc_vu,
          store_id: slip.storeId || slip.cua_hang_id,
          work_days: slip.totalDays || slip.work_days,
          standard_days: slip.standardDays || 26,
          base_salary: slip.baseSalary || slip.base_salary,
          allowances: slip.allowances || slip.tong_phu_cap,
          // Dùng ?? để số 0 (đã xóa thưởng/phạt) vẫn được lưu, không bị lấy nhầm giá trị khác
          bonus: slip.bonusTickets ?? slip.bonus,
          deductions: slip.deductionTickets ?? slip.deductions,
          late_deduction: slip.totalPenalties ?? slip.late_deduction,
          net_salary: slip.netSalary ?? slip.luong_thuc_nhan,
          status: slip.status,
        }),
      }).catch(err => console.warn('[PayrollAdapter] API sync error:', err))
    }

    const toMoney = (value: unknown) => (typeof value === 'number' && Number.isFinite(value) ? value : undefined)
    const result = await postPayslipState({
      action: 'save',
      period: periodId,
      employee_id: employeeId,
      status: typeof slip.status === 'string' ? slip.status : undefined,
      bonus_tickets: toMoney(slip.bonusTickets),
      deduction_tickets: toMoney(slip.deductionTickets),
    })
    if (result.success) writeMockPayslip(periodId, employeeId, slip)
    return result.success
  },

  // Fetch Custom Ticket Types from Supabase
  async getCustomTicketTypes(): Promise<CustomTicketType[]> {
    if (!isRealDbMode()) return mockCustomTicketTypes
    try {
      const { data, error } = await supabase.from('loai_phieu_tu_dinh_nghia').select('*')
      if (error || !data || data.length === 0) return mockCustomTicketTypes
      return data.map((row: Record<string, unknown>) => ({
        id: String(row.id || ''),
        branch: String(row.chi_nhanh || 'Tất cả chi nhánh'),
        type: String(row.loai_phieu || 'Cộng tiền tự định nghĩa'),
        title: String(row.tieu_de || ''),
        amount: Number(row.so_tien || 0),
        note: String(row.ghi_chu || '-'),
      }))
    } catch {
      return mockCustomTicketTypes
    }
  },

  // Save New Custom Ticket Type to Supabase
  async saveCustomTicketType(ticket: Partial<CustomTicketType>): Promise<boolean> {
    if (!isRealDbMode()) return true
    try {
      const { error } = await supabase.from('loai_phieu_tu_dinh_nghia').insert([{
        loai_phieu: ticket.type,
        tieu_de: ticket.title,
        so_tien: ticket.amount,
        ghi_chu: ticket.note,
      }])
      return !error
    } catch {
      return false
    }
  },

  // Save Detailed Ticket Transaction (Dual Persistence: Supabase + LocalStorage)
  async saveTicketTransaction(tx: Record<string, unknown>): Promise<boolean> {
    const emp = mockEmployees.find((e) => e.id === tx.employee_id || e.full_name === tx.employee_name);
    const newLocalTicket = {
      id: String(tx.id || `ticket-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`),
      date_scope: String(tx.date || new Date().toLocaleDateString('vi-VN')),
      branch: 'HBP - Trà sữa phô mai tươi HOMIES',
      ticket_type: String(tx.type || ''),
      employee_id: String(tx.employee_id || emp?.id || ''),
      employee_name: String(tx.employee_name || emp?.full_name || 'Nhân viên'),
      calc_type: String(tx.calc_type === 'percent' ? `Phần trăm (${tx.amount}%)` : 'Số tiền cố định'),
      amount: Number(tx.converted_amount || tx.amount || 0),
      note: String(tx.note || '-'),
      image: tx.image ? String(tx.image) : null,
      status: 'approved',
      created_at: new Date().toISOString(),
    };

    if (typeof window !== 'undefined') {
      try {
        const raw = localStorage.getItem('homies_ticket_transactions_v1');
        const list = raw ? JSON.parse(raw) : [];
        localStorage.setItem('homies_ticket_transactions_v1', JSON.stringify([newLocalTicket, ...list]));
      } catch (err) {
        console.warn('[PayrollAdapter] Failed to save local ticket:', err);
      }
    }

    if (!isRealDbMode()) return true;

    try {
      const { error } = await supabase.from('phieu_cong_tru_chi_tiet').insert([{
        nhan_vien_id: tx.employee_id,
        ky_luong_id: tx.period_id,
        loai_phieu: tx.type,
        pham_vi: tx.scope,
        ngay_ap_dung: tx.date,
        hinh_thuc: tx.calc_type,
        gia_tri: tx.amount,
        so_tien_quy_doi: tx.converted_amount,
        ghi_chu: tx.note,
        anh_chung_tu: tx.image,
        trang_thai: 'approved',
      }]);
      return !error;
    } catch {
      return true; // Local storage already saved successfully
    }
  },

  // Fetch Ticket Transactions (Merges Supabase DB & LocalStorage)
  async getTicketTransactions(isBonus: boolean): Promise<Array<Record<string, unknown>>> {
    const localItems: Array<Record<string, unknown>> = [];
    if (typeof window !== 'undefined') {
      try {
        const raw = localStorage.getItem('homies_ticket_transactions_v1');
        if (raw) {
          const parsed = JSON.parse(raw);
          if (Array.isArray(parsed)) {
            const filteredLocal = parsed.filter((row: Record<string, unknown>) => {
              const typeStr = String(row.ticket_type || row.loai_phieu || '');
              return isBonus
                ? typeStr.includes('Cộng') || typeStr.includes('thưởng')
                : typeStr.includes('Trừ') || typeStr.includes('phạt');
            });
            localItems.push(...filteredLocal);
          }
        }
      } catch (err) {
        console.warn('[PayrollAdapter] Failed to read local tickets:', err);
      }
    }

    if (!isRealDbMode()) {
      return localItems;
    }

    try {
      const { data, error } = await supabase
        .from('phieu_cong_tru_chi_tiet')
        .select(`
          *,
          nhan_vien (
            ho_ten,
            ma_nhan_vien
          )
        `)
        .order('ngay_tao', { ascending: false });

      if (error || !data) {
        return localItems;
      }

      const filtered = data.filter((row: Record<string, unknown>) => {
        const typeStr = String(row.loai_phieu || '');
        return isBonus ? typeStr.includes('Cộng') || typeStr.includes('thưởng') : typeStr.includes('Trừ') || typeStr.includes('phạt');
      });

      const dbItems = filtered.map((row: Record<string, unknown>) => {
        const nv = (row.nhan_vien as Record<string, unknown>) || {};
        return {
          id: String(row.id || ''),
          date_scope: String(row.ngay_ap_dung || '15/08/2026'),
          branch: 'HBP - Trà sữa phô mai tươi HOMIES',
          ticket_type: String(row.loai_phieu || ''),
          employee_id: String(nv.ma_nhan_vien || row.nhan_vien_id || ''),
          employee_name: String(nv.ho_ten || 'Nhân viên'),
          calc_type: String(row.hinh_thuc === 'percent' ? `Phần trăm (${row.gia_tri}%)` : 'Số tiền cố định'),
          amount: Number(row.so_tien_quy_doi || row.gia_tri || 0),
          note: String(row.ghi_chu || '-'),
          image: row.anh_chung_tu ? String(row.anh_chung_tu) : null,
          status: String(row.trang_thai || 'approved'),
        };
      });

      // Merge DB items with local-only items (preventing duplicate IDs)
      const existingIds = new Set(dbItems.map((i) => i.id));
      const extraLocal = localItems.filter((i) => !existingIds.has(String(i.id)));
      return [...dbItems, ...extraLocal];
    } catch {
      return localItems;
    }
  },

  // Approve Ticket Transaction
  async approveTicketTransaction(id: string): Promise<boolean> {
    if (typeof window !== 'undefined') {
      try {
        const raw = localStorage.getItem('homies_ticket_transactions_v1');
        if (raw) {
          const parsed = JSON.parse(raw);
          const updated = parsed.map((item: Record<string, unknown>) =>
            item.id === id ? { ...item, status: 'approved' } : item
          );
          localStorage.setItem('homies_ticket_transactions_v1', JSON.stringify(updated));
        }
      } catch {}
    }

    if (!isRealDbMode()) return true;
    try {
      const { error } = await supabase.from('phieu_cong_tru_chi_tiet').update({ trang_thai: 'approved' }).eq('id', id);
      return !error;
    } catch {
      return true;
    }
  },

  // Delete Ticket Transaction
  async deleteTicketTransaction(id: string): Promise<boolean> {
    if (typeof window !== 'undefined') {
      try {
        const raw = localStorage.getItem('homies_ticket_transactions_v1');
        if (raw) {
          const parsed = JSON.parse(raw);
          const updated = parsed.filter((item: Record<string, unknown>) => item.id !== id);
          localStorage.setItem('homies_ticket_transactions_v1', JSON.stringify(updated));
        }
      } catch {}
    }

    if (!isRealDbMode()) return true;
    try {
      const { error } = await supabase.from('phieu_cong_tru_chi_tiet').delete().eq('id', id);
      return !error;
    } catch {
      return true;
    }
  },
}

