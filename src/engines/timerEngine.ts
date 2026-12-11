import type { FocusSession } from '../domain/types';

export interface RecoveredTimerState {
  elapsedSec: number;
  remainingSec: number;
  progress: number; // 0..1
  isFinished: boolean;
}

/**
 * Pure timestamp-based timer calculation so focus sessions recover accurately
 * after page refreshes, app reopens, or browser tab throttling/backgrounding.
 */
export function computeRecoveredTimerState(
  session: FocusSession,
  nowMs: number = Date.now()
): RecoveredTimerState {
  const effectiveNow =
    session.status === 'paused' && session.pausedAt
      ? session.pausedAt
      : session.status === 'completed' || session.status === 'cancelled'
        ? session.endedAt ?? nowMs
        : nowMs;

  const rawElapsedMs = Math.max(0, effectiveNow - session.startedAt - session.accumulatedPausedMs);
  const elapsedSec = Math.floor(rawElapsedMs / 1000);

  if (session.mode === 'stopwatch' || session.targetDurationSec <= 0) {
    return {
      elapsedSec,
      remainingSec: 0,
      progress: 0,
      isFinished: false,
    };
  }

  const phaseTarget =
    session.phase === 'break' && session.breakDurationSec > 0
      ? session.breakDurationSec
      : session.targetDurationSec;

  const remainingSec = Math.max(0, phaseTarget - elapsedSec);
  const progress = Math.min(1, elapsedSec / Math.max(1, phaseTarget));
  const isFinished = remainingSec <= 0 && (session.status === 'running' || session.status === 'break');

  return {
    elapsedSec: Math.min(elapsedSec, phaseTarget),
    remainingSec,
    progress,
    isFinished,
  };
}
