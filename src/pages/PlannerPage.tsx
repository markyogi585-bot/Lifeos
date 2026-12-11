import React, { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  addDays,
  eachDayOfInterval,
  endOfMonth,
  endOfWeek,
  format,
  getDay,
  isSameMonth,
  parseISO,
  startOfMonth,
  startOfWeek,
} from 'date-fns';
import {
  AlertTriangle,
  CalendarRange,
  ChevronLeft,
  ChevronRight,
  Copy,
  Lock,
  Minus,
  Plus,
  RefreshCw,
  Trash2,
} from 'lucide-react';
import { db } from '../db/lifeosDb';
import type { BlockType, TaskPriority, Timetable, TimetableBlock, TimetableKind } from '../domain/types';
import { detectOverlaps, findFreeGaps } from '../engines/adaptiveScheduler';
import { useAppUIStore } from '../store/appStore';
import {
  formatDurationMinutes,
  formatMinutesToHHMM,
  formatMinutesToTime,
  generateId,
  getTodayDateStr,
  parseHHMMToMinutes,
  WEEKDAY_SHORT,
} from '../utils/time';
import { BottomSheet, ConfirmDialog } from '../components/ui/BottomSheet';
import { AnimatedToggle, EmptyState, GlassButton, SegmentedControl } from '../components/ui/GlassControls';

type PlannerView = 'timeline' | 'weekly' | 'monthly' | 'table' | 'agenda' | 'board';

export const PlannerPage: React.FC = () => {
  const { setReplanOpen, pushToast } = useAppUIStore();

  const [view, setView] = useState<PlannerView>('timeline');
  const [selectedDate, setSelectedDate] = useState(getTodayDateStr());
  const [selectedTimetableId, setSelectedTimetableId] = useState<string>('');
  const [createTtOpen, setCreateTtOpen] = useState(false);
  const [blockModalOpen, setBlockModalOpen] = useState(false);
  const [editingBlock, setEditingBlock] = useState<TimetableBlock | null>(null);
  const [deleteTtConfirm, setDeleteTtConfirm] = useState<Timetable | null>(null);

  const timetables = useLiveQuery(() => db.timetables.toArray(), [], []);
  const allBlocks = useLiveQuery(() => db.timetableBlocks.toArray(), [], []);
  const tasks = useLiveQuery(() => db.tasks.filter((t) => !t.deletedAt && !t.archived).toArray(), [], []);
  const dailyPlan = useLiveQuery(() => db.dailyPlans.get(selectedDate), [selectedDate]);
  const profile = useLiveQuery(() => db.profile.get('primary'));

  // Resolve active timetable
  const activeTimetable = useMemo(() => {
    if (selectedTimetableId) {
      const explicit = timetables.find((t) => t.id === selectedTimetableId);
      if (explicit) return explicit;
    }
    const dow = getDay(parseISO(selectedDate));
    return (
      timetables.find((t) => t.specificDate === selectedDate) ??
      timetables.find((t) => t.assignedWeekdays.includes(dow)) ??
      timetables.find((t) => t.isDefault) ??
      timetables[0] ??
      null
    );
  }, [selectedTimetableId, timetables, selectedDate]);

  const selectedDow = getDay(parseISO(selectedDate));

  const dayBlocks = useMemo(() => {
    if (!activeTimetable) return [];
    return allBlocks
      .filter(
        (b) =>
          b.timetableId === activeTimetable.id &&
          (b.dayOfWeek === undefined || b.dayOfWeek === selectedDow)
      )
      .sort((a, b) => a.startMin - b.startMin);
  }, [activeTimetable, allBlocks, selectedDow]);

  const overlaps = useMemo(() => detectOverlaps(dayBlocks), [dayBlocks]);
  const overlapBlockIds = useMemo(() => {
    const set = new Set<string>();
    overlaps.forEach((c) => {
      set.add(c.blockAId);
      set.add(c.blockBId);
    });
    return set;
  }, [overlaps]);

  const freeGaps = useMemo(() => {
    const startW = profile?.preferredWakeMin ?? 420;
    const endW = profile?.preferredBedMin ?? 1380;
    return findFreeGaps(dayBlocks, startW, endW > startW ? endW : 1440, 15);
  }, [dayBlocks, profile]);

  const unscheduledTasks = useMemo(
    () =>
      tasks.filter(
        (t) =>
          t.status !== 'completed' &&
          t.status !== 'cancelled' &&
          typeof t.scheduledStartMin !== 'number'
      ),
    [tasks]
  );

  // Create Timetable Form State
  const [ttName, setTtName] = useState('');
  const [ttKind, setTtKind] = useState<TimetableKind>('daily');
  const [ttWeekdays, setTtWeekdays] = useState<number[]>([1, 2, 3, 4, 5]);
  const [ttSpecificDate, setTtSpecificDate] = useState('');

  // Block Form State
  const [blkTitle, setBlkTitle] = useState('');
  const [blkStart, setBlkStart] = useState(540);
  const [blkEnd, setBlkEnd] = useState(600);
  const [blkType, setBlkType] = useState<BlockType>('flexible');
  const [blkPriority, setBlkPriority] = useState<TaskPriority>('medium');
  const [blkAllowShorten, setBlkAllowShorten] = useState(true);
  const [blkMinDuration, setBlkMinDuration] = useState(20);
  const [blkDaySpecific, setBlkDaySpecific] = useState(false);

  const openAddBlock = (startMin = 540, endMin = 600) => {
    setEditingBlock(null);
    setBlkTitle('');
    setBlkStart(startMin);
    setBlkEnd(endMin);
    setBlkType('flexible');
    setBlkPriority('medium');
    setBlkAllowShorten(true);
    setBlkMinDuration(20);
    setBlkDaySpecific(activeTimetable?.kind === 'weekly');
    setBlockModalOpen(true);
  };

  const openEditBlock = (b: TimetableBlock) => {
    setEditingBlock(b);
    setBlkTitle(b.title);
    setBlkStart(b.startMin);
    setBlkEnd(b.endMin);
    setBlkType(b.blockType);
    setBlkPriority(b.priority);
    setBlkAllowShorten(b.allowShorten);
    setBlkMinDuration(b.minimumMinutes ?? 20);
    setBlkDaySpecific(b.dayOfWeek !== undefined);
    setBlockModalOpen(true);
  };

  const handleCreateTimetable = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = ttName.trim();
    if (!trimmed) return;
    const id = generateId('tt');
    const now = new Date().toISOString();
    const existingCount = await db.timetables.count();
    await db.timetables.put({
      id,
      name: trimmed,
      description: `${ttKind.replace('_', ' ')} schedule`,
      kind: ttKind,
      isTemplate: ttKind === 'template',
      assignedWeekdays: ttKind === 'date_specific' ? [] : ttWeekdays,
      specificDate: ttKind === 'date_specific' ? ttSpecificDate || selectedDate : undefined,
      isDefault: existingCount === 0,
      createdAt: now,
      updatedAt: now,
    });
    setSelectedTimetableId(id);
    setTtName('');
    setCreateTtOpen(false);
    pushToast({ title: 'Timetable created', description: trimmed });
  };

  const handleDuplicateTimetable = async (source: Timetable) => {
    const newId = generateId('tt');
    const now = new Date().toISOString();
    await db.timetables.put({
      ...source,
      id: newId,
      name: `${source.name} (Copy)`,
      isDefault: false,
      createdAt: now,
      updatedAt: now,
    });
    const sourceBlocks = allBlocks.filter((b) => b.timetableId === source.id);
    for (const blk of sourceBlocks) {
      await db.timetableBlocks.put({
        ...blk,
        id: generateId('blk'),
        timetableId: newId,
      });
    }
    setSelectedTimetableId(newId);
    pushToast({ title: 'Timetable duplicated', description: `${source.name} (Copy)` });
  };

  const handleSaveBlock = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = blkTitle.trim();
    if (!trimmed) return;
    const now = new Date().toISOString();

    let targetTtId = activeTimetable?.id;
    if (!targetTtId) {
      targetTtId = generateId('tt');
      await db.timetables.put({
        id: targetTtId,
        name: 'My Daily Schedule',
        description: 'Custom timetable',
        kind: 'daily',
        isTemplate: false,
        assignedWeekdays: [0, 1, 2, 3, 4, 5, 6],
        isDefault: true,
        createdAt: now,
        updatedAt: now,
      });
      setSelectedTimetableId(targetTtId);
    }

    const safeEnd = Math.min(1440, Math.max(blkStart + 10, blkEnd));
    await db.timetableBlocks.put({
      id: editingBlock?.id ?? generateId('blk'),
      timetableId: targetTtId,
      title: trimmed,
      dayOfWeek: blkDaySpecific ? selectedDow : undefined,
      startMin: blkStart,
      endMin: safeEnd,
      blockType: blkType,
      priority: blkPriority,
      allowShorten: blkAllowShorten,
      minimumMinutes: blkAllowShorten ? Math.min(safeEnd - blkStart, blkMinDuration) : undefined,
    });

    setBlockModalOpen(false);
    pushToast({ title: editingBlock ? 'Block updated' : 'Block added', description: trimmed });
  };

  const shiftOrResizeBlock = async (
    block: TimetableBlock,
    deltaStart: number,
    deltaEnd: number
  ) => {
    const nextStart = Math.max(0, Math.min(1425, block.startMin + deltaStart));
    const nextEnd = Math.max(nextStart + 15, Math.min(1440, block.endMin + deltaEnd));
    await db.timetableBlocks.update(block.id, {
      startMin: nextStart,
      endMin: nextEnd,
    });
  };

  const scheduleTaskIntoGap = async (taskId: string, gapStartMin: number, gapEndMin: number) => {
    const task = await db.tasks.get(taskId);
    if (!task) return;
    const duration = Math.min(task.estimatedMinutes, gapEndMin - gapStartMin);
    const endMin = gapStartMin + Math.max(15, duration);
    const now = new Date().toISOString();
    await db.tasks.update(taskId, {
      status: 'planned',
      scheduledDate: selectedDate,
      scheduledStartMin: gapStartMin,
      scheduledEndMin: endMin,
      updatedAt: now,
    });

    if (activeTimetable) {
      await db.timetableBlocks.put({
        id: generateId('blk'),
        timetableId: activeTimetable.id,
        title: task.title,
        dayOfWeek: activeTimetable.kind === 'weekly' ? selectedDow : undefined,
        startMin: gapStartMin,
        endMin,
        blockType: task.isFixed ? 'fixed' : 'flexible',
        priority: task.priority,
        allowShorten: task.allowShorten,
        minimumMinutes: task.minimumMinutes,
        linkedTaskId: task.id,
      });
    }
    pushToast({
      title: 'Scheduled into slot',
      description: `${task.title} at ${formatMinutesToTime(gapStartMin)}`,
    });
  };

  // Monthly grid computation
  const monthDays = useMemo(() => {
    const parsed = parseISO(selectedDate);
    return eachDayOfInterval({
      start: startOfWeek(startOfMonth(parsed)),
      end: endOfWeek(endOfMonth(parsed)),
    });
  }, [selectedDate]);

  // Weekly dates
  const weekDays = useMemo(() => {
    const start = startOfWeek(parseISO(selectedDate));
    return Array.from({ length: 7 }, (_, i) => addDays(start, i));
  }, [selectedDate]);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <h1 className="text-3xl font-display font-bold tracking-tight" style={{ color: 'var(--text-primary)' }}>
            Planner &amp; Timetables
          </h1>
          <p className="text-sm mt-1" style={{ color: 'var(--text-secondary)' }}>
            Build unlimited custom timetables, inspect free gaps, and adapt blocks dynamically.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <GlassButton variant="subtle" size="sm" icon={<RefreshCw className="w-3.5 h-3.5" />} onClick={() => setReplanOpen(true)}>
            Replan Day
          </GlassButton>
          <GlassButton variant="glass" size="sm" icon={<Plus className="w-3.5 h-3.5" />} onClick={() => setCreateTtOpen(true)}>
            New Timetable
          </GlassButton>
          <GlassButton variant="primary" size="sm" icon={<Plus className="w-3.5 h-3.5" />} onClick={() => openAddBlock()}>
            Add Block
          </GlassButton>
        </div>
      </div>

      {/* Timetable Switcher & Date Navigation */}
      <div className="surface-card rounded-2xl p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Active timetable"
            value={activeTimetable?.id ?? ''}
            onChange={(e) => setSelectedTimetableId(e.target.value)}
            className="px-3 py-2 text-sm font-medium min-w-[200px]"
          >
            {timetables.length === 0 ? (
              <option value="">No timetables yet</option>
            ) : (
              timetables.map((tt) => (
                <option key={tt.id} value={tt.id}>
                  {tt.name} ({tt.kind.replace('_', ' ')})
                </option>
              ))
            )}
          </select>

          {activeTimetable && (
            <>
              <button
                type="button"
                onClick={() => void handleDuplicateTimetable(activeTimetable)}
                aria-label="Duplicate timetable"
                className="min-w-[40px] min-h-[40px] rounded-xl surface-subtle flex items-center justify-center cursor-pointer"
                style={{ color: 'var(--text-secondary)' }}
              >
                <Copy className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => setDeleteTtConfirm(activeTimetable)}
                aria-label="Delete timetable"
                className="min-w-[40px] min-h-[40px] rounded-xl surface-subtle flex items-center justify-center cursor-pointer"
                style={{ color: 'var(--status-danger)' }}
              >
                <Trash2 className="w-4 h-4" />
              </button>
            </>
          )}
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setSelectedDate(format(addDays(parseISO(selectedDate), -1), 'yyyy-MM-dd'))}
            aria-label="Previous day"
            className="min-w-[40px] min-h-[40px] rounded-xl surface-subtle flex items-center justify-center cursor-pointer"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <input
            type="date"
            aria-label="Selected date"
            value={selectedDate}
            onChange={(e) => setSelectedDate(e.target.value)}
            className="px-3 py-2 text-sm font-mono-num"
          />
          <button
            type="button"
            onClick={() => setSelectedDate(format(addDays(parseISO(selectedDate), 1), 'yyyy-MM-dd'))}
            aria-label="Next day"
            className="min-w-[40px] min-h-[40px] rounded-xl surface-subtle flex items-center justify-center cursor-pointer"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
          <GlassButton variant="ghost" size="sm" onClick={() => setSelectedDate(getTodayDateStr())}>
            Today
          </GlassButton>
        </div>
      </div>

      {/* View Switcher */}
      <SegmentedControl
        layoutId="planner-views"
        value={view}
        onChange={setView}
        options={[
          { value: 'timeline', label: 'Daily Timeline' },
          { value: 'weekly', label: 'Weekly' },
          { value: 'monthly', label: 'Monthly' },
          { value: 'table', label: 'Editable Table' },
          { value: 'agenda', label: 'Agenda' },
          { value: 'board', label: 'Time-Blocking' },
        ]}
      />

      {/* Overlap Detection Alert */}
      {overlaps.length > 0 && (
        <div
          className="rounded-2xl p-3.5 border flex items-center gap-3 text-sm"
          style={{
            backgroundColor: 'var(--bg-surface)',
            borderColor: 'var(--status-warning)',
            color: 'var(--text-primary)',
          }}
        >
          <AlertTriangle className="w-4 h-4 shrink-0" style={{ color: 'var(--status-warning)' }} />
          <span>
            {overlaps.length} time-block overlap{overlaps.length === 1 ? '' : 's'} detected on{' '}
            {format(parseISO(selectedDate), 'EEEE')}. Shift or resize conflicting blocks below.
          </span>
        </div>
      )}

      {/* VIEW 1: DAILY TIMELINE */}
      {view === 'timeline' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-8 space-y-3">
            {dayBlocks.length === 0 ? (
              <EmptyState
                icon={<CalendarRange className="w-6 h-6" />}
                title="No blocks in this timetable yet"
                description="Add fixed commitments, meals, breaks, study blocks, or flexible focus windows to shape your day."
                actionLabel="Add First Time Block"
                onAction={() => openAddBlock(540, 600)}
                secondaryLabel="Create Custom Timetable"
                onSecondary={() => setCreateTtOpen(true)}
              />
            ) : (
              <div className="space-y-2.5">
                {dayBlocks.map((block) => {
                  const hasOverlap = overlapBlockIds.has(block.id);
                  const actualInstance = dailyPlan?.activeBlocks.find(
                    (ab) => ab.sourceId === block.id || ab.title === block.title
                  );
                  return (
                    <div
                      key={block.id}
                      className="surface-card rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                      style={{
                        borderColor: hasOverlap ? 'var(--status-warning)' : 'var(--border-hairline)',
                      }}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => openEditBlock(block)}
                            className="text-sm font-semibold text-left hover:underline truncate cursor-pointer"
                            style={{ color: 'var(--text-primary)' }}
                          >
                            {block.title}
                          </button>
                          {block.blockType === 'fixed' && (
                            <Lock className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--text-muted)' }} />
                          )}
                        </div>
                        <div className="text-xs flex flex-wrap items-center gap-1.5 mt-1" style={{ color: 'var(--text-muted)' }}>
                          <span className="font-mono-num" style={{ color: 'var(--text-secondary)' }}>
                            {formatMinutesToTime(block.startMin)} – {formatMinutesToTime(block.endMin)}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span>{formatDurationMinutes(block.endMin - block.startMin)}</span>
                          <span aria-hidden="true">·</span>
                          <span className="capitalize">{block.blockType}</span>
                          {actualInstance && (actualInstance.wasMoved || actualInstance.wasShortened) && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span style={{ color: 'var(--accent)' }}>
                                Actual today: {formatMinutesToTime(actualInstance.startMin)}–
                                {formatMinutesToTime(actualInstance.endMin)}
                              </span>
                            </>
                          )}
                          {hasOverlap && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span style={{ color: 'var(--status-warning)' }}>Overlap conflict</span>
                            </>
                          )}
                        </div>
                      </div>

                      {/* Shift & Resize Controls */}
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => void shiftOrResizeBlock(block, -15, -15)}
                          title="Move 15m earlier"
                          className="px-2.5 min-h-[36px] rounded-lg surface-subtle text-xs font-mono-num cursor-pointer"
                        >
                          -15m
                        </button>
                        <button
                          type="button"
                          onClick={() => void shiftOrResizeBlock(block, 15, 15)}
                          title="Move 15m later"
                          className="px-2.5 min-h-[36px] rounded-lg surface-subtle text-xs font-mono-num cursor-pointer"
                        >
                          +15m
                        </button>
                        <button
                          type="button"
                          onClick={() => void shiftOrResizeBlock(block, 0, -15)}
                          aria-label="Shorten block by 15 minutes"
                          className="min-w-[36px] min-h-[36px] rounded-lg surface-subtle flex items-center justify-center cursor-pointer"
                        >
                          <Minus className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => void shiftOrResizeBlock(block, 0, 15)}
                          aria-label="Extend block by 15 minutes"
                          className="min-w-[36px] min-h-[36px] rounded-lg surface-subtle flex items-center justify-center cursor-pointer"
                        >
                          <Plus className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            await db.timetableBlocks.delete(block.id);
                            pushToast({ title: 'Block removed', description: block.title });
                          }}
                          aria-label={`Delete ${block.title}`}
                          className="min-w-[36px] min-h-[36px] rounded-lg surface-subtle flex items-center justify-center cursor-pointer"
                          style={{ color: 'var(--status-danger)' }}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Automatic Gap Identification Panel */}
          <div className="lg:col-span-4 space-y-3">
            <h2 className="text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
              Open Time Gaps
            </h2>
            <div className="surface-card rounded-2xl divide-y overflow-hidden" style={{ borderColor: 'var(--border-hairline)' }}>
              {freeGaps.length === 0 ? (
                <div className="p-4 text-xs" style={{ color: 'var(--text-muted)' }}>
                  No open gaps of 15+ minutes remain inside your active wake window.
                </div>
              ) : (
                freeGaps.map((gap, idx) => (
                  <div key={idx} className="p-3.5 flex items-center justify-between gap-2">
                    <div>
                      <div className="text-xs font-mono-num font-medium" style={{ color: 'var(--text-primary)' }}>
                        {formatMinutesToTime(gap.startMin)} – {formatMinutesToTime(gap.endMin)}
                      </div>
                      <div className="text-xs mt-0.5" style={{ color: 'var(--text-muted)' }}>
                        {formatDurationMinutes(gap.durationMin)} available
                      </div>
                    </div>
                    <GlassButton
                      variant="subtle"
                      size="sm"
                      onClick={() => openAddBlock(gap.startMin, Math.min(gap.endMin, gap.startMin + 60))}
                    >
                      Fill
                    </GlassButton>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* VIEW 2: WEEKLY CALENDAR */}
      {view === 'weekly' && (
        <div className="grid grid-cols-1 md:grid-cols-7 gap-2.5">
          {weekDays.map((day) => {
            const dStr = format(day, 'yyyy-MM-dd');
            const dow = getDay(day);
            const blocks = activeTimetable
              ? allBlocks
                  .filter(
                    (b) =>
                      b.timetableId === activeTimetable.id &&
                      (b.dayOfWeek === undefined || b.dayOfWeek === dow)
                  )
                  .sort((a, b) => a.startMin - b.startMin)
              : [];
            const isSelected = dStr === selectedDate;
            return (
              <div
                key={dStr}
                onClick={() => setSelectedDate(dStr)}
                className="surface-card rounded-2xl p-3 space-y-2 cursor-pointer"
                style={{
                  borderColor: isSelected ? 'var(--accent)' : 'var(--border-hairline)',
                }}
              >
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium" style={{ color: 'var(--text-secondary)' }}>
                    {format(day, 'EEE')}
                  </span>
                  <span
                    className="font-mono-num font-semibold"
                    style={{ color: isSelected ? 'var(--accent)' : 'var(--text-primary)' }}
                  >
                    {format(day, 'd')}
                  </span>
                </div>
                {blocks.length === 0 ? (
                  <div className="text-[11px] py-3" style={{ color: 'var(--text-muted)' }}>
                    Open day
                  </div>
                ) : (
                  <div className="space-y-1.5">
                    {blocks.map((b) => (
                      <div key={b.id} className="surface-subtle rounded-lg p-2">
                        <div className="text-xs font-medium truncate" style={{ color: 'var(--text-primary)' }}>
                          {b.title}
                        </div>
                        <div className="text-[10px] font-mono-num mt-0.5" style={{ color: 'var(--text-muted)' }}>
                          {formatMinutesToHHMM(b.startMin)}–{formatMinutesToHHMM(b.endMin)}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* VIEW 3: MONTHLY CALENDAR */}
      {view === 'monthly' && (
        <div className="surface-card rounded-2xl p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold" style={{ color: 'var(--text-primary)' }}>
              {format(parseISO(selectedDate), 'MMMM yyyy')}
            </h2>
            <span className="text-xs" style={{ color: 'var(--text-muted)' }}>
              Click any date to inspect its timeline
            </span>
          </div>
          <div className="grid grid-cols-7 gap-1.5 text-center text-xs font-medium" style={{ color: 'var(--text-muted)' }}>
            {WEEKDAY_SHORT.map((d) => (
              <div key={d} className="py-1">
                {d}
              </div>
            ))}
          </div>
          <div className="grid grid-cols-7 gap-1.5">
            {monthDays.map((day) => {
              const dStr = format(day, 'yyyy-MM-dd');
              const inMonth = isSameMonth(day, parseISO(selectedDate));
              const isSelected = dStr === selectedDate;
              const taskCount = tasks.filter((t) => t.scheduledDate === dStr).length;
              return (
                <button
                  key={dStr}
                  type="button"
                  onClick={() => {
                    setSelectedDate(dStr);
                    setView('timeline');
                  }}
                  className="min-h-[60px] rounded-xl p-2 text-left flex flex-col justify-between transition-colors cursor-pointer"
                  style={{
                    backgroundColor: isSelected ? 'var(--accent-soft)' : 'var(--bg-surface-subtle)',
                    opacity: inMonth ? 1 : 0.4,
                    border: isSelected ? '1px solid var(--accent)' : '1px solid transparent',
                  }}
                >
                  <span className="text-xs font-mono-num font-semibold" style={{ color: 'var(--text-primary)' }}>
                    {format(day, 'd')}
                  </span>
                  {taskCount > 0 && (
                    <span className="text-[10px] font-mono-num" style={{ color: 'var(--accent)' }}>
                      {taskCount} task{taskCount === 1 ? '' : 's'}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* VIEW 4: EDITABLE TABLE */}
      {view === 'table' && (
        <div className="surface-card rounded-2xl overflow-x-auto">
          {dayBlocks.length === 0 ? (
            <div className="p-8 text-center text-sm" style={{ color: 'var(--text-muted)' }}>
              No blocks to edit. Click &ldquo;Add Block&rdquo; to create rows.
            </div>
          ) : (
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b text-xs" style={{ borderColor: 'var(--border-hairline)', color: 'var(--text-muted)' }}>
                  <th className="py-3 px-4 font-medium">Title</th>
                  <th className="py-3 px-3 font-medium">Start</th>
                  <th className="py-3 px-3 font-medium">End</th>
                  <th className="py-3 px-3 font-medium">Type</th>
                  <th className="py-3 px-3 font-medium">Shortenable</th>
                  <th className="py-3 px-4 text-right font-medium">Remove</th>
                </tr>
              </thead>
              <tbody className="divide-y" style={{ borderColor: 'var(--border-hairline)' }}>
                {dayBlocks.map((b) => (
                  <tr key={b.id}>
                    <td className="py-2.5 px-4">
                      <input
                        type="text"
                        value={b.title}
                        onChange={(e) => void db.timetableBlocks.update(b.id, { title: e.target.value })}
                        className="w-full px-2.5 py-1.5 text-sm"
                      />
                    </td>
                    <td className="py-2.5 px-3">
                      <input
                        type="time"
                        value={formatMinutesToHHMM(b.startMin)}
                        onChange={(e) =>
                          void db.timetableBlocks.update(b.id, {
                            startMin: parseHHMMToMinutes(e.target.value),
                          })
                        }
                        className="px-2 py-1.5 text-xs font-mono-num"
                      />
                    </td>
                    <td className="py-2.5 px-3">
                      <input
                        type="time"
                        value={formatMinutesToHHMM(b.endMin)}
                        onChange={(e) =>
                          void db.timetableBlocks.update(b.id, {
                            endMin: Math.max(b.startMin + 10, parseHHMMToMinutes(e.target.value)),
                          })
                        }
                        className="px-2 py-1.5 text-xs font-mono-num"
                      />
                    </td>
                    <td className="py-2.5 px-3">
                      <select
                        value={b.blockType}
                        onChange={(e) =>
                          void db.timetableBlocks.update(b.id, {
                            blockType: e.target.value as BlockType,
                          })
                        }
                        className="px-2 py-1.5 text-xs"
                      >
                        <option value="flexible">Flexible</option>
                        <option value="fixed">Fixed</option>
                        <option value="meal">Meal</option>
                        <option value="break">Break</option>
                        <option value="rest">Rest</option>
                        <option value="study">Study</option>
                        <option value="focus">Focus</option>
                      </select>
                    </td>
                    <td className="py-2.5 px-3">
                      <input
                        type="checkbox"
                        checked={b.allowShorten}
                        onChange={(e) =>
                          void db.timetableBlocks.update(b.id, { allowShorten: e.target.checked })
                        }
                      />
                    </td>
                    <td className="py-2.5 px-4 text-right">
                      <button
                        type="button"
                        onClick={() => void db.timetableBlocks.delete(b.id)}
                        className="p-2 cursor-pointer"
                        style={{ color: 'var(--status-danger)' }}
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}

      {/* VIEW 5: AGENDA LIST */}
      {view === 'agenda' && (
        <div className="surface-card rounded-2xl divide-y overflow-hidden" style={{ borderColor: 'var(--border-hairline)' }}>
          {dayBlocks.length === 0 ? (
            <div className="p-8 text-center text-sm" style={{ color: 'var(--text-muted)' }}>
              Agenda is empty for {format(parseISO(selectedDate), 'MMMM d, yyyy')}.
            </div>
          ) : (
            dayBlocks.map((b) => (
              <div key={b.id} className="px-5 py-3.5 flex items-center justify-between gap-4">
                <div className="flex items-center gap-4 min-w-0">
                  <span className="text-xs font-mono-num w-20 shrink-0" style={{ color: 'var(--text-secondary)' }}>
                    {formatMinutesToTime(b.startMin)}
                  </span>
                  <div className="min-w-0">
                    <div className="text-sm font-medium truncate" style={{ color: 'var(--text-primary)' }}>
                      {b.title}
                    </div>
                    <div className="text-xs capitalize" style={{ color: 'var(--text-muted)' }}>
                      {b.blockType} · {formatDurationMinutes(b.endMin - b.startMin)}
                    </div>
                  </div>
                </div>
                <GlassButton variant="ghost" size="sm" onClick={() => openEditBlock(b)}>
                  Edit
                </GlassButton>
              </div>
            ))
          )}
        </div>
      )}

      {/* VIEW 6: TIME-BLOCKING BOARD */}
      {view === 'board' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-5 space-y-3">
            <h2 className="text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
              Unscheduled Tasks ({unscheduledTasks.length})
            </h2>
            {unscheduledTasks.length === 0 ? (
              <div className="surface-card rounded-2xl p-5 text-xs" style={{ color: 'var(--text-muted)' }}>
                Every open task already has a time slot, or you have not created tasks yet.
              </div>
            ) : (
              <div className="space-y-2">
                {unscheduledTasks.map((task) => (
                  <div key={task.id} className="surface-card rounded-2xl p-3.5 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-medium truncate" style={{ color: 'var(--text-primary)' }}>
                        {task.title}
                      </span>
                      <span className="text-xs font-mono-num shrink-0" style={{ color: 'var(--text-muted)' }}>
                        {formatDurationMinutes(task.estimatedMinutes)}
                      </span>
                    </div>
                    {freeGaps.length > 0 && (
                      <div className="flex flex-wrap gap-1.5">
                        {freeGaps.slice(0, 3).map((g, i) => (
                          <button
                            key={i}
                            type="button"
                            onClick={() => void scheduleTaskIntoGap(task.id, g.startMin, g.endMin)}
                            className="px-2.5 py-1 rounded-lg surface-subtle text-xs font-mono-num hover:opacity-80 cursor-pointer"
                            style={{ color: 'var(--accent)' }}
                          >
                            + {formatMinutesToTime(g.startMin)}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="lg:col-span-7 space-y-3">
            <h2 className="text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
              Scheduled Slots ({dayBlocks.length})
            </h2>
            <div className="surface-card rounded-2xl divide-y overflow-hidden" style={{ borderColor: 'var(--border-hairline)' }}>
              {dayBlocks.length === 0 ? (
                <div className="p-6 text-xs" style={{ color: 'var(--text-muted)' }}>
                  Click any time slot button on the left or &ldquo;Add Block&rdquo; to populate your board.
                </div>
              ) : (
                dayBlocks.map((b) => (
                  <div key={b.id} className="px-4 py-3 flex items-center justify-between gap-3">
                    <div>
                      <div className="text-sm font-medium" style={{ color: 'var(--text-primary)' }}>
                        {b.title}
                      </div>
                      <div className="text-xs font-mono-num" style={{ color: 'var(--text-muted)' }}>
                        {formatMinutesToTime(b.startMin)} – {formatMinutesToTime(b.endMin)}
                      </div>
                    </div>
                    <GlassButton variant="ghost" size="sm" onClick={() => openEditBlock(b)}>
                      Adjust
                    </GlassButton>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* Create Timetable Modal */}
      <BottomSheet
        open={createTtOpen}
        onClose={() => setCreateTtOpen(false)}
        title="New Custom Timetable"
        footer={
          <>
            <GlassButton variant="subtle" onClick={() => setCreateTtOpen(false)}>
              Cancel
            </GlassButton>
            <GlassButton variant="primary" type="submit" form="create-tt-form">
              Create Timetable
            </GlassButton>
          </>
        }
      >
        <form id="create-tt-form" onSubmit={handleCreateTimetable} className="space-y-4">
          <div>
            <label className="block text-xs font-medium mb-1" style={{ color: 'var(--text-secondary)' }}>
              Timetable Name
            </label>
            <input
              type="text"
              required
              autoFocus
              value={ttName}
              onChange={(e) => setTtName(e.target.value)}
              placeholder="e.g., Semester Weekday Routine, Exam Prep, Weekend"
              className="w-full px-3.5 py-2.5 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium mb-1" style={{ color: 'var(--text-secondary)' }}>
              Schedule Type
            </label>
            <select
              value={ttKind}
              onChange={(e) => setTtKind(e.target.value as TimetableKind)}
              className="w-full px-3 py-2 text-sm"
            >
              <option value="daily">Daily Schedule</option>
              <option value="weekly">Weekly Schedule</option>
              <option value="school">School-Day Routine</option>
              <option value="weekend">Weekend Routine</option>
              <option value="holiday">Holiday Routine</option>
              <option value="exam">Examination Routine</option>
              <option value="date_specific">Date-Specific Override</option>
              <option value="template">Reusable Template</option>
            </select>
          </div>
          {ttKind === 'date_specific' ? (
            <div>
              <label className="block text-xs font-medium mb-1" style={{ color: 'var(--text-secondary)' }}>
                Override Date
              </label>
              <input
                type="date"
                value={ttSpecificDate || selectedDate}
                onChange={(e) => setTtSpecificDate(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono-num"
              />
            </div>
          ) : (
            <div className="space-y-1.5">
              <label className="block text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
                Active Weekdays
              </label>
              <div className="flex flex-wrap gap-1.5">
                {WEEKDAY_SHORT.map((label, idx) => {
                  const active = ttWeekdays.includes(idx);
                  return (
                    <button
                      key={label}
                      type="button"
                      onClick={() =>
                        setTtWeekdays((prev) =>
                          prev.includes(idx) ? prev.filter((d) => d !== idx) : [...prev, idx]
                        )
                      }
                      className="min-w-[44px] min-h-[38px] px-2.5 rounded-xl text-xs font-medium cursor-pointer"
                      style={{
                        backgroundColor: active ? 'var(--accent)' : 'var(--bg-surface-subtle)',
                        color: active ? 'var(--accent-fg)' : 'var(--text-secondary)',
                      }}
                    >
                      {label}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </form>
      </BottomSheet>

      {/* Add/Edit Block Sheet */}
      <BottomSheet
        open={blockModalOpen}
        onClose={() => setBlockModalOpen(false)}
        title={editingBlock ? 'Edit Time Block' : 'Add Time Block'}
        footer={
          <>
            <GlassButton variant="subtle" onClick={() => setBlockModalOpen(false)}>
              Cancel
            </GlassButton>
            <GlassButton variant="primary" type="submit" form="block-form">
              Save Block
            </GlassButton>
          </>
        }
      >
        <form id="block-form" onSubmit={handleSaveBlock} className="space-y-4">
          <div>
            <label className="block text-xs font-medium mb-1" style={{ color: 'var(--text-secondary)' }}>
              Title
            </label>
            <input
              type="text"
              required
              autoFocus
              value={blkTitle}
              onChange={(e) => setBlkTitle(e.target.value)}
              placeholder="e.g., Morning Workout, Lunch, Calculus Lecture"
              className="w-full px-3.5 py-2.5 text-sm"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1" style={{ color: 'var(--text-secondary)' }}>
                Start Time
              </label>
              <input
                type="time"
                value={formatMinutesToHHMM(blkStart)}
                onChange={(e) => {
                  const next = parseHHMMToMinutes(e.target.value);
                  setBlkStart(next);
                  if (blkEnd <= next) setBlkEnd(Math.min(1440, next + 60));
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
                value={formatMinutesToHHMM(blkEnd)}
                onChange={(e) => setBlkEnd(parseHHMMToMinutes(e.target.value))}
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
                value={blkType}
                onChange={(e) => setBlkType(e.target.value as BlockType)}
                className="w-full px-3 py-2 text-sm"
              >
                <option value="flexible">Flexible</option>
                <option value="fixed">Fixed Commitment</option>
                <option value="meal">Meal (Protected)</option>
                <option value="break">Break (Protected)</option>
                <option value="rest">Rest (Protected)</option>
                <option value="study">Study</option>
                <option value="focus">Focus</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1" style={{ color: 'var(--text-secondary)' }}>
                Priority
              </label>
              <select
                value={blkPriority}
                onChange={(e) => setBlkPriority(e.target.value as TaskPriority)}
                className="w-full px-3 py-2 text-sm"
              >
                <option value="low">Low</option>
                <option value="medium">Medium</option>
                <option value="high">High</option>
                <option value="urgent">Urgent</option>
              </select>
            </div>
          </div>
          <AnimatedToggle
            checked={blkAllowShorten}
            onChange={setBlkAllowShorten}
            label="Permit adaptive shortening"
            description="Only shorten this block if your day is compressed."
          />
          {blkAllowShorten && (
            <div>
              <label className="block text-xs font-medium mb-1" style={{ color: 'var(--text-secondary)' }}>
                Minimum duration (minutes)
              </label>
              <input
                type="number"
                min={5}
                max={Math.max(15, blkEnd - blkStart)}
                value={blkMinDuration}
                onChange={(e) => setBlkMinDuration(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm font-mono-num"
              />
            </div>
          )}
          <AnimatedToggle
            checked={blkDaySpecific}
            onChange={setBlkDaySpecific}
            label={`Only on ${WEEKDAY_SHORT[selectedDow]}`}
            description="Leave off to include across every day of this timetable."
          />
        </form>
      </BottomSheet>

      <ConfirmDialog
        open={Boolean(deleteTtConfirm)}
        title="Delete timetable?"
        description={`This removes "${deleteTtConfirm?.name ?? ''}" and all of its time blocks.`}
        confirmLabel="Delete"
        danger
        onCancel={() => setDeleteTtConfirm(null)}
        onConfirm={async () => {
          if (!deleteTtConfirm) return;
          await db.timetableBlocks.where('timetableId').equals(deleteTtConfirm.id).delete();
          await db.timetables.delete(deleteTtConfirm.id);
          setSelectedTimetableId('');
          setDeleteTtConfirm(null);
          pushToast({ title: 'Timetable deleted' });
        }}
      />
    </div>
  );
};
