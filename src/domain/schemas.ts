import { z } from 'zod';

export const taskStatusSchema = z.enum([
  'inbox',
  'planned',
  'in_progress',
  'paused',
  'completed',
  'deferred',
  'skipped',
  'cancelled',
]);

export const taskPrioritySchema = z.enum(['low', 'medium', 'high', 'urgent']);

export const recurrenceRuleSchema = z.object({
  frequency: z.enum(['none', 'daily', 'weekdays', 'weekly', 'monthly', 'custom']),
  interval: z.number().int().min(1).max(365),
  daysOfWeek: z.array(z.number().int().min(0).max(6)).optional(),
  endDate: z.string().optional(),
});

export const taskSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1, 'Task title is required').max(240),
  notes: z.string().default(''),
  status: taskStatusSchema,
  priority: taskPrioritySchema,
  categoryId: z.string().optional(),
  projectId: z.string().optional(),
  tags: z.array(z.string()).default([]),
  deadline: z.string().optional(),
  startDate: z.string().optional(),
  scheduledDate: z.string().optional(),
  scheduledStartMin: z.number().int().min(0).max(1439).optional(),
  scheduledEndMin: z.number().int().min(1).max(1440).optional(),
  estimatedMinutes: z.number().int().min(5).max(1440),
  minimumMinutes: z.number().int().min(5).max(1440).optional(),
  allowShorten: z.boolean().default(false),
  isFixed: z.boolean().default(false),
  isRestOrMeal: z.boolean().default(false),
  recurrence: recurrenceRuleSchema,
  dependencies: z.array(z.string()).default([]),
  subtasks: z
    .array(z.object({ id: z.string(), title: z.string(), completed: z.boolean() }))
    .default([]),
  checklist: z
    .array(z.object({ id: z.string(), label: z.string(), checked: z.boolean() }))
    .default([]),
  reminderMinutesBefore: z.number().int().min(0).max(1440).optional(),
  order: z.number().default(0),
  archived: z.boolean().default(false),
  deletedAt: z.string().optional(),
  completedAt: z.string().optional(),
  postponedCount: z.number().int().min(0).default(0),
  actualMinutes: z.number().int().min(0).default(0),
  studySubjectId: z.string().optional(),
  createdAt: z.string(),
  updatedAt: z.string(),
});

export const timetableBlockSchema = z.object({
  id: z.string().min(1),
  timetableId: z.string().min(1),
  title: z.string().min(1).max(180),
  dayOfWeek: z.number().int().min(0).max(6).optional(),
  startMin: z.number().int().min(0).max(1439),
  endMin: z.number().int().min(1).max(1440),
  blockType: z.enum(['fixed', 'flexible', 'meal', 'break', 'rest', 'study', 'focus']),
  priority: taskPrioritySchema,
  allowShorten: z.boolean().default(false),
  minimumMinutes: z.number().int().min(5).max(1440).optional(),
  linkedTaskId: z.string().optional(),
  studySubjectId: z.string().optional(),
  color: z.string().optional(),
  notes: z.string().optional(),
});

export const habitSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1, 'Habit title is required').max(160),
  description: z.string().default(''),
  frequency: z.enum(['daily', 'weekly', 'custom']),
  customDays: z.array(z.number().int().min(0).max(6)).default([]),
  weeklyTargetDays: z.number().int().min(1).max(7).optional(),
  targetType: z.enum(['binary', 'quantity', 'duration']),
  targetValue: z.number().min(1),
  unit: z.string().default('times'),
  flexibleWindow: z.string().default('Anytime'),
  reminderTime: z.string().optional(),
  paused: z.boolean().default(false),
  color: z.string().default('#007AFF'),
  createdAt: z.string(),
  updatedAt: z.string(),
});

export const backupPayloadSchema = z.object({
  schemaVersion: z.number().int().min(1),
  exportedAt: z.string(),
  app: z.literal('LifeOS'),
  data: z.object({
    profile: z.array(z.any()).default([]),
    theme: z.array(z.any()).default([]),
    tasks: z.array(taskSchema).default([]),
    categories: z.array(z.any()).default([]),
    projects: z.array(z.any()).default([]),
    timetables: z.array(z.any()).default([]),
    timetableBlocks: z.array(timetableBlockSchema).default([]),
    dailyPlans: z.array(z.any()).default([]),
    routineGoals: z.array(z.any()).default([]),
    sleepWakeLogs: z.array(z.any()).default([]),
    focusSessions: z.array(z.any()).default([]),
    habits: z.array(habitSchema).default([]),
    habitLogs: z.array(z.any()).default([]),
    goals: z.array(z.any()).default([]),
    studySubjects: z.array(z.any()).default([]),
    studyChapters: z.array(z.any()).default([]),
    studyTopics: z.array(z.any()).default([]),
    studyExams: z.array(z.any()).default([]),
    studySessionLogs: z.array(z.any()).default([]),
    notifications: z.array(z.any()).default([]),
  }),
});
