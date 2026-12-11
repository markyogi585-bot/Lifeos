import React, { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { format, subDays } from 'date-fns';
import { Minus, Pause, Play, Plus, Repeat, Target, Trash2 } from 'lucide-react';
import { db } from '../db/lifeosDb';
import type { Habit, HabitFrequency, HabitTargetType } from '../domain/types';
import { useAppUIStore } from '../store/appStore';
import { generateId, getTodayDateStr, WEEKDAY_SHORT } from '../utils/time';
import { BottomSheet } from '../components/ui/BottomSheet';
import { EmptyState, GlassButton, GlassCheckbox, SegmentedControl } from '../components/ui/GlassControls';

export const HabitsPage: React.FC = () => {
  const pushToast = useAppUIStore((s) => s.pushToast);
  const today = getTodayDateStr();

  const [tab, setTab] = useState<'habits' | 'goals'>('habits');
  const [habitModal, setHabitModal] = useState(false);
  const [goalModal, setGoalModal] = useState(false);

  const habits = useLiveQuery(() => db.habits.toArray(), [], []);
  const habitLogs = useLiveQuery(() => db.habitLogs.toArray(), [], []);
  const goals = useLiveQuery(() => db.goals.toArray(), [], []);

  // Habit form
  const [hTitle, setHTitle] = useState('');
  const [hFreq, setHFreq] = useState<HabitFrequency>('daily');
  const [hTargetType, setHTargetType] = useState<HabitTargetType>('binary');
  const [hTargetValue, setHTargetValue] = useState(1);
  const [hUnit, setHUnit] = useState('minutes');
  const [hWindow, setHWindow] = useState('Anytime');
  const [hReminder, setHReminder] = useState('');
  const [hCustomDays, setHCustomDays] = useState<number[]>([1, 3, 5]);

  // Goal form
  const [gTitle, setGTitle] = useState('');
  const [gDesc, setGDesc] = useState('');
  const [gTargetValue, setGTargetValue] = useState(100);
  const [gUnit, setGUnit] = useState('hours');
  const [gTargetDate, setGTargetDate] = useState('');

  const last7Days = useMemo(
    () => Array.from({ length: 7 }, (_, i) => format(subDays(new Date(), 6 - i), 'yyyy-MM-dd')),
    []
  );

  const updateHabitValue = async (habit: Habit, nextValue: number) => {
    const safeVal = Math.max(0, nextValue);
    await db.habitLogs.put({
      id: `${habit.id}_${today}`,
      habitId: habit.id,
      date: today,
      value: safeVal,
      completed: safeVal >= habit.targetValue,
      updatedAt: new Date().toISOString(),
    });
  };

  const handleSaveHabit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!hTitle.trim()) return;
    const now = new Date().toISOString();
    await db.habits.put({
      id: generateId('hab'),
      title: hTitle.trim(),
      description: '',
      frequency: hFreq,
      customDays: hCustomDays,
      weeklyTargetDays: hFreq === 'weekly' ? 4 : undefined,
      targetType: hTargetType,
      targetValue: hTargetType === 'binary' ? 1 : Math.max(1, hTargetValue),
      unit: hTargetType === 'binary' ? 'done' : hUnit.trim() || 'units',
      flexibleWindow: hWindow.trim() || 'Anytime',
      reminderTime: hReminder || undefined,
      paused: false,
      color: '#007AFF',
      createdAt: now,
      updatedAt: now,
    });
    setHTitle('');
    setHabitModal(false);
    pushToast({ title: 'Habit created' });
  };

  const handleSaveGoal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!gTitle.trim()) return;
    const now = new Date().toISOString();
    await db.goals.put({
      id: generateId('goal'),
      title: gTitle.trim(),
      description: gDesc.trim(),
      targetValue: Math.max(1, gTargetValue),
      currentValue: 0,
      unit: gUnit.trim() || 'units',
      targetDate: gTargetDate || undefined,
      milestones: [],
      paused: false,
      completed: false,
      createdAt: now,
      updatedAt: now,
    });
    setGTitle('');
    setGDesc('');
    setGoalModal(false);
    pushToast({ title: 'Personal goal created' });
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <h1 className="text-3xl font-display font-bold tracking-tight" style={{ color: 'var(--text-primary)' }}>
            Habits &amp; Goals
          </h1>
          <p className="text-sm mt-1" style={{ color: 'var(--text-secondary)' }}>
            Build sustainable consistency with flexible windows and pause support — never punitive streak resets.
          </p>
        </div>

        <GlassButton
          variant="primary"
          size="sm"
          icon={<Plus className="w-4 h-4" />}
          onClick={() => (tab === 'habits' ? setHabitModal(true) : setGoalModal(true))}
        >
          {tab === 'habits' ? 'New Habit' : 'New Goal'}
        </GlassButton>
      </div>

      <SegmentedControl
        layoutId="habits-goals-tab"
        value={tab}
        onChange={setTab}
        options={[
          { value: 'habits', label: `Habits (${habits.length})` },
          { value: 'goals', label: `Long-Term Goals (${goals.length})` },
        ]}
      />

      {tab === 'habits' ? (
        habits.length === 0 ? (
          <EmptyState
            icon={<Repeat className="w-6 h-6" />}
            title="No habits created yet"
            description="Define daily or weekly habits with check-off, quantity, or duration targets and flexible completion windows."
            actionLabel="Create First Habit"
            onAction={() => setHabitModal(true)}
          />
        ) : (
          <div className="space-y-3">
            {habits.map((h) => {
              const todayLog = habitLogs.find((l) => l.habitId === h.id && l.date === today);
              const val = todayLog?.value ?? 0;
              const completed = Boolean(todayLog?.completed);
              const last7Completed = last7Days.filter((d) =>
                habitLogs.some((l) => l.habitId === h.id && l.date === d && l.completed)
              ).length;

              return (
                <div
                  key={h.id}
                  className="surface-card rounded-2xl p-4 space-y-3"
                  style={{ opacity: h.paused ? 0.65 : 1 }}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-start gap-3 min-w-0">
                      {h.targetType === 'binary' && (
                        <GlassCheckbox
                          checked={completed}
                          onChange={() => void updateHabitValue(h, completed ? 0 : 1)}
                          ariaLabel={`Toggle ${h.title}`}
                        />
                      )}
                      <div className="min-w-0">
                        <div className="text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
                          {h.title}
                        </div>
                        <div className="text-xs mt-0.5 flex flex-wrap items-center gap-1.5" style={{ color: 'var(--text-muted)' }}>
                          <span className="capitalize">{h.frequency}</span>
                          <span aria-hidden="true">·</span>
                          <span>{h.flexibleWindow}</span>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono-num">{last7Completed}/7 days this week</span>
                          {h.paused && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span>Paused</span>
                            </>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      {h.targetType !== 'binary' && !h.paused && (
                        <div className="flex items-center gap-1.5 mr-1">
                          <button
                            type="button"
                            onClick={() => void updateHabitValue(h, val - 1)}
                            aria-label="Decrease progress"
                            className="min-w-[34px] min-h-[34px] rounded-lg surface-subtle flex items-center justify-center cursor-pointer"
                          >
                            <Minus className="w-3.5 h-3.5" />
                          </button>
                          <span className="text-xs font-mono-num min-w-[60px] text-center">
                            {val}/{h.targetValue} {h.unit}
                          </span>
                          <button
                            type="button"
                            onClick={() => void updateHabitValue(h, val + 1)}
                            aria-label="Increase progress"
                            className="min-w-[34px] min-h-[34px] rounded-lg surface-subtle flex items-center justify-center cursor-pointer"
                          >
                            <Plus className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      )}

                      <button
                        type="button"
                        onClick={() => void db.habits.update(h.id, { paused: !h.paused })}
                        aria-label={h.paused ? 'Resume habit' : 'Pause habit'}
                        className="min-w-[36px] min-h-[36px] rounded-lg surface-subtle flex items-center justify-center cursor-pointer"
                        style={{ color: 'var(--text-secondary)' }}
                      >
                        {h.paused ? <Play className="w-3.5 h-3.5" /> : <Pause className="w-3.5 h-3.5" />}
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          await db.habitLogs.where('habitId').equals(h.id).delete();
                          await db.habits.delete(h.id);
                          pushToast({ title: 'Habit deleted' });
                        }}
                        aria-label={`Delete ${h.title}`}
                        className="min-w-[36px] min-h-[36px] rounded-lg surface-subtle flex items-center justify-center cursor-pointer"
                        style={{ color: 'var(--status-danger)' }}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  {/* 7-day consistency bar */}
                  <div className="grid grid-cols-7 gap-1.5">
                    {last7Days.map((dStr) => {
                      const done = habitLogs.some((l) => l.habitId === h.id && l.date === dStr && l.completed);
                      return (
                        <div key={dStr} className="text-center space-y-1">
                          <div
                            className="h-2 rounded-full"
                            style={{
                              backgroundColor: done ? 'var(--accent)' : 'var(--bg-surface-hover)',
                            }}
                          />
                          <div className="text-[10px] font-mono-num" style={{ color: 'var(--text-muted)' }}>
                            {dStr.slice(8)}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        )
      ) : goals.length === 0 ? (
        <EmptyState
          icon={<Target className="w-6 h-6" />}
          title="No long-term goals yet"
          description="Track measurable personal goals with milestones and steady progress updates."
          actionLabel="Create First Goal"
          onAction={() => setGoalModal(true)}
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {goals.map((g) => {
            const pct = Math.min(100, Math.round((g.currentValue / Math.max(1, g.targetValue)) * 100));
            return (
              <div key={g.id} className="surface-card rounded-2xl p-5 space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h3 className="text-base font-semibold" style={{ color: 'var(--text-primary)' }}>
                      {g.title}
                    </h3>
                    {g.description && (
                      <p className="text-xs mt-0.5" style={{ color: 'var(--text-secondary)' }}>
                        {g.description}
                      </p>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => void db.goals.delete(g.id)}
                    aria-label={`Delete ${g.title}`}
                    className="p-1.5 cursor-pointer"
                    style={{ color: 'var(--text-muted)' }}
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs font-mono-num">
                    <span style={{ color: 'var(--text-secondary)' }}>
                      {g.currentValue} / {g.targetValue} {g.unit}
                    </span>
                    <span style={{ color: 'var(--accent)' }}>{pct}%</span>
                  </div>
                  <div className="h-2 rounded-full surface-subtle overflow-hidden">
                    <div
                      className="h-full rounded-full transition-all duration-300"
                      style={{ width: `${pct}%`, backgroundColor: 'var(--accent)' }}
                    />
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2 pt-1">
                  <span className="text-xs font-mono-num" style={{ color: 'var(--text-muted)' }}>
                    {g.targetDate ? `Target ${g.targetDate}` : 'Flexible timeline'}
                  </span>
                  <div className="flex items-center gap-1.5">
                    <GlassButton
                      variant="subtle"
                      size="sm"
                      onClick={() =>
                        void db.goals.update(g.id, {
                          currentValue: Math.max(0, g.currentValue - 1),
                          updatedAt: new Date().toISOString(),
                        })
                      }
                    >
                      -1
                    </GlassButton>
                    <GlassButton
                      variant="primary"
                      size="sm"
                      onClick={() =>
                        void db.goals.update(g.id, {
                          currentValue: g.currentValue + 1,
                          completed: g.currentValue + 1 >= g.targetValue,
                          updatedAt: new Date().toISOString(),
                        })
                      }
                    >
                      +1 {g.unit}
                    </GlassButton>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* New Habit Modal */}
      <BottomSheet
        open={habitModal}
        onClose={() => setHabitModal(false)}
        title="New Habit"
        footer={
          <>
            <GlassButton variant="subtle" onClick={() => setHabitModal(false)}>
              Cancel
            </GlassButton>
            <GlassButton variant="primary" type="submit" form="new-habit-form">
              Save Habit
            </GlassButton>
          </>
        }
      >
        <form id="new-habit-form" onSubmit={handleSaveHabit} className="space-y-4">
          <div>
            <label className="block text-xs font-medium mb-1" style={{ color: 'var(--text-secondary)' }}>
              Habit Title
            </label>
            <input
              type="text"
              required
              autoFocus
              value={hTitle}
              onChange={(e) => setHTitle(e.target.value)}
              placeholder="e.g., Walk outdoors, Stretch, Practice guitar"
              className="w-full px-3.5 py-2.5 text-sm"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1" style={{ color: 'var(--text-secondary)' }}>
                Frequency
              </label>
              <select
                value={hFreq}
                onChange={(e) => setHFreq(e.target.value as HabitFrequency)}
                className="w-full px-3 py-2 text-sm"
              >
                <option value="daily">Daily</option>
                <option value="weekly">Weekly</option>
                <option value="custom">Custom Days</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1" style={{ color: 'var(--text-secondary)' }}>
                Tracking Style
              </label>
              <select
                value={hTargetType}
                onChange={(e) => setHTargetType(e.target.value as HabitTargetType)}
                className="w-full px-3 py-2 text-sm"
              >
                <option value="binary">Check-off</option>
                <option value="quantity">Quantity</option>
                <option value="duration">Duration</option>
              </select>
            </div>
          </div>

          {hFreq === 'custom' && (
            <div className="flex flex-wrap gap-1.5">
              {WEEKDAY_SHORT.map((lbl, idx) => {
                const active = hCustomDays.includes(idx);
                return (
                  <button
                    key={lbl}
                    type="button"
                    onClick={() =>
                      setHCustomDays((prev) =>
                        prev.includes(idx) ? prev.filter((d) => d !== idx) : [...prev, idx]
                      )
                    }
                    className="px-2.5 py-1.5 rounded-lg text-xs font-medium cursor-pointer"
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
          )}

          {hTargetType !== 'binary' && (
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium mb-1" style={{ color: 'var(--text-secondary)' }}>
                  Target Value
                </label>
                <input
                  type="number"
                  min={1}
                  value={hTargetValue}
                  onChange={(e) => setHTargetValue(Number(e.target.value))}
                  className="w-full px-3 py-2 text-sm font-mono-num"
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1" style={{ color: 'var(--text-secondary)' }}>
                  Unit
                </label>
                <input
                  type="text"
                  value={hUnit}
                  onChange={(e) => setHUnit(e.target.value)}
                  className="w-full px-3 py-2 text-sm"
                />
              </div>
            </div>
          )}

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1" style={{ color: 'var(--text-secondary)' }}>
                Flexible Window
              </label>
              <input
                type="text"
                value={hWindow}
                onChange={(e) => setHWindow(e.target.value)}
                placeholder="Anytime, Morning, Evening"
                className="w-full px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1" style={{ color: 'var(--text-secondary)' }}>
                Reminder (optional)
              </label>
              <input
                type="time"
                value={hReminder}
                onChange={(e) => setHReminder(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono-num"
              />
            </div>
          </div>
        </form>
      </BottomSheet>

      {/* New Goal Modal */}
      <BottomSheet
        open={goalModal}
        onClose={() => setGoalModal(false)}
        title="New Personal Goal"
        footer={
          <>
            <GlassButton variant="subtle" onClick={() => setGoalModal(false)}>
              Cancel
            </GlassButton>
            <GlassButton variant="primary" type="submit" form="new-goal-form">
              Create Goal
            </GlassButton>
          </>
        }
      >
        <form id="new-goal-form" onSubmit={handleSaveGoal} className="space-y-4">
          <div>
            <label className="block text-xs font-medium mb-1" style={{ color: 'var(--text-secondary)' }}>
              Goal Title
            </label>
            <input
              type="text"
              required
              autoFocus
              value={gTitle}
              onChange={(e) => setGTitle(e.target.value)}
              placeholder="e.g., Read 12 books this year"
              className="w-full px-3.5 py-2.5 text-sm"
            />
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1" style={{ color: 'var(--text-secondary)' }}>
                Target
              </label>
              <input
                type="number"
                min={1}
                value={gTargetValue}
                onChange={(e) => setGTargetValue(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm font-mono-num"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1" style={{ color: 'var(--text-secondary)' }}>
                Unit
              </label>
              <input
                type="text"
                value={gUnit}
                onChange={(e) => setGUnit(e.target.value)}
                className="w-full px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1" style={{ color: 'var(--text-secondary)' }}>
                Target Date
              </label>
              <input
                type="date"
                value={gTargetDate}
                onChange={(e) => setGTargetDate(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono-num"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium mb-1" style={{ color: 'var(--text-secondary)' }}>
              Why it matters (optional)
            </label>
            <textarea
              rows={2}
              value={gDesc}
              onChange={(e) => setGDesc(e.target.value)}
              className="w-full px-3.5 py-2 text-sm resize-none"
            />
          </div>
        </form>
      </BottomSheet>
    </div>
  );
};
