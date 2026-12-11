import React, { useEffect, useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  Maximize2,
  Minimize2,
  Pause,
  Play,
  RotateCcw,
  Square,
  Timer,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { db } from '../db/lifeosDb';
import type { AmbientSoundType, FocusModeType, FocusSession } from '../domain/types';
import { computeRecoveredTimerState } from '../engines/timerEngine';
import { ambientAudio, platformServices } from '../platform/webAdapters';
import { useAppUIStore } from '../store/appStore';
import {
  formatDurationMinutes,
  formatSecondsClock,
  generateId,
  getTodayDateStr,
} from '../utils/time';
import { LiquidGlass } from '../components/glass/LiquidGlass';
import {
  EmptyState,
  GlassButton,
  GlassSlider,
  ProgressRing,
  SegmentedControl,
} from '../components/ui/GlassControls';

export const FocusPage: React.FC = () => {
  const pushToast = useAppUIStore((s) => s.pushToast);

  const activeSession = useLiveQuery(
    () =>
      db.focusSessions
        .filter((s) => s.status === 'running' || s.status === 'paused' || s.status === 'break')
        .first(),
    []
  );
  const history = useLiveQuery(
    () =>
      db.focusSessions
        .filter((s) => s.status === 'completed' || s.status === 'cancelled')
        .reverse()
        .limit(20)
        .toArray(),
    [],
    []
  );
  const tasks = useLiveQuery(
    () =>
      db.tasks
        .filter((t) => !t.deletedAt && !t.archived && t.status !== 'completed')
        .toArray(),
    [],
    []
  );
  const subjects = useLiveQuery(() => db.studySubjects.toArray(), [], []);

  const [mode, setMode] = useState<FocusModeType>('pomodoro');
  const [workMinutes, setWorkMinutes] = useState(25);
  const [breakMinutes, setBreakMinutes] = useState(5);
  const [label, setLabel] = useState('');
  const [linkedTaskId, setLinkedTaskId] = useState('');
  const [linkedSubjectId, setLinkedSubjectId] = useState('');
  const [ambient, setAmbient] = useState<AmbientSoundType>('none');
  const [volume, setVolume] = useState(0.25);
  const [fullscreen, setFullscreen] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());

  // Tick every 500ms only to refresh display; real math uses persisted startedAt timestamps!
  useEffect(() => {
    if (!activeSession || activeSession.status === 'paused') return;
    const id = window.setInterval(() => setNowMs(Date.now()), 500);
    return () => window.clearInterval(id);
  }, [activeSession]);

  // Recalculate immediately when returning from background tab
  useEffect(() => {
    const onVis = () => setNowMs(Date.now());
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, []);

  // Stop ambient audio on unmount
  useEffect(() => {
    return () => {
      ambientAudio.stop();
    };
  }, []);

  const recovered = useMemo(() => {
    if (!activeSession) return null;
    return computeRecoveredTimerState(activeSession, nowMs);
  }, [activeSession, nowMs]);

  const completeSession = async (session: FocusSession, actualSec: number) => {
    const now = Date.now();
    const nowIso = new Date(now).toISOString();

    if (session.mode === 'pomodoro' && session.phase === 'focus' && session.breakDurationSec > 0) {
      // Transition cleanly into Pomodoro break phase
      ambientAudio.playCompletionChime();
      await db.focusSessions.update(session.id, {
        phase: 'break',
        status: 'break',
        startedAt: now,
        accumulatedPausedMs: 0,
        pausedAt: undefined,
        actualFocusSec: session.actualFocusSec + actualSec,
        cyclesCompleted: session.cyclesCompleted + 1,
      });
      await db.notifications.put({
        id: generateId('notif'),
        type: 'focus_complete',
        title: 'Focus block finished',
        body: `Completed "${session.label}". Break started (${Math.round(session.breakDurationSec / 60)}m).`,
        scheduledFor: nowIso,
        deliveredAt: nowIso,
        read: false,
        status: 'delivered',
        entityType: 'focus',
        entityId: session.id,
        createdAt: nowIso,
      });
      void platformServices.notifications.sendNow({
        id: session.id,
        title: 'Focus block finished',
        body: `Time for a ${Math.round(session.breakDurationSec / 60)}-minute break.`,
      });
      pushToast({ title: 'Focus cycle complete', description: 'Break timer has started.' });
      return;
    }

    const totalFocusSec =
      session.phase === 'focus' ? session.actualFocusSec + actualSec : session.actualFocusSec;

    await db.focusSessions.update(session.id, {
      status: 'completed',
      endedAt: now,
      actualFocusSec: totalFocusSec,
    });

    const addedMinutes = Math.max(1, Math.round(totalFocusSec / 60));

    if (session.taskId) {
      const task = await db.tasks.get(session.taskId);
      if (task) {
        await db.tasks.update(task.id, {
          actualMinutes: (task.actualMinutes ?? 0) + addedMinutes,
          updatedAt: nowIso,
        });
      }
    }

    if (session.studySubjectId) {
      await db.studySessionLogs.put({
        id: generateId('slog'),
        subjectId: session.studySubjectId,
        sessionType: 'revision',
        durationMinutes: addedMinutes,
        date: session.date,
        notes: `Focus session: ${session.label}`,
        createdAt: nowIso,
      });
    }

    ambientAudio.stop();
    ambientAudio.playCompletionChime();
    void platformServices.notifications.sendNow({
      id: session.id,
      title: 'Focus session completed',
      body: `Logged ${formatDurationMinutes(addedMinutes)} for "${session.label}".`,
    });
    pushToast({
      title: 'Session saved',
      description: `Recorded ${formatDurationMinutes(addedMinutes)} of focus time.`,
    });
  };

  // Trigger completion automatically when countdown/pomodoro finishes (even after tab backgrounding!)
  useEffect(() => {
    if (activeSession && recovered?.isFinished) {
      void completeSession(activeSession, recovered.elapsedSec);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [recovered?.isFinished, activeSession?.id]);

  const startSession = async () => {
    const now = Date.now();
    const targetSec = mode === 'stopwatch' ? 0 : Math.max(60, workMinutes * 60);
    const breakSec = mode === 'pomodoro' ? Math.max(0, breakMinutes * 60) : 0;

    const taskObj = tasks.find((t) => t.id === linkedTaskId);
    const subjObj = subjects.find((s) => s.id === linkedSubjectId);
    const finalLabel =
      label.trim() || taskObj?.title || subjObj?.name || `${mode.charAt(0).toUpperCase() + mode.slice(1)} Focus`;

    const newSession: FocusSession = {
      id: generateId('foc'),
      mode,
      label: finalLabel,
      taskId: linkedTaskId || undefined,
      studySubjectId: linkedSubjectId || undefined,
      targetDurationSec: targetSec,
      breakDurationSec: breakSec,
      startedAt: now,
      accumulatedPausedMs: 0,
      status: 'running',
      phase: 'focus',
      cyclesCompleted: 0,
      ambientSound: ambient,
      actualFocusSec: 0,
      date: getTodayDateStr(),
    };

    await db.focusSessions.put(newSession);
    setNowMs(now);
    if (ambient !== 'none') ambientAudio.start(ambient, volume);
  };

  const pauseOrResume = async () => {
    if (!activeSession) return;
    const now = Date.now();
    if (activeSession.status === 'paused') {
      const pauseSpan = activeSession.pausedAt ? Math.max(0, now - activeSession.pausedAt) : 0;
      await db.focusSessions.update(activeSession.id, {
        status: activeSession.phase === 'break' ? 'break' : 'running',
        pausedAt: undefined,
        accumulatedPausedMs: activeSession.accumulatedPausedMs + pauseSpan,
      });
      if (ambient !== 'none') ambientAudio.start(ambient, volume);
    } else {
      await db.focusSessions.update(activeSession.id, {
        status: 'paused',
        pausedAt: now,
      });
      ambientAudio.stop();
    }
    setNowMs(now);
  };

  const finishEarly = async () => {
    if (!activeSession || !recovered) return;
    await completeSession(
      { ...activeSession, phase: 'focus', breakDurationSec: 0 },
      recovered.elapsedSec
    );
  };

  const cancelSession = async () => {
    if (!activeSession) return;
    await db.focusSessions.update(activeSession.id, {
      status: 'cancelled',
      endedAt: Date.now(),
    });
    ambientAudio.stop();
    pushToast({ title: 'Focus session discarded' });
  };

  const handleAmbientChange = (next: AmbientSoundType) => {
    setAmbient(next);
    if (activeSession && activeSession.status !== 'paused') {
      if (next === 'none') ambientAudio.stop();
      else ambientAudio.start(next, volume);
    }
  };

  const displayTime = activeSession && recovered
    ? activeSession.mode === 'stopwatch'
      ? formatSecondsClock(recovered.elapsedSec)
      : formatSecondsClock(recovered.remainingSec)
    : mode === 'stopwatch'
      ? '00:00'
      : formatSecondsClock(workMinutes * 60);

  const ringProgress = activeSession && recovered
    ? activeSession.mode === 'stopwatch'
      ? (recovered.elapsedSec % 60) / 60
      : recovered.progress
    : 0;

  const timerCard = (
    <div
      className={`${
        fullscreen
          ? 'fixed inset-0 z-50 flex flex-col items-center justify-center p-6'
          : 'surface-card rounded-3xl p-6 md:p-8'
      }`}
      style={fullscreen ? { backgroundColor: 'var(--bg-canvas)' } : undefined}
    >
      <div className="w-full max-w-md mx-auto flex flex-col items-center text-center space-y-6">
        <div className="w-full flex items-center justify-between">
          <div className="text-xs font-medium" style={{ color: 'var(--text-muted)' }}>
            {activeSession
              ? `${activeSession.phase === 'break' ? 'Break' : 'Focusing'} · ${activeSession.label}`
              : 'Ready to focus'}
          </div>
          <button
            type="button"
            onClick={() => setFullscreen((f) => !f)}
            aria-label={fullscreen ? 'Exit full screen' : 'Enter full screen'}
            className="min-w-[40px] min-h-[40px] rounded-xl surface-subtle flex items-center justify-center cursor-pointer"
            style={{ color: 'var(--text-secondary)' }}
          >
            {fullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
          </button>
        </div>

        <ProgressRing size={236} strokeWidth={8} progress={ringProgress}>
          <div
            className="text-5xl font-display font-bold font-mono-num tracking-tight"
            style={{ color: 'var(--text-primary)' }}
          >
            {displayTime}
          </div>
          <div className="text-xs mt-1.5 capitalize" style={{ color: 'var(--text-muted)' }}>
            {activeSession
              ? activeSession.status === 'paused'
                ? 'Paused'
                : activeSession.phase === 'break'
                  ? 'Break window'
                  : activeSession.mode
              : mode}
          </div>
        </ProgressRing>

        {/* Minimal Liquid Glass Transport Controls */}
        <LiquidGlass rounded="full" className="p-1.5 flex items-center gap-2">
          {!activeSession ? (
            <GlassButton
              variant="primary"
              size="lg"
              icon={<Play className="w-4 h-4" />}
              onClick={() => void startSession()}
              className="rounded-full px-7"
            >
              Start Focus
            </GlassButton>
          ) : (
            <>
              <GlassButton
                variant="primary"
                size="md"
                icon={activeSession.status === 'paused' ? <Play className="w-4 h-4" /> : <Pause className="w-4 h-4" />}
                onClick={() => void pauseOrResume()}
                className="rounded-full"
              >
                {activeSession.status === 'paused' ? 'Resume' : 'Pause'}
              </GlassButton>
              <GlassButton
                variant="subtle"
                size="md"
                icon={<Square className="w-4 h-4" />}
                onClick={() => void finishEarly()}
                className="rounded-full"
              >
                Finish &amp; Save
              </GlassButton>
              <button
                type="button"
                onClick={() => void cancelSession()}
                aria-label="Cancel session"
                className="min-w-[44px] min-h-[44px] rounded-full flex items-center justify-center hover:bg-[var(--bg-surface-subtle)] cursor-pointer"
                style={{ color: 'var(--text-muted)' }}
              >
                <RotateCcw className="w-4 h-4" />
              </button>
            </>
          )}
        </LiquidGlass>

        {/* Ambient Sound Selector */}
        <div className="w-full space-y-2 pt-2">
          <div className="flex items-center justify-center gap-1.5 flex-wrap">
            {(
              [
                { id: 'none', label: 'Silence' },
                { id: 'rain', label: 'Rain' },
                { id: 'brown_noise', label: 'Brown Noise' },
                { id: 'soft_wind', label: 'Soft Wind' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => handleAmbientChange(opt.id)}
                className="px-3 py-1.5 rounded-xl text-xs font-medium cursor-pointer"
                style={{
                  backgroundColor:
                    ambient === opt.id ? 'var(--accent-soft)' : 'var(--bg-surface-subtle)',
                  color: ambient === opt.id ? 'var(--accent)' : 'var(--text-secondary)',
                }}
              >
                {opt.label}
              </button>
            ))}
          </div>
          {ambient !== 'none' && (
            <div className="max-w-xs mx-auto flex items-center gap-2.5 pt-1">
              {volume === 0 ? (
                <VolumeX className="w-4 h-4 shrink-0" style={{ color: 'var(--text-muted)' }} />
              ) : (
                <Volume2 className="w-4 h-4 shrink-0" style={{ color: 'var(--text-muted)' }} />
              )}
              <div className="flex-1">
                <GlassSlider
                  label="Ambient Volume"
                  value={Math.round(volume * 100)}
                  min={0}
                  max={80}
                  valueLabel={`${Math.round(volume * 100)}%`}
                  onChange={(v) => {
                    const next = v / 100;
                    setVolume(next);
                    ambientAudio.setVolume(next);
                  }}
                />
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-display font-bold tracking-tight" style={{ color: 'var(--text-primary)' }}>
          Focus Mode
        </h1>
        <p className="text-sm mt-1" style={{ color: 'var(--text-secondary)' }}>
          Timestamp-persisted sessions that stay accurate even after refreshing or switching apps.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-7">{timerCard}</div>

        <div className="lg:col-span-5 space-y-5">
          {/* Session Configuration (when idle) */}
          {!activeSession && (
            <div className="surface-card rounded-2xl p-5 space-y-4">
              <h2 className="text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
                Session Configuration
              </h2>

              <SegmentedControl
                layoutId="focus-modes"
                value={mode}
                onChange={(next) => {
                  setMode(next);
                  if (next === 'pomodoro') {
                    setWorkMinutes(25);
                    setBreakMinutes(5);
                  } else if (next === 'countdown') {
                    setWorkMinutes(45);
                  }
                }}
                options={[
                  { value: 'pomodoro', label: 'Pomodoro' },
                  { value: 'countdown', label: 'Countdown' },
                  { value: 'stopwatch', label: 'Stopwatch' },
                  { value: 'custom', label: 'Custom' },
                ]}
              />

              <div>
                <label className="block text-xs font-medium mb-1" style={{ color: 'var(--text-secondary)' }}>
                  Session Label (optional)
                </label>
                <input
                  type="text"
                  value={label}
                  onChange={(e) => setLabel(e.target.value)}
                  placeholder="What are you working on?"
                  className="w-full px-3.5 py-2 text-sm"
                />
              </div>

              {mode !== 'stopwatch' && (
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium mb-1" style={{ color: 'var(--text-secondary)' }}>
                      Focus Duration (min)
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={240}
                      value={workMinutes}
                      onChange={(e) => setWorkMinutes(Number(e.target.value))}
                      className="w-full px-3 py-2 text-sm font-mono-num"
                    />
                  </div>
                  {mode === 'pomodoro' && (
                    <div>
                      <label className="block text-xs font-medium mb-1" style={{ color: 'var(--text-secondary)' }}>
                        Break (min)
                      </label>
                      <input
                        type="number"
                        min={1}
                        max={60}
                        value={breakMinutes}
                        onChange={(e) => setBreakMinutes(Number(e.target.value))}
                        className="w-full px-3 py-2 text-sm font-mono-num"
                      />
                    </div>
                  )}
                </div>
              )}

              <div>
                <label className="block text-xs font-medium mb-1" style={{ color: 'var(--text-secondary)' }}>
                  Link to Task (optional)
                </label>
                <select
                  value={linkedTaskId}
                  onChange={(e) => setLinkedTaskId(e.target.value)}
                  className="w-full px-3 py-2 text-sm"
                >
                  <option value="">Standalone session</option>
                  {tasks.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.title}
                    </option>
                  ))}
                </select>
              </div>

              {subjects.length > 0 && (
                <div>
                  <label className="block text-xs font-medium mb-1" style={{ color: 'var(--text-secondary)' }}>
                    Link to Study Subject (optional)
                  </label>
                  <select
                    value={linkedSubjectId}
                    onChange={(e) => setLinkedSubjectId(e.target.value)}
                    className="w-full px-3 py-2 text-sm"
                  >
                    <option value="">None</option>
                    {subjects.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>
          )}

          {/* Session History */}
          <div className="space-y-3">
            <h2 className="text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
              Recent Session History
            </h2>
            {history.length === 0 ? (
              <EmptyState
                icon={<Timer className="w-5 h-5" />}
                title="No recorded sessions yet"
                description="Completed focus sessions will appear here and feed directly into your real personal analytics."
              />
            ) : (
              <div
                className="surface-card rounded-2xl divide-y overflow-hidden"
                style={{ borderColor: 'var(--border-hairline)' }}
              >
                {history.map((s) => (
                  <div key={s.id} className="px-4 py-3 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="text-sm font-medium truncate" style={{ color: 'var(--text-primary)' }}>
                        {s.label}
                      </div>
                      <div className="text-xs mt-0.5" style={{ color: 'var(--text-muted)' }}>
                        {s.date} · <span className="capitalize">{s.mode}</span> ·{' '}
                        <span className="capitalize">{s.status}</span>
                      </div>
                    </div>
                    <span className="text-xs font-mono-num shrink-0" style={{ color: 'var(--text-secondary)' }}>
                      {formatDurationMinutes(Math.round(s.actualFocusSec / 60))}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
