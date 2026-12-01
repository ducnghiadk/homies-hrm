-- Đợt 3A (2026-12-01): đóng quyền mở cho mọi người trên 16 bảng cũ KHÔNG còn màn hình nào dùng.
-- Ứng dụng đọc/ghi dữ liệu qua máy chủ (homies_runtime_store, khóa service role), không cần các chính sách này.
-- Các chính sách có giới hạn khác trên các bảng này được giữ nguyên. Chạy nhiều lần không lỗi.
BEGIN;
DROP POLICY IF EXISTS policy_cap_bac_su_nghiep_all_access ON public.cap_bac_su_nghiep;
DROP POLICY IF EXISTS policy_chi_so_kpi_all_access ON public.chi_so_kpi;
DROP POLICY IF EXISTS policy_danh_muc_phan_thuong_all_access ON public.danh_muc_phan_thuong;
DROP POLICY IF EXISTS policy_diem_kpi_all_access ON public.diem_kpi;
DROP POLICY IF EXISTS policy_doi_phan_thuong_all_access ON public.doi_phan_thuong;
DROP POLICY IF EXISTS policy_dot_danh_gia_all_access ON public.dot_danh_gia;
DROP POLICY IF EXISTS policy_giao_dich_diem_all_access ON public.giao_dich_diem;
DROP POLICY IF EXISTS policy_huy_hieu_all_access ON public.huy_hieu;
DROP POLICY IF EXISTS policy_huy_hieu_nhan_vien_all_access ON public.huy_hieu_nhan_vien;
DROP POLICY IF EXISTS policy_khen_ngoi_all_access ON public.khen_ngoi;
DROP POLICY IF EXISTS policy_lich_su_cong_tac_all_access ON public.lich_su_cong_tac;
DROP POLICY IF EXISTS policy_mau_kpi_all_access ON public.mau_kpi;
DROP POLICY IF EXISTS policy_phan_cong_danh_gia_all_access ON public.phan_cong_danh_gia;
DROP POLICY IF EXISTS policy_tien_trinh_su_nghiep_all_access ON public.tien_trinh_su_nghiep;
DROP POLICY IF EXISTS policy_tin_nhan_chat_all_access ON public.tin_nhan_chat;
DROP POLICY IF EXISTS policy_to_chuc_all_access ON public.to_chuc;
DROP POLICY IF EXISTS khen_ngoi_doc ON public.khen_ngoi;
COMMIT;
