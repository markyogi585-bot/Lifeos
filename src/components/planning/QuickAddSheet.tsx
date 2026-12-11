import React, { useEffect, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../../db/lifeosDb';
import type {
  BlockType,
  HabitFrequency,
  HabitTargetType,
  RecurrenceFrequency,
  TaskPriority,
} from '../../domain/types';
import { useAppUIStore } from '../../store/appStore';
import {
  formatMinutesToHHMM,
  generateId,
  getTodayDateStr,
  parseHHMMToMinutes,
} from '../../utils/time';
import { BottomSheet } from '../ui/BottomSheet';
import { AnimatedToggle, GlassButton, SegmentedControl } from '../ui/GlassControls';

export const QuickAddSheet: React.FC = () => {
  const { quickAddOpen, quickAddContext, closeQuickAdd, pushToast } = useAppUIStore();
  const [tab, setTab] = useState<'task' | 'block' | 'habit' | 'study'>(quickAddContext);

  const timetables = useLiveQuery(() => db.timetables.toArray(), [], []);
  const subjects = useLiveQuery(() => db.studySubjects.toArray(), [], []);
  const categories = useLiveQuery(() => db.categories.toArray(), [], []);

  // Task fields
  const [title, setTitle] = useState('');
  const [notes, setNotes] = useState('');
  const [priority, setPriority] = useState<TaskPriority>('medium');
  const [scheduledDate, setScheduledDate] = useState(getTodayDateStr());
  const [assignTime, setAssignTime] = useState(false);
  const [startMin, setStartMin] = useState(540); // 09:00
  const [estimatedMinutes, setEstimatedMinutes] = useState(45);
  const [allowShorten, setAllowShorten] = useState(true);
  const [minimumMinutes, setMinimumMinutes] = useState(20);
  const [isFixed, setIsFixed] = useState(false);
  const [recurrenceFreq, setRecurrenceFreq] = useState<RecurrenceFrequency>('none');
  const [categoryId, setCategoryId] = useState('');
  const [studySubjectId, setStudySubjectId] = useState('');

  // Block fields
  const [timetableId, setTimetableId] = useState('');
  const [blockType, setBlockType] = useState<BlockType>('flexible');
  const [endMin, setEndMin] = useState(600);

  // Habit fields
  const [habitFrequency, setHabitFrequency] = useState<HabitFrequency>('daily');
  const [habitTargetType, setHabitTargetType] = useState<HabitTargetType>('binary');
  const [habitTargetValue, setHabitTargetValue] = useState(1);
  const [habitUnit, setHabitUnit] = useState('times');
  const [habitWindow, setHabitWindow] = useState('Anytime');

  // Study Subject fields
  const [subjectCode, setSubjectCode] = useState('');
  const [weeklyTargetMinutes, setWeeklyTargetMinutes] = useState(180);

  useEffect(() => {
    if (quickAddOpen) {
      setTab(quickAddContext);
      setTitle('');
      setNotes('');
      setTimetableId(timetables.find((t) => t.isDefault)?.id ?? timetables[0]?.id ?? '');
    }
  }, [quickAddOpen, quickAddContext, timetables]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = title.trim();
    if (!trimmed) return;
    const now = new Date().toISOString();

    if (tab === 'task') {
      const count = await db.tasks.count();
      const id = generateId('task');
      const computedEnd = assignTime ? Math.min(1440, startMin + estimatedMinutes) : undefined;
      await db.tasks.put({
        id,
        title: trimmed,
        notes: notes.trim(),
        status: assignTime || scheduledDate ? 'planned' : 'inbox',
        priority,
        categoryId: categoryId || undefined,
        studySubjectId: studySubjectId || undefined,
        tags: [],
        scheduledDate: scheduledDate || undefined,
        scheduledStartMin: assignTime ? startMin : undefined,
        scheduledEndMin: computedEnd,
        estimatedMinutes: Math.max(5, estimatedMinutes),
        minimumMinutes: allowShorten ? Math.max(5, Math.min(estimatedMinutes, minimumMinutes)) : undefined,
        allowShorten,
        isFixed,
        isRestOrMeal: false,
        recurrence: { frequency: recurrenceFreq, interval: 1 },
        dependencies: [],
        subtasks: [],
        checklist: [],
        order: count,
        archived: false,
        postponedCount: 0,
        actualMinutes: 0,
        createdAt: now,
        updatedAt: now,
      });

      // If today's DailyPlan already exists and task has time, sync it into activeBlocks
      if (assignTime && scheduledDate === getTodayDateStr()) {
        const plan = await db.dailyPlans.get(scheduledDate);
        if (plan) {
          const newBlock = {
            id: `task_${id}`,
            sourceType: 'task' as const,
            sourceId: id,
            title: trimmed,
            startMin,
            endMin: computedEnd ?? Math.min(1440, startMin + estimatedMinutes),
            originalStartMin: startMin,
            originalEndMin: computedEnd ?? Math.min(1440, startMin + estimatedMinutes),
            blockType: isFixed ? ('fixed' as const) : ('flexible' as const),
            priority,
            isFixed,
            isRestOrMeal: false,
            allowShorten,
            minimumMinutes: allowShorten ? minimumMinutes : estimatedMinutes,
            status: 'planned' as const,
            notes: notes.trim(),
          };
          await db.dailyPlans.put({
            ...plan,
            activeBlocks: [...plan.activeBlocks, newBlock].sort((a, b) => a.startMin - b.startMin),
            updatedAt: now,
          });
        }
      }

      pushToast({ title: 'Task created', description: trimmed });
      closeQuickAdd();
      return;
    }

    if (tab === 'block') {
      let targetTtId = timetableId;
      if (!targetTtId) {
        targetTtId = generateId('tt');
        await db.timetables.put({
          id: targetTtId,
          name: 'Daily Schedule',
          description: 'Custom daily timetable',
          kind: 'daily',
          isTemplate: false,
          assignedWeekdays: [0, 1, 2, 3, 4, 5, 6],
          isDefault: true,
          createdAt: now,
          updatedAt: now,
        });
      }
      const safeEnd = Math.max(startMin + 15, endMin);
      await db.timetableBlocks.put({
        id: generateId('blk'),
        timetableId: targetTtId,
        title: trimmed,
        startMin,
        endMin: Math.min(1440, safeEnd),
        blockType,
        priority,
        allowShorten,
        minimumMinutes: allowShorten ? Math.min(safeEnd - startMin, minimumMinutes) : undefined,
        notes: notes.trim(),
      });
      pushToast({ title: 'Timetable block added', description: trimmed });
      closeQuickAdd();
      return;
    }

    if (tab === 'habit') {
      await db.habits.put({
        id: generateId('hab'),
        title: trimmed,
        description: notes.trim(),
        frequency: habitFrequency,
        customDays: [1, 2, 3, 4, 5],
        weeklyTargetDays: habitFrequency === 'weekly' ? 4 : undefined,
        targetType: habitTargetType,
        targetValue: habitTargetType === 'binary' ? 1 : Math.max(1, habitTargetValue),
        unit: habitTargetType === 'binary' ? 'done' : habitUnit.trim() || 'units',
        flexibleWindow: habitWindow,
        paused: false,
        color: '#007AFF',
        createdAt: now,
        updatedAt: now,
      });
      pushToast({ title: 'Habit created', description: trimmed });
      closeQuickAdd();
      return;
    }

    if (tab === 'study') {
      await db.studySubjects.put({
        id: generateId('subj'),
        name: trimmed,
        code: subjectCode.trim(),
        color: '#4F46E5',
        weeklyTargetMinutes: Math.max(15, weeklyTargetMinutes),
        notes: notes.trim(),
        createdAt: now,
      });
      pushToast({ title: 'Study subject created', description: trimmed });
      closeQuickAdd();
    }
  };

  return (
    <BottomSheet
      open={quickAddOpen}
      onClose={closeQuickAdd}
      title="Quick Add"
      footer={
        <>
          <GlassButton variant="subtle" onClick={closeQuickAdd}>
            Cancel
          </GlassButton>
          <GlassButton variant="primary" type="submit" form="lifeos-quick-add-form">
            Save
          </GlassButton>
        </>
      }
    >
      <SegmentedControl
        layoutId="quick-add-tabs"
        value={tab}
        onChange={setTab}
        options={[
          { value: 'task', label: 'Task' },
          { value: 'block', label: 'Time Block' },
          { value: 'habit', label: 'Habit' },
          { value: 'study', label: 'Subject' },
        ]}
      />

      <form id="lifeos-quick-add-form" onSubmit={handleSave} className="space-y-4">
        <div>
          <label className="block text-xs font-medium mb-1.5" style={{ color: 'var(--text-secondary)' }}>
            {tab === 'study' ? 'Subject Name' : 'Title'}
          </label>
          <input
            type="text"
            required
            autoFocus
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder={
              tab === 'task'
                ? 'What needs your attention?'
                : tab === 'block'
                  ? 'e.g., Deep work, Lunch, Lecture'
                  : tab === 'habit'
                    ? 'e.g., Evening walk, Read 20 pages'
                    : 'e.g., Linear Algebra, Organic Chemistry'
            }
            className="w-full px-3.5 py-2.5 text-sm"
          />
        </div>

        {tab === 'task' && (
          <>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium mb-1" style={{ color: 'var(--text-secondary)' }}>
                  Priority
                </label>
                <select
                  value={priority}
                  onChange={(e) => setPriority(e.target.value as TaskPriority)}
                  className="w-full px-3 py-2 text-sm"
                >
                  <option value="low">Low</option>
                  <option value="medium">Medium</option>
                  <option value="high">High</option>
                  <option value="urgent">Urgent</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium mb-1" style={{ color: 'var(--text-secondary)' }}>
                  Schedule Date (optional)
                </label>
                <input
                  type="date"
                  value={scheduledDate}
                  onChange={(e) => setScheduledDate(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono-num"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium mb-1" style={{ color: 'var(--text-secondary)' }}>
                  Estimated Duration (min)
                </label>
                <input
                  type="number"
                  min={5}
                  max={720}
                  step={5}
                  value={estimatedMinutes}
                  onChange={(e) => setEstimatedMinutes(Number(e.target.value))}
                  className="w-full px-3 py-2 text-sm font-mono-num"
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1" style={{ color: 'var(--text-secondary)' }}>
                  Recurrence
                </label>
                <select
                  value={recurrenceFreq}
                  onChange={(e) => setRecurrenceFreq(e.target.value as RecurrenceFrequency)}
                  className="w-full px-3 py-2 text-sm"
                >
                  <option value="none">One-time</option>
                  <option value="daily">Daily</option>
                  <option value="weekdays">Weekdays</option>
                  <option value="weekly">Weekly</option>
                  <option value="monthly">Monthly</option>
                </select>
              </div>
            </div>

            {(categories.length > 0 || subjects.length > 0) && (
              <div className="grid grid-cols-2 gap-3">
                {categories.length > 0 && (
                  <div>
                    <label className="block text-xs font-medium mb-1" style={{ color: 'var(--text-secondary)' }}>
                      Category
                    </label>
                    <select
                      value={categoryId}
                      onChange={(e) => setCategoryId(e.target.value)}
                      className="w-full px-3 py-2 text-sm"
                    >
                      <option value="">None</option>
                      {categories.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
                {subjects.length > 0 && (
                  <div>
                    <label className="block text-xs font-medium mb-1" style={{ color: 'var(--text-secondary)' }}>
                      Study Subject
                    </label>
                    <select
                      value={studySubjectId}
                      onChange={(e) => setStudySubjectId(e.target.value)}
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

            <AnimatedToggle
              checked={assignTime}
              onChange={setAssignTime}
              label="Assign a specific time slot"
              description="Leave off to keep flexible and schedule later."
            />

            {assignTime && (
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium mb-1" style={{ color: 'var(--text-secondary)' }}>
                    Start Time
                  </label>
                  <input
                    type="time"
                    value={formatMinutesToHHMM(startMin)}
                    onChange={(e) => setStartMin(parseHHMMToMinutes(e.target.value))}
                    className="w-full px-3 py-2 text-sm font-mono-num"
                  />
                </div>
                <div className="flex items-end">
                  <AnimatedToggle
                    checked={isFixed}
                    onChange={setIsFixed}
                    label="Fixed commitment"
                  />
                </div>
              </div>
            )}

            <AnimatedToggle
              checked={allowShorten}
              onChange={setAllowShorten}
              label="Permit adaptive shortening"
              description="Allow replanner to shorten down to a minimum duration on tight days."
            />
            {allowShorten && (
              <div>
                <label className="block text-xs font-medium mb-1" style={{ color: 'var(--text-secondary)' }}>
                  Minimum acceptable duration (min)
                </label>
                <input
                  type="number"
                  min={5}
                  max={estimatedMinutes}
                  step={5}
                  value={minimumMinutes}
                  onChange={(e) => setMinimumMinutes(Number(e.target.value))}
                  className="w-full px-3 py-2 text-sm font-mono-num"
                />
              </div>
            )}
          </>
        )}

        {tab === 'block' && (
          <>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium mb-1" style={{ color: 'var(--text-secondary)' }}>
                  Start Time
                </label>
                <input
                  type="time"
                  value={formatMinutesToHHMM(startMin)}
                  onChange={(e) => {
                    const next = parseHHMMToMinutes(e.target.value);
                    setStartMin(next);
                    if (endMin <= next) setEndMin(Math.min(1440, next + 60));
                  }}
                  className="w-full px-3 py-2 text-sm font-mono-num"
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1" style={{ color: 'var(--text-secondary)' }}>
                  End Time
                </label>
                <input
                  type="time"
                  value={formatMinutesToHHMM(endMin)}
                  onChange={(e) => setEndMin(parseHHMMToMinutes(e.target.value))}
                  className="w-full px-3 py-2 text-sm font-mono-num"
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium mb-1" style={{ color: 'var(--text-secondary)' }}>
                  Block Type
                </label>
                <select
                  value={blockType}
                  onChange={(e) => setBlockType(e.target.value as BlockType)}
                  className="w-full px-3 py-2 text-sm"
                >
                  <option value="flexible">Flexible Task</option>
                  <option value="fixed">Fixed Commitment</option>
                  <option value="meal">Meal (Protected)</option>
                  <option value="break">Break (Protected)</option>
                  <option value="rest">Rest (Protected)</option>
                  <option value="study">Study Block</option>
                  <option value="focus">Focus Block</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium mb-1" style={{ color: 'var(--text-secondary)' }}>
                  Timetable
                </label>
                <select
                  value={timetableId}
                  onChange={(e) => setTimetableId(e.target.value)}
                  className="w-full px-3 py-2 text-sm"
                >
                  {timetables.length === 0 ? (
                    <option value="">Create &ldquo;Daily Schedule&rdquo;</option>
                  ) : (
                    timetables.map((tt) => (
                      <option key={tt.id} value={tt.id}>
                        {tt.name}
                      </option>
                    ))
                  )}
                </select>
              </div>
            </div>
          </>
        )}

        {tab === 'habit' && (
          <>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium mb-1" style={{ color: 'var(--text-secondary)' }}>
                  Frequency
                </label>
                <select
                  value={habitFrequency}
                  onChange={(e) => setHabitFrequency(e.target.value as HabitFrequency)}
                  className="w-full px-3 py-2 text-sm"
                >
                  <option value="daily">Daily</option>
                  <option value="weekly">Weekly target</option>
                  <option value="custom">Custom weekdays</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium mb-1" style={{ color: 'var(--text-secondary)' }}>
                  Measurement
                </label>
                <select
                  value={habitTargetType}
                  onChange={(e) => setHabitTargetType(e.target.value as HabitTargetType)}
                  className="w-full px-3 py-2 text-sm"
                >
                  <option value="binary">Check-off</option>
                  <option value="quantity">Quantity</option>
                  <option value="duration">Duration (min)</option>
                </select>
              </div>
            </div>
            {habitTargetType !== 'binary' && (
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium mb-1" style={{ color: 'var(--text-secondary)' }}>
                    Target
                  </label>
                  <input
                    type="number"
                    min={1}
                    value={habitTargetValue}
                    onChange={(e) => setHabitTargetValue(Number(e.target.value))}
                    className="w-full px-3 py-2 text-sm font-mono-num"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1" style={{ color: 'var(--text-secondary)' }}>
                    Unit
                  </label>
                  <input
                    type="text"
                    value={habitUnit}
                    onChange={(e) => setHabitUnit(e.target.value)}
                    placeholder="minutes, pages, glasses"
                    className="w-full px-3 py-2 text-sm"
                  />
                </div>
              </div>
            )}
            <div>
              <label className="block text-xs font-medium mb-1" style={{ color: 'var(--text-secondary)' }}>
                Flexible Completion Window
              </label>
              <input
                type="text"
                value={habitWindow}
                onChange={(e) => setHabitWindow(e.target.value)}
                placeholder="Anytime, Morning, Afternoon, Evening"
                className="w-full px-3 py-2 text-sm"
              />
            </div>
          </>
        )}

        {tab === 'study' && (
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1" style={{ color: 'var(--text-secondary)' }}>
                Course Code (optional)
              </label>
              <input
                type="text"
                value={subjectCode}
                onChange={(e) => setSubjectCode(e.target.value)}
                placeholder="e.g., MATH 201"
                className="w-full px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1" style={{ color: 'var(--text-secondary)' }}>
                Weekly Target (min)
              </label>
              <input
                type="number"
                min={15}
                step={15}
                value={weeklyTargetMinutes}
                onChange={(e) => setWeeklyTargetMinutes(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm font-mono-num"
              />
            </div>
          </div>
        )}

        <div>
          <label className="block text-xs font-medium mb-1" style={{ color: 'var(--text-secondary)' }}>
            Notes (optional)
          </label>
          <textarea
            rows={2}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Context, links, or reminders..."
            className="w-full px-3.5 py-2 text-sm resize-none"
          />
        </div>
      </form>
    </BottomSheet>
  );
};
