import { describe, expect, it } from 'vitest';
import type { FocusSession, RoutineGoal, ScheduledBlockInstance, SleepWakeLog, Task } from '../domain/types';
import { backupPayloadSchema } from '../domain/schemas';
import {
  collectUnfinishedTasksForDateRollover,
  computeAdaptiveReschedule,
  detectOverlaps,
  doesRecurringTaskApplyOnDate,
  findFreeGaps,
} from '../engines/adaptiveScheduler';
import { calculateRecommendedBedtime, evaluateRoutineProgress } from '../engines/routineEngine';
import { computeRecoveredTimerState } from '../engines/timerEngine';
import { computeNextSpacedReview } from '../engines/spacedRepetition';
import { buildPersonalAnalytics } from '../engines/analyticsEngine';

function makeBlock(partial: Partial<ScheduledBlockInstance>): ScheduledBlockInstance {
  return {
    id: partial.id ?? 'b1',
    sourceType: partial.sourceType ?? 'task',
    sourceId: partial.sourceId ?? 't1',
    title: partial.title ?? 'Block',
    startMin: partial.startMin ?? 480,
    endMin: partial.endMin ?? 540,
    originalStartMin: partial.originalStartMin ?? partial.startMin ?? 480,
    originalEndMin: partial.originalEndMin ?? partial.endMin ?? 540,
    blockType: partial.blockType ?? 'flexible',
    priority: partial.priority ?? 'medium',
    isFixed: partial.isFixed ?? false,
    isRestOrMeal: partial.isRestOrMeal ?? false,
    allowShorten: partial.allowShorten ?? false,
    minimumMinutes: partial.minimumMinutes ?? 30,
    status: partial.status ?? 'planned',
  };
}

describe('Adaptive Daily Planning Engine', () => {
  it('preserves fixed commitments and meals while relocating flexible blocks on late wake-up', () => {
    const blocks: ScheduledBlockInstance[] = [
      makeBlock({
        id: 'flex_morning',
        title: 'Morning Writing',
        startMin: 450, // 07:30
        endMin: 540, // 09:00 (90m)
        priority: 'high',
        isFixed: false,
      }),
      makeBlock({
        id: 'fixed_meeting',
        title: 'Team Standup',
        startMin: 600, // 10:00
        endMin: 660, // 11:00
        blockType: 'fixed',
        isFixed: true,
        priority: 'urgent',
      }),
      makeBlock({
        id: 'meal_lunch',
        title: 'Lunch',
        startMin: 720, // 12:00
        endMin: 780, // 13:00
        blockType: 'meal',
        isRestOrMeal: true,
      }),
    ];

    // User wakes up late at 09:30 (570) instead of 07:00 (420)
    const proposal = computeAdaptiveReschedule({
      blocks,
      schedulingMode: 'hybrid',
      plannedWakeMin: 420,
      actualStartMin: 570,
      bedtimeMin: 1380,
    });

    expect(proposal.lateByMinutes).toBe(150);

    const standup = proposal.proposedBlocks.find((b) => b.id === 'fixed_meeting');
    expect(standup?.startMin).toBe(600);
    expect(standup?.endMin).toBe(660);

    const lunch = proposal.proposedBlocks.find((b) => b.id === 'meal_lunch');
    expect(lunch?.startMin).toBe(720);
    expect(lunch?.endMin).toBe(780);

    // Morning Writing (90m) cannot fit between 09:30-10:00 (30m) or 11:00-12:00 (60m), so it moves after lunch (13:00+)
    const writing = proposal.proposedBlocks.find((b) => b.id === 'flex_morning');
    expect(writing).toBeDefined();
    expect(writing!.startMin).toBeGreaterThanOrEqual(780);
    expect(writing!.wasMoved).toBe(true);
    expect(detectOverlaps(proposal.proposedBlocks)).toHaveLength(0);
  });

  it('shortens flexible blocks ONLY when allowShorten is true, and surfaces unfit items otherwise', () => {
    const blocks: ScheduledBlockInstance[] = [
      makeBlock({
        id: 'shortenable',
        title: 'Review Notes',
        startMin: 480,
        endMin: 570, // 90m
        allowShorten: true,
        minimumMinutes: 30,
        priority: 'high',
      }),
      makeBlock({
        id: 'non_shortenable',
        title: 'Deep Build',
        startMin: 570,
        endMin: 690, // 120m
        allowShorten: false,
        minimumMinutes: 120,
        priority: 'medium',
      }),
    ];

    // Only 60 minutes left before bedtime (1320..1380)
    const proposal = computeAdaptiveReschedule({
      blocks,
      schedulingMode: 'flexible',
      plannedWakeMin: 420,
      actualStartMin: 1320,
      bedtimeMin: 1380,
    });

    const shortened = proposal.proposedBlocks.find((b) => b.id === 'shortenable');
    expect(shortened?.wasShortened).toBe(true);
    expect((shortened?.endMin ?? 0) - (shortened?.startMin ?? 0)).toBe(60);

    expect(proposal.unfitItems.some((u) => u.block.id === 'non_shortenable')).toBe(true);
  });

  it('detects overlaps and computes exact free gaps', () => {
    const blocks = [
      makeBlock({ id: 'a', startMin: 540, endMin: 630 }),
      makeBlock({ id: 'b', startMin: 600, endMin: 660 }),
    ];
    const conflicts = detectOverlaps(blocks);
    expect(conflicts).toHaveLength(1);
    expect(conflicts[0].overlapStartMin).toBe(600);
    expect(conflicts[0].overlapEndMin).toBe(630);

    const gaps = findFreeGaps(blocks, 480, 780, 15);
    expect(gaps).toEqual([
      { startMin: 480, endMin: 540, durationMin: 60 },
      { startMin: 660, endMin: 780, durationMin: 120 },
    ]);
  });

  it('evaluates recurring tasks and midnight rollover cleanly', () => {
    const weekdayTask: Task = {
      id: 't_rec',
      title: 'Daily Standup Prep',
      notes: '',
      status: 'planned',
      priority: 'medium',
      tags: [],
      startDate: '2026-12-07', // Monday
      scheduledDate: '2026-12-07',
      estimatedMinutes: 20,
      allowShorten: false,
      isFixed: false,
      isRestOrMeal: false,
      recurrence: { frequency: 'weekdays', interval: 1 },
      dependencies: [],
      subtasks: [],
      checklist: [],
      order: 0,
      archived: false,
      postponedCount: 0,
      actualMinutes: 0,
      createdAt: '2026-12-07T08:00:00Z',
      updatedAt: '2026-12-07T08:00:00Z',
    };

    expect(doesRecurringTaskApplyOnDate(weekdayTask, '2026-12-10')).toBe(true); // Thursday
    expect(doesRecurringTaskApplyOnDate(weekdayTask, '2026-12-12')).toBe(false); // Saturday

    const rollover = collectUnfinishedTasksForDateRollover([weekdayTask], '2026-12-07');
    expect(rollover).toHaveLength(1);
  });
});

describe('Progressive Routine Improvement Engine', () => {
  it('protects preferred sleep duration and offers gentler pace after repeated misses', () => {
    expect(calculateRecommendedBedtime(390, 480)).toBe(1350); // 06:30 wake - 8h sleep = 22:30 bedtime

    const goal: RoutineGoal = {
      id: 'rg1',
      currentWakeMin: 510, // 08:30
      targetWakeMin: 420, // 07:00
      activeTargetWakeMin: 480, // 08:00
      preferredSleepMinutes: 480,
      adjustmentIntervalDays: 3,
      adjustmentStepMinutes: 20,
      flexibleWeekdays: [0, 6],
      recoveryDates: [],
      startedDate: '2026-12-01',
      lastAdjustedDate: '2026-12-05',
      active: true,
      updatedAt: '2026-12-10T00:00:00Z',
    };

    const logs: SleepWakeLog[] = [
      { date: '2026-12-07', plannedWakeMin: 480, actualWakeMin: 525, plannedBedMin: 1440, isRecoveryDay: false, updatedAt: '' },
      { date: '2026-12-08', plannedWakeMin: 480, actualWakeMin: 520, plannedBedMin: 1440, isRecoveryDay: false, updatedAt: '' },
      { date: '2026-12-09', plannedWakeMin: 480, actualWakeMin: 530, plannedBedMin: 1440, isRecoveryDay: false, updatedAt: '' },
    ];

    const evaluation = evaluateRoutineProgress(goal, logs, '2026-12-10');
    expect(evaluation.shouldOfferEasierPace).toBe(true);
    expect(evaluation.suggestedEasierStepMinutes).toBe(10);
    expect(evaluation.recommendedBedMin).toBe(0); // 08:00 - 8h = 00:00
  });
});

describe('Focus Timer Recovery & Spaced Repetition & Analytics', () => {
  it('recovers exact remaining countdown time using persisted timestamps after pause & reload', () => {
    const session: FocusSession = {
      id: 'f1',
      mode: 'countdown',
      label: 'Study',
      targetDurationSec: 1500, // 25 min
      breakDurationSec: 0,
      startedAt: 1_000_000,
      accumulatedPausedMs: 120_000, // paused for 2 min
      status: 'running',
      phase: 'focus',
      cyclesCompleted: 0,
      ambientSound: 'none',
      actualFocusSec: 0,
      date: '2026-12-10',
    };

    // 10 minutes (600,000 ms) of wall clock passed, minus 2 min paused = 8 min (480s) elapsed
    const state = computeRecoveredTimerState(session, 1_600_000);
    expect(state.elapsedSec).toBe(480);
    expect(state.remainingSec).toBe(1020);
    expect(state.isFinished).toBe(false);
  });

  it('computes spaced repetition intervals and resets interval on low recall confidence', () => {
    const strong = computeNextSpacedReview(1, 3, 5, '2026-12-10');
    expect(strong.nextIntervalDays).toBe(7);
    expect(strong.nextReviewDate).toBe('2026-12-17');

    const weak = computeNextSpacedReview(3, 14, 1, '2026-12-10');
    expect(weak.nextIntervalDays).toBe(1);
    expect(weak.nextReviewDate).toBe('2026-12-11');
  });

  it('returns clean empty analytics when no real data exists and validates backup payload', () => {
    const report = buildPersonalAnalytics({
      tasks: [],
      dailyPlans: [],
      focusSessions: [],
      sleepWakeLogs: [],
      habits: [],
      habitLogs: [],
      studySubjects: [],
      studySessionLogs: [],
    });
    expect(report.hasAnyData).toBe(false);
    expect(report.totalCompletedTasks).toBe(0);
    expect(report.scheduleAdherencePercent).toBeNull();

    const validBackup = backupPayloadSchema.safeParse({
      schemaVersion: 1,
      exportedAt: '2026-12-10T10:00:00Z',
      app: 'LifeOS',
      data: {},
    });
    expect(validBackup.success).toBe(true);
  });
});
