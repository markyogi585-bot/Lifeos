import React, { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { BarChart3 } from 'lucide-react';
import { db } from '../db/lifeosDb';
import { buildPersonalAnalytics } from '../engines/analyticsEngine';
import { formatDurationMinutes } from '../utils/time';
import { EmptyState, SegmentedControl } from '../components/ui/GlassControls';

export const AnalyticsPage: React.FC = () => {
  const [range, setRange] = useState<'7' | '14' | '30'>('14');

  const tasks = useLiveQuery(() => db.tasks.toArray(), [], []);
  const dailyPlans = useLiveQuery(() => db.dailyPlans.toArray(), [], []);
  const focusSessions = useLiveQuery(() => db.focusSessions.toArray(), [], []);
  const sleepWakeLogs = useLiveQuery(() => db.sleepWakeLogs.toArray(), [], []);
  const habits = useLiveQuery(() => db.habits.toArray(), [], []);
  const habitLogs = useLiveQuery(() => db.habitLogs.toArray(), [], []);
  const studySubjects = useLiveQuery(() => db.studySubjects.toArray(), [], []);
  const studySessionLogs = useLiveQuery(() => db.studySessionLogs.toArray(), [], []);

  const report = useMemo(
    () =>
      buildPersonalAnalytics({
        tasks,
        dailyPlans,
        focusSessions,
        sleepWakeLogs,
        habits,
        habitLogs,
        studySubjects,
        studySessionLogs,
        rangeDays: Number(range),
      }),
    [
      tasks,
      dailyPlans,
      focusSessions,
      sleepWakeLogs,
      habits,
      habitLogs,
      studySubjects,
      studySessionLogs,
      range,
    ]
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-3xl font-display font-bold tracking-tight" style={{ color: 'var(--text-primary)' }}>
            Personal Analytics
          </h1>
          <p className="text-sm mt-1" style={{ color: 'var(--text-secondary)' }}>
            Generated exclusively from your real tasks, focus sessions, wake logs, habits, and study activity.
          </p>
        </div>

        <SegmentedControl
          layoutId="analytics-range"
          value={range}
          onChange={setRange}
          options={[
            { value: '7', label: '7 Days' },
            { value: '14', label: '14 Days' },
            { value: '30', label: '30 Days' },
          ]}
        />
      </div>

      {!report.hasAnyData ? (
        <EmptyState
          icon={<BarChart3 className="w-6 h-6" />}
          title="No real activity recorded yet"
          description="LifeOS never displays invented placeholder charts. Complete a task, finish a focus session, or log your wake-up time to unlock personal insights."
        />
      ) : (
        <>
          {/* Headline Real KPIs */}
          <section className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
            <div className="surface-card rounded-2xl p-4">
              <div className="text-xs" style={{ color: 'var(--text-muted)' }}>
                Completed Tasks
              </div>
              <div className="text-2xl font-display font-bold font-mono-num mt-1" style={{ color: 'var(--text-primary)' }}>
                {report.totalCompletedTasks}
              </div>
            </div>
            <div className="surface-card rounded-2xl p-4">
              <div className="text-xs" style={{ color: 'var(--text-muted)' }}>
                Total Focus Time
              </div>
              <div className="text-2xl font-display font-bold font-mono-num mt-1" style={{ color: 'var(--text-primary)' }}>
                {formatDurationMinutes(report.totalFocusMinutes)}
              </div>
            </div>
            <div className="surface-card rounded-2xl p-4">
              <div className="text-xs" style={{ color: 'var(--text-muted)' }}>
                Schedule Adherence
              </div>
              <div className="text-2xl font-display font-bold font-mono-num mt-1" style={{ color: 'var(--text-primary)' }}>
                {report.scheduleAdherencePercent !== null ? `${report.scheduleAdherencePercent}%` : '—'}
              </div>
            </div>
            <div className="surface-card rounded-2xl p-4">
              <div className="text-xs" style={{ color: 'var(--text-muted)' }}>
                Estimate Accuracy
              </div>
              <div className="text-2xl font-display font-bold font-mono-num mt-1" style={{ color: 'var(--text-primary)' }}>
                {report.estimateAccuracyPercent !== null ? `${report.estimateAccuracyPercent}%` : '—'}
              </div>
            </div>
          </section>

          {/* Deterministic Rule-Based Suggestions */}
          {report.suggestions.length > 0 && (
            <section className="space-y-2.5">
              <h2 className="text-base font-semibold" style={{ color: 'var(--text-primary)' }}>
                Actionable Suggestions
              </h2>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                {report.suggestions.map((sug) => (
                  <div key={sug.id} className="surface-card rounded-2xl p-4 space-y-1">
                    <div className="text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
                      {sug.title}
                    </div>
                    <p className="text-xs leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
                      {sug.detail}
                    </p>
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* Charts Grid */}
          <section className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            {/* Task Completion Trend */}
            <div className="surface-card rounded-2xl p-5 space-y-3">
              <h3 className="text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
                Task Completion Trend
              </h3>
              <div className="h-56 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={report.completionTrend}>
                    <CartesianGrid strokeDasharray="3 3" stroke="var(--border-hairline)" />
                    <XAxis dataKey="label" tick={{ fontSize: 11, fill: 'var(--text-muted)' }} />
                    <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: 'var(--text-muted)' }} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: 'var(--bg-surface)',
                        border: '1px solid var(--border-hairline)',
                        borderRadius: '12px',
                        fontSize: '12px',
                      }}
                    />
                    <Bar dataKey="planned" name="Planned" fill="var(--bg-surface-hover)" radius={[6, 6, 0, 0]} />
                    <Bar dataKey="completed" name="Completed" fill="var(--accent)" radius={[6, 6, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            {/* Focus Minutes Trend */}
            <div className="surface-card rounded-2xl p-5 space-y-3">
              <h3 className="text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
                Focus Minutes per Day
              </h3>
              <div className="h-56 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={report.focusTrend}>
                    <CartesianGrid strokeDasharray="3 3" stroke="var(--border-hairline)" />
                    <XAxis dataKey="label" tick={{ fontSize: 11, fill: 'var(--text-muted)' }} />
                    <YAxis tick={{ fontSize: 11, fill: 'var(--text-muted)' }} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: 'var(--bg-surface)',
                        border: '1px solid var(--border-hairline)',
                        borderRadius: '12px',
                        fontSize: '12px',
                      }}
                    />
                    <Area
                      type="monotone"
                      dataKey="focusMinutes"
                      name="Focus (min)"
                      stroke="var(--accent)"
                      fill="var(--accent-soft)"
                      strokeWidth={2}
                    />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            </div>

            {/* Planned vs Actual Minutes */}
            <div className="surface-card rounded-2xl p-5 space-y-3">
              <h3 className="text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
                Planned vs. Actual Time (Minutes)
              </h3>
              <div className="h-56 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={report.plannedVsActual}>
                    <CartesianGrid strokeDasharray="3 3" stroke="var(--border-hairline)" />
                    <XAxis dataKey="label" tick={{ fontSize: 11, fill: 'var(--text-muted)' }} />
                    <YAxis tick={{ fontSize: 11, fill: 'var(--text-muted)' }} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: 'var(--bg-surface)',
                        border: '1px solid var(--border-hairline)',
                        borderRadius: '12px',
                        fontSize: '12px',
                      }}
                    />
                    <Line
                      type="monotone"
                      dataKey="plannedMinutes"
                      name="Planned"
                      stroke="var(--text-muted)"
                      strokeDasharray="4 4"
                      dot={false}
                    />
                    <Line
                      type="monotone"
                      dataKey="actualMinutes"
                      name="Actual"
                      stroke="var(--accent)"
                      strokeWidth={2}
                    />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </div>

            {/* Wake-Up & Sleep Consistency */}
            <div className="surface-card rounded-2xl p-5 space-y-3">
              <h3 className="text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
                Wake-Up Consistency (Hour of Day)
              </h3>
              {report.wakeSleepTrend.length === 0 ? (
                <div className="h-56 flex items-center justify-center text-xs" style={{ color: 'var(--text-muted)' }}>
                  No wake-up entries logged yet.
                </div>
              ) : (
                <div className="h-56 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={report.wakeSleepTrend}>
                      <CartesianGrid strokeDasharray="3 3" stroke="var(--border-hairline)" />
                      <XAxis dataKey="label" tick={{ fontSize: 11, fill: 'var(--text-muted)' }} />
                      <YAxis domain={['auto', 'auto']} tick={{ fontSize: 11, fill: 'var(--text-muted)' }} />
                      <Tooltip
                        contentStyle={{
                          backgroundColor: 'var(--bg-surface)',
                          border: '1px solid var(--border-hairline)',
                          borderRadius: '12px',
                          fontSize: '12px',
                        }}
                      />
                      <Line
                        type="monotone"
                        dataKey="plannedWakeHour"
                        name="Planned Hour"
                        stroke="var(--text-muted)"
                        strokeDasharray="4 4"
                      />
                      <Line
                        type="monotone"
                        dataKey="actualWakeHour"
                        name="Actual Hour"
                        stroke="var(--accent)"
                        strokeWidth={2}
                      />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              )}
            </div>
          </section>

          {/* Breakdowns: Habit Consistency, Study Subjects, Frequently Postponed */}
          <section className="grid grid-cols-1 lg:grid-cols-3 gap-5">
            <div className="surface-card rounded-2xl p-5 space-y-3">
              <h3 className="text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
                Habit Consistency
              </h3>
              {report.habitConsistency.length === 0 ? (
                <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                  No active habits tracked yet.
                </p>
              ) : (
                <div className="space-y-2.5">
                  {report.habitConsistency.map((h) => (
                    <div key={h.habitId} className="space-y-1">
                      <div className="flex justify-between text-xs">
                        <span className="truncate" style={{ color: 'var(--text-primary)' }}>
                          {h.title}
                        </span>
                        <span className="font-mono-num" style={{ color: 'var(--text-secondary)' }}>
                          {h.ratePercent}%
                        </span>
                      </div>
                      <div className="h-1.5 rounded-full surface-subtle overflow-hidden">
                        <div
                          className="h-full rounded-full"
                          style={{ width: `${h.ratePercent}%`, backgroundColor: 'var(--accent)' }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="surface-card rounded-2xl p-5 space-y-3">
              <h3 className="text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
                Subject-Wise Study Time
              </h3>
              {report.subjectStudyBreakdown.length === 0 ? (
                <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                  No study sessions logged yet.
                </p>
              ) : (
                <div className="space-y-2">
                  {report.subjectStudyBreakdown.map((s) => (
                    <div key={s.subjectId} className="flex items-center justify-between text-xs">
                      <span className="truncate" style={{ color: 'var(--text-primary)' }}>
                        {s.subjectName}
                      </span>
                      <span className="font-mono-num" style={{ color: 'var(--text-secondary)' }}>
                        {formatDurationMinutes(s.minutes)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="surface-card rounded-2xl p-5 space-y-3">
              <h3 className="text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
                Frequently Postponed Tasks
              </h3>
              {report.frequentlyPostponedTasks.length === 0 ? (
                <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                  No repeatedly deferred tasks detected.
                </p>
              ) : (
                <div className="space-y-2">
                  {report.frequentlyPostponedTasks.map((t) => (
                    <div key={t.id} className="flex items-center justify-between text-xs gap-2">
                      <span className="truncate" style={{ color: 'var(--text-primary)' }}>
                        {t.title}
                      </span>
                      <span className="font-mono-num shrink-0" style={{ color: 'var(--status-warning)' }}>
                        {t.postponedCount}x deferred
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </section>
        </>
      )}
    </div>
  );
};
