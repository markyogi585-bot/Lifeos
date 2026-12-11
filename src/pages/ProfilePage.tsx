import React, { useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { useNavigate } from 'react-router-dom';
import {
  BarChart3,
  Bell,
  BookOpen,
  Download,
  FileSpreadsheet,
  Repeat,
  SlidersHorizontal,
  Smartphone,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  deleteAllLifeOSData,
  exportLifeOSBackup,
  exportTasksToCsv,
  importLifeOSBackup,
} from '../db/backup';
import { createDefaultTheme, db } from '../db/lifeosDb';
import type { ThemeMode, WallpaperOption } from '../domain/types';
import { useAppUIStore } from '../store/appStore';
import { ACCENT_PRESETS, useThemeStore, WALLPAPER_ASSETS } from '../store/themeStore';
import { formatMinutesToTime } from '../utils/time';
import { ConfirmDialog } from '../components/ui/BottomSheet';
import {
  AnimatedToggle,
  GlassButton,
  GlassSlider,
  SegmentedControl,
} from '../components/ui/GlassControls';
import { PWAInstallButton } from '../components/ui/PWAInstallButton';

export const ProfilePage: React.FC = () => {
  const navigate = useNavigate();
  const { setOnboardingOpen, pushToast } = useAppUIStore();
  const { theme, updateTheme } = useThemeStore();

  const profile = useLiveQuery(() => db.profile.get('primary'));
  const taskCount = useLiveQuery(() => db.tasks.count(), [], 0);
  const timetableCount = useLiveQuery(() => db.timetables.count(), [], 0);
  const focusCount = useLiveQuery(() => db.focusSessions.count(), [], 0);

  const importInputRef = useRef<HTMLInputElement | null>(null);
  const wallpaperInputRef = useRef<HTMLInputElement | null>(null);
  const [importStrategy, setImportStrategy] = useState<'merge_skip_duplicates' | 'replace_all'>(
    'merge_skip_duplicates'
  );
  const [wipeConfirmOpen, setWipeConfirmOpen] = useState(false);

  const downloadBlob = (content: string, filename: string, mime: string) => {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const handleExportJson = async () => {
    const payload = await exportLifeOSBackup();
    downloadBlob(
      JSON.stringify(payload, null, 2),
      `lifeos-backup-${new Date().toISOString().slice(0, 10)}.json`,
      'application/json'
    );
    pushToast({ title: 'JSON backup downloaded' });
  };

  const handleExportCsv = async () => {
    const csv = await exportTasksToCsv();
    downloadBlob(
      csv,
      `lifeos-tasks-${new Date().toISOString().slice(0, 10)}.csv`,
      'text/csv;charset=utf-8'
    );
    pushToast({ title: 'Tasks CSV exported' });
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      const result = await importLifeOSBackup(text, importStrategy);
      await useThemeStore.getState().initTheme();
      pushToast({
        title: 'Backup restored',
        description: `Imported ${result.importedRecords} records (${result.skippedDuplicates} duplicates skipped).`,
      });
    } catch (err) {
      pushToast({
        title: 'Import failed',
        description: err instanceof Error ? err.message : 'Invalid backup file.',
        tone: 'danger',
      });
    }
  };

  const handleCustomWallpaperUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        void updateTheme({ wallpaper: 'custom', customWallpaperUrl: reader.result });
        pushToast({ title: 'Custom wallpaper applied' });
      }
    };
    reader.readAsDataURL(file);
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-3xl font-display font-bold tracking-tight" style={{ color: 'var(--text-primary)' }}>
            Profile &amp; System
          </h1>
          <p className="text-sm mt-1" style={{ color: 'var(--text-secondary)' }}>
            Appearance engine, personal baseline, offline backups, and platform configuration.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <PWAInstallButton />
          <GlassButton
            variant="primary"
            size="sm"
            icon={<SlidersHorizontal className="w-4 h-4" />}
            onClick={() => setOnboardingOpen(true)}
          >
            Edit Personal Baseline
          </GlassButton>
        </div>
      </div>

      {/* Personal Summary & Quick Navigation to Secondary Modules */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-5 surface-card rounded-2xl p-5 space-y-3">
          <div className="text-xs font-medium" style={{ color: 'var(--text-muted)' }}>
            Personal Workspace
          </div>
          <div className="text-xl font-display font-bold" style={{ color: 'var(--text-primary)' }}>
            {profile?.name ? profile.name : 'Personal LifeOS'}
          </div>
          <div className="text-xs space-y-1.5" style={{ color: 'var(--text-secondary)' }}>
            <div>Timezone: {profile?.timezone ?? 'Local'}</div>
            <div className="font-mono-num">
              Preferred Window: {formatMinutesToTime(profile?.preferredWakeMin ?? 420)} –{' '}
              {formatMinutesToTime(profile?.preferredBedMin ?? 1380)}
            </div>
            <div>
              Default Mode:{' '}
              <span className="capitalize font-medium">{profile?.defaultSchedulingMode ?? 'hybrid'}</span>
            </div>
            <div className="font-mono-num pt-1" style={{ color: 'var(--text-muted)' }}>
              {taskCount} tasks · {timetableCount} timetables · {focusCount} focus sessions stored locally
            </div>
          </div>
        </div>

        <div className="lg:col-span-7 grid grid-cols-2 sm:grid-cols-3 gap-2.5">
          {[
            { to: '/routine', label: 'Routine Engine', desc: 'Progressive wake pace', icon: Sparkles },
            { to: '/study', label: 'Study', desc: 'Subjects & exams', icon: BookOpen },
            { to: '/habits', label: 'Habits & Goals', desc: 'Consistency & milestones', icon: Repeat },
            { to: '/analytics', label: 'Analytics', desc: 'Real activity insights', icon: BarChart3 },
            { to: '/notifications', label: 'Notifications', desc: 'Alerts & quiet hours', icon: Bell },
          ].map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.to}
                type="button"
                onClick={() => navigate(item.to)}
                className="surface-card rounded-2xl p-4 text-left flex flex-col justify-between gap-3 hover:border-[var(--accent-border)] transition-colors cursor-pointer"
              >
                <Icon className="w-4 h-4" style={{ color: 'var(--accent)' }} />
                <div>
                  <div className="text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
                    {item.label}
                  </div>
                  <div className="text-xs mt-0.5" style={{ color: 'var(--text-muted)' }}>
                    {item.desc}
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* Global Theme & Liquid Glass Engine */}
      <section className="surface-card rounded-2xl p-5 md:p-6 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold" style={{ color: 'var(--text-primary)' }}>
              Appearance &amp; Liquid Glass Engine
            </h2>
            <p className="text-xs mt-0.5" style={{ color: 'var(--text-secondary)' }}>
              Every toolbar, sheet, control, input, and scrollbar adapts instantaneously and persists locally.
            </p>
          </div>
          <GlassButton
            variant="ghost"
            size="sm"
            onClick={() => void updateTheme(createDefaultTheme())}
          >
            Reset Defaults
          </GlassButton>
        </div>

        {/* Theme Mode */}
        <div className="space-y-2">
          <div className="text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
            Appearance Mode
          </div>
          <SegmentedControl<ThemeMode>
            layoutId="theme-mode-select"
            value={theme.mode}
            onChange={(mode) => void updateTheme({ mode })}
            options={[
              { value: 'light', label: 'Light' },
              { value: 'dark', label: 'Dark' },
              { value: 'amoled', label: 'AMOLED Black' },
              { value: 'system', label: 'System' },
            ]}
          />
        </div>

        {/* Accent Color */}
        <div className="space-y-2">
          <div className="text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
            Accent Color
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            {ACCENT_PRESETS.map((preset) => {
              const active = theme.accentColor.toLowerCase() === preset.hex.toLowerCase();
              return (
                <button
                  key={preset.hex}
                  type="button"
                  onClick={() => void updateTheme({ accentColor: preset.hex })}
                  aria-label={`Set accent color ${preset.name}`}
                  className="min-h-[40px] px-3 rounded-xl surface-subtle flex items-center gap-2 text-xs font-medium cursor-pointer"
                  style={{
                    border: active ? `1.5px solid ${preset.hex}` : '1px solid var(--border-hairline)',
                  }}
                >
                  <span
                    className="w-3.5 h-3.5 rounded-full shrink-0"
                    style={{ backgroundColor: preset.hex }}
                  />
                  <span>{preset.name}</span>
                </button>
              );
            })}

            <label className="min-h-[40px] px-3 rounded-xl surface-subtle flex items-center gap-2 text-xs font-medium cursor-pointer border border-[var(--border-hairline)]">
              <input
                type="color"
                value={theme.accentColor}
                onChange={(e) => void updateTheme({ accentColor: e.target.value })}
                className="w-5 h-5 border-0 p-0 bg-transparent cursor-pointer"
              />
              <span>Custom</span>
            </label>
          </div>
        </div>

        {/* Optional Wallpapers & Custom Background */}
        <div className="space-y-2.5">
          <div className="text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
            Ambient Wallpaper
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {(
              [
                { id: 'none', label: 'Clean Canvas', thumb: null },
                { id: 'frost', label: 'Frost Horizon', thumb: WALLPAPER_ASSETS.frost },
                { id: 'obsidian', label: 'Obsidian Silk', thumb: WALLPAPER_ASSETS.obsidian },
              ] as Array<{ id: WallpaperOption; label: string; thumb: string | null }>
            ).map((wp) => {
              const active = theme.wallpaper === wp.id;
              return (
                <button
                  key={wp.id}
                  type="button"
                  onClick={() => void updateTheme({ wallpaper: wp.id })}
                  className="rounded-2xl overflow-hidden text-left border transition-colors cursor-pointer"
                  style={{
                    borderColor: active ? 'var(--accent)' : 'var(--border-hairline)',
                    backgroundColor: 'var(--bg-surface-subtle)',
                  }}
                >
                  <div className="h-16 w-full overflow-hidden">
                    {wp.thumb ? (
                      <img
                        src={wp.thumb}
                        alt={wp.label}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <div
                        className="w-full h-full"
                        style={{ backgroundColor: 'var(--bg-canvas)' }}
                      />
                    )}
                  </div>
                  <div className="px-3 py-2 text-xs font-medium" style={{ color: 'var(--text-primary)' }}>
                    {wp.label}
                  </div>
                </button>
              );
            })}

            <button
              type="button"
              onClick={() => wallpaperInputRef.current?.click()}
              className="rounded-2xl overflow-hidden text-left border transition-colors cursor-pointer flex flex-col justify-between"
              style={{
                borderColor: theme.wallpaper === 'custom' ? 'var(--accent)' : 'var(--border-hairline)',
                backgroundColor: 'var(--bg-surface-subtle)',
              }}
            >
              <div className="h-16 w-full flex items-center justify-center" style={{ color: 'var(--text-muted)' }}>
                <Upload className="w-5 h-5" />
              </div>
              <div className="px-3 py-2 text-xs font-medium" style={{ color: 'var(--text-primary)' }}>
                Upload Image
              </div>
            </button>
            <input
              ref={wallpaperInputRef}
              type="file"
              accept="image/*"
              onChange={handleCustomWallpaperUpload}
              className="hidden"
            />
          </div>

          <div className="flex flex-wrap items-center gap-3 pt-1">
            <label className="text-xs font-medium flex items-center gap-2" style={{ color: 'var(--text-secondary)' }}>
              <span>Custom Canvas Tint:</span>
              <input
                type="color"
                value={theme.customBackground || '#F4F5F8'}
                onChange={(e) => void updateTheme({ customBackground: e.target.value })}
                className="w-7 h-7 rounded cursor-pointer"
              />
            </label>
            {theme.customBackground && (
              <button
                type="button"
                onClick={() => void updateTheme({ customBackground: '' })}
                className="text-xs font-medium cursor-pointer"
                style={{ color: 'var(--accent)' }}
              >
                Clear custom background
              </button>
            )}
          </div>
        </div>

        {/* Glass Transparency, Blur, & Accessibility Controls */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6 pt-2">
          <div className="space-y-4">
            <GlassSlider
              label="Liquid Glass Opacity"
              value={Math.round(theme.glassTransparency * 100)}
              min={35}
              max={92}
              valueLabel={`${Math.round(theme.glassTransparency * 100)}%`}
              onChange={(v) => void updateTheme({ glassTransparency: v / 100 })}
            />
            <GlassSlider
              label="Backdrop Blur Intensity"
              value={theme.blurIntensity}
              min={6}
              max={32}
              valueLabel={`${theme.blurIntensity}px`}
              onChange={(v) => void updateTheme({ blurIntensity: v })}
            />
          </div>

          <div className="divide-y" style={{ borderColor: 'var(--border-hairline)' }}>
            <AnimatedToggle
              checked={theme.reducedTransparency}
              onChange={(v) => void updateTheme({ reducedTransparency: v })}
              label="Reduced Transparency"
              description="Replaces translucent glass with solid high-legibility surfaces."
            />
            <AnimatedToggle
              checked={theme.reducedMotion}
              onChange={(v) => void updateTheme({ reducedMotion: v })}
              label="Reduced Motion"
              description="Disables spring motion and optical pointer lighting."
            />
            <AnimatedToggle
              checked={theme.highContrast}
              onChange={(v) => void updateTheme({ highContrast: v })}
              label="High Contrast"
              description="Increases border crispness and foreground text contrast."
            />
          </div>
        </div>
      </section>

      {/* Data Ownership, Offline Backup & Export */}
      <section className="surface-card rounded-2xl p-5 md:p-6 space-y-5">
        <div>
          <h2 className="text-lg font-semibold" style={{ color: 'var(--text-primary)' }}>
            Data Ownership &amp; Offline Privacy
          </h2>
          <p className="text-xs mt-0.5" style={{ color: 'var(--text-secondary)' }}>
            All records stay inside your device&apos;s IndexedDB database. No account required and zero external telemetry.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <GlassButton
            variant="primary"
            size="sm"
            icon={<Download className="w-4 h-4" />}
            onClick={() => void handleExportJson()}
          >
            Download JSON Backup
          </GlassButton>
          <GlassButton
            variant="subtle"
            size="sm"
            icon={<FileSpreadsheet className="w-4 h-4" />}
            onClick={() => void handleExportCsv()}
          >
            Export Tasks CSV
          </GlassButton>
          <GlassButton
            variant="subtle"
            size="sm"
            icon={<Upload className="w-4 h-4" />}
            onClick={() => importInputRef.current?.click()}
          >
            Restore JSON Backup
          </GlassButton>
          <input
            ref={importInputRef}
            type="file"
            accept="application/json,.json"
            onChange={handleImportFile}
            className="hidden"
          />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t" style={{ borderColor: 'var(--border-hairline)' }}>
          <div className="flex items-center gap-2 text-xs">
            <span style={{ color: 'var(--text-secondary)' }}>Import Mode:</span>
            <select
              value={importStrategy}
              onChange={(e) =>
                setImportStrategy(e.target.value as 'merge_skip_duplicates' | 'replace_all')
              }
              className="px-2.5 py-1.5 text-xs"
            >
              <option value="merge_skip_duplicates">Merge &amp; skip duplicates</option>
              <option value="replace_all">Replace existing data</option>
            </select>
          </div>

          <GlassButton
            variant="danger"
            size="sm"
            icon={<Trash2 className="w-4 h-4" />}
            onClick={() => setWipeConfirmOpen(true)}
          >
            Delete All Local Data
          </GlassButton>
        </div>
      </section>

      {/* Capacitor Android Integration Readiness */}
      <section className="surface-card rounded-2xl p-5 flex items-start gap-3.5">
        <Smartphone className="w-5 h-5 mt-0.5 shrink-0" style={{ color: 'var(--accent)' }} />
        <div className="space-y-1 text-xs leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
          <div className="text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
            Capacitor Android Architecture Ready
          </div>
          <p>
            LifeOS cleanly separates web runtime features (IndexedDB, Service Worker PWA, Web Notifications, theme-color bar sync) from native Android platform interfaces (AlarmManager, WorkManager, native Notification Channels, Status/Navigation Bar edge-to-edge sync, and device boot rescheduling).
          </p>
        </div>
      </section>

      <ConfirmDialog
        open={wipeConfirmOpen}
        title="Delete all local LifeOS data?"
        description="This permanently erases all tasks, timetables, focus sessions, habits, study records, wake logs, and settings on this device. Export a JSON backup first if you want a copy."
        confirmLabel="Erase Everything"
        danger
        onCancel={() => setWipeConfirmOpen(false)}
        onConfirm={async () => {
          await deleteAllLifeOSData();
          await useThemeStore.getState().initTheme();
          setWipeConfirmOpen(false);
          pushToast({ title: 'All local data erased', description: 'Workspace reset to empty state.' });
        }}
      />
    </div>
  );
};
