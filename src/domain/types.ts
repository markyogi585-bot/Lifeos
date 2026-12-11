export type SchedulingMode = 'fixed' | 'flexible' | 'hybrid';

export type TaskStatus =
  | 'inbox'
  | 'planned'
  | 'in_progress'
  | 'paused'
  | 'completed'
  | 'deferred'
  | 'skipped'
  | 'cancelled';

export type TaskPriority = 'low' | 'medium' | 'high' | 'urgent';

export type RecurrenceFrequency = 'none' | 'daily' | 'weekdays' | 'weekly' | 'monthly' | 'custom';

export interface RecurrenceRule {
  frequency: RecurrenceFrequency;
  interval: number;
  daysOfWeek?: number[]; // 0 = Sunday .. 6 = Saturday
  endDate?: string; // YYYY-MM-DD
}

export interface SubtaskItem {
  id: string;
  title: string;
  completed: boolean;
}

export interface ChecklistItem {
  id: string;
  label: string;
  checked: boolean;
}

export interface Task {
  id: string;
  title: string;
  notes: string;
  status: TaskStatus;
  priority: TaskPriority;
  categoryId?: string;
  projectId?: string;
  tags: string[];
  deadline?: string; // ISO date string YYYY-MM-DD or datetime
  startDate?: string; // YYYY-MM-DD
  scheduledDate?: string; // YYYY-MM-DD
  scheduledStartMin?: number; // minutes from midnight 0..1439
  scheduledEndMin?: number; // minutes from midnight 1..1440
  estimatedMinutes: number;
  minimumMinutes?: number;
  allowShorten: boolean;
  isFixed: boolean;
  isRestOrMeal: boolean;
  recurrence: RecurrenceRule;
  dependencies: string[]; // task IDs that must finish before this task
  subtasks: SubtaskItem[];
  checklist: ChecklistItem[];
  reminderMinutesBefore?: number;
  order: number;
  archived: boolean;
  deletedAt?: string;
  completedAt?: string;
  postponedCount: number;
  actualMinutes: number;
  studySubjectId?: string;
  createdAt: string;
  updatedAt: string;
}

export interface Category {
  id: string;
  name: string;
  color: string;
  createdAt: string;
}

export interface Project {
  id: string;
  name: string;
  description: string;
  color: string;
  archived: boolean;
  createdAt: string;
}

export type TimetableKind =
  | 'daily'
  | 'weekly'
  | 'school'
  | 'holiday'
  | 'weekend'
  | 'exam'
  | 'date_specific'
  | 'template';

export type BlockType = 'fixed' | 'flexible' | 'meal' | 'break' | 'rest' | 'study' | 'focus';

export interface TimetableBlock {
  id: string;
  timetableId: string;
  title: string;
  dayOfWeek?: number; // 0..6 for weekly timetables; undefined for daily/all-days
  startMin: number; // 0..1439
  endMin: number; // 1..1440
  blockType: BlockType;
  priority: TaskPriority;
  allowShorten: boolean;
  minimumMinutes?: number;
  linkedTaskId?: string;
  studySubjectId?: string;
  color?: string;
  notes?: string;
}

export interface Timetable {
  id: string;
  name: string;
  description: string;
  kind: TimetableKind;
  isTemplate: boolean;
  assignedWeekdays: number[]; // 0..6
  specificDate?: string; // YYYY-MM-DD for temporary override or date-specific schedule
  isDefault: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface ScheduledBlockInstance {
  id: string;
  sourceType: 'task' | 'timetable';
  sourceId: string;
  title: string;
  startMin: number;
  endMin: number;
  originalStartMin: number;
  originalEndMin: number;
  blockType: BlockType;
  priority: TaskPriority;
  isFixed: boolean;
  isRestOrMeal: boolean;
  allowShorten: boolean;
  minimumMinutes: number;
  status: 'planned' | 'in_progress' | 'completed' | 'deferred' | 'skipped' | 'missed';
  actualStartMin?: number;
  actualEndMin?: number;
  wasMoved?: boolean;
  wasShortened?: boolean;
  notes?: string;
}

export interface DailyPlanSnapshot {
  timestamp: string;
  reason: string;
  blocks: ScheduledBlockInstance[];
}

export interface DailyPlan {
  date: string; // primary key YYYY-MM-DD
  schedulingMode: SchedulingMode;
  plannedWakeMin: number;
  actualWakeMin?: number;
  plannedBedMin: number;
  actualBedMin?: number;
  dayStartedAt?: string;
  timetableId?: string;
  originalBlocks: ScheduledBlockInstance[];
  activeBlocks: ScheduledBlockInstance[];
  undoStack: DailyPlanSnapshot[];
  updatedAt: string;
}

export interface RoutineGoal {
  id: string;
  currentWakeMin: number;
  targetWakeMin: number;
  activeTargetWakeMin: number;
  preferredSleepMinutes: number; // e.g., 480 = 8 hours
  adjustmentIntervalDays: number; // e.g., every 3 or 7 days
  adjustmentStepMinutes: number; // e.g., 10 or 15 min
  flexibleWeekdays: number[]; // e.g., [0, 6]
  recoveryDates: string[]; // YYYY-MM-DD
  startedDate: string;
  lastAdjustedDate: string;
  active: boolean;
  updatedAt: string;
}

export interface SleepWakeLog {
  date: string; // primary key YYYY-MM-DD
  plannedWakeMin: number;
  actualWakeMin?: number;
  plannedBedMin: number;
  actualBedMin?: number;
  sleepDurationMinutes?: number;
  isRecoveryDay: boolean;
  note?: string;
  updatedAt: string;
}

export type FocusModeType = 'pomodoro' | 'countdown' | 'stopwatch' | 'custom';
export type AmbientSoundType = 'none' | 'rain' | 'brown_noise' | 'soft_wind';

export interface FocusSession {
  id: string;
  mode: FocusModeType;
  label: string;
  taskId?: string;
  studySubjectId?: string;
  targetDurationSec: number; // 0 for stopwatch
  breakDurationSec: number;
  startedAt: number; // epoch ms
  pausedAt?: number; // epoch ms if currently paused
  accumulatedPausedMs: number;
  endedAt?: number; // epoch ms when completed or stopped
  status: 'running' | 'paused' | 'completed' | 'cancelled' | 'break';
  phase: 'focus' | 'break';
  cyclesCompleted: number;
  ambientSound: AmbientSoundType;
  actualFocusSec: number;
  date: string; // YYYY-MM-DD
}

export type HabitFrequency = 'daily' | 'weekly' | 'custom';
export type HabitTargetType = 'binary' | 'quantity' | 'duration';

export interface Habit {
  id: string;
  title: string;
  description: string;
  frequency: HabitFrequency;
  customDays: number[]; // 0..6
  weeklyTargetDays?: number;
  targetType: HabitTargetType;
  targetValue: number;
  unit: string;
  flexibleWindow: string; // e.g., "Anytime", "Morning", "Evening"
  reminderTime?: string; // HH:mm
  paused: boolean;
  color: string;
  createdAt: string;
  updatedAt: string;
}

export interface HabitLog {
  id: string; // `${habitId}_${date}`
  habitId: string;
  date: string; // YYYY-MM-DD
  value: number;
  completed: boolean;
  note?: string;
  updatedAt: string;
}

export interface GoalMilestone {
  id: string;
  title: string;
  completed: boolean;
  targetDate?: string;
}

export interface PersonalGoal {
  id: string;
  title: string;
  description: string;
  targetValue: number;
  currentValue: number;
  unit: string;
  targetDate?: string;
  milestones: GoalMilestone[];
  paused: boolean;
  completed: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface StudySubject {
  id: string;
  name: string;
  code: string;
  color: string;
  weeklyTargetMinutes: number;
  notes: string;
  createdAt: string;
}

export interface StudyChapter {
  id: string;
  subjectId: string;
  title: string;
  order: number;
  createdAt: string;
}

export interface StudyTopic {
  id: string;
  subjectId: string;
  chapterId: string;
  title: string;
  lectureCompleted: boolean;
  practiceCompleted: boolean;
  homeworkCompleted: boolean;
  confidence: 1 | 2 | 3 | 4 | 5;
  reviewCount: number;
  intervalDays: number;
  nextReviewDate?: string; // YYYY-MM-DD
  lastReviewedDate?: string;
  notes: string;
}

export interface StudyExam {
  id: string;
  subjectId: string;
  title: string;
  examDate: string; // YYYY-MM-DD
  examTime?: string; // HH:mm
  syllabusNotes: string;
  targetHours: number;
  createdAt: string;
}

export interface StudySessionLog {
  id: string;
  subjectId: string;
  topicId?: string;
  sessionType: 'lecture' | 'revision' | 'practice' | 'homework';
  durationMinutes: number;
  date: string;
  notes: string;
  createdAt: string;
}

export type NotificationType =
  | 'task_upcoming'
  | 'task_start'
  | 'deadline'
  | 'wake_up'
  | 'bedtime'
  | 'focus_complete'
  | 'habit'
  | 'daily_planning'
  | 'reschedule_suggestion';

export interface AppNotification {
  id: string;
  type: NotificationType;
  title: string;
  body: string;
  scheduledFor: string; // ISO timestamp
  deliveredAt?: string;
  read: boolean;
  status: 'pending' | 'delivered' | 'completed' | 'snoozed' | 'dismissed';
  entityType?: 'task' | 'habit' | 'focus' | 'plan' | 'exam';
  entityId?: string;
  createdAt: string;
}

export interface FixedCommitmentTemplate {
  id: string;
  title: string;
  startMin: number;
  endMin: number;
  daysOfWeek: number[];
}

export interface NotificationPreferences {
  enabled: boolean;
  upcomingTaskLeadMin: number;
  wakeUpReminder: boolean;
  bedtimeReminder: boolean;
  focusCompletionAlert: boolean;
  habitReminders: boolean;
  dailyPlanningReminder: boolean;
  rescheduleSuggestions: boolean;
  soundEnabled: boolean;
  vibrationEnabled: boolean;
  quietHoursEnabled: boolean;
  quietStartMin: number; // e.g., 22:30 = 1350
  quietEndMin: number; // e.g., 07:00 = 420
}

export interface UserProfile {
  id: 'primary';
  name: string;
  timezone: string;
  preferredWakeMin: number;
  preferredBedMin: number;
  availableDailyHours: number;
  defaultSchedulingMode: SchedulingMode;
  fixedCommitments: FixedCommitmentTemplate[];
  personalGoalSummary: string;
  notificationPreferences: NotificationPreferences;
  onboardingCompleted: boolean;
  onboardingDismissed: boolean;
  updatedAt: string;
}

export type ThemeMode = 'light' | 'dark' | 'amoled' | 'system';
export type WallpaperOption = 'none' | 'frost' | 'obsidian' | 'custom';

export interface ThemeSettings {
  id: 'primary';
  mode: ThemeMode;
  accentColor: string;
  customBackground?: string;
  wallpaper: WallpaperOption;
  customWallpaperUrl?: string;
  glassTransparency: number; // 0.35..0.92
  blurIntensity: number; // 6..32 px
  reducedTransparency: boolean;
  reducedMotion: boolean;
  highContrast: boolean;
  updatedAt: string;
}

export interface LifeOSBackupPayload {
  schemaVersion: number;
  exportedAt: string;
  app: 'LifeOS';
  data: {
    profile: UserProfile[];
    theme: ThemeSettings[];
    tasks: Task[];
    categories: Category[];
    projects: Project[];
    timetables: Timetable[];
    timetableBlocks: TimetableBlock[];
    dailyPlans: DailyPlan[];
    routineGoals: RoutineGoal[];
    sleepWakeLogs: SleepWakeLog[];
    focusSessions: FocusSession[];
    habits: Habit[];
    habitLogs: HabitLog[];
    goals: PersonalGoal[];
    studySubjects: StudySubject[];
    studyChapters: StudyChapter[];
    studyTopics: StudyTopic[];
    studyExams: StudyExam[];
    studySessionLogs: StudySessionLog[];
    notifications: AppNotification[];
  };
}
