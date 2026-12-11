import React, { useEffect, useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Moon, ShieldCheck, Sparkles, Sun } from 'lucide-react';
import { db } from '../db/lifeosDb';
import { evaluateRoutineProgress } from '../engines/routineEngine';
import { useAppUIStore } from '../store/appStore';
import {
  computeSleepDurationMinutes,
  formatDurationMinutes,
  formatMinutesToHHMM,
  formatMinutesToTime,
  generateId,
  getTodayDateStr,
  parseHHMMToMinutes,
  WEEKDAY_SHORT,
} from '../utils/time';
import { AnimatedToggle, EmptyState, GlassButton } from '../components/ui/GlassControls';

export const RoutinePage: React.FC = () => {
  const pushToast = useAppUIStore((s) => s.pushToast);
  const today = getTodayDateStr();

  const goals = useLiveQuery(() => db.routineGoals.toArray(), [], []);
  const logs = useLiveQuery(() => db.sleepWakeLogs.orderBy('date').reverse().toArray(), [], []);

  const activeGoal = goals.find((g) => g.active) ?? goals[0] ?? null;

  // Goal Configuration State
  const [currentWakeMin, setCurrentWakeMin] = useState(510); // 08:30
  const [targetWakeMin, setTargetWakeMin] = useState(420); // 07:00
  const [preferredSleepHours, setPreferredSleepHours] = useState(8);
  const [intervalDays, setIntervalDays] = useState(4);
  const [stepMinutes, setStepMinutes] = useState(15);
  const [flexibleDays, setFlexibleDays] = useState<number[]>([0, 6]);

  // Daily Sleep/Wake Log Form
  const [logDate, setLogDate] = useState(today);
  const [logWakeMin, setLogWakeMin] = useState(450);
  const [logBedMin, setLogBedMin] = useState(1380);
  const [isRecoveryDay, setIsRecoveryDay] = useState(false);

  useEffect(() => {
    if (!activeGoal) return;
    setCurrentWakeMin(activeGoal.currentWakeMin);
    setTargetWakeMin(activeGoal.targetWakeMin);
    setPreferredSleepHours(Number((activeGoal.preferredSleepMinutes / 60).toFixed(1)));
    setIntervalDays(activeGoal.adjustmentIntervalDays);
    setStepMinutes(activeGoal.adjustmentStepMinutes);
    setFlexibleDays(activeGoal.flexibleWeekdays);
  }, [activeGoal]);

  const evaluation = useMemo(() => {
    if (!activeGoal) return null;
    return evaluateRoutineProgress(activeGoal, logs, today);
  }, [activeGoal, logs, today]);

  const handleSaveGoal = async (e: React.FormEvent) => {
    e.preventDefault();
    const now = new Date().toISOString();
    const preferredSleepMinutes = Math.max(360, Math.round(preferredSleepHours * 60));

    await db.routineGoals.put({
      id: activeGoal?.id ?? generateId('rg'),
      currentWakeMin,
      targetWakeMin,
      activeTargetWakeMin: activeGoal?.activeTargetWakeMin ?? currentWakeMin,
      preferredSleepMinutes,
      adjustmentIntervalDays: Math.max(1, intervalDays),
      adjustmentStepMinutes: Math.max(5, stepMinutes),
      flexibleWeekdays: flexibleDays,
      recoveryDates: activeGoal?.recoveryDates ?? [],
      startedDate: activeGoal?.startedDate ?? today,
      lastAdjustedDate: activeGoal?.lastAdjustedDate ?? today,
      active: true,
      updatedAt: now,
    });

    pushToast({
      title: 'Progressive routine plan saved',
      description: 'Sleep duration is always protected when calculating targets.',
    });
  };

  const handleApplyEasierPace = async () => {
    if (!activeGoal || !evaluation) return;
    await db.routineGoals.update(activeGoal.id, {
      adjustmentStepMinutes: evaluation.suggestedEasierStepMinutes,
      adjustmentIntervalDays: Math.min(14, activeGoal.adjustmentIntervalDays + 2),
      updatedAt: new Date().toISOString(),
    });
    pushToast({
      title: 'Adjusted to a gentler pace',
      description: `Now stepping by ${evaluation.suggestedEasierStepMinutes} minutes for sustainable progress.`,
    });
  };

  const handleLogSleepWake = async (e: React.FormEvent) => {
    e.preventDefault();
    const plannedWake = evaluation?.activeTargetWakeMin ?? currentWakeMin;
    const plannedBed = evaluation?.recommendedBedMin ?? 1380;
    const sleepDurationMinutes = computeSleepDurationMinutes(logBedMin, logWakeMin);

    await db.sleepWakeLogs.put({
      date: logDate,
      plannedWakeMin: plannedWake,
      actualWakeMin: logWakeMin,
      plannedBedMin: plannedBed,
      actualBedMin: logBedMin,
      sleepDurationMinutes,
      isRecoveryDay,
      updatedAt: new Date().toISOString(),
    });
    pushToast({ title: 'Wake & sleep logged', description: `${logDate} · ${formatDurationMinutes(sleepDurationMinutes)} sleep` });
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-display font-bold tracking-tight" style={{ color: 'var(--text-primary)' }}>
          Progressive Routine
        </h1>
        <p className="text-sm mt-1" style={{ color: 'var(--text-secondary)' }}>
          Shift your wake-up and bedtime gradually without sleep deprivation or unrealistic jumps.
        </p>
      </div>

      {/* Live Evaluation Banner */}
      {evaluation && (
        <section className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="surface-card rounded-2xl p-5">
            <div className="text-xs flex items-center gap-1.5" style={{ color: 'var(--text-muted)' }}>
              <Sun className="w-3.5 h-3.5" style={{ color: 'var(--accent)' }} />
              Current Gradual Wake Target
            </div>
            <div className="text-2xl font-display font-bold font-mono-num mt-1.5" style={{ color: 'var(--text-primary)' }}>
              {formatMinutesToTime(evaluation.activeTargetWakeMin)}
            </div>
            <div className="text-xs mt-1" style={{ color: 'var(--text-secondary)' }}>
              {evaluation.goalReached
                ? 'Target reached'
                : `Next step ${formatMinutesToTime(evaluation.nextStepWakeMin)} in ${evaluation.daysUntilNextStep}d`}
            </div>
          </div>

          <div className="surface-card rounded-2xl p-5">
            <div className="text-xs flex items-center gap-1.5" style={{ color: 'var(--text-muted)' }}>
              <Moon className="w-3.5 h-3.5" style={{ color: 'var(--accent)' }} />
              Sleep-Protected Bedtime
            </div>
            <div className="text-2xl font-display font-bold font-mono-num mt-1.5" style={{ color: 'var(--text-primary)' }}>
              {formatMinutesToTime(evaluation.recommendedBedMin)}
            </div>
            <div className="text-xs mt-1 flex items-center gap-1" style={{ color: 'var(--status-success)' }}>
              <ShieldCheck className="w-3.5 h-3.5" />
              Protects full {preferredSleepHours}h sleep
            </div>
          </div>

          <div className="surface-card rounded-2xl p-5">
            <div className="text-xs" style={{ color: 'var(--text-muted)' }}>
              Recorded Consistency
            </div>
            <div className="text-2xl font-display font-bold font-mono-num mt-1.5" style={{ color: 'var(--text-primary)' }}>
              {evaluation.onTargetRatePercent !== null ? `${evaluation.onTargetRatePercent}%` : '—'}
            </div>
            <div className="text-xs mt-1" style={{ color: 'var(--text-secondary)' }}>
              {evaluation.averageActualWakeMin !== null
                ? `Avg wake ${formatMinutesToTime(evaluation.averageActualWakeMin)}`
                : 'Log actual wake times to calculate'}
            </div>
          </div>
        </section>
      )}

      {/* Gentle Adaptation Offer */}
      {evaluation?.shouldOfferEasierPace && (
        <div
          className="rounded-2xl p-4 border flex flex-col sm:flex-row sm:items-center justify-between gap-3"
          style={{
            backgroundColor: 'var(--bg-surface)',
            borderColor: 'var(--accent-border)',
          }}
        >
          <div>
            <div className="text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
              Consider a gentler adjustment pace
            </div>
            <p className="text-xs mt-0.5" style={{ color: 'var(--text-secondary)' }}>
              {evaluation.guidanceMessage}
            </p>
          </div>
          <GlassButton variant="primary" size="sm" onClick={() => void handleApplyEasierPace()}>
            Use {evaluation.suggestedEasierStepMinutes}m Step
          </GlassButton>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Configure Progressive Routine Goal */}
        <form onSubmit={handleSaveGoal} className="lg:col-span-7 surface-card rounded-2xl p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold" style={{ color: 'var(--text-primary)' }}>
              Wake-Up Progression Settings
            </h2>
            {evaluation && (
              <span className="text-xs" style={{ color: 'var(--text-muted)' }}>
                {activeGoal ? 'Active' : 'Draft'}
              </span>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1" style={{ color: 'var(--text-secondary)' }}>
                Starting Wake Time
              </label>
              <input
                type="time"
                value={formatMinutesToHHMM(currentWakeMin)}
                onChange={(e) => setCurrentWakeMin(parseHHMMToMinutes(e.target.value))}
                className="w-full px-3 py-2 text-sm font-mono-num"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1" style={{ color: 'var(--text-secondary)' }}>
                Long-Term Target Wake
              </label>
              <input
                type="time"
                value={formatMinutesToHHMM(targetWakeMin)}
                onChange={(e) => setTargetWakeMin(parseHHMMToMinutes(e.target.value))}
                className="w-full px-3 py-2 text-sm font-mono-num"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1" style={{ color: 'var(--text-secondary)' }}>
                Preferred Sleep (hours)
              </label>
              <input
                type="number"
                min={6}
                max={12}
                step={0.5}
                value={preferredSleepHours}
                onChange={(e) => setPreferredSleepHours(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm font-mono-num"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1" style={{ color: 'var(--text-secondary)' }}>
                Adjustment Interval (days)
              </label>
              <input
                type="number"
                min={1}
                max={30}
                value={intervalDays}
                onChange={(e) => setIntervalDays(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm font-mono-num"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1" style={{ color: 'var(--text-secondary)' }}>
                Adjustment Step (min)
              </label>
              <input
                type="number"
                min={5}
                max={60}
                step={5}
                value={stepMinutes}
                onChange={(e) => setStepMinutes(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm font-mono-num"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="block text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
              Flexible / Rest Weekdays (excluded from strict target checks)
            </label>
            <div className="flex flex-wrap gap-1.5">
              {WEEKDAY_SHORT.map((lbl, idx) => {
                const active = flexibleDays.includes(idx);
                return (
                  <button
                    key={lbl}
                    type="button"
                    onClick={() =>
                      setFlexibleDays((prev) =>
                        prev.includes(idx) ? prev.filter((d) => d !== idx) : [...prev, idx]
                      )
                    }
                    className="min-w-[44px] min-h-[38px] px-2.5 rounded-xl text-xs font-medium cursor-pointer"
                    style={{
                      backgroundColor: active ? 'var(--accent)' : 'var(--bg-surface-subtle)',
                      color: active ? 'var(--accent-fg)' : 'var(--text-secondary)',
                    }}
                  >
                    {lbl}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="pt-1 flex justify-end">
            <GlassButton variant="primary" type="submit">
              Save Routine Plan
            </GlassButton>
          </div>
        </form>

        {/* Log Actual Wake & Sleep */}
        <form onSubmit={handleLogSleepWake} className="lg:col-span-5 surface-card rounded-2xl p-5 space-y-4">
          <h2 className="text-base font-semibold" style={{ color: 'var(--text-primary)' }}>
            Log Actual Wake &amp; Sleep
          </h2>

          <div>
            <label className="block text-xs font-medium mb-1" style={{ color: 'var(--text-secondary)' }}>
              Date
            </label>
            <input
              type="date"
              value={logDate}
              onChange={(e) => setLogDate(e.target.value)}
              className="w-full px-3 py-2 text-sm font-mono-num"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1" style={{ color: 'var(--text-secondary)' }}>
                Bedtime
              </label>
              <input
                type="time"
                value={formatMinutesToHHMM(logBedMin)}
                onChange={(e) => setLogBedMin(parseHHMMToMinutes(e.target.value))}
                className="w-full px-3 py-2 text-sm font-mono-num"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1" style={{ color: 'var(--text-secondary)' }}>
                Actual Wake-Up
              </label>
              <input
                type="time"
                value={formatMinutesToHHMM(logWakeMin)}
                onChange={(e) => setLogWakeMin(parseHHMMToMinutes(e.target.value))}
                className="w-full px-3 py-2 text-sm font-mono-num"
              />
            </div>
          </div>

          <AnimatedToggle
            checked={isRecoveryDay}
            onChange={setIsRecoveryDay}
            label="Mark as recovery day"
            description="Recovery days let you catch up on rest without affecting pace metrics."
          />

          <GlassButton variant="primary" type="submit" className="w-full">
            Save Sleep &amp; Wake Entry
          </GlassButton>
        </form>
      </div>

      {/* Recorded History */}
      <section className="space-y-3">
        <h2 className="text-base font-semibold" style={{ color: 'var(--text-primary)' }}>
          Recorded Planned vs. Actual History
        </h2>
        {logs.length === 0 ? (
          <EmptyState
            icon={<Sparkles className="w-5 h-5" />}
            title="No wake-up history logged yet"
            description="Start your day from the Today dashboard or log a wake-up entry above to begin tracking real routine trends."
          />
        ) : (
          <div className="surface-card rounded-2xl overflow-x-auto">
            <table className="w-full text-left text-sm border-collapse">
              <thead>
                <tr className="border-b text-xs" style={{ borderColor: 'var(--border-hairline)', color: 'var(--text-muted)' }}>
                  <th className="py-3 px-4 font-medium">Date</th>
                  <th className="py-3 px-4 font-medium">Planned Wake</th>
                  <th className="py-3 px-4 font-medium">Actual Wake</th>
                  <th className="py-3 px-4 font-medium">Sleep Duration</th>
                  <th className="py-3 px-4 font-medium">Type</th>
                </tr>
              </thead>
              <tbody className="divide-y" style={{ borderColor: 'var(--border-hairline)' }}>
                {logs.map((l) => (
                  <tr key={l.date}>
                    <td className="py-2.5 px-4 font-mono-num">{l.date}</td>
                    <td className="py-2.5 px-4 font-mono-num">{formatMinutesToTime(l.plannedWakeMin)}</td>
                    <td className="py-2.5 px-4 font-mono-num">
                      {typeof l.actualWakeMin === 'number' ? formatMinutesToTime(l.actualWakeMin) : '—'}
                    </td>
                    <td className="py-2.5 px-4 font-mono-num">
                      {typeof l.sleepDurationMinutes === 'number'
                        ? formatDurationMinutes(l.sleepDurationMinutes)
                        : '—'}
                    </td>
                    <td className="py-2.5 px-4 text-xs" style={{ color: 'var(--text-muted)' }}>
                      {l.isRecoveryDay ? 'Recovery' : 'Standard'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
};
