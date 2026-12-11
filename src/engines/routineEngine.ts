import { differenceInCalendarDays, getDay, parseISO, isValid } from 'date-fns';
import type { RoutineGoal, SleepWakeLog } from '../domain/types';

export interface RoutineEvaluation {
  activeTargetWakeMin: number;
  recommendedBedMin: number;
  goalReached: boolean;
  daysUntilNextStep: number;
  nextStepWakeMin: number;
  recentMissCount: number;
  shouldOfferEasierPace: boolean;
  suggestedEasierStepMinutes: number;
  averageActualWakeMin: number | null;
  averageSleepMinutes: number | null;
  onTargetRatePercent: number | null;
  guidanceMessage: string;
}

/**
 * Safely computes recommended bedtime from wake target without ever reducing preferred sleep duration.
 */
export function calculateRecommendedBedtime(
  targetWakeMin: number,
  preferredSleepMinutes: number
): number {
  const safeSleep = Math.max(360, preferredSleepMinutes); // Never recommend less than 6h even if misconfigured
  return ((targetWakeMin - safeSleep) % 1440 + 1440) % 1440;
}

/**
 * Evaluates progressive routine improvement based purely on real recorded SleepWakeLog entries.
 * Never recommends sleep deprivation and gently adapts pace if targets are repeatedly missed.
 */
export function evaluateRoutineProgress(
  goal: RoutineGoal,
  logs: SleepWakeLog[],
  todayDateStr: string
): RoutineEvaluation {
  const direction = goal.targetWakeMin < goal.currentWakeMin ? -1 : 1; // -1 = waking earlier, +1 = waking later
  const totalDistance = Math.abs(goal.targetWakeMin - goal.currentWakeMin);

  const started = parseISO(goal.startedDate);
  const today = parseISO(todayDateStr);
  const lastAdjusted = parseISO(goal.lastAdjustedDate || goal.startedDate);

  const daysSinceAdjustment =
    isValid(lastAdjusted) && isValid(today)
      ? Math.max(0, differenceInCalendarDays(today, lastAdjusted))
      : 0;

  const interval = Math.max(1, goal.adjustmentIntervalDays);
  const step = Math.max(5, goal.adjustmentStepMinutes);

  // Filter real logged days with an actual wake-up time recorded
  const validLogs = logs
    .filter((l) => typeof l.actualWakeMin === 'number')
    .sort((a, b) => a.date.localeCompare(b.date));

  const recentNonRecoveryLogs = validLogs
    .filter((l) => {
      if (l.isRecoveryDay) return false;
      if (goal.recoveryDates.includes(l.date)) return false;
      const d = parseISO(l.date);
      if (isValid(d) && goal.flexibleWeekdays.includes(getDay(d))) return false;
      return true;
    })
    .slice(-5);

  // Count how many of the last 5 structured days missed the planned wake target by > 15 min
  const recentMissCount = recentNonRecoveryLogs.filter((l) => {
    if (typeof l.actualWakeMin !== 'number') return false;
    return direction === -1
      ? l.actualWakeMin - l.plannedWakeMin > 15
      : Math.abs(l.actualWakeMin - l.plannedWakeMin) > 20;
  }).length;

  const shouldOfferEasierPace = recentNonRecoveryLogs.length >= 3 && recentMissCount >= 3;
  const suggestedEasierStepMinutes = Math.max(5, Math.floor(step / 2));

  // Compute current active target (advance only when not repeatedly struggling)
  let activeTargetWakeMin = goal.activeTargetWakeMin;
  if (
    !shouldOfferEasierPace &&
    daysSinceAdjustment >= interval &&
    activeTargetWakeMin !== goal.targetWakeMin
  ) {
    const stepsEarned = Math.floor(daysSinceAdjustment / interval);
    const delta = stepsEarned * step * direction;
    const proposed = activeTargetWakeMin + delta;
    if (direction === -1) {
      activeTargetWakeMin = Math.max(goal.targetWakeMin, proposed);
    } else {
      activeTargetWakeMin = Math.min(goal.targetWakeMin, proposed);
    }
  }

  const goalReached =
    totalDistance === 0 ||
    (direction === -1
      ? activeTargetWakeMin <= goal.targetWakeMin
      : activeTargetWakeMin >= goal.targetWakeMin);

  const nextStepWakeMin = goalReached
    ? goal.targetWakeMin
    : direction === -1
      ? Math.max(goal.targetWakeMin, activeTargetWakeMin - step)
      : Math.min(goal.targetWakeMin, activeTargetWakeMin + step);

  const daysUntilNextStep = goalReached ? 0 : Math.max(0, interval - (daysSinceAdjustment % interval));
  const recommendedBedMin = calculateRecommendedBedtime(
    activeTargetWakeMin,
    goal.preferredSleepMinutes
  );

  // Stats from real recorded logs only
  const averageActualWakeMin =
    validLogs.length > 0
      ? Math.round(
          validLogs.reduce((sum, l) => sum + (l.actualWakeMin ?? 0), 0) / validLogs.length
        )
      : null;

  const sleepLogs = validLogs.filter((l) => typeof l.sleepDurationMinutes === 'number');
  const averageSleepMinutes =
    sleepLogs.length > 0
      ? Math.round(
          sleepLogs.reduce((sum, l) => sum + (l.sleepDurationMinutes ?? 0), 0) / sleepLogs.length
        )
      : null;

  const onTargetLogs = validLogs.filter(
    (l) => typeof l.actualWakeMin === 'number' && Math.abs(l.actualWakeMin - l.plannedWakeMin) <= 15
  );
  const onTargetRatePercent =
    validLogs.length > 0 ? Math.round((onTargetLogs.length / validLogs.length) * 100) : null;

  let guidanceMessage =
    validLogs.length === 0
      ? 'Log your wake-up times as you start each day to track gradual adaptation.'
      : goalReached
        ? 'You have reached your target wake-up schedule. Keep protecting your bedtime for steady sleep.'
        : shouldOfferEasierPace
          ? `Your recent wake-ups were later than planned on ${recentMissCount} of ${recentNonRecoveryLogs.length} structured days. Consider easing to a ${suggestedEasierStepMinutes}-minute step so the shift stays sustainable.`
          : isValid(started)
            ? `Stepping gradually by ${step} minutes every ${interval} days while preserving your full sleep window.`
            : 'Gradual progression active.';

  return {
    activeTargetWakeMin,
    recommendedBedMin,
    goalReached,
    daysUntilNextStep,
    nextStepWakeMin,
    recentMissCount,
    shouldOfferEasierPace,
    suggestedEasierStepMinutes,
    averageActualWakeMin,
    averageSleepMinutes,
    onTargetRatePercent,
    guidanceMessage,
  };
}
