import { create } from 'zustand';
import { generateId } from '../utils/time';

export interface ToastItem {
  id: string;
  title: string;
  description?: string;
  tone?: 'neutral' | 'success' | 'warning' | 'danger';
  actionLabel?: string;
  onAction?: () => void;
}

interface AppUIState {
  toasts: ToastItem[];
  quickAddOpen: boolean;
  quickAddContext: 'task' | 'block' | 'habit' | 'study';
  globalSearchOpen: boolean;
  sidebarCollapsed: boolean;
  startMyDayOpen: boolean;
  replanOpen: boolean;
  onboardingOpen: boolean;
  pushToast: (toast: Omit<ToastItem, 'id'>) => string;
  dismissToast: (id: string) => void;
  openQuickAdd: (context?: 'task' | 'block' | 'habit' | 'study') => void;
  closeQuickAdd: () => void;
  setGlobalSearchOpen: (open: boolean) => void;
  toggleSidebar: () => void;
  setStartMyDayOpen: (open: boolean) => void;
  setReplanOpen: (open: boolean) => void;
  setOnboardingOpen: (open: boolean) => void;
}

export const useAppUIStore = create<AppUIState>((set, get) => ({
  toasts: [],
  quickAddOpen: false,
  quickAddContext: 'task',
  globalSearchOpen: false,
  sidebarCollapsed: false,
  startMyDayOpen: false,
  replanOpen: false,
  onboardingOpen: false,

  pushToast: (toast) => {
    const id = generateId('toast');
    set((s) => ({ toasts: [...s.toasts.slice(-3), { ...toast, id }] }));
    window.setTimeout(() => {
      get().dismissToast(id);
    }, toast.actionLabel ? 6500 : 3800);
    return id;
  },

  dismissToast: (id) => {
    set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) }));
  },

  openQuickAdd: (context = 'task') => set({ quickAddOpen: true, quickAddContext: context }),
  closeQuickAdd: () => set({ quickAddOpen: false }),
  setGlobalSearchOpen: (open) => set({ globalSearchOpen: open }),
  toggleSidebar: () => set((s) => ({ sidebarCollapsed: !s.sidebarCollapsed })),
  setStartMyDayOpen: (open) => set({ startMyDayOpen: open }),
  setReplanOpen: (open) => set({ replanOpen: open }),
  setOnboardingOpen: (open) => set({ onboardingOpen: open }),
}));
