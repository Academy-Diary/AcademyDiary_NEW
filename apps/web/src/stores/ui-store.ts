/**
 * 전역 UI 상태 (frontend-stack 4.1 — 서버 데이터는 넣지 않는다).
 * - navCollapsed: 1024~1279 폭에서 사이드 내비 접힘 선택 기억 (00-layout 2.4) — localStorage
 * - drawerOpen: 768px 미만·레일의 오버레이 서랍 열림
 */
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

interface UiState {
  navCollapsed: boolean;
  drawerOpen: boolean;
  setNavCollapsed: (collapsed: boolean) => void;
  setDrawerOpen: (open: boolean) => void;
}

export const NAV_STORAGE_KEY = 'academy-web.nav';

export const useUiStore = create<UiState>()(
  persist(
    (set) => ({
      navCollapsed: false,
      drawerOpen: false,
      setNavCollapsed: (navCollapsed) => set({ navCollapsed }),
      setDrawerOpen: (drawerOpen) => set({ drawerOpen }),
    }),
    {
      name: NAV_STORAGE_KEY,
      storage: createJSONStorage(() => localStorage),
      // 서랍 열림은 기억하지 않는다
      partialize: (state) => ({ navCollapsed: state.navCollapsed }),
    },
  ),
);
