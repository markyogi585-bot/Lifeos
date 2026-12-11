import React, { useEffect, useMemo, useRef, useState } from 'react';
import { NavLink, useLocation, useNavigate } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { motion } from 'motion/react';
import {
  BarChart3,
  Bell,
  BookOpen,
  CalendarRange,
  CheckSquare,
  ChevronLeft,
  ChevronRight,
  Plus,
  Repeat,
  Search,
  Sparkles,
  Sun,
  Timer,
  User,
} from 'lucide-react';
import { db } from '../../db/lifeosDb';
import { useAppUIStore } from '../../store/appStore';
import { useThemeStore, WALLPAPER_ASSETS } from '../../store/themeStore';
import { platformServices } from '../../platform/webAdapters';
import { LiquidGlass } from '../glass/LiquidGlass';
import { BottomSheet } from '../ui/BottomSheet';
import { OfflineBanner, PWAInstallButton } from '../ui/PWAInstallButton';

interface NavItem {
  to: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  shortcut?: string;
}

const PRIMARY_TABS: NavItem[] = [
  { to: '/', label: 'Today', icon: Sun, shortcut: '1' },
  { to: '/planner', label: 'Planner', icon: CalendarRange, shortcut: '2' },
  { to: '/tasks', label: 'Tasks', icon: CheckSquare, shortcut: '3' },
  { to: '/focus', label: 'Focus', icon: Timer, shortcut: '4' },
  { to: '/profile', label: 'Profile', icon: User, shortcut: '5' },
];

const WORKSPACE_SECTIONS: NavItem[] = [
  { to: '/study', label: 'Study', icon: BookOpen },
  { to: '/habits', label: 'Habits & Goals', icon: Repeat },
  { to: '/routine', label: 'Routine', icon: Sparkles },
  { to: '/analytics', label: 'Analytics', icon: BarChart3 },
  { to: '/notifications', label: 'Notifications', icon: Bell },
];

const ROUTE_TITLES: Record<string, string> = {
  '/': 'Today',
  '/planner': 'Planner',
  '/tasks': 'Tasks',
  '/focus': 'Focus',
  '/profile': 'Profile',
  '/study': 'Study',
  '/habits': 'Habits & Goals',
  '/routine': 'Routine',
  '/analytics': 'Analytics',
  '/notifications': 'Notifications',
};

export const AppShell: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const location = useLocation();
  const navigate = useNavigate();
  const {
    sidebarCollapsed,
    toggleSidebar,
    openQuickAdd,
    globalSearchOpen,
    setGlobalSearchOpen,
  } = useAppUIStore();
  const theme = useThemeStore((s) => s.theme);

  const [scrolled, setScrolled] = useState(false);
  const [tabBarMinimized, setTabBarMinimized] = useState(false);
  const lastScrollYRef = useRef(0);

  const unreadNotifications = useLiveQuery(
    () => db.notifications.filter((n) => !n.read && n.status !== 'dismissed').count(),
    [],
    0
  );

  // Scroll listener for collapsing title, edge separation, and responsive tab bar minimization
  useEffect(() => {
    const onScroll = () => {
      const y = window.scrollY;
      setScrolled(y > 24);
      const delta = y - lastScrollYRef.current;
      if (y > 96 && delta > 14) {
        setTabBarMinimized(true);
      } else if (delta < -10 || y < 40) {
        setTabBarMinimized(false);
      }
      lastScrollYRef.current = y;
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  // Desktop keyboard shortcuts (1-5 primary tabs, N quick add, / search)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isEditing =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);
      if (isEditing || e.metaKey || e.ctrlKey || e.altKey) return;

      if (e.key === '/') {
        e.preventDefault();
        setGlobalSearchOpen(true);
      } else if (e.key.toLowerCase() === 'n') {
        e.preventDefault();
        openQuickAdd(location.pathname === '/planner' ? 'block' : 'task');
      } else if (['1', '2', '3', '4', '5'].includes(e.key)) {
        const idx = Number(e.key) - 1;
        if (PRIMARY_TABS[idx]) navigate(PRIMARY_TABS[idx].to);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [location.pathname, navigate, openQuickAdd, setGlobalSearchOpen]);

  const pageTitle = ROUTE_TITLES[location.pathname] ?? 'LifeOS';
  const isSecondaryRoute = WORKSPACE_SECTIONS.some((s) => s.to === location.pathname);

  const wallpaperUrl = useMemo(() => {
    if (theme.wallpaper === 'frost') return WALLPAPER_ASSETS.frost;
    if (theme.wallpaper === 'obsidian') return WALLPAPER_ASSETS.obsidian;
    if (theme.wallpaper === 'custom' && theme.customWallpaperUrl) return theme.customWallpaperUrl;
    return null;
  }, [theme.wallpaper, theme.customWallpaperUrl]);

  const quickAddContext =
    location.pathname === '/planner'
      ? 'block'
      : location.pathname === '/habits'
        ? 'habit'
        : location.pathname === '/study'
          ? 'study'
          : 'task';

  return (
    <div className="min-h-dvh flex relative">
      {/* Optional Wallpaper Layer with Contrast-Safe Scrim */}
      {wallpaperUrl && (
        <div className="fixed inset-0 z-0 pointer-events-none overflow-hidden">
          <img
            src={wallpaperUrl}
            alt=""
            referrerPolicy="no-referrer"
            className="w-full h-full object-cover opacity-35 dark:opacity-40"
          />
          <div
            className="absolute inset-0"
            style={{
              background:
                'linear-gradient(180deg, var(--edge-scrim-from) 0%, transparent 45%, var(--edge-scrim-from) 100%)',
            }}
          />
        </div>
      )}

      {/* Desktop Collapsible Sidebar */}
      <aside
        aria-label="Primary workspace navigation"
        className={`hidden lg:flex flex-col fixed top-0 left-0 bottom-0 z-30 border-r transition-[width] duration-200 ${
          sidebarCollapsed ? 'w-[76px]' : 'w-[248px]'
        }`}
        style={{
          backgroundColor: 'var(--bg-surface)',
          borderColor: 'var(--border-hairline)',
        }}
      >
        <div className="h-16 px-4 flex items-center justify-between gap-2">
          {!sidebarCollapsed && (
            <button
              type="button"
              onClick={() => navigate('/')}
              className="text-lg font-display font-bold tracking-tight whitespace-nowrap shrink-0 cursor-pointer"
              style={{ color: 'var(--text-primary)' }}
            >
              LifeOS
            </button>
          )}
          <button
            type="button"
            onClick={toggleSidebar}
            aria-label={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            className="min-w-[40px] min-h-[40px] rounded-xl flex items-center justify-center hover:bg-[var(--bg-surface-subtle)] transition-colors cursor-pointer"
            style={{ color: 'var(--text-secondary)' }}
          >
            {sidebarCollapsed ? (
              <ChevronRight className="w-4 h-4" />
            ) : (
              <ChevronLeft className="w-4 h-4" />
            )}
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-2 space-y-6">
          <div className="space-y-1">
            {PRIMARY_TABS.map((item) => {
              const Icon = item.icon;
              return (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.to === '/'}
                  className={({ isActive }) =>
                    `flex items-center gap-3 px-3 min-h-[42px] rounded-xl text-sm font-medium transition-colors whitespace-nowrap ${
                      isActive ? '' : 'hover:bg-[var(--bg-surface-subtle)]'
                    }`
                  }
                  style={({ isActive }) => ({
                    backgroundColor: isActive ? 'var(--accent-soft)' : undefined,
                    color: isActive ? 'var(--accent)' : 'var(--text-secondary)',
                  })}
                >
                  <Icon className="w-[18px] h-[18px] shrink-0" />
                  {!sidebarCollapsed && <span className="flex-1 truncate">{item.label}</span>}
                  {!sidebarCollapsed && item.shortcut && (
                    <span className="text-[11px] font-mono-num opacity-55">{item.shortcut}</span>
                  )}
                </NavLink>
              );
            })}
          </div>

          <div
            className="pt-4 border-t space-y-1"
            style={{ borderColor: 'var(--border-hairline)' }}
          >
            {!sidebarCollapsed && (
              <div
                className="px-3 pb-1 text-xs font-medium"
                style={{ color: 'var(--text-muted)' }}
              >
                Workspace
              </div>
            )}
            {WORKSPACE_SECTIONS.map((item) => {
              const Icon = item.icon;
              return (
                <NavLink
                  key={item.to}
                  to={item.to}
                  className={({ isActive }) =>
                    `flex items-center gap-3 px-3 min-h-[40px] rounded-xl text-sm font-medium transition-colors whitespace-nowrap ${
                      isActive ? '' : 'hover:bg-[var(--bg-surface-subtle)]'
                    }`
                  }
                  style={({ isActive }) => ({
                    backgroundColor: isActive ? 'var(--accent-soft)' : undefined,
                    color: isActive ? 'var(--accent)' : 'var(--text-secondary)',
                  })}
                >
                  <Icon className="w-[18px] h-[18px] shrink-0" />
                  {!sidebarCollapsed && <span className="flex-1 truncate">{item.label}</span>}
                  {!sidebarCollapsed && item.to === '/notifications' && unreadNotifications > 0 && (
                    <span
                      className="text-xs font-mono-num font-semibold"
                      style={{ color: 'var(--accent)' }}
                    >
                      {unreadNotifications}
                    </span>
                  )}
                </NavLink>
              );
            })}
          </div>
        </nav>

        <div
          className="p-3 border-t space-y-2"
          style={{ borderColor: 'var(--border-hairline)' }}
        >
          <button
            type="button"
            onClick={() => openQuickAdd(quickAddContext)}
            className="w-full min-h-[42px] px-3 rounded-xl flex items-center justify-center gap-2 text-sm font-medium transition-transform active:scale-[0.98] cursor-pointer"
            style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-fg)' }}
          >
            <Plus className="w-4 h-4 shrink-0" />
            {!sidebarCollapsed && <span className="whitespace-nowrap">Quick Add</span>}
          </button>
          {!sidebarCollapsed && (
            <div className="flex justify-center">
              <PWAInstallButton compact />
            </div>
          )}
        </div>
      </aside>

      {/* Main Content Region */}
      <div
        className={`flex-1 flex flex-col min-w-0 relative z-10 transition-[padding] duration-200 ${
          sidebarCollapsed ? 'lg:pl-[76px]' : 'lg:pl-[248px]'
        }`}
      >
        {/* Dynamic Scroll-Aware Top Toolbar */}
        <header className="sticky top-0 z-30">
          <div
            className={`scroll-edge-top pointer-events-none absolute inset-x-0 top-0 h-16 transition-opacity duration-200 ${
              scrolled ? 'opacity-100' : 'opacity-0'
            }`}
          />
          <div className="relative max-w-6xl mx-auto px-4 md:px-8 h-14 flex items-center justify-between gap-4">
            <div className="flex items-center gap-2 min-w-0">
              {isSecondaryRoute && (
                <button
                  type="button"
                  onClick={() => navigate(-1)}
                  aria-label="Go back"
                  className="lg:hidden min-w-[40px] min-h-[40px] -ml-2 rounded-full flex items-center justify-center cursor-pointer"
                  style={{ color: 'var(--text-primary)' }}
                >
                  <ChevronLeft className="w-5 h-5" />
                </button>
              )}
              <span
                className={`font-display font-semibold tracking-tight truncate transition-opacity duration-150 ${
                  scrolled ? 'text-base opacity-100' : 'text-base lg:opacity-0 opacity-95'
                }`}
                style={{ color: 'var(--text-primary)' }}
              >
                {pageTitle}
              </span>
            </div>

            <LiquidGlass
              rounded="full"
              className="flex items-center p-1 gap-0.5 shrink-0"
              style={{
                opacity: scrolled ? 0.98 : 0.92,
              }}
            >
              <button
                type="button"
                onClick={() => setGlobalSearchOpen(true)}
                aria-label="Search workspace"
                className="min-w-[38px] min-h-[38px] rounded-full flex items-center justify-center hover:bg-[var(--bg-surface-subtle)] transition-colors cursor-pointer"
                style={{ color: 'var(--text-primary)' }}
              >
                <Search className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => navigate('/notifications')}
                aria-label="Notification center"
                className="relative min-w-[38px] min-h-[38px] rounded-full flex items-center justify-center hover:bg-[var(--bg-surface-subtle)] transition-colors cursor-pointer"
                style={{ color: 'var(--text-primary)' }}
              >
                <Bell className="w-4 h-4" />
                {unreadNotifications > 0 && (
                  <span
                    className="absolute top-1.5 right-1.5 text-[10px] font-mono-num font-bold leading-none"
                    style={{ color: 'var(--accent)' }}
                  >
                    {unreadNotifications > 9 ? '9+' : unreadNotifications}
                  </span>
                )}
              </button>
            </LiquidGlass>
          </div>
        </header>

        {/* Page Main Viewport */}
        <main className="flex-1 w-full max-w-6xl mx-auto px-4 md:px-8 pt-2 pb-28 lg:pb-12">
          {children}
        </main>
      </div>

      {/* Mobile Floating Liquid Glass Bottom Tab Bar + Context-Sensitive Quick Add Orb */}
      <div className="lg:hidden fixed bottom-0 inset-x-0 z-40 pointer-events-none">
        <div className="scroll-edge-bottom absolute inset-x-0 bottom-0 h-24 pointer-events-none" />
        <div
          className="relative px-3.5 pb-[max(0.65rem,env(safe-area-inset-bottom))] pt-2 flex items-center justify-center gap-2.5"
        >
          <LiquidGlass
            as="nav"
            aria-label="Primary tabs"
            interactive
            refraction
            rounded="full"
            className="pointer-events-auto flex items-center p-1 gap-0.5 max-w-[360px] flex-1"
            style={{
              transform: tabBarMinimized ? 'scale(0.92) translateY(6px)' : 'scale(1) translateY(0)',
            }}
          >
            {PRIMARY_TABS.map((tab) => {
              const Icon = tab.icon;
              const active =
                tab.to === '/'
                  ? location.pathname === '/'
                  : location.pathname.startsWith(tab.to);
              return (
                <button
                  key={tab.to}
                  type="button"
                  onClick={() => {
                    platformServices.haptics.impact('light');
                    navigate(tab.to);
                  }}
                  aria-current={active ? 'page' : undefined}
                  className="relative flex-1 min-h-[44px] flex flex-col items-center justify-center rounded-full px-1 transition-colors cursor-pointer"
                  style={{
                    color: active ? 'var(--accent)' : 'var(--text-secondary)',
                  }}
                >
                  {active && (
                    <motion.span
                      layoutId="lifeos-tab-indicator"
                      transition={{ type: 'spring', stiffness: 480, damping: 34 }}
                      className="absolute inset-0.5 rounded-full"
                      style={{
                        backgroundColor: 'var(--accent-soft)',
                        border: '1px solid var(--accent-border)',
                      }}
                    />
                  )}
                  <Icon className="relative z-10 w-[19px] h-[19px] stroke-[2]" />
                  {!tabBarMinimized && (
                    <span className="relative z-10 text-[10px] font-medium leading-none mt-1 whitespace-nowrap">
                      {tab.label}
                    </span>
                  )}
                </button>
              );
            })}
          </LiquidGlass>

          {/* Context-Sensitive Quick Add Glass Orb */}
          <LiquidGlass
            interactive
            rounded="full"
            tint="accent"
            className="pointer-events-auto shrink-0"
            style={{
              transform: tabBarMinimized ? 'scale(0.9) translateY(6px)' : 'scale(1) translateY(0)',
            }}
          >
            <button
              type="button"
              aria-label="Quick add item"
              onClick={() => {
                platformServices.haptics.impact('medium');
                openQuickAdd(quickAddContext);
              }}
              className="w-[50px] h-[50px] rounded-full flex items-center justify-center cursor-pointer"
              style={{ color: 'var(--accent)' }}
            >
              <Plus className="w-5 h-5 stroke-[2.4]" />
            </button>
          </LiquidGlass>
        </div>
      </div>

      <OfflineBanner />
      <GlobalSearchSheet open={globalSearchOpen} onClose={() => setGlobalSearchOpen(false)} />
    </div>
  );
};

const GlobalSearchSheet: React.FC<{ open: boolean; onClose: () => void }> = ({ open, onClose }) => {
  const [query, setQuery] = useState('');
  const navigate = useNavigate();

  const tasks = useLiveQuery(() => db.tasks.filter((t) => !t.deletedAt).toArray(), [], []);
  const habits = useLiveQuery(() => db.habits.toArray(), [], []);
  const subjects = useLiveQuery(() => db.studySubjects.toArray(), [], []);
  const timetables = useLiveQuery(() => db.timetables.toArray(), [], []);

  const q = query.trim().toLowerCase();

  const matchedTasks = useMemo(
    () =>
      q
        ? tasks.filter(
            (t) =>
              t.title.toLowerCase().includes(q) ||
              t.notes.toLowerCase().includes(q) ||
              t.tags.some((tag) => tag.toLowerCase().includes(q))
          )
        : tasks.slice(0, 5),
    [q, tasks]
  );

  const matchedHabits = useMemo(
    () => (q ? habits.filter((h) => h.title.toLowerCase().includes(q)) : []),
    [q, habits]
  );

  const matchedSubjects = useMemo(
    () => (q ? subjects.filter((s) => s.name.toLowerCase().includes(q)) : []),
    [q, subjects]
  );

  const matchedTimetables = useMemo(
    () => (q ? timetables.filter((tt) => tt.name.toLowerCase().includes(q)) : []),
    [q, timetables]
  );

  return (
    <BottomSheet open={open} onClose={onClose} title="Search LifeOS" subtitle="Press / anywhere to jump directly">
      <input
        type="search"
        autoFocus
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder="Search tasks, tags, habits, subjects, timetables..."
        className="w-full px-3.5 py-2.5 text-sm"
      />

      <div className="space-y-4">
        {matchedTasks.length > 0 && (
          <div className="space-y-1">
            <div className="text-xs font-medium" style={{ color: 'var(--text-muted)' }}>
              Tasks
            </div>
            {matchedTasks.slice(0, 6).map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => {
                  onClose();
                  navigate('/tasks');
                }}
                className="w-full text-left px-3 py-2.5 rounded-xl hover:bg-[var(--bg-surface-subtle)] flex items-center justify-between gap-3 cursor-pointer"
              >
                <span className="text-sm font-medium truncate" style={{ color: 'var(--text-primary)' }}>
                  {t.title}
                </span>
                <span className="text-xs shrink-0" style={{ color: 'var(--text-muted)' }}>
                  {t.status.replace('_', ' ')}
                </span>
              </button>
            ))}
          </div>
        )}

        {matchedHabits.length > 0 && (
          <div className="space-y-1">
            <div className="text-xs font-medium" style={{ color: 'var(--text-muted)' }}>
              Habits
            </div>
            {matchedHabits.map((h) => (
              <button
                key={h.id}
                type="button"
                onClick={() => {
                  onClose();
                  navigate('/habits');
                }}
                className="w-full text-left px-3 py-2.5 rounded-xl hover:bg-[var(--bg-surface-subtle)] text-sm font-medium cursor-pointer"
                style={{ color: 'var(--text-primary)' }}
              >
                {h.title}
              </button>
            ))}
          </div>
        )}

        {matchedSubjects.length > 0 && (
          <div className="space-y-1">
            <div className="text-xs font-medium" style={{ color: 'var(--text-muted)' }}>
              Study Subjects
            </div>
            {matchedSubjects.map((s) => (
              <button
                key={s.id}
                type="button"
                onClick={() => {
                  onClose();
                  navigate('/study');
                }}
                className="w-full text-left px-3 py-2.5 rounded-xl hover:bg-[var(--bg-surface-subtle)] text-sm font-medium cursor-pointer"
                style={{ color: 'var(--text-primary)' }}
              >
                {s.name}
              </button>
            ))}
          </div>
        )}

        {matchedTimetables.length > 0 && (
          <div className="space-y-1">
            <div className="text-xs font-medium" style={{ color: 'var(--text-muted)' }}>
              Timetables
            </div>
            {matchedTimetables.map((tt) => (
              <button
                key={tt.id}
                type="button"
                onClick={() => {
                  onClose();
                  navigate('/planner');
                }}
                className="w-full text-left px-3 py-2.5 rounded-xl hover:bg-[var(--bg-surface-subtle)] text-sm font-medium cursor-pointer"
                style={{ color: 'var(--text-primary)' }}
              >
                {tt.name}
              </button>
            ))}
          </div>
        )}

        {q &&
          matchedTasks.length === 0 &&
          matchedHabits.length === 0 &&
          matchedSubjects.length === 0 &&
          matchedTimetables.length === 0 && (
            <p className="text-sm text-center py-6" style={{ color: 'var(--text-muted)' }}>
              No items match &ldquo;{query}&rdquo;.
            </p>
          )}
      </div>
    </BottomSheet>
  );
};
