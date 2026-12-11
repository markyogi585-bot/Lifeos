import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { format } from 'date-fns';
import {
  ArrowRight,
  BarChart3,
  BookOpen,
  CalendarRange,
  CheckCircle2,
  Clock,
  Lock,
  Play,
  Plus,
  RefreshCw,
  Repeat,
  SlidersHorizontal,
  Sparkles,
  Sun,
  Timer,
} from 'lucide-react';
import { db } from '../db/lifeosDb';
import type { ScheduledBlockInstance } from '../domain/types';
import { detectOverlaps, doesRecurringTaskApplyOnDate, findFreeGaps } from '../engines/adaptiveScheduler';
import { useAppUIStore } from '../store/appStore';
import {
  addDaysToDateStr,
  formatDurationMinutes,
  formatMinutesToTime,
  getCurrentMinutesOfDay,
  getTodayDateStr,
} from '../utils/time';
import { LiquidGlass } from '../components/glass/LiquidGlass';
import { EmptyState, GlassButton, GlassCheckbox, ProgressRing } from '../components/ui/GlassControls';

export const TodayPage: React.FC = () => {
  const navigate = useNavigate();
  const {
    setStartMyDayOpen,
    setReplanOpen,
    setOnboardingOpen,
    openQuickAdd,
    pushToast,
  } = useAppUIStore();

  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 30000);
    return () => window.clearInterval(id);
  }, []);

  const today = getTodayDateStr(now);
  const currentMin = getCurrentMinutesOfDay(now);

  const profile = useLiveQuery(() => db.profile.get('primary'));
  const dailyPlan = useLiveQuery(() => db.dailyPlans.get(today), [today]);
  const allTasks = useLiveQuery(() => db.tasks.filter((t) => !t.deletedAt && !t.archived).toArray(), [], []);
  const focusSessions = useLiveQuery(
    () => db.focusSessions.where('date').equals(today).toArray(),
    [today],
    []
  );
  const habits = useLiveQuery(() => db.habits.filter((h) => !h.paused).toArray(), [], []);
  const todayHabitLogs = useLiveQuery(
    () => db.habitLogs.where('date').equals(today).toArray(),
    [today],
    []
  );

  // Tasks relevant for today (scheduled today, recurring today, or overdue)
  const todayTasks = useMemo(() => {
    return allTasks
      .filter((t) => doesRecurringTaskApplyOnDate(t, today) || (t.deadline && t.deadline <= today && t.status !== 'completed'))
      .sort((a, b) => {
        const pOrder = { urgent: 0, high: 1, medium: 2, low: 3 };
        return pOrder[a.priority] - pOrder[b.priority] || a.order - b.order;
      });
  }, [allTasks, today]);

  const completedTodayTasks = useMemo(
    () => todayTasks.filter((t) => t.status === 'completed'),
    [todayTasks]
  );
  const pendingTodayTasks = useMemo(
    () => todayTasks.filter((t) => t.status !== 'completed' && t.status !== 'cancelled' && t.status !== 'skipped'),
    [todayTasks]
  );

  const activeBlocks = useMemo<ScheduledBlockInstance[]>(() => {
    if (dailyPlan) return dailyPlan.activeBlocks;
    // Build preview from timed tasks if user hasn't started day yet
    return todayTasks
      .filter((t) => typeof t.scheduledStartMin === 'number')
      .map((t) => ({
        id: `task_${t.id}`,
        sourceType: 'task' as const,
        sourceId: t.id,
        title: t.title,
        startMin: t.scheduledStartMin!,
        endMin: t.scheduledEndMin ?? Math.min(1440, t.scheduledStartMin! + t.estimatedMinutes),
        originalStartMin: t.scheduledStartMin!,
        originalEndMin: t.scheduledEndMin ?? Math.min(1440, t.scheduledStartMin! + t.estimatedMinutes),
        blockType: t.isFixed ? ('fixed' as const) : ('flexible' as const),
        priority: t.priority,
        isFixed: t.isFixed,
        isRestOrMeal: t.isRestOrMeal,
        allowShorten: t.allowShorten,
        minimumMinutes: t.minimumMinutes ?? t.estimatedMinutes,
        status: t.status === 'completed' ? ('completed' as const) : ('planned' as const),
      }))
      .sort((a, b) => a.startMin - b.startMin);
  }, [dailyPlan, todayTasks]);

  const currentBlock = useMemo(
    () =>
      activeBlocks.find(
        (b) =>
          b.status !== 'completed' &&
          b.status !== 'skipped' &&
          b.status !== 'deferred' &&
          b.startMin <= currentMin &&
          b.endMin > currentMin
      ),
    [activeBlocks, currentMin]
  );

  const upcomingBlock = useMemo(
    () =>
      activeBlocks.find(
        (b) =>
          b.status !== 'completed' &&
          b.status !== 'skipped' &&
          b.status !== 'deferred' &&
          b.startMin > currentMin
      ),
    [activeBlocks, currentMin]
  );

  const bedMin = dailyPlan?.plannedBedMin ?? profile?.preferredBedMin ?? 1380;
  const availableRemainingMinutes = useMemo(() => {
    const endWindow = bedMin <= currentMin ? 1440 : bedMin;
    const occupied = activeBlocks.filter(
      (b) => b.status !== 'skipped' && b.status !== 'deferred' && b.status !== 'missed'
    );
    const gaps = findFreeGaps(occupied, currentMin, endWindow, 5);
    return gaps.reduce((s, g) => s + g.durationMin, 0);
  }, [activeBlocks, currentMin, bedMin]);

  const focusMinutesToday = useMemo(
    () => Math.round(focusSessions.reduce((sum, s) => sum + s.actualFocusSec, 0) / 60),
    [focusSessions]
  );

  const habitLogMap = useMemo(() => {
    const map = new Map<string, { value: number; completed: boolean }>();
    for (const log of todayHabitLogs) {
      map.set(log.habitId, { value: log.value, completed: log.completed });
    }
    return map;
  }, [todayHabitLogs]);

  const completedHabitsCount = useMemo(
    () => habits.filter((h) => habitLogMap.get(h.id)?.completed).length,
    [habits, habitLogMap]
  );

  const overlaps = useMemo(() => detectOverlaps(activeBlocks), [activeBlocks]);
  const overdueBlocks = useMemo(
    () =>
      activeBlocks.filter(
        (b) =>
          (b.status === 'planned' || b.status === 'in_progress') &&
          b.endMin <= currentMin
      ),
    [activeBlocks, currentMin]
  );

  const greetingName = profile?.name ? `, ${profile.name}` : '';
  const hour = now.getHours();
  const greeting = hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';

  const toggleBlockComplete = async (blockId: string, sourceType: 'task' | 'timetable', sourceId: string) => {
    const nowIso = new Date().toISOString();
    if (dailyPlan) {
      const updated = dailyPlan.activeBlocks.map((b) =>
        b.id === blockId
          ? {
              ...b,
              status: b.status === 'completed' ? ('planned' as const) : ('completed' as const),
              actualEndMin: b.status === 'completed' ? undefined : currentMin,
            }
          : b
      );
      await db.dailyPlans.put({ ...dailyPlan, activeBlocks: updated, updatedAt: nowIso });
    }
    if (sourceType === 'task') {
      const task = await db.tasks.get(sourceId);
      if (task) {
        const nextStatus = task.status === 'completed' ? 'planned' : 'completed';
        await db.tasks.update(sourceId, {
          status: nextStatus,
          completedAt: nextStatus === 'completed' ? nowIso : undefined,
          updatedAt: nowIso,
        });
      }
    }
  };

  const deferTaskToTomorrow = async (taskId: string, title: string) => {
    const task = await db.tasks.get(taskId);
    if (!task) return;
    const tomorrow = addDaysToDateStr(today, 1);
    await db.tasks.update(taskId, {
      status: 'deferred',
      scheduledDate: tomorrow,
      postponedCount: (task.postponedCount ?? 0) + 1,
      updatedAt: new Date().toISOString(),
    });
    pushToast({ title: 'Deferred to tomorrow', description: title });
  };

  const toggleHabitToday = async (habitId: string, targetValue: number) => {
    const existing = todayHabitLogs.find((l) => l.habitId === habitId);
    const nextCompleted = !existing?.completed;
    await db.habitLogs.put({
      id: `${habitId}_${today}`,
      habitId,
      date: today,
      value: nextCompleted ? targetValue : 0,
      completed: nextCompleted,
      updatedAt: new Date().toISOString(),
    });
  };

  const hasAnyTodayActivity =
    activeBlocks.length > 0 || todayTasks.length > 0 || habits.length > 0 || Boolean(dailyPlan?.dayStartedAt);

  return (
    <div className="space-y-6">
      {/* Hero Header & Primary Daily Actions */}
      <section className="flex flex-col md:flex-row md:items-end justify-between gap-4 pt-1">
        <div>
          <div className="text-xs font-medium flex items-center gap-2" style={{ color: 'var(--text-muted)' }}>
            <span>{format(now, 'EEEE, MMMM d')}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono-num">{format(now, 'h:mm a')}</span>
            {dailyPlan?.actualWakeMin !== undefined && (
              <>
                <span aria-hidden="true">·</span>
                <span>Awake since {formatMinutesToTime(dailyPlan.actualWakeMin)}</span>
              </>
            )}
          </div>
          <h1
            className="text-3xl md:text-4xl font-display font-bold tracking-tight mt-1"
            style={{ color: 'var(--text-primary)' }}
          >
            {greeting}
            {greetingName}
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {!dailyPlan?.dayStartedAt ? (
            <GlassButton
              variant="primary"
              size="lg"
              icon={<Sun className="w-4 h-4" />}
              onClick={() => setStartMyDayOpen(true)}
            >
              Start My Day
            </GlassButton>
          ) : (
            <GlassButton
              variant="primary"
              icon={<RefreshCw className="w-4 h-4" />}
              onClick={() => setReplanOpen(true)}
            >
              Replan My Day
            </GlassButton>
          )}

          {!dailyPlan?.dayStartedAt && (
            <GlassButton
              variant="glass"
              icon={<RefreshCw className="w-4 h-4" />}
              onClick={() => setReplanOpen(true)}
            >
              Replan
            </GlassButton>
          )}
          <GlassButton
            variant="glass"
            icon={<Plus className="w-4 h-4" />}
            onClick={() => openQuickAdd('task')}
          >
            New Task
          </GlassButton>
        </div>
      </section>

      {/* Optional Setup Banner (Only if not completed or dismissed — never a blocking modal) */}
      {profile && !profile.onboardingCompleted && !profile.onboardingDismissed && (
        <LiquidGlass rounded="2xl" tint="accent" className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
              Personalize your workspace baseline
            </div>
            <p className="text-xs mt-0.5" style={{ color: 'var(--text-secondary)' }}>
              Set your preferred wake-up time, bedtime, fixed commitments, and scheduling style. Everything starts clean with zero demo data.
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <GlassButton
              variant="ghost"
              size="sm"
              onClick={() =>
                void db.profile.put({
                  ...profile,
                  onboardingDismissed: true,
                  updatedAt: new Date().toISOString(),
                })
              }
            >
              Dismiss
            </GlassButton>
            <GlassButton
              variant="primary"
              size="sm"
              icon={<SlidersHorizontal className="w-3.5 h-3.5" />}
              onClick={() => setOnboardingOpen(true)}
            >
              Set Up
            </GlassButton>
          </div>
        </LiquidGlass>
      )}

      {/* Adaptive Schedule Adjustment Suggestion Strip (Only when real conflict or slippage detected) */}
      {(overlaps.length > 0 || overdueBlocks.length > 0) && (
        <div
          className="rounded-2xl p-4 border flex flex-col sm:flex-row sm:items-center justify-between gap-3"
          style={{
            backgroundColor: 'var(--bg-surface)',
            borderColor: 'var(--accent-border)',
          }}
        >
          <div>
            <div className="text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
              Schedule adjustment suggested
            </div>
            <p className="text-xs mt-0.5" style={{ color: 'var(--text-secondary)' }}>
              {overlaps.length > 0
                ? `${overlaps.length} overlapping block conflict${overlaps.length === 1 ? '' : 's'} detected.`
                : `${overdueBlocks.length} planned block${overdueBlocks.length === 1 ? '' : 's'} already passed.`}{' '}
              Replan dynamically from now while protecting fixed commitments.
            </p>
          </div>
          <GlassButton variant="primary" size="sm" onClick={() => setReplanOpen(true)}>
            Review Proposal
          </GlassButton>
        </div>
      )}

      {/* Real-Time Daily Metrics Row */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="surface-card rounded-2xl p-4">
          <div className="text-xs" style={{ color: 'var(--text-muted)' }}>
            Available Remaining
          </div>
          <div className="text-2xl font-display font-bold font-mono-num mt-1" style={{ color: 'var(--text-primary)' }}>
            {formatDurationMinutes(availableRemainingMinutes)}
          </div>
          <div className="text-xs mt-1" style={{ color: 'var(--text-secondary)' }}>
            Until {formatMinutesToTime(bedMin)}
          </div>
        </div>

        <div className="surface-card rounded-2xl p-4">
          <div className="text-xs" style={{ color: 'var(--text-muted)' }}>
            Tasks Today
          </div>
          <div className="text-2xl font-display font-bold font-mono-num mt-1" style={{ color: 'var(--text-primary)' }}>
            {completedTodayTasks.length}
            <span className="text-base font-normal" style={{ color: 'var(--text-muted)' }}>
              /{todayTasks.length}
            </span>
          </div>
          <div className="text-xs mt-1" style={{ color: 'var(--text-secondary)' }}>
            {pendingTodayTasks.length} pending
          </div>
        </div>

        <div className="surface-card rounded-2xl p-4">
          <div className="text-xs" style={{ color: 'var(--text-muted)' }}>
            Focus Time
          </div>
          <div className="text-2xl font-display font-bold font-mono-num mt-1" style={{ color: 'var(--text-primary)' }}>
            {formatDurationMinutes(focusMinutesToday)}
          </div>
          <div className="text-xs mt-1" style={{ color: 'var(--text-secondary)' }}>
            {focusSessions.length} session{focusSessions.length === 1 ? '' : 's'}
          </div>
        </div>

        <div className="surface-card rounded-2xl p-4 flex items-center justify-between gap-2">
          <div>
            <div className="text-xs" style={{ color: 'var(--text-muted)' }}>
              Daily Habits
            </div>
            <div className="text-2xl font-display font-bold font-mono-num mt-1" style={{ color: 'var(--text-primary)' }}>
              {completedHabitsCount}
              <span className="text-base font-normal" style={{ color: 'var(--text-muted)' }}>
                /{habits.length}
              </span>
            </div>
            <div className="text-xs mt-1" style={{ color: 'var(--text-secondary)' }}>
              {habits.length === 0 ? 'None configured' : 'Logged today'}
            </div>
          </div>
          <ProgressRing
            size={48}
            strokeWidth={4}
            progress={habits.length > 0 ? completedHabitsCount / habits.length : 0}
          />
        </div>
      </section>

      {/* Current & Upcoming Spotlight */}
      {(currentBlock || upcomingBlock) && (
        <section className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="surface-card rounded-2xl p-5 flex flex-col justify-between gap-4">
            <div>
              <div className="text-xs font-medium" style={{ color: 'var(--accent)' }}>
                Current Active Block
              </div>
              {currentBlock ? (
                <>
                  <h2 className="text-lg font-semibold mt-1" style={{ color: 'var(--text-primary)' }}>
                    {currentBlock.title}
                  </h2>
                  <div className="text-xs font-mono-num mt-1" style={{ color: 'var(--text-secondary)' }}>
                    {formatMinutesToTime(currentBlock.startMin)} – {formatMinutesToTime(currentBlock.endMin)} ·{' '}
                    {formatDurationMinutes(Math.max(0, currentBlock.endMin - currentMin))} remaining
                  </div>
                </>
              ) : (
                <p className="text-sm mt-1.5" style={{ color: 'var(--text-secondary)' }}>
                  Open window right now. Start a focus session or pick a priority task below.
                </p>
              )}
            </div>
            <div className="flex items-center gap-2">
              {currentBlock && (
                <GlassButton
                  variant="primary"
                  size="sm"
                  icon={<CheckCircle2 className="w-4 h-4" />}
                  onClick={() =>
                    void toggleBlockComplete(
                      currentBlock.id,
                      currentBlock.sourceType,
                      currentBlock.sourceId
                    )
                  }
                >
                  Mark Complete
                </GlassButton>
              )}
              <GlassButton
                variant="subtle"
                size="sm"
                icon={<Play className="w-3.5 h-3.5" />}
                onClick={() => navigate('/focus')}
              >
                Open Focus
              </GlassButton>
            </div>
          </div>

          <div className="surface-card rounded-2xl p-5 flex flex-col justify-between gap-4">
            <div>
              <div className="text-xs font-medium" style={{ color: 'var(--text-muted)' }}>
                Up Next
              </div>
              {upcomingBlock ? (
                <>
                  <h2 className="text-lg font-semibold mt-1" style={{ color: 'var(--text-primary)' }}>
                    {upcomingBlock.title}
                  </h2>
                  <div className="text-xs font-mono-num mt-1" style={{ color: 'var(--text-secondary)' }}>
                    {formatMinutesToTime(upcomingBlock.startMin)} – {formatMinutesToTime(upcomingBlock.endMin)} · starts in{' '}
                    {formatDurationMinutes(upcomingBlock.startMin - currentMin)}
                  </div>
                </>
              ) : (
                <p className="text-sm mt-1.5" style={{ color: 'var(--text-secondary)' }}>
                  No more scheduled time blocks for the rest of today.
                </p>
              )}
            </div>
            <div className="flex items-center gap-2">
              <GlassButton variant="subtle" size="sm" onClick={() => navigate('/planner')}>
                View Timetable
              </GlassButton>
            </div>
          </div>
        </section>
      )}

      {/* Main Content Split: Timeline + Priorities & Habits */}
      {!hasAnyTodayActivity ? (
        <EmptyState
          icon={<Sun className="w-6 h-6" />}
          title="Your workspace is clear and ready"
          description="LifeOS starts completely empty without sample tasks or invented statistics. Create your first task, build a timetable, or start your day to log your real wake-up time."
          actionLabel="Start My Day"
          onAction={() => setStartMyDayOpen(true)}
          secondaryLabel="Create First Task"
          onSecondary={() => openQuickAdd('task')}
        />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Today's Timeline */}
          <section className="lg:col-span-7 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold" style={{ color: 'var(--text-primary)' }}>
                Today&apos;s Timeline
              </h2>
              <button
                type="button"
                onClick={() => navigate('/planner')}
                className="text-xs font-medium inline-flex items-center gap-1 cursor-pointer"
                style={{ color: 'var(--accent)' }}
              >
                Open Planner <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>

            {activeBlocks.length === 0 ? (
              <div className="surface-card rounded-2xl p-6 text-center space-y-3">
                <p className="text-sm" style={{ color: 'var(--text-secondary)' }}>
                  No timed blocks are scheduled for today yet.
                </p>
                <div className="flex justify-center gap-2">
                  <GlassButton variant="subtle" size="sm" onClick={() => openQuickAdd('block')}>
                    Add Time Block
                  </GlassButton>
                  <GlassButton variant="subtle" size="sm" onClick={() => navigate('/planner')}>
                    Configure Timetable
                  </GlassButton>
                </div>
              </div>
            ) : (
              <div
                className="surface-card rounded-2xl divide-y overflow-hidden"
                style={{ borderColor: 'var(--border-hairline)' }}
              >
                {activeBlocks.map((block) => {
                  const isDone = block.status === 'completed';
                  const isCurrent = currentBlock?.id === block.id;
                  return (
                    <div
                      key={block.id}
                      className="px-4 py-3.5 flex items-center gap-3 transition-colors"
                      style={{
                        backgroundColor: isCurrent ? 'var(--accent-soft)' : undefined,
                      }}
                    >
                      <GlassCheckbox
                        checked={isDone}
                        onChange={() =>
                          void toggleBlockComplete(block.id, block.sourceType, block.sourceId)
                        }
                        ariaLabel={`Mark ${block.title} complete`}
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <span
                            className={`text-sm font-medium truncate ${isDone ? 'line-through opacity-55' : ''}`}
                            style={{ color: 'var(--text-primary)' }}
                          >
                            {block.title}
                          </span>
                          {block.isFixed && (
                            <Lock className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--text-muted)' }} />
                          )}
                        </div>
                        <div className="text-xs flex flex-wrap items-center gap-1.5 mt-0.5" style={{ color: 'var(--text-muted)' }}>
                          <span className="font-mono-num">
                            {formatMinutesToTime(block.startMin)} – {formatMinutesToTime(block.endMin)}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span>{formatDurationMinutes(block.endMin - block.startMin)}</span>
                          {block.wasMoved && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span style={{ color: 'var(--accent)' }}>Rescheduled</span>
                            </>
                          )}
                          {block.wasShortened && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span>Shortened</span>
                            </>
                          )}
                          {block.status === 'deferred' && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span>Deferred</span>
                            </>
                          )}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => navigate('/focus')}
                        aria-label={`Focus on ${block.title}`}
                        className="min-w-[36px] min-h-[36px] rounded-xl flex items-center justify-center hover:bg-[var(--bg-surface-subtle)] shrink-0 cursor-pointer"
                        style={{ color: 'var(--text-secondary)' }}
                      >
                        <Timer className="w-4 h-4" />
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* Right Column: Daily Priorities & Daily Habits */}
          <section className="lg:col-span-5 space-y-6">
            {/* Daily Priorities */}
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-base font-semibold" style={{ color: 'var(--text-primary)' }}>
                  Daily Priorities
                </h2>
                <button
                  type="button"
                  onClick={() => navigate('/tasks')}
                  className="text-xs font-medium inline-flex items-center gap-1 cursor-pointer"
                  style={{ color: 'var(--accent)' }}
                >
                  All Tasks <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>

              {pendingTodayTasks.length === 0 ? (
                <div className="surface-card rounded-2xl p-5 text-sm" style={{ color: 'var(--text-secondary)' }}>
                  {completedTodayTasks.length > 0
                    ? 'All planned tasks for today are complete.'
                    : 'No pending tasks scheduled for today.'}
                </div>
              ) : (
                <div
                  className="surface-card rounded-2xl divide-y overflow-hidden"
                  style={{ borderColor: 'var(--border-hairline)' }}
                >
                  {pendingTodayTasks.slice(0, 6).map((task) => (
                    <div key={task.id} className="px-4 py-3 flex items-center gap-3">
                      <GlassCheckbox
                        checked={task.status === 'completed'}
                        onChange={async () => {
                          await db.tasks.update(task.id, {
                            status: 'completed',
                            completedAt: new Date().toISOString(),
                            updatedAt: new Date().toISOString(),
                          });
                        }}
                        ariaLabel={`Complete ${task.title}`}
                      />
                      <div className="min-w-0 flex-1">
                        <div className="text-sm font-medium truncate" style={{ color: 'var(--text-primary)' }}>
                          {task.title}
                        </div>
                        <div className="text-xs mt-0.5 flex items-center gap-1.5" style={{ color: 'var(--text-muted)' }}>
                          <span className="capitalize">{task.priority}</span>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono-num">{formatDurationMinutes(task.estimatedMinutes)}</span>
                          {task.deadline && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span>Due {task.deadline}</span>
                            </>
                          )}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => void deferTaskToTomorrow(task.id, task.title)}
                        className="px-2.5 py-1.5 text-xs rounded-lg hover:bg-[var(--bg-surface-subtle)] shrink-0 cursor-pointer"
                        style={{ color: 'var(--text-secondary)' }}
                      >
                        Defer
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Daily Habits */}
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-base font-semibold" style={{ color: 'var(--text-primary)' }}>
                  Daily Habits
                </h2>
                <button
                  type="button"
                  onClick={() => navigate('/habits')}
                  className="text-xs font-medium inline-flex items-center gap-1 cursor-pointer"
                  style={{ color: 'var(--accent)' }}
                >
                  Manage <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>

              {habits.length === 0 ? (
                <div className="surface-card rounded-2xl p-5 flex items-center justify-between gap-3">
                  <span className="text-sm" style={{ color: 'var(--text-secondary)' }}>
                    No habits added yet.
                  </span>
                  <GlassButton variant="subtle" size="sm" onClick={() => openQuickAdd('habit')}>
                    Add Habit
                  </GlassButton>
                </div>
              ) : (
                <div
                  className="surface-card rounded-2xl divide-y overflow-hidden"
                  style={{ borderColor: 'var(--border-hairline)' }}
                >
                  {habits.map((h) => {
                    const log = habitLogMap.get(h.id);
                    const done = Boolean(log?.completed);
                    return (
                      <div key={h.id} className="px-4 py-3 flex items-center gap-3">
                        <GlassCheckbox
                          checked={done}
                          onChange={() => void toggleHabitToday(h.id, h.targetValue)}
                          ariaLabel={`Toggle habit ${h.title}`}
                        />
                        <div className="min-w-0 flex-1">
                          <div
                            className={`text-sm font-medium truncate ${done ? 'line-through opacity-60' : ''}`}
                            style={{ color: 'var(--text-primary)' }}
                          >
                            {h.title}
                          </div>
                          <div className="text-xs mt-0.5" style={{ color: 'var(--text-muted)' }}>
                            {h.flexibleWindow}
                            {h.targetType !== 'binary' ? ` · ${h.targetValue} ${h.unit}` : ''}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </section>
        </div>
      )}

      {/* Mobile-Accessible Secondary Workspace Modules */}
      <section className="lg:hidden space-y-2.5 pt-2">
        <div className="text-xs font-medium" style={{ color: 'var(--text-muted)' }}>
          Workspace Modules
        </div>
        <div className="grid grid-cols-2 gap-2.5">
          {[
            { to: '/routine', label: 'Routine', desc: 'Wake & sleep pace', icon: Sparkles },
            { to: '/study', label: 'Study', desc: 'Subjects & exams', icon: BookOpen },
            { to: '/habits', label: 'Habits & Goals', desc: 'Consistent rhythms', icon: Repeat },
            { to: '/analytics', label: 'Analytics', desc: 'Real activity trends', icon: BarChart3 },
          ].map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.to}
                type="button"
                onClick={() => navigate(item.to)}
                className="surface-card rounded-2xl p-3.5 text-left flex items-start gap-3 active:scale-[0.98] transition-transform cursor-pointer"
              >
                <Icon className="w-4 h-4 mt-0.5 shrink-0" style={{ color: 'var(--accent)' }} />
                <div className="min-w-0">
                  <div className="text-sm font-medium" style={{ color: 'var(--text-primary)' }}>
                    {item.label}
                  </div>
                  <div className="text-xs truncate" style={{ color: 'var(--text-muted)' }}>
                    {item.desc}
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* Quick jump link to Planner when empty */}
      {!hasAnyTodayActivity && (
        <div className="flex flex-wrap items-center justify-center gap-3 text-xs" style={{ color: 'var(--text-muted)' }}>
          <button
            type="button"
            onClick={() => navigate('/planner')}
            className="inline-flex items-center gap-1.5 hover:underline cursor-pointer"
          >
            <CalendarRange className="w-3.5 h-3.5" /> Build a Timetable
          </button>
          <span aria-hidden="true">·</span>
          <button
            type="button"
            onClick={() => navigate('/routine')}
            className="inline-flex items-center gap-1.5 hover:underline cursor-pointer"
          >
            <Clock className="w-3.5 h-3.5" /> Configure Progressive Wake Goal
          </button>
        </div>
      )}
    </div>
  );
};
