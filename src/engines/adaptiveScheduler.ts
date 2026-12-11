import { getDay, parseISO, isValid, differenceInCalendarDays } from 'date-fns';
import type {
  ScheduledBlockInstance,
  SchedulingMode,
  Task,
  TaskPriority,
} from '../domain/types';

export interface TimeGap {
  startMin: number;
  endMin: number;
  durationMin: number;
}

export interface OverlapConflict {
  blockAId: string;
  blockBId: string;
  overlapStartMin: number;
  overlapEndMin: number;
}

export interface RescheduleChange {
  blockId: string;
  title: string;
  action: 'preserved' | 'moved' | 'shortened' | 'missed_fixed' | 'unfit';
  oldStartMin: number;
  oldEndMin: number;
  newStartMin?: number;
  newEndMin?: number;
  reason: string;
}

export interface UnfitItemProposal {
  block: ScheduledBlockInstance;
  recommendedAction: 'defer' | 'skip' | 'manual';
  reason: string;
}

export interface RescheduleProposal {
  mode: SchedulingMode;
  effectiveStartMin: number;
  bedtimeMin: number;
  plannedWakeMin: number;
  lateByMinutes: number;
  proposedBlocks: ScheduledBlockInstance[];
  unfitItems: UnfitItemProposal[];
  missedFixedItems: ScheduledBlockInstance[];
  changes: RescheduleChange[];
  availableRemainingMinutes: number;
  summary: string;
}

const PRIORITY_WEIGHT: Record<TaskPriority, number> = {
  urgent: 4,
  high: 3,
  medium: 2,
  low: 1,
};

export function detectOverlaps(
  blocks: Array<{ id: string; startMin: number; endMin: number; status?: string }>
): OverlapConflict[] {
  const active = blocks
    .filter((b) => b.status !== 'skipped' && b.status !== 'deferred' && b.status !== 'missed')
    .slice()
    .sort((a, b) => a.startMin - b.startMin || a.endMin - b.endMin);

  const conflicts: OverlapConflict[] = [];
  for (let i = 0; i < active.length; i++) {
    for (let j = i + 1; j < active.length; j++) {
      if (active[j].startMin < active[i].endMin) {
        conflicts.push({
          blockAId: active[i].id,
          blockBId: active[j].id,
          overlapStartMin: Math.max(active[i].startMin, active[j].startMin),
          overlapEndMin: Math.min(active[i].endMin, active[j].endMin),
        });
      } else {
        break;
      }
    }
  }
  return conflicts;
}

export function findFreeGaps(
  occupied: Array<{ startMin: number; endMin: number }>,
  windowStartMin: number,
  windowEndMin: number,
  minGapMinutes = 5
): TimeGap[] {
  if (windowEndMin <= windowStartMin) return [];

  const clipped = occupied
    .map((b) => ({
      startMin: Math.max(windowStartMin, b.startMin),
      endMin: Math.min(windowEndMin, b.endMin),
    }))
    .filter((b) => b.endMin > b.startMin)
    .sort((a, b) => a.startMin - b.startMin || a.endMin - b.endMin);

  // Merge overlapping occupied intervals
  const merged: Array<{ startMin: number; endMin: number }> = [];
  for (const seg of clipped) {
    if (merged.length === 0 || seg.startMin > merged[merged.length - 1].endMin) {
      merged.push({ ...seg });
    } else {
      merged[merged.length - 1].endMin = Math.max(merged[merged.length - 1].endMin, seg.endMin);
    }
  }

  const gaps: TimeGap[] = [];
  let cursor = windowStartMin;
  for (const seg of merged) {
    if (seg.startMin - cursor >= minGapMinutes) {
      gaps.push({
        startMin: cursor,
        endMin: seg.startMin,
        durationMin: seg.startMin - cursor,
      });
    }
    cursor = Math.max(cursor, seg.endMin);
  }
  if (windowEndMin - cursor >= minGapMinutes) {
    gaps.push({
      startMin: cursor,
      endMin: windowEndMin,
      durationMin: windowEndMin - cursor,
    });
  }
  return gaps;
}

export interface AdaptiveRescheduleInput {
  blocks: ScheduledBlockInstance[];
  schedulingMode: SchedulingMode;
  plannedWakeMin: number;
  actualStartMin: number; // e.g., actual wake-up time or current time during Replan
  bedtimeMin: number;
  bufferMinutes?: number;
}

/**
 * Pure adaptive rescheduling algorithm.
 * Never mutates the input blocks; returns a full proposal for user confirmation.
 */
export function computeAdaptiveReschedule(input: AdaptiveRescheduleInput): RescheduleProposal {
  const {
    blocks,
    schedulingMode,
    plannedWakeMin,
    actualStartMin,
    bedtimeMin,
    bufferMinutes = 5,
  } = input;

  const effectiveBedMin = bedtimeMin <= actualStartMin ? 1440 : Math.min(1440, bedtimeMin);
  const lateByMinutes = Math.max(0, actualStartMin - plannedWakeMin);
  const cloned = blocks.map((b) => ({ ...b }));

  const changes: RescheduleChange[] = [];
  const proposedBlocks: ScheduledBlockInstance[] = [];
  const unfitItems: UnfitItemProposal[] = [];
  const missedFixedItems: ScheduledBlockInstance[] = [];

  // Already completed or explicitly skipped/deferred blocks remain as historical records
  const terminalBlocks = cloned.filter(
    (b) => b.status === 'completed' || b.status === 'skipped' || b.status === 'deferred'
  );
  const activeCandidates = cloned.filter(
    (b) => b.status !== 'completed' && b.status !== 'skipped' && b.status !== 'deferred'
  );

  // FIXED MODE: Keep every block at its assigned time; only flag blocks before actualStartMin as missed/unfit
  if (schedulingMode === 'fixed') {
    for (const block of activeCandidates) {
      if (block.endMin <= actualStartMin) {
        const missedBlock: ScheduledBlockInstance = { ...block, status: 'missed' };
        missedFixedItems.push(missedBlock);
        proposedBlocks.push(missedBlock);
        unfitItems.push({
          block: missedBlock,
          recommendedAction: 'defer',
          reason: 'Scheduled time passed before your day started (Fixed schedule mode).',
        });
        changes.push({
          blockId: block.id,
          title: block.title,
          action: 'missed_fixed',
          oldStartMin: block.startMin,
          oldEndMin: block.endMin,
          reason: 'Fixed schedule preserves assigned times; this window has already elapsed.',
        });
      } else {
        proposedBlocks.push({ ...block });
        changes.push({
          blockId: block.id,
          title: block.title,
          action: 'preserved',
          oldStartMin: block.startMin,
          oldEndMin: block.endMin,
          newStartMin: block.startMin,
          newEndMin: block.endMin,
          reason: 'Kept at assigned time in Fixed mode.',
        });
      }
    }

    const allProposed = [...terminalBlocks, ...proposedBlocks].sort(
      (a, b) => a.startMin - b.startMin
    );
    const gaps = findFreeGaps(
      allProposed.filter((b) => b.status !== 'missed' && b.status !== 'deferred' && b.status !== 'skipped'),
      actualStartMin,
      effectiveBedMin
    );
    return {
      mode: schedulingMode,
      effectiveStartMin: actualStartMin,
      bedtimeMin: effectiveBedMin,
      plannedWakeMin,
      lateByMinutes,
      proposedBlocks: allProposed,
      unfitItems,
      missedFixedItems,
      changes,
      availableRemainingMinutes: gaps.reduce((s, g) => s + g.durationMin, 0),
      summary:
        missedFixedItems.length > 0
          ? `${missedFixedItems.length} fixed block${missedFixedItems.length === 1 ? '' : 's'} passed before start time. Review options below.`
          : 'All scheduled blocks remain within your remaining day.',
    };
  }

  // HYBRID & FLEXIBLE MODES
  // 1. Identify anchors that MUST stay anchored:
  //    - Fixed commitments (in Hybrid mode, always anchored; in Flexible mode, fixed commitments still stay protected if flagged isFixed)
  //    - Meals, breaks, and rest periods that haven't fully passed yet
  const anchored: ScheduledBlockInstance[] = [];
  const flexiblePool: ScheduledBlockInstance[] = [];

  for (const block of activeCandidates) {
    const isProtectedFixed = block.isFixed || block.blockType === 'fixed';
    const isProtectedRest =
      block.isRestOrMeal ||
      block.blockType === 'meal' ||
      block.blockType === 'break' ||
      block.blockType === 'rest';

    if (isProtectedFixed) {
      if (block.endMin <= actualStartMin) {
        const missed: ScheduledBlockInstance = { ...block, status: 'missed' };
        missedFixedItems.push(missed);
        proposedBlocks.push(missed);
        changes.push({
          blockId: block.id,
          title: block.title,
          action: 'missed_fixed',
          oldStartMin: block.startMin,
          oldEndMin: block.endMin,
          reason: 'Fixed commitment ended before actual start time.',
        });
      } else {
        // Keep fixed commitment untouched!
        anchored.push({ ...block });
        changes.push({
          blockId: block.id,
          title: block.title,
          action: 'preserved',
          oldStartMin: block.startMin,
          oldEndMin: block.endMin,
          newStartMin: block.startMin,
          newEndMin: block.endMin,
          reason: 'Fixed commitment preserved at original time.',
        });
      }
      continue;
    }

    if (isProtectedRest) {
      if (block.endMin <= actualStartMin) {
        // Meal/break missed because wake-up was after it — only move meal forward if it's a meal and space exists, otherwise preserve upcoming rest
        if (block.blockType === 'meal') {
          flexiblePool.push({ ...block, priority: 'high' });
        } else {
          proposedBlocks.push({ ...block, status: 'skipped' });
        }
      } else if (block.startMin < actualStartMin && block.endMin > actualStartMin) {
        // Partially overlapped rest/meal: push into high priority flexible pool so user still gets rest
        flexiblePool.push({ ...block, priority: 'high' });
      } else {
        // Future meal/break/rest stays anchored to protect wellbeing
        anchored.push({ ...block });
        changes.push({
          blockId: block.id,
          title: block.title,
          action: 'preserved',
          oldStartMin: block.startMin,
          oldEndMin: block.endMin,
          newStartMin: block.startMin,
          newEndMin: block.endMin,
          reason: 'Meal, break, or rest period protected.',
        });
      }
      continue;
    }

    // Regular flexible task/block:
    // In Hybrid mode, future non-conflicting flexible blocks stay anchored if they don't need moving,
    // UNLESS they overlap actualStartMin or we are in full Flexible mode.
    const needsRelocation = block.startMin < actualStartMin;
    if (schedulingMode === 'hybrid' && !needsRelocation) {
      // Check if it overlaps any already-anchored block
      const overlapsAnchor = anchored.some(
        (a) => block.startMin < a.endMin && block.endMin > a.startMin
      );
      if (!overlapsAnchor && block.endMin <= effectiveBedMin) {
        anchored.push({ ...block });
        changes.push({
          blockId: block.id,
          title: block.title,
          action: 'preserved',
          oldStartMin: block.startMin,
          oldEndMin: block.endMin,
          newStartMin: block.startMin,
          newEndMin: block.endMin,
          reason: 'Upcoming flexible block remains in its planned slot.',
        });
        continue;
      }
    }

    flexiblePool.push({ ...block });
  }

  // Sort flexible pool: meals/rest first, then priority (urgent -> low), then original start time
  flexiblePool.sort((a, b) => {
    const restDiff = Number(b.isRestOrMeal || b.blockType === 'meal') - Number(a.isRestOrMeal || a.blockType === 'meal');
    if (restDiff !== 0) return restDiff;
    const pDiff = PRIORITY_WEIGHT[b.priority] - PRIORITY_WEIGHT[a.priority];
    if (pDiff !== 0) return pDiff;
    return a.originalStartMin - b.originalStartMin;
  });

  // Maintain mutable occupied list starting with anchored blocks
  const placed: ScheduledBlockInstance[] = [...anchored];

  const tryPlaceItem = (
    item: ScheduledBlockInstance,
    durationNeeded: number
  ): { startMin: number; endMin: number } | null => {
    const gaps = findFreeGaps(placed, actualStartMin, effectiveBedMin, durationNeeded);
    if (gaps.length === 0) return null;
    const chosenGap = gaps[0];
    // Respect subtle breathing buffer if gap allows
    const startMin =
      chosenGap.startMin > actualStartMin &&
      chosenGap.durationMin >= durationNeeded + bufferMinutes
        ? chosenGap.startMin + bufferMinutes
        : chosenGap.startMin;
    return { startMin, endMin: startMin + durationNeeded };
  };

  for (const item of flexiblePool) {
    const originalDuration = Math.max(5, item.endMin - item.startMin);
    const fullSlot = tryPlaceItem(item, originalDuration);

    if (fullSlot) {
      const moved = fullSlot.startMin !== item.originalStartMin;
      placed.push({
        ...item,
        startMin: fullSlot.startMin,
        endMin: fullSlot.endMin,
        status: 'planned',
        wasMoved: moved,
        wasShortened: false,
      });
      changes.push({
        blockId: item.id,
        title: item.title,
        action: moved ? 'moved' : 'preserved',
        oldStartMin: item.originalStartMin,
        oldEndMin: item.originalEndMin,
        newStartMin: fullSlot.startMin,
        newEndMin: fullSlot.endMin,
        reason: moved
          ? 'Moved into the next open slot based on priority.'
          : 'Fits at its original planned time.',
      });
      continue;
    }

    // Try shortening ONLY when user explicitly allowed shortening
    if (item.allowShorten && item.minimumMinutes >= 5 && item.minimumMinutes < originalDuration) {
      const gaps = findFreeGaps(placed, actualStartMin, effectiveBedMin, item.minimumMinutes);
      if (gaps.length > 0) {
        // Pick the largest available gap so we shorten as little as possible
        const bestGap = gaps.slice().sort((a, b) => b.durationMin - a.durationMin)[0];
        const newDuration = Math.min(originalDuration, bestGap.durationMin);
        const startMin = bestGap.startMin;
        const endMin = startMin + newDuration;
        placed.push({
          ...item,
          startMin,
          endMin,
          status: 'planned',
          wasMoved: startMin !== item.originalStartMin,
          wasShortened: newDuration < originalDuration,
        });
        changes.push({
          blockId: item.id,
          title: item.title,
          action: 'shortened',
          oldStartMin: item.originalStartMin,
          oldEndMin: item.originalEndMin,
          newStartMin: startMin,
          newEndMin: endMin,
          reason: `Shortened from ${originalDuration}m to ${newDuration}m (within your ${item.minimumMinutes}m minimum).`,
        });
        continue;
      }
    }

    // Cannot realistically fit today without overbooking
    unfitItems.push({
      block: item,
      recommendedAction: item.priority === 'low' ? 'skip' : 'defer',
      reason: item.allowShorten
        ? `No open slot of at least ${item.minimumMinutes}m remains before bedtime.`
        : `No open ${originalDuration}m slot remains before bedtime (shortening is disabled for this item).`,
    });
    changes.push({
      blockId: item.id,
      title: item.title,
      action: 'unfit',
      oldStartMin: item.originalStartMin,
      oldEndMin: item.originalEndMin,
      reason: 'Could not realistically fit into remaining time before bedtime.',
    });
  }

  const allProposed = [...terminalBlocks, ...proposedBlocks, ...placed].sort(
    (a, b) => a.startMin - b.startMin
  );
  const remainingGaps = findFreeGaps(
    placed,
    actualStartMin,
    effectiveBedMin
  );
  const availableRemainingMinutes = remainingGaps.reduce((s, g) => s + g.durationMin, 0);

  const movedCount = changes.filter((c) => c.action === 'moved').length;
  const shortenedCount = changes.filter((c) => c.action === 'shortened').length;

  const summaryParts: string[] = [];
  if (movedCount > 0) summaryParts.push(`${movedCount} moved`);
  if (shortenedCount > 0) summaryParts.push(`${shortenedCount} shortened`);
  if (unfitItems.length > 0) summaryParts.push(`${unfitItems.length} need your decision`);
  if (missedFixedItems.length > 0) summaryParts.push(`${missedFixedItems.length} fixed missed`);

  return {
    mode: schedulingMode,
    effectiveStartMin: actualStartMin,
    bedtimeMin: effectiveBedMin,
    plannedWakeMin,
    lateByMinutes,
    proposedBlocks: allProposed,
    unfitItems,
    missedFixedItems,
    changes,
    availableRemainingMinutes,
    summary:
      summaryParts.length > 0
        ? `Adaptive proposal: ${summaryParts.join(' · ')}.`
        : 'Your schedule fits smoothly into the remaining day.',
  };
}

/**
 * Checks if a recurring task applies to a given YYYY-MM-DD date.
 */
export function doesRecurringTaskApplyOnDate(task: Task, targetDateStr: string): boolean {
  if (task.deletedAt || task.archived) return false;
  if (task.recurrence.frequency === 'none') {
    return task.scheduledDate === targetDateStr;
  }

  const anchorStr = task.startDate || task.scheduledDate || task.createdAt.slice(0, 10);
  const anchor = parseISO(anchorStr);
  const target = parseISO(targetDateStr);
  if (!isValid(anchor) || !isValid(target)) return false;

  const diffDays = differenceInCalendarDays(target, anchor);
  if (diffDays < 0) return false;

  if (task.recurrence.endDate) {
    const end = parseISO(task.recurrence.endDate);
    if (isValid(end) && differenceInCalendarDays(target, end) > 0) return false;
  }

  const dow = getDay(target);
  const interval = Math.max(1, task.recurrence.interval || 1);

  switch (task.recurrence.frequency) {
    case 'daily':
      return diffDays % interval === 0;
    case 'weekdays':
      return dow >= 1 && dow <= 5;
    case 'weekly': {
      const days =
        task.recurrence.daysOfWeek && task.recurrence.daysOfWeek.length > 0
          ? task.recurrence.daysOfWeek
          : [getDay(anchor)];
      const weeksDiff = Math.floor(diffDays / 7);
      return days.includes(dow) && weeksDiff % interval === 0;
    }
    case 'monthly':
      return anchor.getDate() === target.getDate();
    case 'custom': {
      const days = task.recurrence.daysOfWeek ?? [];
      return days.length > 0 ? days.includes(dow) : diffDays % interval === 0;
    }
    default:
      return false;
  }
}

/**
 * Midnight transition helper: identifies unfinished scheduled blocks from a previous date
 * so they can be cleanly rolled over or reviewed without silent data loss.
 */
export function collectUnfinishedTasksForDateRollover(
  tasks: Task[],
  previousDateStr: string
): Task[] {
  return tasks.filter(
    (t) =>
      !t.deletedAt &&
      !t.archived &&
      t.scheduledDate === previousDateStr &&
      (t.status === 'planned' || t.status === 'in_progress' || t.status === 'paused')
  );
}
