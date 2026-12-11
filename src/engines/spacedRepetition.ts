import { addDaysToDateStr, getTodayDateStr } from '../utils/time';

export interface SpacedReviewResult {
  nextIntervalDays: number;
  nextReviewDate: string;
  nextReviewCount: number;
}

/**
 * Deterministic spaced-repetition schedule calculation based on recall confidence (1..5).
 */
export function computeNextSpacedReview(
  currentReviewCount: number,
  currentIntervalDays: number,
  confidence: 1 | 2 | 3 | 4 | 5,
  todayDateStr = getTodayDateStr()
): SpacedReviewResult {
  let nextIntervalDays: number;
  if (confidence <= 2) {
    nextIntervalDays = 1;
  } else if (currentReviewCount === 0) {
    nextIntervalDays = confidence >= 4 ? 3 : 2;
  } else if (currentReviewCount === 1) {
    nextIntervalDays = confidence >= 4 ? 7 : 4;
  } else {
    const multiplier = confidence === 5 ? 2.4 : confidence === 4 ? 1.9 : 1.4;
    nextIntervalDays = Math.min(90, Math.max(2, Math.round(currentIntervalDays * multiplier)));
  }

  return {
    nextIntervalDays,
    nextReviewDate: addDaysToDateStr(todayDateStr, nextIntervalDays),
    nextReviewCount: currentReviewCount + 1,
  };
}
