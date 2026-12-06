-- Đợt 3B (2026-12-01): đóng quyền mở cho mọi người trên 12 bảng cũ còn được vài màn hình đọc thẳng.
-- CHỈ CHẠY SAU KHI các màn hình đó đã chuyển sang đọc/ghi qua máy chủ (xem docs/KNOWN_ISSUES.md, Đợt 3).
-- Chạy trước thời điểm đó sẽ làm các màn hình này trống hoặc không lưu được. Chạy nhiều lần không lỗi.
BEGIN;
DROP POLICY IF EXISTS policy_ca_lam_all_access ON public.ca_lam;
DROP POLICY IF EXISTS policy_cau_hinh_to_chuc_all_access ON public.cau_hinh_to_chuc;
DROP POLICY IF EXISTS policy_cham_cong_all_access ON public.cham_cong;
DROP POLICY IF EXISTS policy_chuc_vu_all_access ON public.chuc_vu;
DROP POLICY IF EXISTS policy_cua_hang_all_access ON public.cua_hang;
DROP POLICY IF EXISTS policy_don_tu_all_access ON public.don_tu;
DROP POLICY IF EXISTS policy_ky_luong_all_access ON public.ky_luong;
DROP POLICY IF EXISTS policy_lich_phan_ca_all_access ON public.lich_phan_ca;
DROP POLICY IF EXISTS policy_ngoai_le_quy_tac_all ON public.ngoai_le_quy_tac;
DROP POLICY IF EXISTS policy_ngoai_le_quy_tac_select ON public.ngoai_le_quy_tac;
DROP POLICY IF EXISTS policy_nhan_vien_all_access ON public.nhan_vien;
DROP POLICY IF EXISTS policy_phieu_luong_all_access ON public.phieu_luong;
DROP POLICY IF EXISTS policy_quy_tac_xep_ca_all ON public.quy_tac_xep_ca;
DROP POLICY IF EXISTS policy_quy_tac_xep_ca_select ON public.quy_tac_xep_ca;
COMMIT;
