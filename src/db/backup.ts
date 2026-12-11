import { backupPayloadSchema } from '../domain/schemas';
import type { LifeOSBackupPayload } from '../domain/types';
import { CURRENT_DB_VERSION, db, createDefaultProfile, createDefaultTheme } from './lifeosDb';

export async function exportLifeOSBackup(): Promise<LifeOSBackupPayload> {
  const [
    profile,
    theme,
    tasks,
    categories,
    projects,
    timetables,
    timetableBlocks,
    dailyPlans,
    routineGoals,
    sleepWakeLogs,
    focusSessions,
    habits,
    habitLogs,
    goals,
    studySubjects,
    studyChapters,
    studyTopics,
    studyExams,
    studySessionLogs,
    notifications,
  ] = await Promise.all([
    db.profile.toArray(),
    db.theme.toArray(),
    db.tasks.toArray(),
    db.categories.toArray(),
    db.projects.toArray(),
    db.timetables.toArray(),
    db.timetableBlocks.toArray(),
    db.dailyPlans.toArray(),
    db.routineGoals.toArray(),
    db.sleepWakeLogs.toArray(),
    db.focusSessions.toArray(),
    db.habits.toArray(),
    db.habitLogs.toArray(),
    db.goals.toArray(),
    db.studySubjects.toArray(),
    db.studyChapters.toArray(),
    db.studyTopics.toArray(),
    db.studyExams.toArray(),
    db.studySessionLogs.toArray(),
    db.notifications.toArray(),
  ]);

  return {
    schemaVersion: CURRENT_DB_VERSION,
    exportedAt: new Date().toISOString(),
    app: 'LifeOS',
    data: {
      profile,
      theme,
      tasks,
      categories,
      projects,
      timetables,
      timetableBlocks,
      dailyPlans,
      routineGoals,
      sleepWakeLogs,
      focusSessions,
      habits,
      habitLogs,
      goals,
      studySubjects,
      studyChapters,
      studyTopics,
      studyExams,
      studySessionLogs,
      notifications,
    },
  };
}

export interface ImportResult {
  importedRecords: number;
  skippedDuplicates: number;
  warnings: string[];
}

export async function importLifeOSBackup(
  rawJson: string,
  strategy: 'merge_skip_duplicates' | 'replace_all' = 'merge_skip_duplicates'
): Promise<ImportResult> {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    throw new Error('The selected file is not valid JSON.');
  }

  const validation = backupPayloadSchema.safeParse(parsed);
  if (!validation.success) {
    throw new Error(
      `Backup validation failed: ${validation.error.issues
        .slice(0, 3)
        .map((i) => `${i.path.join('.')}: ${i.message}`)
        .join('; ')}`
    );
  }

  const payload = validation.data as LifeOSBackupPayload;
  let importedRecords = 0;
  let skippedDuplicates = 0;
  const warnings: string[] = [];

  if (payload.schemaVersion > CURRENT_DB_VERSION) {
    warnings.push(
      `Backup was created with schema v${payload.schemaVersion}, newer than current v${CURRENT_DB_VERSION}. Importing compatible fields.`
    );
  }

  await db.transaction(
    'rw',
    [
      db.profile,
      db.theme,
      db.tasks,
      db.categories,
      db.projects,
      db.timetables,
      db.timetableBlocks,
      db.dailyPlans,
      db.routineGoals,
      db.sleepWakeLogs,
      db.focusSessions,
      db.habits,
      db.habitLogs,
      db.goals,
      db.studySubjects,
      db.studyChapters,
      db.studyTopics,
      db.studyExams,
      db.studySessionLogs,
      db.notifications,
    ],
    async () => {
      if (strategy === 'replace_all') {
        await Promise.all([
          db.tasks.clear(),
          db.categories.clear(),
          db.projects.clear(),
          db.timetables.clear(),
          db.timetableBlocks.clear(),
          db.dailyPlans.clear(),
          db.routineGoals.clear(),
          db.sleepWakeLogs.clear(),
          db.focusSessions.clear(),
          db.habits.clear(),
          db.habitLogs.clear(),
          db.goals.clear(),
          db.studySubjects.clear(),
          db.studyChapters.clear(),
          db.studyTopics.clear(),
          db.studyExams.clear(),
          db.studySessionLogs.clear(),
          db.notifications.clear(),
        ]);
      }

      const upsertTable = async <T extends object>(
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        table: any,
        rows: T[],
        keyField: string
      ) => {
        for (const row of rows) {
          const key = (row as Record<string, unknown>)[keyField];
          if (strategy === 'merge_skip_duplicates' && key !== undefined) {
            const existing = await table.get(key);
            if (existing) {
              skippedDuplicates += 1;
              continue;
            }
          }
          await table.put(row);
          importedRecords += 1;
        }
      };

      if (payload.data.profile.length > 0) {
        await db.profile.put(payload.data.profile[0]);
        importedRecords += 1;
      }
      if (payload.data.theme.length > 0) {
        await db.theme.put(payload.data.theme[0]);
        importedRecords += 1;
      }

      await upsertTable(db.tasks, payload.data.tasks, 'id');
      await upsertTable(db.categories, payload.data.categories, 'id');
      await upsertTable(db.projects, payload.data.projects, 'id');
      await upsertTable(db.timetables, payload.data.timetables, 'id');
      await upsertTable(db.timetableBlocks, payload.data.timetableBlocks, 'id');
      await upsertTable(db.dailyPlans, payload.data.dailyPlans, 'date');
      await upsertTable(db.routineGoals, payload.data.routineGoals, 'id');
      await upsertTable(db.sleepWakeLogs, payload.data.sleepWakeLogs, 'date');
      await upsertTable(db.focusSessions, payload.data.focusSessions, 'id');
      await upsertTable(db.habits, payload.data.habits, 'id');
      await upsertTable(db.habitLogs, payload.data.habitLogs, 'id');
      await upsertTable(db.goals, payload.data.goals, 'id');
      await upsertTable(db.studySubjects, payload.data.studySubjects, 'id');
      await upsertTable(db.studyChapters, payload.data.studyChapters, 'id');
      await upsertTable(db.studyTopics, payload.data.studyTopics, 'id');
      await upsertTable(db.studyExams, payload.data.studyExams, 'id');
      await upsertTable(db.studySessionLogs, payload.data.studySessionLogs, 'id');
      await upsertTable(db.notifications, payload.data.notifications, 'id');
    }
  );

  return { importedRecords, skippedDuplicates, warnings };
}

function escapeCsvCell(val: unknown): string {
  const str = val === null || val === undefined ? '' : String(val);
  if (str.includes(',') || str.includes('"') || str.includes('\n')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export async function exportTasksToCsv(): Promise<string> {
  const tasks = await db.tasks.toArray();
  const headers = [
    'id',
    'title',
    'status',
    'priority',
    'scheduledDate',
    'estimatedMinutes',
    'actualMinutes',
    'isFixed',
    'deadline',
    'postponedCount',
    'tags',
    'createdAt',
  ];
  const rows = tasks.map((t) =>
    [
      t.id,
      t.title,
      t.status,
      t.priority,
      t.scheduledDate ?? '',
      t.estimatedMinutes,
      t.actualMinutes,
      t.isFixed,
      t.deadline ?? '',
      t.postponedCount,
      t.tags.join(';'),
      t.createdAt,
    ]
      .map(escapeCsvCell)
      .join(',')
  );
  return [headers.join(','), ...rows].join('\n');
}

export async function deleteAllLifeOSData(): Promise<void> {
  await Promise.all([
    db.tasks.clear(),
    db.categories.clear(),
    db.projects.clear(),
    db.timetables.clear(),
    db.timetableBlocks.clear(),
    db.dailyPlans.clear(),
    db.routineGoals.clear(),
    db.sleepWakeLogs.clear(),
    db.focusSessions.clear(),
    db.habits.clear(),
    db.habitLogs.clear(),
    db.goals.clear(),
    db.studySubjects.clear(),
    db.studyChapters.clear(),
    db.studyTopics.clear(),
    db.studyExams.clear(),
    db.studySessionLogs.clear(),
    db.notifications.clear(),
  ]);
  await db.profile.put(createDefaultProfile());
  await db.theme.put(createDefaultTheme());
}
