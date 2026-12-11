import Dexie, { type EntityTable } from 'dexie';
import type {
  AppNotification,
  Category,
  DailyPlan,
  FocusSession,
  Habit,
  HabitLog,
  PersonalGoal,
  Project,
  RoutineGoal,
  SleepWakeLog,
  StudyChapter,
  StudyExam,
  StudySessionLog,
  StudySubject,
  StudyTopic,
  Task,
  ThemeSettings,
  Timetable,
  TimetableBlock,
  UserProfile,
} from '../domain/types';

export const CURRENT_DB_VERSION = 1;

export class LifeOSDatabase extends Dexie {
  profile!: EntityTable<UserProfile, 'id'>;
  theme!: EntityTable<ThemeSettings, 'id'>;
  tasks!: EntityTable<Task, 'id'>;
  categories!: EntityTable<Category, 'id'>;
  projects!: EntityTable<Project, 'id'>;
  timetables!: EntityTable<Timetable, 'id'>;
  timetableBlocks!: EntityTable<TimetableBlock, 'id'>;
  dailyPlans!: EntityTable<DailyPlan, 'date'>;
  routineGoals!: EntityTable<RoutineGoal, 'id'>;
  sleepWakeLogs!: EntityTable<SleepWakeLog, 'date'>;
  focusSessions!: EntityTable<FocusSession, 'id'>;
  habits!: EntityTable<Habit, 'id'>;
  habitLogs!: EntityTable<HabitLog, 'id'>;
  goals!: EntityTable<PersonalGoal, 'id'>;
  studySubjects!: EntityTable<StudySubject, 'id'>;
  studyChapters!: EntityTable<StudyChapter, 'id'>;
  studyTopics!: EntityTable<StudyTopic, 'id'>;
  studyExams!: EntityTable<StudyExam, 'id'>;
  studySessionLogs!: EntityTable<StudySessionLog, 'id'>;
  notifications!: EntityTable<AppNotification, 'id'>;

  constructor(dbName = 'LifeOS_DB') {
    super(dbName);
    this.version(CURRENT_DB_VERSION).stores({
      profile: 'id',
      theme: 'id',
      tasks: 'id, status, priority, categoryId, projectId, scheduledDate, deadline, archived, deletedAt, studySubjectId, order',
      categories: 'id, name',
      projects: 'id, name, archived',
      timetables: 'id, kind, isDefault, specificDate',
      timetableBlocks: 'id, timetableId, dayOfWeek, startMin, linkedTaskId',
      dailyPlans: 'date, updatedAt',
      routineGoals: 'id, active',
      sleepWakeLogs: 'date',
      focusSessions: 'id, date, status, taskId, studySubjectId, startedAt',
      habits: 'id, paused, frequency',
      habitLogs: 'id, habitId, date, completed',
      goals: 'id, completed, paused',
      studySubjects: 'id, name',
      studyChapters: 'id, subjectId, order',
      studyTopics: 'id, subjectId, chapterId, nextReviewDate',
      studyExams: 'id, subjectId, examDate',
      studySessionLogs: 'id, subjectId, date, sessionType',
      notifications: 'id, status, read, scheduledFor, type',
    });
  }
}

export const db = new LifeOSDatabase();

export function createDefaultProfile(): UserProfile {
  const tz =
    typeof Intl !== 'undefined'
      ? Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'
      : 'UTC';
  return {
    id: 'primary',
    name: '',
    timezone: tz,
    preferredWakeMin: 420, // 07:00
    preferredBedMin: 1380, // 23:00
    availableDailyHours: 8,
    defaultSchedulingMode: 'hybrid',
    fixedCommitments: [],
    personalGoalSummary: '',
    notificationPreferences: {
      enabled: false,
      upcomingTaskLeadMin: 10,
      wakeUpReminder: true,
      bedtimeReminder: true,
      focusCompletionAlert: true,
      habitReminders: true,
      dailyPlanningReminder: true,
      rescheduleSuggestions: true,
      soundEnabled: true,
      vibrationEnabled: true,
      quietHoursEnabled: true,
      quietStartMin: 1350, // 22:30
      quietEndMin: 420, // 07:00
    },
    onboardingCompleted: false,
    onboardingDismissed: false,
    updatedAt: new Date().toISOString(),
  };
}

export function createDefaultTheme(): ThemeSettings {
  return {
    id: 'primary',
    mode: 'system',
    accentColor: '#007AFF',
    wallpaper: 'none',
    glassTransparency: 0.68,
    blurIntensity: 20,
    reducedTransparency: false,
    reducedMotion: false,
    highContrast: false,
    updatedAt: new Date().toISOString(),
  };
}

export async function ensureInitializedDefaults(): Promise<{
  profile: UserProfile;
  theme: ThemeSettings;
}> {
  let profile = await db.profile.get('primary');
  if (!profile) {
    profile = createDefaultProfile();
    await db.profile.put(profile);
  }
  let theme = await db.theme.get('primary');
  if (!theme) {
    theme = createDefaultTheme();
    await db.theme.put(theme);
  }
  return { profile, theme };
}
