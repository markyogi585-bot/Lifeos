import React, { useEffect, useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { getDay } from 'date-fns';
import { ArrowRight, Clock, Lock, RotateCcw, ShieldCheck } from 'lucide-react';
import { db } from '../../db/lifeosDb';
import type {
  DailyPlan,
  ScheduledBlockInstance,
  SchedulingMode,
  TimetableBlock,
} from '../../domain/types';
import { computeAdaptiveReschedule } from '../../engines/adaptiveScheduler';
import { useAppUIStore } from '../../store/appStore';
import {
  addDaysToDateStr,
  computeSleepDurationMinutes,
  formatDurationMinutes,
  formatMinutesToHHMM,
  formatMinutesToTime,
  getCurrentMinutesOfDay,
  getTodayDateStr,
  parseHHMMToMinutes,
} from '../../utils/time';
import { BottomSheet } from '../ui/BottomSheet';
import { GlassButton, SegmentedControl, WheelTimePicker } from '../ui/GlassControls';

interface AdaptivePlanModalProps {
  open: boolean;
  intent: 'start_day' | 'replan';
  onClose: () => void;
}

export const AdaptivePlanModal: React.FC<AdaptivePlanModalProps> = ({ open, intent, onClose }) => {
  const today = getTodayDateStr();
  const pushToast = useAppUIStore((s) => s.pushToast);

  const profile = useLiveQuery(() => db.profile.get('primary'));
  const existingPlan = useLiveQuery(() => db.dailyPlans.get(today), [today]);
  const todayTasks = useLiveQuery(
    () =>
      db.tasks
        .filter((t) => !t.deletedAt && !t.archived && t.scheduledDate === today)
        .toArray(),
    [today],
    []
  );
  const timetables = useLiveQuery(() => db.timetables.toArray(), [], []);
  const allTimetableBlocks = useLiveQuery(() => db.timetableBlocks.toArray(), [], []);
  const routineGoals = useLiveQuery(() => db.routineGoals.filter((g) => g.active).toArray(), [], []);

  const activeRoutineGoal = routineGoals[0];

  const [mode, setMode] = useState<SchedulingMode>('hybrid');
  const [actualWakeMin, setActualWakeMin] = useState<number>(getCurrentMinutesOfDay());
  const [actualBedPrevMin, setActualBedPrevMin] = useState<number>(1380);
  const [unfitDecisions, setUnfitDecisions] = useState<Record<string, 'defer' | 'skip' | 'keep'>>({});
  const [showWheel, setShowWheel] = useState(false);

  useEffect(() => {
    if (!open) return;
    setMode(existingPlan?.schedulingMode ?? profile?.defaultSchedulingMode ?? 'hybrid');
    setActualWakeMin(
      intent === 'start_day'
        ? existingPlan?.actualWakeMin ?? getCurrentMinutesOfDay()
        : getCurrentMinutesOfDay()
    );
    setActualBedPrevMin(profile?.preferredBedMin ?? 1380);
    setUnfitDecisions({});
  }, [open, intent, existingPlan, profile]);

  const plannedWakeMin =
    activeRoutineGoal?.activeTargetWakeMin ??
    existingPlan?.plannedWakeMin ??
    profile?.preferredWakeMin ??
    420;
  const plannedBedMin = existingPlan?.plannedBedMin ?? profile?.preferredBedMin ?? 1380;

  // Resolve today's base blocks from existing DailyPlan, or construct from active timetable + scheduled tasks
  const baseBlocks = useMemo<ScheduledBlockInstance[]>(() => {
    if (existingPlan && existingPlan.activeBlocks.length > 0) {
      return existingPlan.activeBlocks;
    }

    const dow = getDay(new Date());
    const dateOverride = timetables.find((tt) => tt.specificDate === today);
    const weekdayMatch = timetables.find((tt) => tt.assignedWeekdays.includes(dow));
    const defaultTt = timetables.find((tt) => tt.isDefault) ?? timetables[0];
    const activeTt = dateOverride ?? weekdayMatch ?? defaultTt;

    const ttBlocks: TimetableBlock[] = activeTt
      ? allTimetableBlocks.filter(
          (b) => b.timetableId === activeTt.id && (b.dayOfWeek === undefined || b.dayOfWeek === dow)
        )
      : [];

    const instances: ScheduledBlockInstance[] = ttBlocks.map((b) => ({
      id: `tt_${b.id}`,
      sourceType: 'timetable',
      sourceId: b.id,
      title: b.title,
      startMin: b.startMin,
      endMin: b.endMin,
      originalStartMin: b.startMin,
      originalEndMin: b.endMin,
      blockType: b.blockType,
      priority: b.priority,
      isFixed: b.blockType === 'fixed',
      isRestOrMeal: b.blockType === 'meal' || b.blockType === 'break' || b.blockType === 'rest',
      allowShorten: b.allowShorten,
      minimumMinutes: b.minimumMinutes ?? Math.min(15, b.endMin - b.startMin),
      status: 'planned',
      notes: b.notes,
    }));

    // Merge scheduled tasks for today that have time slots
    for (const task of todayTasks) {
      if (typeof task.scheduledStartMin === 'number') {
        const end =
          task.scheduledEndMin ?? Math.min(1440, task.scheduledStartMin + task.estimatedMinutes);
        instances.push({
          id: `task_${task.id}`,
          sourceType: 'task',
          sourceId: task.id,
          title: task.title,
          startMin: task.scheduledStartMin,
          endMin: end,
          originalStartMin: task.scheduledStartMin,
          originalEndMin: end,
          blockType: task.isFixed ? 'fixed' : task.isRestOrMeal ? 'rest' : 'flexible',
          priority: task.priority,
          isFixed: task.isFixed,
          isRestOrMeal: task.isRestOrMeal,
          allowShorten: task.allowShorten,
          minimumMinutes: task.minimumMinutes ?? Math.min(15, task.estimatedMinutes),
          status:
            task.status === 'completed'
              ? 'completed'
              : task.status === 'in_progress'
                ? 'in_progress'
                : task.status === 'deferred'
                  ? 'deferred'
                  : task.status === 'skipped'
                    ? 'skipped'
                    : 'planned',
          notes: task.notes,
        });
      }
    }

    return instances.sort((a, b) => a.startMin - b.startMin);
  }, [existingPlan, timetables, allTimetableBlocks, today, todayTasks]);

  const proposal = useMemo(() => {
    return computeAdaptiveReschedule({
      blocks: baseBlocks,
      schedulingMode: mode,
      plannedWakeMin,
      actualStartMin: actualWakeMin,
      bedtimeMin: plannedBedMin,
    });
  }, [baseBlocks, mode, plannedWakeMin, actualWakeMin, plannedBedMin]);

  const handleConfirmApply = async () => {
    const nowIso = new Date().toISOString();
    const tomorrow = addDaysToDateStr(today, 1);

    // Apply user decisions on unfit items
    const finalizedBlocks = [...proposal.proposedBlocks];

    for (const unfit of proposal.unfitItems) {
      const choice = unfitDecisions[unfit.block.id] ?? unfit.recommendedAction;
      if (choice === 'defer') {
        finalizedBlocks.push({ ...unfit.block, status: 'deferred' });
        if (unfit.block.sourceType === 'task') {
          const t = await db.tasks.get(unfit.block.sourceId);
          if (t) {
            await db.tasks.update(t.id, {
              status: 'deferred',
              scheduledDate: tomorrow,
              postponedCount: (t.postponedCount ?? 0) + 1,
              updatedAt: nowIso,
            });
          }
        }
      } else if (choice === 'skip') {
        finalizedBlocks.push({ ...unfit.block, status: 'skipped' });
        if (unfit.block.sourceType === 'task') {
          await db.tasks.update(unfit.block.sourceId, {
            status: 'skipped',
            updatedAt: nowIso,
          });
        }
      } else {
        // Keep manually
        finalizedBlocks.push({ ...unfit.block, status: 'planned' });
      }
    }

    // Update moved/shortened tasks in IndexedDB so Tasks and Planner stay 100% synced
    for (const b of finalizedBlocks) {
      if (b.sourceType === 'task' && b.status === 'planned') {
        await db.tasks.update(b.sourceId, {
          scheduledStartMin: b.startMin,
          scheduledEndMin: b.endMin,
          updatedAt: nowIso,
        });
      }
    }

    const previousSnapshot = existingPlan
      ? [
          ...existingPlan.undoStack.slice(-8),
          {
            timestamp: nowIso,
            reason: intent === 'start_day' ? 'Before Start My Day' : 'Before Replan My Day',
            blocks: existingPlan.activeBlocks,
          },
        ]
      : [];

    const nextPlan: DailyPlan = {
      date: today,
      schedulingMode: mode,
      plannedWakeMin,
      actualWakeMin: intent === 'start_day' ? actualWakeMin : existingPlan?.actualWakeMin ?? actualWakeMin,
      plannedBedMin,
      actualBedMin: existingPlan?.actualBedMin,
      dayStartedAt: existingPlan?.dayStartedAt ?? nowIso,
      originalBlocks:
        existingPlan && existingPlan.originalBlocks.length > 0
          ? existingPlan.originalBlocks
          : baseBlocks,
      activeBlocks: finalizedBlocks.sort((a, b) => a.startMin - b.startMin),
      undoStack: previousSnapshot,
      updatedAt: nowIso,
    };

    await db.dailyPlans.put(nextPlan);

    // Record real wake-up log when starting the day
    if (intent === 'start_day') {
      const sleepDurationMinutes = computeSleepDurationMinutes(actualBedPrevMin, actualWakeMin);
      await db.sleepWakeLogs.put({
        date: today,
        plannedWakeMin,
        actualWakeMin,
        plannedBedMin,
        actualBedMin: actualBedPrevMin,
        sleepDurationMinutes,
        isRecoveryDay: false,
        updatedAt: nowIso,
      });
    }

    pushToast({
      title: intent === 'start_day' ? 'Your day is active' : 'Schedule updated',
      description: proposal.summary,
      actionLabel: previousSnapshot.length > 0 ? 'Undo' : undefined,
      onAction:
        previousSnapshot.length > 0
          ? async () => {
              const latest = await db.dailyPlans.get(today);
              if (!latest || latest.undoStack.length === 0) return;
              const prev = latest.undoStack[latest.undoStack.length - 1];
              await db.dailyPlans.put({
                ...latest,
                activeBlocks: prev.blocks,
                undoStack: latest.undoStack.slice(0, -1),
                updatedAt: new Date().toISOString(),
              });
            }
          : undefined,
    });

    onClose();
  };

  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      title={intent === 'start_day' ? 'Start My Day' : 'Replan My Day'}
      subtitle={
        intent === 'start_day'
          ? 'Confirm your actual wake-up time so LifeOS adapts your plan without losing commitments.'
          : 'Recalculate your remaining day from the current time while preserving fixed commitments and rest.'
      }
      maxWidthClass="md:max-w-2xl"
      footer={
        <>
          <GlassButton variant="subtle" onClick={onClose}>
            Cancel
          </GlassButton>
          <GlassButton variant="primary" onClick={() => void handleConfirmApply()}>
            Confirm &amp; Apply Plan
          </GlassButton>
        </>
      }
    >
      {/* Scheduling Mode Selector */}
      <div className="space-y-2">
        <div className="text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
          Scheduling Mode
        </div>
        <SegmentedControl
          layoutId="adaptive-mode"
          value={mode}
          onChange={setMode}
          options={[
            { value: 'hybrid', label: 'Hybrid' },
            { value: 'flexible', label: 'Flexible' },
            { value: 'fixed', label: 'Fixed' },
          ]}
        />
        <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
          {mode === 'hybrid'
            ? 'Fixed commitments and rest periods stay anchored while flexible tasks fit around available slots.'
            : mode === 'flexible'
              ? 'All flexible tasks dynamically reorganize from your start time by priority.'
              : 'Tasks stay locked to their original assigned windows; elapsed blocks are flagged for review.'}
        </p>
      </div>

      {/* Actual Wake / Replan Start Time */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div className="surface-subtle rounded-2xl p-3.5 space-y-2">
          <div className="flex items-center justify-between">
            <label className="text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
              {intent === 'start_day' ? 'Actual Wake-Up Time' : 'Replan From Time'}
            </label>
            <button
              type="button"
              onClick={() => setShowWheel((v) => !v)}
              className="text-xs font-medium cursor-pointer"
              style={{ color: 'var(--accent)' }}
            >
              {showWheel ? 'Use input' : 'Use wheel'}
            </button>
          </div>

          {showWheel ? (
            <WheelTimePicker valueMinutes={actualWakeMin} onChange={setActualWakeMin} />
          ) : (
            <input
              type="time"
              value={formatMinutesToHHMM(actualWakeMin)}
              onChange={(e) => setActualWakeMin(parseHHMMToMinutes(e.target.value))}
              className="w-full px-3 py-2 text-sm font-mono-num"
            />
          )}

          <div className="text-xs flex items-center gap-1.5" style={{ color: 'var(--text-muted)' }}>
            <Clock className="w-3.5 h-3.5" />
            <span>Planned wake: {formatMinutesToTime(plannedWakeMin)}</span>
            {proposal.lateByMinutes > 0 && (
              <>
                <span aria-hidden="true">·</span>
                <span style={{ color: 'var(--status-warning)' }}>
                  +{formatDurationMinutes(proposal.lateByMinutes)} later
                </span>
              </>
            )}
          </div>
        </div>

        {intent === 'start_day' && (
          <div className="surface-subtle rounded-2xl p-3.5 space-y-2">
            <label className="block text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
              Last Night&apos;s Bedtime (optional)
            </label>
            <input
              type="time"
              value={formatMinutesToHHMM(actualBedPrevMin)}
              onChange={(e) => setActualBedPrevMin(parseHHMMToMinutes(e.target.value))}
              className="w-full px-3 py-2 text-sm font-mono-num"
            />
            <div className="text-xs" style={{ color: 'var(--text-muted)' }}>
              Estimated sleep:{' '}
              <span className="font-mono-num font-medium" style={{ color: 'var(--text-primary)' }}>
                {formatDurationMinutes(computeSleepDurationMinutes(actualBedPrevMin, actualWakeMin))}
              </span>
            </div>
          </div>
        )}
      </div>

      {/* Proposal Summary */}
      <div
        className="rounded-2xl p-3.5 border flex items-center justify-between gap-4"
        style={{
          backgroundColor: 'var(--accent-soft)',
          borderColor: 'var(--accent-border)',
        }}
      >
        <div className="text-sm font-medium" style={{ color: 'var(--text-primary)' }}>
          {proposal.summary}
        </div>
        <div className="text-xs font-mono-num shrink-0" style={{ color: 'var(--text-secondary)' }}>
          {formatDurationMinutes(proposal.availableRemainingMinutes)} open
        </div>
      </div>

      {/* Unfit Items Requiring User Decision */}
      {proposal.unfitItems.length > 0 && (
        <div className="space-y-2">
          <div className="text-xs font-semibold" style={{ color: 'var(--status-warning)' }}>
            Items that cannot realistically fit today ({proposal.unfitItems.length})
          </div>
          <div className="space-y-2">
            {proposal.unfitItems.map((item) => {
              const choice = unfitDecisions[item.block.id] ?? item.recommendedAction;
              return (
                <div
                  key={item.block.id}
                  className="surface-card rounded-xl p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
                >
                  <div className="min-w-0">
                    <div className="text-sm font-medium truncate" style={{ color: 'var(--text-primary)' }}>
                      {item.block.title}
                    </div>
                    <div className="text-xs mt-0.5" style={{ color: 'var(--text-muted)' }}>
                      {item.reason}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    {(['defer', 'skip', 'keep'] as const).map((opt) => (
                      <button
                        key={opt}
                        type="button"
                        onClick={() =>
                          setUnfitDecisions((prev) => ({ ...prev, [item.block.id]: opt }))
                        }
                        className="px-2.5 py-1.5 rounded-lg text-xs font-medium capitalize cursor-pointer"
                        style={{
                          backgroundColor:
                            choice === opt ? 'var(--accent)' : 'var(--bg-surface-subtle)',
                          color: choice === opt ? 'var(--accent-fg)' : 'var(--text-secondary)',
                        }}
                      >
                        {opt === 'defer' ? 'Defer tomorrow' : opt === 'skip' ? 'Skip' : 'Keep'}
                      </button>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Proposed Timeline Preview */}
      <div className="space-y-2">
        <div className="text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
          Proposed Schedule Preview ({proposal.proposedBlocks.length} blocks)
        </div>
        {proposal.proposedBlocks.length === 0 ? (
          <div className="surface-subtle rounded-xl p-4 text-xs" style={{ color: 'var(--text-muted)' }}>
            No timed blocks scheduled for today yet. You can still start your day to log your wake-up time and add tasks anytime.
          </div>
        ) : (
          <div className="divide-y rounded-2xl surface-card overflow-hidden" style={{ borderColor: 'var(--border-hairline)' }}>
            {proposal.proposedBlocks.map((block) => (
              <div key={block.id} className="px-3.5 py-2.5 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-medium truncate" style={{ color: 'var(--text-primary)' }}>
                      {block.title}
                    </span>
                    {block.isFixed && <Lock className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--text-muted)' }} />}
                    {block.isRestOrMeal && (
                      <ShieldCheck className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--status-success)' }} />
                    )}
                  </div>
                  <div className="text-xs flex items-center gap-1.5 mt-0.5" style={{ color: 'var(--text-muted)' }}>
                    {block.wasMoved || block.wasShortened ? (
                      <>
                        <span className="line-through font-mono-num">
                          {formatMinutesToTime(block.originalStartMin)}
                        </span>
                        <ArrowRight className="w-3 h-3" />
                        <span className="font-mono-num" style={{ color: 'var(--accent)' }}>
                          {formatMinutesToTime(block.startMin)} – {formatMinutesToTime(block.endMin)}
                        </span>
                        {block.wasShortened && <span>· Shortened</span>}
                      </>
                    ) : (
                      <span className="font-mono-num">
                        {formatMinutesToTime(block.startMin)} – {formatMinutesToTime(block.endMin)}
                      </span>
                    )}
                  </div>
                </div>
                <span className="text-xs font-mono-num shrink-0" style={{ color: 'var(--text-secondary)' }}>
                  {block.status === 'missed'
                    ? 'Missed'
                    : formatDurationMinutes(block.endMin - block.startMin)}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>

      {existingPlan && existingPlan.undoStack.length > 0 && (
        <div className="flex items-center justify-between pt-1">
          <span className="text-xs" style={{ color: 'var(--text-muted)' }}>
            Original plan is preserved separately for comparison and undo.
          </span>
          <button
            type="button"
            onClick={async () => {
              const prev = existingPlan.undoStack[existingPlan.undoStack.length - 1];
              await db.dailyPlans.put({
                ...existingPlan,
                activeBlocks: prev.blocks,
                undoStack: existingPlan.undoStack.slice(0, -1),
                updatedAt: new Date().toISOString(),
              });
              pushToast({ title: 'Reverted to previous schedule snapshot' });
              onClose();
            }}
            className="inline-flex items-center gap-1.5 text-xs font-medium cursor-pointer"
            style={{ color: 'var(--accent)' }}
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Undo last replan
          </button>
        </div>
      )}
    </BottomSheet>
  );
};
