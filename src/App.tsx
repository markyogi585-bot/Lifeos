import React, { Suspense, lazy, useEffect, useState } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { ensureInitializedDefaults } from './db/lifeosDb';
import { platformServices } from './platform/webAdapters';
import { useAppUIStore } from './store/appStore';
import { useThemeStore } from './store/themeStore';
import { LiquidGlassFilterDefs } from './components/glass/LiquidGlass';
import { AppShell } from './components/layout/AppShell';
import { ToastContainer } from './components/ui/ToastContainer';
import { AdaptivePlanModal } from './components/planning/AdaptivePlanModal';
import { QuickAddSheet } from './components/planning/QuickAddSheet';
import { OnboardingSheet } from './components/planning/OnboardingSheet';

const TodayPage = lazy(() => import('./pages/TodayPage').then((m) => ({ default: m.TodayPage })));
const PlannerPage = lazy(() =>
  import('./pages/PlannerPage').then((m) => ({ default: m.PlannerPage }))
);
const TasksPage = lazy(() => import('./pages/TasksPage').then((m) => ({ default: m.TasksPage })));
const FocusPage = lazy(() => import('./pages/FocusPage').then((m) => ({ default: m.FocusPage })));
const StudyPage = lazy(() => import('./pages/StudyPage').then((m) => ({ default: m.StudyPage })));
const HabitsPage = lazy(() =>
  import('./pages/HabitsPage').then((m) => ({ default: m.HabitsPage }))
);
const RoutinePage = lazy(() =>
  import('./pages/RoutinePage').then((m) => ({ default: m.RoutinePage }))
);
const AnalyticsPage = lazy(() =>
  import('./pages/AnalyticsPage').then((m) => ({ default: m.AnalyticsPage }))
);
const NotificationsPage = lazy(() =>
  import('./pages/NotificationsPage').then((m) => ({ default: m.NotificationsPage }))
);
const ProfilePage = lazy(() =>
  import('./pages/ProfilePage').then((m) => ({ default: m.ProfilePage }))
);

class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { error: Error | null }
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { error: null };
  }

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  render() {
    if (this.state.error) {
      return (
        <div className="min-h-dvh flex items-center justify-center p-6">
          <div className="surface-card rounded-2xl p-6 max-w-md w-full space-y-3">
            <h1 className="text-lg font-semibold" style={{ color: 'var(--text-primary)' }}>
              Something interrupted LifeOS
            </h1>
            <p className="text-sm" style={{ color: 'var(--text-secondary)' }}>
              {this.state.error.message}
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="px-4 py-2 rounded-xl text-sm font-medium cursor-pointer"
              style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-fg)' }}
            >
              Reload Workspace
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

const PageSkeleton: React.FC = () => (
  <div className="space-y-5 animate-pulse pt-2">
    <div className="h-9 w-56 rounded-xl surface-subtle" />
    <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
      {[0, 1, 2, 3].map((i) => (
        <div key={i} className="h-24 rounded-2xl surface-card" />
      ))}
    </div>
    <div className="h-64 rounded-2xl surface-card" />
  </div>
);

export default function App() {
  const initTheme = useThemeStore((s) => s.initTheme);
  const setSystemDark = useThemeStore((s) => s.setSystemDark);
  const { startMyDayOpen, setStartMyDayOpen, replanOpen, setReplanOpen } = useAppUIStore();
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let active = true;
    (async () => {
      await ensureInitializedDefaults();
      await initTheme();
      if (active) setReady(true);
    })();

    const unsubscribe = platformServices.systemTheme.subscribe((isDark) => {
      setSystemDark(isDark);
    });

    return () => {
      active = false;
      unsubscribe();
    };
  }, [initTheme, setSystemDark]);

  return (
    <ErrorBoundary>
      <BrowserRouter>
        <LiquidGlassFilterDefs />
        {ready ? (
          <AppShell>
            <Suspense fallback={<PageSkeleton />}>
              <Routes>
                <Route path="/" element={<TodayPage />} />
                <Route path="/planner" element={<PlannerPage />} />
                <Route path="/tasks" element={<TasksPage />} />
                <Route path="/focus" element={<FocusPage />} />
                <Route path="/study" element={<StudyPage />} />
                <Route path="/habits" element={<HabitsPage />} />
                <Route path="/routine" element={<RoutinePage />} />
                <Route path="/analytics" element={<AnalyticsPage />} />
                <Route path="/notifications" element={<NotificationsPage />} />
                <Route path="/profile" element={<ProfilePage />} />
                <Route path="*" element={<Navigate to="/" replace />} />
              </Routes>
            </Suspense>
          </AppShell>
        ) : (
          <div className="max-w-6xl mx-auto px-4 md:px-8 pt-16">
            <PageSkeleton />
          </div>
        )}

        <AdaptivePlanModal
          open={startMyDayOpen}
          intent="start_day"
          onClose={() => setStartMyDayOpen(false)}
        />
        <AdaptivePlanModal
          open={replanOpen}
          intent="replan"
          onClose={() => setReplanOpen(false)}
        />
        <QuickAddSheet />
        <OnboardingSheet />
        <ToastContainer />
      </BrowserRouter>
    </ErrorBoundary>
  );
}
