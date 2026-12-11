import { create } from 'zustand';
import { createDefaultTheme, db } from '../db/lifeosDb';
import type { ThemeSettings } from '../domain/types';
import { platformServices } from '../platform/webAdapters';

export const WALLPAPER_ASSETS = {
  frost: '/src/assets/images/wallpaper_frost_horizon_1796927440497.jpg',
  obsidian: '/src/assets/images/wallpaper_obsidian_silk_1796927421797.jpg',
} as const;

export const ACCENT_PRESETS = [
  { name: 'Sapphire', hex: '#007AFF' },
  { name: 'Indigo', hex: '#4F46E5' },
  { name: 'Emerald', hex: '#15803D' },
  { name: 'Amber', hex: '#B45309' },
  { name: 'Crimson', hex: '#BE123C' },
  { name: 'Graphite', hex: '#475569' },
] as const;

function hexToRgbTuple(hex: string): string {
  const clean = hex.replace('#', '').trim();
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean.padEnd(6, '0').slice(0, 6);
  const num = Number.parseInt(full, 16);
  if (Number.isNaN(num)) return '0, 122, 255';
  const r = (num >> 16) & 255;
  const g = (num >> 8) & 255;
  const b = num & 255;
  return `${r}, ${g}, ${b}`;
}

function getLuminance(hex: string): number {
  const [r, g, b] = hexToRgbTuple(hex)
    .split(',')
    .map((v) => Number(v.trim()) / 255);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function applyThemeToDocument(theme: ThemeSettings, systemPrefersDark: boolean): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;

  const resolvedDark =
    theme.mode === 'dark' ||
    theme.mode === 'amoled' ||
    (theme.mode === 'system' && systemPrefersDark);

  root.classList.toggle('dark', resolvedDark);
  root.classList.toggle('amoled', theme.mode === 'amoled');
  root.classList.toggle('high-contrast', theme.highContrast);
  root.classList.toggle('reduced-transparency', theme.reducedTransparency);
  root.classList.toggle('reduced-motion', theme.reducedMotion);

  const accentRgb = hexToRgbTuple(theme.accentColor);
  const accentFg = getLuminance(theme.accentColor) > 0.62 ? '#0B0D12' : '#FFFFFF';

  root.style.setProperty('--accent', theme.accentColor);
  root.style.setProperty('--accent-rgb', accentRgb);
  root.style.setProperty('--accent-fg', accentFg);
  root.style.setProperty('--accent-soft', `rgba(${accentRgb}, ${resolvedDark ? 0.22 : 0.13})`);
  root.style.setProperty('--accent-border', `rgba(${accentRgb}, ${resolvedDark ? 0.44 : 0.3})`);

  const effectiveBlur = theme.reducedTransparency ? 0 : theme.blurIntensity;
  const effectiveOpacity = theme.reducedTransparency ? 0.98 : theme.glassTransparency;

  root.style.setProperty('--glass-blur', `${effectiveBlur}px`);
  root.style.setProperty('--glass-opacity', `${effectiveOpacity}`);

  if (theme.customBackground && theme.customBackground.trim().length > 0) {
    root.style.setProperty('--bg-canvas-override', theme.customBackground);
  } else {
    root.style.removeProperty('--bg-canvas-override');
  }

  const barHex =
    theme.customBackground && theme.customBackground.trim().length > 0
      ? theme.customBackground
      : theme.mode === 'amoled'
        ? '#000000'
        : resolvedDark
          ? '#101216'
          : '#F4F5F8';

  void platformServices.statusBar.syncTheme(barHex, !resolvedDark);
  void platformServices.navigationBar.syncTheme(barHex, !resolvedDark);
}

interface ThemeStoreState {
  theme: ThemeSettings;
  systemDark: boolean;
  initialized: boolean;
  initTheme: () => Promise<void>;
  updateTheme: (patch: Partial<ThemeSettings>) => Promise<void>;
  setSystemDark: (isDark: boolean) => void;
}

export const useThemeStore = create<ThemeStoreState>((set, get) => ({
  theme: createDefaultTheme(),
  systemDark: platformServices.systemTheme.prefersDark(),
  initialized: false,

  initTheme: async () => {
    const saved = await db.theme.get('primary');
    const theme = saved ?? createDefaultTheme();
    if (!saved) {
      await db.theme.put(theme);
    }
    const systemDark = platformServices.systemTheme.prefersDark();
    applyThemeToDocument(theme, systemDark);
    set({ theme, systemDark, initialized: true });
  },

  updateTheme: async (patch) => {
    const next: ThemeSettings = {
      ...get().theme,
      ...patch,
      id: 'primary',
      updatedAt: new Date().toISOString(),
    };
    applyThemeToDocument(next, get().systemDark);
    set({ theme: next });
    await db.theme.put(next);
  },

  setSystemDark: (isDark) => {
    set({ systemDark: isDark });
    applyThemeToDocument(get().theme, isDark);
  },
}));
