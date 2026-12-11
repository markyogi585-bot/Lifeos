import { format, subDays } from 'date-fns';
import type {
  DailyPlan,
  FocusSession,
  Habit,
  HabitLog,
  SleepWakeLog,
  StudySessionLog,
  StudySubject,
  Task,
} from '../domain/types';

export interface DailyCompletionPoint {
  date: string;
  label: string;
  completed: number;
  planned: number;
}

export interface PlannedVsActualPoint {
  date: string;
  label: string;
  plannedMinutes: number;
  actualMinutes: number;
}

export interface FocusTrendPoint {
  date: string;
  label: string;
  focusMinutes: number;
}

export interface WakeSleepPoint {
  date: string;
  label: string;
  plannedWakeHour: number;
  actualWakeHour: number | null;
  sleepHours: number | null;
}

export interface SubjectStudyBreakdown {
  subjectId: string;
  subjectName: string;
  color: string;
  minutes: number;
  hours: number;
}

export interface HabitConsistencyItem {
  habitId: string;
  title: string;
  completedDays: number;
  trackedDays: number;
  ratePercent: number;
}

export interface ActionableSuggestion {
  id: string;
  category: 'schedule' | 'focus' | 'routine' | 'tasks' | 'habits';
  title: string;
  detail: string;
}

export interface PersonalAnalyticsReport {
  hasAnyData: boolean;
  totalCompletedTasks: number;
  totalFocusMinutes: number;
  scheduleAdherencePercent: number | null;
  estimateAccuracyPercent: number | null;
  completionTrend: DailyCompletionPoint[];
  plannedVsActual: PlannedVsActualPoint[];
  focusTrend: FocusTrendPoint[];
  wakeSleepTrend: WakeSleepPoint[];
  subjectStudyBreakdown: SubjectStudyBreakdown[];
  habitConsistency: HabitConsistencyItem[];
  frequentlyPostponedTasks: Task[];
  suggestions: ActionableSuggestion[];
}

export interface AnalyticsInput {
  tasks: Task[];
  dailyPlans: DailyPlan[];
  focusSessions: FocusSession[];
  sleepWakeLogs: SleepWakeLog[];
  habits: Habit[];
  habitLogs: HabitLog[];
  studySubjects: StudySubject[];
  studySessionLogs: StudySessionLog[];
  rangeDays?: number;
  now?: Date;
}

export function buildPersonalAnalytics(input: AnalyticsInput): PersonalAnalyticsReport {
  const {
    tasks,
    dailyPlans,
    focusSessions,
    sleepWakeLogs,
    habits,
    habitLogs,
    studySubjects,
    studySessionLogs,
    rangeDays = 14,
    now = new Date(),
  } = input;

  const activeTasks = tasks.filter((t) => !t.deletedAt);
  const completedTasks = activeTasks.filter((t) => t.status === 'completed');
  const completedFocus = focusSessions.filter((s) => s.actualFocusSec > 0);

  const hasAnyData =
    activeTasks.length > 0 ||
    dailyPlans.length > 0 ||
    completedFocus.length > 0 ||
    sleepWakeLogs.length > 0 ||
    habitLogs.length > 0 ||
    studySessionLogs.length > 0;

  const daysList: string[] = [];
  for (let i = rangeDays - 1; i >= 0; i--) {
    daysList.push(format(subDays(now, i), 'yyyy-MM-dd'));
  }

  const completionTrend: DailyCompletionPoint[] = daysList.map((dateStr) => {
    const completed = completedTasks.filter(
      (t) => t.completedAt?.slice(0, 10) === dateStr || (t.scheduledDate === dateStr && t.status === 'completed')
    ).length;
    const planned = activeTasks.filter((t) => t.scheduledDate === dateStr).length;
    return {
      date: dateStr,
      label: dateStr.slice(5),
      completed,
      planned,
    };
  });

  const plannedVsActual: PlannedVsActualPoint[] = daysList.map((dateStr) => {
    const plan = dailyPlans.find((p) => p.date === dateStr);
    const dayTasks = activeTasks.filter((t) => t.scheduledDate === dateStr);
    const plannedMinutes = plan
      ? plan.originalBlocks.reduce((s, b) => s + Math.max(0, b.endMin - b.startMin), 0)
      : dayTasks.reduce((s, t) => s + t.estimatedMinutes, 0);
    const actualTaskMin = dayTasks.reduce((s, t) => s + t.actualMinutes, 0);
    const actualFocusMin = Math.round(
      completedFocus
        .filter((f) => f.date === dateStr)
        .reduce((s, f) => s + f.actualFocusSec, 0) / 60
    );
    return {
      date: dateStr,
      label: dateStr.slice(5),
      plannedMinutes,
      actualMinutes: Math.max(actualTaskMin, actualFocusMin),
    };
  });

  const focusTrend: FocusTrendPoint[] = daysList.map((dateStr) => {
    const secs = completedFocus
      .filter((f) => f.date === dateStr)
      .reduce((s, f) => s + f.actualFocusSec, 0);
    return {
      date: dateStr,
      label: dateStr.slice(5),
      focusMinutes: Math.round(secs / 60),
    };
  });

  const wakeSleepTrend: WakeSleepPoint[] = sleepWakeLogs
    .slice()
    .sort((a, b) => a.date.localeCompare(b.date))
    .slice(-rangeDays)
    .map((log) => ({
      date: log.date,
      label: log.date.slice(5),
      plannedWakeHour: Number((log.plannedWakeMin / 60).toFixed(2)),
      actualWakeHour:
        typeof log.actualWakeMin === 'number' ? Number((log.actualWakeMin / 60).toFixed(2)) : null,
      sleepHours:
        typeof log.sleepDurationMinutes === 'number'
          ? Number((log.sleepDurationMinutes / 60).toFixed(2))
          : null,
    }));

  // Subject-wise study time from both StudySessionLog and subject-linked FocusSessions
  const subjectMinutesMap = new Map<string, number>();
  for (const log of studySessionLogs) {
    subjectMinutesMap.set(
      log.subjectId,
      (subjectMinutesMap.get(log.subjectId) ?? 0) + log.durationMinutes
    );
  }
  for (const f of completedFocus) {
    if (f.studySubjectId) {
      subjectMinutesMap.set(
        f.studySubjectId,
        (subjectMinutesMap.get(f.studySubjectId) ?? 0) + Math.round(f.actualFocusSec / 60)
      );
    }
  }

  const subjectStudyBreakdown: SubjectStudyBreakdown[] = studySubjects
    .map((subj) => {
      const minutes = subjectMinutesMap.get(subj.id) ?? 0;
      return {
        subjectId: subj.id,
        subjectName: subj.name,
        color: subj.color,
        minutes,
        hours: Number((minutes / 60).toFixed(1)),
      };
    })
    .filter((s) => s.minutes > 0);

  // Habit consistency over last rangeDays
  const dateSet = new Set(daysList);
  const habitConsistency: HabitConsistencyItem[] = habits
    .filter((h) => !h.paused)
    .map((h) => {
      const logs = habitLogs.filter((l) => l.habitId === h.id && dateSet.has(l.date));
      const completedDays = logs.filter((l) => l.completed).length;
      const trackedDays = Math.max(1, Math.min(rangeDays, logs.length || rangeDays));
      return {
        habitId: h.id,
        title: h.title,
        completedDays,
        trackedDays: rangeDays,
        ratePercent: Math.round((completedDays / Math.max(1, trackedDays)) * 100),
      };
    });

  const frequentlyPostponedTasks = activeTasks
    .filter((t) => t.postponedCount >= 2 && t.status !== 'completed')
    .sort((a, b) => b.postponedCount - a.postponedCount)
    .slice(0, 6);

  // Schedule adherence across plans with blocks
  let totalBlocks = 0;
  let completedBlocks = 0;
  for (const plan of dailyPlans) {
    for (const b of plan.activeBlocks) {
      totalBlocks += 1;
      if (b.status === 'completed') completedBlocks += 1;
    }
  }
  const scheduleAdherencePercent =
    totalBlocks > 0 ? Math.round((completedBlocks / totalBlocks) * 100) : null;

  // Estimated vs actual duration accuracy for tasks with both values
  const measuredTasks = completedTasks.filter((t) => t.estimatedMinutes > 0 && t.actualMinutes > 0);
  const estimateAccuracyPercent =
    measuredTasks.length > 0
      ? Math.round(
          (measuredTasks.reduce((sum, t) => {
            const ratio = Math.min(t.estimatedMinutes, t.actualMinutes) / Math.max(t.estimatedMinutes, t.actualMinutes);
            return sum + ratio;
          }, 0) /
            measuredTasks.length) *
            100
        )
      : null;

  const totalFocusMinutes = Math.round(
    completedFocus.reduce((sum, s) => sum + s.actualFocusSec, 0) / 60
  );

  // Deterministic rule-based actionable suggestions (zero fake AI)
  const suggestions: ActionableSuggestion[] = [];

  if (frequentlyPostponedTasks.length > 0) {
    suggestions.push({
      id: 'sug_postponed',
      category: 'tasks',
      title: 'Break down postponed tasks',
      detail: `"${frequentlyPostponedTasks[0].title}" has been deferred ${frequentlyPostponedTasks[0].postponedCount} times. Splitting it into smaller subtasks or shortening its minimum duration can make it easier to start.`,
    });
  }

  if (measuredTasks.length >= 2) {
    const avgRatio =
      measuredTasks.reduce((s, t) => s + t.actualMinutes / t.estimatedMinutes, 0) /
      measuredTasks.length;
    if (avgRatio > 1.25) {
      suggestions.push({
        id: 'sug_underestimate',
        category: 'schedule',
        title: 'Add buffer to time estimates',
        detail: `Completed tasks took about ${Math.round((avgRatio - 1) * 100)}% longer than estimated. Adding 10–15 minutes of margin to new blocks will reduce schedule compression.`,
      });
    }
  }

  const lateWakeLogs = sleepWakeLogs.filter(
    (l) => typeof l.actualWakeMin === 'number' && l.actualWakeMin - l.plannedWakeMin > 25
  );
  if (sleepWakeLogs.length >= 3 && lateWakeLogs.length >= Math.ceil(sleepWakeLogs.length * 0.5)) {
    suggestions.push({
      id: 'sug_wake_shift',
      category: 'routine',
      title: 'Align morning start with your real wake-up window',
      detail: `${lateWakeLogs.length} of your last ${sleepWakeLogs.length} logged mornings started 25+ minutes after your target. Use the Progressive Routine engine to shift gradually instead of compressing mornings.`,
    });
  }

  if (scheduleAdherencePercent !== null && scheduleAdherencePercent < 60 && totalBlocks >= 4) {
    suggestions.push({
      id: 'sug_overbooking',
      category: 'schedule',
      title: 'Leave breathing room in daily plans',
      detail: `Your current block completion rate is ${scheduleAdherencePercent}%. Switching to Hybrid mode and enabling shortening on lower-priority blocks can keep key commitments intact.`,
    });
  }

  return {
    hasAnyData,
    totalCompletedTasks: completedTasks.length,
    totalFocusMinutes,
    scheduleAdherencePercent,
    estimateAccuracyPercent,
    completionTrend,
    plannedVsActual,
    focusTrend,
    wakeSleepTrend,
    subjectStudyBreakdown,
    habitConsistency,
    frequentlyPostponedTasks,
    suggestions,
  };
}
