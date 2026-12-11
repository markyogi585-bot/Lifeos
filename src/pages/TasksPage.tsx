import React, { useMemo, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  DndContext,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core';
import {
  SortableContext,
  arrayMove,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import {
  Archive,
  CheckSquare,
  Copy,
  GripVertical,
  Lock,
  Plus,
  RotateCcw,
  Trash2,
} from 'lucide-react';
import { db } from '../db/lifeosDb';
import type {
  RecurrenceFrequency,
  SubtaskItem,
  Task,
  TaskPriority,
  TaskStatus,
} from '../domain/types';
import { useAppUIStore } from '../store/appStore';
import {
  addDaysToDateStr,
  formatDurationMinutes,
  formatMinutesToHHMM,
  formatMinutesToTime,
  generateId,
  getTodayDateStr,
  parseHHMMToMinutes,
} from '../utils/time';
import { BottomSheet } from '../components/ui/BottomSheet';
import {
  AnimatedToggle,
  EmptyState,
  GlassButton,
  GlassCheckbox,
  SegmentedControl,
} from '../components/ui/GlassControls';

const ALL_STATUSES: TaskStatus[] = [
  'inbox',
  'planned',
  'in_progress',
  'paused',
  'completed',
  'deferred',
  'skipped',
  'cancelled',
];

export const TasksPage: React.FC = () => {
  const { pushToast } = useAppUIStore();

  const [scope, setScope] = useState<'active' | 'archived' | 'trash'>('active');
  const [statusFilter, setStatusFilter] = useState<'all' | TaskStatus>('all');
  const [priorityFilter, setPriorityFilter] = useState<'all' | TaskPriority>('all');
  const [search, setSearch] = useState('');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingTask, setEditingTask] = useState<Task | null>(null);
  const [manageMetaOpen, setManageMetaOpen] = useState(false);
  const [newCategoryName, setNewCategoryName] = useState('');
  const [newProjectName, setNewProjectName] = useState('');

  const tasks = useLiveQuery(() => db.tasks.orderBy('order').toArray(), [], []);
  const categories = useLiveQuery(() => db.categories.toArray(), [], []);
  const projects = useLiveQuery(() => db.projects.toArray(), [], []);
  const subjects = useLiveQuery(() => db.studySubjects.toArray(), [], []);

  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }));

  const filteredTasks = useMemo(() => {
    const q = search.trim().toLowerCase();
    return tasks.filter((t) => {
      if (scope === 'trash' && !t.deletedAt) return false;
      if (scope === 'archived' && (t.deletedAt || !t.archived)) return false;
      if (scope === 'active' && (t.deletedAt || t.archived)) return false;
      if (statusFilter !== 'all' && t.status !== statusFilter) return false;
      if (priorityFilter !== 'all' && t.priority !== priorityFilter) return false;
      if (
        q &&
        !t.title.toLowerCase().includes(q) &&
        !t.notes.toLowerCase().includes(q) &&
        !t.tags.some((tag) => tag.toLowerCase().includes(q))
      ) {
        return false;
      }
      return true;
    });
  }, [tasks, scope, statusFilter, priorityFilter, search]);

  const handleDragEnd = async (event: DragEndEvent) => {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    const oldIndex = filteredTasks.findIndex((t) => t.id === active.id);
    const newIndex = filteredTasks.findIndex((t) => t.id === over.id);
    if (oldIndex < 0 || newIndex < 0) return;

    const reordered = arrayMove(filteredTasks, oldIndex, newIndex);
    await Promise.all(
      reordered.map((item, idx) => db.tasks.update(item.id, { order: idx }))
    );
  };

  const toggleComplete = async (task: Task) => {
    const prevStatus = task.status;
    const nextStatus: TaskStatus = task.status === 'completed' ? 'planned' : 'completed';
    const now = new Date().toISOString();
    await db.tasks.update(task.id, {
      status: nextStatus,
      completedAt: nextStatus === 'completed' ? now : undefined,
      updatedAt: now,
    });
    pushToast({
      title: nextStatus === 'completed' ? 'Task completed' : 'Task reopened',
      description: task.title,
      actionLabel: 'Undo',
      onAction: () => {
        void db.tasks.update(task.id, {
          status: prevStatus,
          completedAt: prevStatus === 'completed' ? task.completedAt : undefined,
          updatedAt: new Date().toISOString(),
        });
      },
    });
  };

  const softDeleteTask = async (task: Task) => {
    await db.tasks.update(task.id, { deletedAt: new Date().toISOString() });
    pushToast({
      title: 'Moved to trash',
      description: task.title,
      actionLabel: 'Undo',
      onAction: () => void db.tasks.update(task.id, { deletedAt: undefined }),
    });
  };

  const duplicateTask = async (task: Task) => {
    const now = new Date().toISOString();
    await db.tasks.put({
      ...task,
      id: generateId('task'),
      title: `${task.title} (Copy)`,
      status: 'inbox',
      completedAt: undefined,
      createdAt: now,
      updatedAt: now,
    });
    pushToast({ title: 'Task duplicated' });
  };

  const handleBulkAction = async (action: 'complete' | 'defer' | 'archive' | 'delete') => {
    const now = new Date().toISOString();
    const tomorrow = addDaysToDateStr(getTodayDateStr(), 1);
    for (const id of selectedIds) {
      if (action === 'complete') {
        await db.tasks.update(id, { status: 'completed', completedAt: now, updatedAt: now });
      } else if (action === 'defer') {
        const t = await db.tasks.get(id);
        await db.tasks.update(id, {
          status: 'deferred',
          scheduledDate: tomorrow,
          postponedCount: (t?.postponedCount ?? 0) + 1,
          updatedAt: now,
        });
      } else if (action === 'archive') {
        await db.tasks.update(id, { archived: true, updatedAt: now });
      } else {
        await db.tasks.update(id, { deletedAt: now, updatedAt: now });
      }
    }
    pushToast({ title: `Updated ${selectedIds.length} tasks` });
    setSelectedIds([]);
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <h1 className="text-3xl font-display font-bold tracking-tight" style={{ color: 'var(--text-primary)' }}>
            Tasks
          </h1>
          <p className="text-sm mt-1" style={{ color: 'var(--text-secondary)' }}>
            Capture unscheduled tasks or detailed time-blocked work with subtasks, dependencies, and recurrence.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <GlassButton variant="subtle" size="sm" onClick={() => setManageMetaOpen(true)}>
            Categories &amp; Projects
          </GlassButton>
          <GlassButton
            variant="primary"
            size="sm"
            icon={<Plus className="w-4 h-4" />}
            onClick={() => {
              setEditingTask(null);
              setEditorOpen(true);
            }}
          >
            New Task
          </GlassButton>
        </div>
      </div>

      {/* Filters & Search */}
      <div className="surface-card rounded-2xl p-4 space-y-3">
        <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-center justify-between">
          <SegmentedControl
            layoutId="task-scope"
            value={scope}
            onChange={(next) => {
              setScope(next);
              setSelectedIds([]);
            }}
            options={[
              { value: 'active', label: 'Active' },
              { value: 'archived', label: 'Archived' },
              { value: 'trash', label: 'Trash' },
            ]}
          />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search tasks, notes, or tags..."
            className="px-3.5 py-2 text-sm sm:w-72"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Filter by status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as 'all' | TaskStatus)}
            className="px-3 py-1.5 text-xs"
          >
            <option value="all">All Statuses</option>
            {ALL_STATUSES.map((st) => (
              <option key={st} value={st}>
                {st.replace('_', ' ')}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by priority"
            value={priorityFilter}
            onChange={(e) => setPriorityFilter(e.target.value as 'all' | TaskPriority)}
            className="px-3 py-1.5 text-xs"
          >
            <option value="all">All Priorities</option>
            <option value="urgent">Urgent</option>
            <option value="high">High</option>
            <option value="medium">Medium</option>
            <option value="low">Low</option>
          </select>

          <span className="text-xs ml-auto font-mono-num" style={{ color: 'var(--text-muted)' }}>
            {filteredTasks.length} item{filteredTasks.length === 1 ? '' : 's'}
          </span>
        </div>

        {/* Bulk Action Bar */}
        {selectedIds.length > 0 && (
          <div
            className="pt-3 border-t flex flex-wrap items-center gap-2"
            style={{ borderColor: 'var(--border-hairline)' }}
          >
            <span className="text-xs font-medium" style={{ color: 'var(--text-primary)' }}>
              {selectedIds.length} selected
            </span>
            <GlassButton variant="subtle" size="sm" onClick={() => void handleBulkAction('complete')}>
              Complete
            </GlassButton>
            <GlassButton variant="subtle" size="sm" onClick={() => void handleBulkAction('defer')}>
              Defer Tomorrow
            </GlassButton>
            <GlassButton variant="subtle" size="sm" onClick={() => void handleBulkAction('archive')}>
              Archive
            </GlassButton>
            <GlassButton variant="danger" size="sm" onClick={() => void handleBulkAction('delete')}>
              Trash
            </GlassButton>
            <GlassButton variant="ghost" size="sm" onClick={() => setSelectedIds([])}>
              Clear
            </GlassButton>
          </div>
        )}
      </div>

      {/* Task List with Drag-and-Drop Ordering + Swipe Gestures */}
      {filteredTasks.length === 0 ? (
        <EmptyState
          icon={<CheckSquare className="w-6 h-6" />}
          title={scope === 'active' ? 'No tasks here yet' : `No ${scope} tasks`}
          description={
            scope === 'active'
              ? 'Create tasks with or without a scheduled time. Drag rows to reorder or swipe on touch devices.'
              : `Items you ${scope === 'archived' ? 'archive' : 'move to trash'} will appear here with full restore support.`
          }
          actionLabel={scope === 'active' ? 'Create Task' : undefined}
          onAction={
            scope === 'active'
              ? () => {
                  setEditingTask(null);
                  setEditorOpen(true);
                }
              : undefined
          }
        />
      ) : (
        <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
          <SortableContext items={filteredTasks.map((t) => t.id)} strategy={verticalListSortingStrategy}>
            <div className="space-y-2">
              {filteredTasks.map((task) => (
                <SortableTaskRow
                  key={task.id}
                  task={task}
                  scope={scope}
                  selected={selectedIds.includes(task.id)}
                  categoryName={categories.find((c) => c.id === task.categoryId)?.name}
                  projectName={projects.find((p) => p.id === task.projectId)?.name}
                  onSelectToggle={() =>
                    setSelectedIds((prev) =>
                      prev.includes(task.id) ? prev.filter((id) => id !== task.id) : [...prev, task.id]
                    )
                  }
                  onToggleComplete={() => void toggleComplete(task)}
                  onEdit={() => {
                    setEditingTask(task);
                    setEditorOpen(true);
                  }}
                  onDuplicate={() => void duplicateTask(task)}
                  onArchive={async () => {
                    await db.tasks.update(task.id, { archived: !task.archived });
                    pushToast({ title: task.archived ? 'Restored from archive' : 'Archived task' });
                  }}
                  onDelete={() => void softDeleteTask(task)}
                  onRestore={async () => {
                    await db.tasks.update(task.id, { deletedAt: undefined, archived: false });
                    pushToast({ title: 'Task restored' });
                  }}
                  onPermanentDelete={async () => {
                    await db.tasks.delete(task.id);
                    pushToast({ title: 'Deleted permanently' });
                  }}
                  onSwipeDefer={async () => {
                    await db.tasks.update(task.id, {
                      status: 'deferred',
                      scheduledDate: addDaysToDateStr(getTodayDateStr(), 1),
                      postponedCount: (task.postponedCount ?? 0) + 1,
                      updatedAt: new Date().toISOString(),
                    });
                    pushToast({ title: 'Deferred to tomorrow', description: task.title });
                  }}
                />
              ))}
            </div>
          </SortableContext>
        </DndContext>
      )}

      {/* Rich Task Editor Sheet */}
      <TaskEditorSheet
        open={editorOpen}
        task={editingTask}
        allTasks={tasks.filter((t) => !t.deletedAt)}
        categories={categories}
        projects={projects}
        subjects={subjects}
        onClose={() => setEditorOpen(false)}
      />

      {/* Categories & Projects Manager */}
      <BottomSheet
        open={manageMetaOpen}
        onClose={() => setManageMetaOpen(false)}
        title="Categories & Projects"
      >
        <div className="space-y-5">
          <div className="space-y-2">
            <label className="block text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
              Custom Categories
            </label>
            <div className="flex gap-2">
              <input
                type="text"
                value={newCategoryName}
                onChange={(e) => setNewCategoryName(e.target.value)}
                placeholder="Category name"
                className="flex-1 px-3 py-2 text-sm"
              />
              <GlassButton
                variant="primary"
                size="sm"
                onClick={async () => {
                  const trimmed = newCategoryName.trim();
                  if (!trimmed) return;
                  await db.categories.put({
                    id: generateId('cat'),
                    name: trimmed,
                    color: '#007AFF',
                    createdAt: new Date().toISOString(),
                  });
                  setNewCategoryName('');
                }}
              >
                Add
              </GlassButton>
            </div>
            <div className="space-y-1">
              {categories.map((c) => (
                <div key={c.id} className="surface-subtle rounded-xl px-3 py-2 flex items-center justify-between text-sm">
                  <span>{c.name}</span>
                  <button
                    type="button"
                    onClick={() => void db.categories.delete(c.id)}
                    className="p-1 cursor-pointer"
                    style={{ color: 'var(--status-danger)' }}
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          </div>

          <div className="space-y-2">
            <label className="block text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
              Projects
            </label>
            <div className="flex gap-2">
              <input
                type="text"
                value={newProjectName}
                onChange={(e) => setNewProjectName(e.target.value)}
                placeholder="Project name"
                className="flex-1 px-3 py-2 text-sm"
              />
              <GlassButton
                variant="primary"
                size="sm"
                onClick={async () => {
                  const trimmed = newProjectName.trim();
                  if (!trimmed) return;
                  await db.projects.put({
                    id: generateId('prj'),
                    name: trimmed,
                    description: '',
                    color: '#4F46E5',
                    archived: false,
                    createdAt: new Date().toISOString(),
                  });
                  setNewProjectName('');
                }}
              >
                Add
              </GlassButton>
            </div>
            <div className="space-y-1">
              {projects.map((p) => (
                <div key={p.id} className="surface-subtle rounded-xl px-3 py-2 flex items-center justify-between text-sm">
                  <span>{p.name}</span>
                  <button
                    type="button"
                    onClick={() => void db.projects.delete(p.id)}
                    className="p-1 cursor-pointer"
                    style={{ color: 'var(--status-danger)' }}
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      </BottomSheet>
    </div>
  );
};

interface SortableTaskRowProps {
  task: Task;
  scope: 'active' | 'archived' | 'trash';
  selected: boolean;
  categoryName?: string;
  projectName?: string;
  onSelectToggle: () => void;
  onToggleComplete: () => void;
  onEdit: () => void;
  onDuplicate: () => void;
  onArchive: () => void;
  onDelete: () => void;
  onRestore: () => void;
  onPermanentDelete: () => void;
  onSwipeDefer: () => void;
}

const SortableTaskRow: React.FC<SortableTaskRowProps> = ({
  task,
  scope,
  selected,
  categoryName,
  projectName,
  onSelectToggle,
  onToggleComplete,
  onEdit,
  onDuplicate,
  onArchive,
  onDelete,
  onRestore,
  onPermanentDelete,
  onSwipeDefer,
}) => {
  const { attributes, listeners, setNodeRef, transform, transition } = useSortable({ id: task.id });
  const touchStartX = useRef<number | null>(null);
  const [swipeOffset, setSwipeOffset] = useState(0);

  const completedSubtasks = task.subtasks.filter((s) => s.completed).length;

  return (
    <div
      ref={setNodeRef}
      style={{
        transform: CSS.Transform.toString(transform),
        transition,
      }}
      onTouchStart={(e) => {
        touchStartX.current = e.touches[0].clientX;
      }}
      onTouchMove={(e) => {
        if (touchStartX.current === null) return;
        const dx = e.touches[0].clientX - touchStartX.current;
        if (Math.abs(dx) > 12) setSwipeOffset(Math.max(-90, Math.min(90, dx)));
      }}
      onTouchEnd={() => {
        if (swipeOffset > 65) onToggleComplete();
        else if (swipeOffset < -65) onSwipeDefer();
        setSwipeOffset(0);
        touchStartX.current = null;
      }}
      className="surface-card rounded-2xl p-3.5 flex items-center gap-2.5"
    >
      <div
        className="flex items-center gap-2.5 flex-1 min-w-0"
        style={{
          transform: swipeOffset !== 0 ? `translateX(${swipeOffset}px)` : undefined,
          transition: swipeOffset === 0 ? 'transform 160ms ease' : undefined,
        }}
      >
        {scope === 'active' && (
          <button
            type="button"
            {...attributes}
            {...listeners}
            aria-label="Drag to reorder"
            className="hidden sm:flex min-w-[28px] min-h-[36px] items-center justify-center cursor-grab"
            style={{ color: 'var(--text-muted)' }}
          >
            <GripVertical className="w-4 h-4" />
          </button>
        )}

        <input
          type="checkbox"
          aria-label={`Select ${task.title}`}
          checked={selected}
          onChange={onSelectToggle}
          className="w-4 h-4 shrink-0 cursor-pointer"
        />

        {scope === 'active' && (
          <GlassCheckbox
            checked={task.status === 'completed'}
            onChange={onToggleComplete}
            ariaLabel={`Mark ${task.title} complete`}
          />
        )}

        <button
          type="button"
          onClick={onEdit}
          className="min-w-0 flex-1 text-left cursor-pointer"
        >
          <div className="flex items-center gap-1.5">
            <span
              className={`text-sm font-medium truncate ${task.status === 'completed' ? 'line-through opacity-55' : ''}`}
              style={{ color: 'var(--text-primary)' }}
            >
              {task.title}
            </span>
            {task.isFixed && <Lock className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--text-muted)' }} />}
          </div>
          <div className="text-xs flex flex-wrap items-center gap-1.5 mt-0.5" style={{ color: 'var(--text-muted)' }}>
            <span className="capitalize">{task.status.replace('_', ' ')}</span>
            <span aria-hidden="true">·</span>
            <span className="capitalize">{task.priority}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono-num">{formatDurationMinutes(task.estimatedMinutes)}</span>
            {task.scheduledDate && (
              <>
                <span aria-hidden="true">·</span>
                <span className="font-mono-num">
                  {task.scheduledDate}
                  {typeof task.scheduledStartMin === 'number'
                    ? ` ${formatMinutesToTime(task.scheduledStartMin)}`
                    : ''}
                </span>
              </>
            )}
            {categoryName && (
              <>
                <span aria-hidden="true">·</span>
                <span>{categoryName}</span>
              </>
            )}
            {projectName && (
              <>
                <span aria-hidden="true">·</span>
                <span>{projectName}</span>
              </>
            )}
            {task.subtasks.length > 0 && (
              <>
                <span aria-hidden="true">·</span>
                <span className="font-mono-num">
                  {completedSubtasks}/{task.subtasks.length} subtasks
                </span>
              </>
            )}
            {task.tags.length > 0 && (
              <>
                <span aria-hidden="true">·</span>
                <span>{task.tags.join(', ')}</span>
              </>
            )}
          </div>
        </button>
      </div>

      {/* Contextual Actions */}
      <div className="flex items-center gap-1 shrink-0">
        {scope === 'trash' ? (
          <>
            <GlassButton variant="subtle" size="sm" icon={<RotateCcw className="w-3.5 h-3.5" />} onClick={onRestore}>
              Restore
            </GlassButton>
            <button
              type="button"
              onClick={onPermanentDelete}
              aria-label="Delete permanently"
              className="min-w-[36px] min-h-[36px] rounded-lg flex items-center justify-center cursor-pointer"
              style={{ color: 'var(--status-danger)' }}
            >
              <Trash2 className="w-4 h-4" />
            </button>
          </>
        ) : (
          <>
            <button
              type="button"
              onClick={onDuplicate}
              aria-label="Duplicate task"
              className="min-w-[36px] min-h-[36px] rounded-lg hover:bg-[var(--bg-surface-subtle)] flex items-center justify-center cursor-pointer"
              style={{ color: 'var(--text-secondary)' }}
            >
              <Copy className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={onArchive}
              aria-label={task.archived ? 'Unarchive task' : 'Archive task'}
              className="min-w-[36px] min-h-[36px] rounded-lg hover:bg-[var(--bg-surface-subtle)] flex items-center justify-center cursor-pointer"
              style={{ color: 'var(--text-secondary)' }}
            >
              <Archive className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={onDelete}
              aria-label="Move to trash"
              className="min-w-[36px] min-h-[36px] rounded-lg hover:bg-[var(--bg-surface-subtle)] flex items-center justify-center cursor-pointer"
              style={{ color: 'var(--status-danger)' }}
            >
              <Trash2 className="w-4 h-4" />
            </button>
          </>
        )}
      </div>
    </div>
  );
};

interface TaskEditorSheetProps {
  open: boolean;
  task: Task | null;
  allTasks: Task[];
  categories: Array<{ id: string; name: string }>;
  projects: Array<{ id: string; name: string }>;
  subjects: Array<{ id: string; name: string }>;
  onClose: () => void;
}

const TaskEditorSheet: React.FC<TaskEditorSheetProps> = ({
  open,
  task,
  allTasks,
  categories,
  projects,
  subjects,
  onClose,
}) => {
  const pushToast = useAppUIStore((s) => s.pushToast);

  const [title, setTitle] = useState('');
  const [notes, setNotes] = useState('');
  const [status, setStatus] = useState<TaskStatus>('inbox');
  const [priority, setPriority] = useState<TaskPriority>('medium');
  const [categoryId, setCategoryId] = useState('');
  const [projectId, setProjectId] = useState('');
  const [studySubjectId, setStudySubjectId] = useState('');
  const [tagsRaw, setTagsRaw] = useState('');
  const [deadline, setDeadline] = useState('');
  const [startDate, setStartDate] = useState('');
  const [scheduledDate, setScheduledDate] = useState('');
  const [hasTime, setHasTime] = useState(false);
  const [startMin, setStartMin] = useState(540);
  const [estimatedMinutes, setEstimatedMinutes] = useState(45);
  const [allowShorten, setAllowShorten] = useState(true);
  const [minimumMinutes, setMinimumMinutes] = useState(15);
  const [isFixed, setIsFixed] = useState(false);
  const [isRestOrMeal, setIsRestOrMeal] = useState(false);
  const [recurrenceFreq, setRecurrenceFreq] = useState<RecurrenceFrequency>('none');
  const [dependencies, setDependencies] = useState<string[]>([]);
  const [subtasks, setSubtasks] = useState<SubtaskItem[]>([]);
  const [newSubtaskTitle, setNewSubtaskTitle] = useState('');
  const [reminderMinutesBefore, setReminderMinutesBefore] = useState<number>(10);

  React.useEffect(() => {
    if (!open) return;
    if (task) {
      setTitle(task.title);
      setNotes(task.notes);
      setStatus(task.status);
      setPriority(task.priority);
      setCategoryId(task.categoryId ?? '');
      setProjectId(task.projectId ?? '');
      setStudySubjectId(task.studySubjectId ?? '');
      setTagsRaw(task.tags.join(', '));
      setDeadline(task.deadline ?? '');
      setStartDate(task.startDate ?? '');
      setScheduledDate(task.scheduledDate ?? '');
      setHasTime(typeof task.scheduledStartMin === 'number');
      setStartMin(task.scheduledStartMin ?? 540);
      setEstimatedMinutes(task.estimatedMinutes);
      setAllowShorten(task.allowShorten);
      setMinimumMinutes(task.minimumMinutes ?? 15);
      setIsFixed(task.isFixed);
      setIsRestOrMeal(task.isRestOrMeal);
      setRecurrenceFreq(task.recurrence.frequency);
      setDependencies(task.dependencies);
      setSubtasks(task.subtasks);
      setReminderMinutesBefore(task.reminderMinutesBefore ?? 10);
    } else {
      setTitle('');
      setNotes('');
      setStatus('inbox');
      setPriority('medium');
      setCategoryId('');
      setProjectId('');
      setStudySubjectId('');
      setTagsRaw('');
      setDeadline('');
      setStartDate('');
      setScheduledDate('');
      setHasTime(false);
      setStartMin(540);
      setEstimatedMinutes(45);
      setAllowShorten(true);
      setMinimumMinutes(15);
      setIsFixed(false);
      setIsRestOrMeal(false);
      setRecurrenceFreq('none');
      setDependencies([]);
      setSubtasks([]);
      setReminderMinutesBefore(10);
    }
  }, [open, task]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = title.trim();
    if (!trimmed) return;
    const now = new Date().toISOString();
    const tags = tagsRaw
      .split(',')
      .map((t) => t.trim())
      .filter(Boolean);

    const count = await db.tasks.count();
    const endMin = hasTime ? Math.min(1440, startMin + estimatedMinutes) : undefined;

    await db.tasks.put({
      id: task?.id ?? generateId('task'),
      title: trimmed,
      notes: notes.trim(),
      status: !task && (scheduledDate || hasTime) && status === 'inbox' ? 'planned' : status,
      priority,
      categoryId: categoryId || undefined,
      projectId: projectId || undefined,
      studySubjectId: studySubjectId || undefined,
      tags,
      deadline: deadline || undefined,
      startDate: startDate || undefined,
      scheduledDate: scheduledDate || undefined,
      scheduledStartMin: hasTime ? startMin : undefined,
      scheduledEndMin: endMin,
      estimatedMinutes: Math.max(5, estimatedMinutes),
      minimumMinutes: allowShorten ? Math.max(5, Math.min(estimatedMinutes, minimumMinutes)) : undefined,
      allowShorten,
      isFixed,
      isRestOrMeal,
      recurrence: { frequency: recurrenceFreq, interval: 1 },
      dependencies,
      subtasks,
      checklist: task?.checklist ?? [],
      reminderMinutesBefore,
      order: task?.order ?? count,
      archived: task?.archived ?? false,
      deletedAt: task?.deletedAt,
      completedAt: status === 'completed' ? task?.completedAt ?? now : undefined,
      postponedCount: task?.postponedCount ?? 0,
      actualMinutes: task?.actualMinutes ?? 0,
      createdAt: task?.createdAt ?? now,
      updatedAt: now,
    });

    pushToast({ title: task ? 'Task saved' : 'Task created', description: trimmed });
    onClose();
  };

  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      title={task ? 'Edit Task' : 'New Task'}
      maxWidthClass="md:max-w-2xl"
      footer={
        <>
          <GlassButton variant="subtle" onClick={onClose}>
            Cancel
          </GlassButton>
          <GlassButton variant="primary" type="submit" form="task-editor-form">
            Save Task
          </GlassButton>
        </>
      }
    >
      <form id="task-editor-form" onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label className="block text-xs font-medium mb-1" style={{ color: 'var(--text-secondary)' }}>
            Title
          </label>
          <input
            type="text"
            required
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Task title"
            className="w-full px-3.5 py-2.5 text-sm"
          />
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
          <div>
            <label className="block text-xs font-medium mb-1" style={{ color: 'var(--text-secondary)' }}>
              Status
            </label>
            <select
              value={status}
              onChange={(e) => setStatus(e.target.value as TaskStatus)}
              className="w-full px-3 py-2 text-sm"
            >
              {ALL_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {s.replace('_', ' ')}
                </option>
              ))}
            </select>
          </div>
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
              Duration (min)
            </label>
            <input
              type="number"
              min={5}
              max={720}
              value={estimatedMinutes}
              onChange={(e) => setEstimatedMinutes(Number(e.target.value))}
              className="w-full px-3 py-2 text-sm font-mono-num"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label className="block text-xs font-medium mb-1" style={{ color: 'var(--text-secondary)' }}>
              Scheduled Date
            </label>
            <input
              type="date"
              value={scheduledDate}
              onChange={(e) => setScheduledDate(e.target.value)}
              className="w-full px-3 py-2 text-sm font-mono-num"
            />
          </div>
          <div>
            <label className="block text-xs font-medium mb-1" style={{ color: 'var(--text-secondary)' }}>
              Start Date
            </label>
            <input
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              className="w-full px-3 py-2 text-sm font-mono-num"
            />
          </div>
          <div>
            <label className="block text-xs font-medium mb-1" style={{ color: 'var(--text-secondary)' }}>
              Deadline
            </label>
            <input
              type="date"
              value={deadline}
              onChange={(e) => setDeadline(e.target.value)}
              className="w-full px-3 py-2 text-sm font-mono-num"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label className="block text-xs font-medium mb-1" style={{ color: 'var(--text-secondary)' }}>
              Category
            </label>
            <select value={categoryId} onChange={(e) => setCategoryId(e.target.value)} className="w-full px-3 py-2 text-sm">
              <option value="">None</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium mb-1" style={{ color: 'var(--text-secondary)' }}>
              Project
            </label>
            <select value={projectId} onChange={(e) => setProjectId(e.target.value)} className="w-full px-3 py-2 text-sm">
              <option value="">None</option>
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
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

        {subjects.length > 0 && (
          <div>
            <label className="block text-xs font-medium mb-1" style={{ color: 'var(--text-secondary)' }}>
              Linked Study Subject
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

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-medium mb-1" style={{ color: 'var(--text-secondary)' }}>
              Tags (comma separated)
            </label>
            <input
              type="text"
              value={tagsRaw}
              onChange={(e) => setTagsRaw(e.target.value)}
              placeholder="deep-work, reading, errands"
              className="w-full px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium mb-1" style={{ color: 'var(--text-secondary)' }}>
              Reminder Lead Time (min)
            </label>
            <input
              type="number"
              min={0}
              max={1440}
              value={reminderMinutesBefore}
              onChange={(e) => setReminderMinutesBefore(Number(e.target.value))}
              className="w-full px-3 py-2 text-sm font-mono-num"
            />
          </div>
        </div>

        <AnimatedToggle checked={hasTime} onChange={setHasTime} label="Assign specific time block" />
        {hasTime && (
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
              <AnimatedToggle checked={isFixed} onChange={setIsFixed} label="Fixed commitment" />
            </div>
          </div>
        )}

        <AnimatedToggle
          checked={allowShorten}
          onChange={setAllowShorten}
          label="Permit adaptive shortening"
          description="Allow the scheduler to shorten down to your minimum duration when time is tight."
        />
        {allowShorten && (
          <div>
            <label className="block text-xs font-medium mb-1" style={{ color: 'var(--text-secondary)' }}>
              Minimum Acceptable Duration (min)
            </label>
            <input
              type="number"
              min={5}
              max={estimatedMinutes}
              value={minimumMinutes}
              onChange={(e) => setMinimumMinutes(Number(e.target.value))}
              className="w-full px-3 py-2 text-sm font-mono-num"
            />
          </div>
        )}

        <AnimatedToggle
          checked={isRestOrMeal}
          onChange={setIsRestOrMeal}
          label="Protected meal, break, or rest"
          description="The adaptive planner preserves protected wellbeing periods."
        />

        {/* Subtasks */}
        <div className="space-y-2">
          <label className="block text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
            Subtasks
          </label>
          <div className="flex gap-2">
            <input
              type="text"
              value={newSubtaskTitle}
              onChange={(e) => setNewSubtaskTitle(e.target.value)}
              placeholder="Add subtask step"
              className="flex-1 px-3 py-2 text-sm"
            />
            <GlassButton
              variant="subtle"
              size="sm"
              onClick={() => {
                const trimmed = newSubtaskTitle.trim();
                if (!trimmed) return;
                setSubtasks((prev) => [
                  ...prev,
                  { id: generateId('sub'), title: trimmed, completed: false },
                ]);
                setNewSubtaskTitle('');
              }}
            >
              Add
            </GlassButton>
          </div>
          {subtasks.length > 0 && (
            <div className="space-y-1.5">
              {subtasks.map((st) => (
                <div key={st.id} className="surface-subtle rounded-xl px-3 py-2 flex items-center justify-between gap-2">
                  <label className="flex items-center gap-2 text-sm cursor-pointer">
                    <input
                      type="checkbox"
                      checked={st.completed}
                      onChange={() =>
                        setSubtasks((prev) =>
                          prev.map((item) =>
                            item.id === st.id ? { ...item, completed: !item.completed } : item
                          )
                        )
                      }
                    />
                    <span className={st.completed ? 'line-through opacity-60' : ''}>{st.title}</span>
                  </label>
                  <button
                    type="button"
                    onClick={() => setSubtasks((prev) => prev.filter((item) => item.id !== st.id))}
                    className="p-1 cursor-pointer"
                    style={{ color: 'var(--text-muted)' }}
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Task Dependencies */}
        {allTasks.filter((t) => t.id !== task?.id).length > 0 && (
          <div>
            <label className="block text-xs font-medium mb-1" style={{ color: 'var(--text-secondary)' }}>
              Depends On (optional prerequisite task)
            </label>
            <select
              value={dependencies[0] ?? ''}
              onChange={(e) => setDependencies(e.target.value ? [e.target.value] : [])}
              className="w-full px-3 py-2 text-sm"
            >
              <option value="">No prerequisite</option>
              {allTasks
                .filter((t) => t.id !== task?.id)
                .map((other) => (
                  <option key={other.id} value={other.id}>
                    {other.title}
                  </option>
                ))}
            </select>
          </div>
        )}

        <div>
          <label className="block text-xs font-medium mb-1" style={{ color: 'var(--text-secondary)' }}>
            Notes
          </label>
          <textarea
            rows={3}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Detailed context, references, or checklist notes..."
            className="w-full px-3.5 py-2 text-sm resize-none"
          />
        </div>
      </form>
    </BottomSheet>
  );
};
