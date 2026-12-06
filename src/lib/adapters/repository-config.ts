// ============================================
// HRM Trà Sữa 🧋 — Adapter Configuration
// Switch between Mock Data & Real Supabase DB
// ============================================

export interface RepositoryConfig {
  useRealSupabase: boolean;
  enableLocalStorageFallback: boolean;
  debugLogs: boolean;
}

export const repositoryConfig: RepositoryConfig = {
  // Trình duyệt KHÔNG còn đọc/ghi thẳng các bảng Supabase cũ (đã đóng quyền ở Đợt 3);
  // mọi dữ liệu đi qua API máy chủ. Cờ này chỉ còn tác dụng phía máy chủ.
  useRealSupabase: process.env.NEXT_PUBLIC_USE_REAL_SUPABASE !== 'false' && typeof window === 'undefined',
  enableLocalStorageFallback: true,
  debugLogs: process.env.NODE_ENV === 'development',
};

export const isRealDbMode = (): boolean => repositoryConfig.useRealSupabase;
