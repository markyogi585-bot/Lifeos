import React, { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { BookOpen, Calendar, CheckCircle2, Plus, RefreshCw, Trash2 } from 'lucide-react';
import { db } from '../db/lifeosDb';
import type { StudyTopic } from '../domain/types';
import { computeNextSpacedReview } from '../engines/spacedRepetition';
import { useAppUIStore } from '../store/appStore';
import {
  daysUntilDate,
  formatDurationMinutes,
  generateId,
  getTodayDateStr,
} from '../utils/time';
import { BottomSheet } from '../components/ui/BottomSheet';
import { EmptyState, GlassButton } from '../components/ui/GlassControls';

export const StudyPage: React.FC = () => {
  const pushToast = useAppUIStore((s) => s.pushToast);
  const today = getTodayDateStr();

  const subjects = useLiveQuery(() => db.studySubjects.toArray(), [], []);
  const chapters = useLiveQuery(() => db.studyChapters.orderBy('order').toArray(), [], []);
  const topics = useLiveQuery(() => db.studyTopics.toArray(), [], []);
  const exams = useLiveQuery(() => db.studyExams.orderBy('examDate').toArray(), [], []);
  const sessionLogs = useLiveQuery(() => db.studySessionLogs.toArray(), [], []);

  const [selectedSubjectId, setSelectedSubjectId] = useState('');
  const [subjectModal, setSubjectModal] = useState(false);
  const [examModal, setExamModal] = useState(false);
  const [logModal, setLogModal] = useState(false);

  // Subject form
  const [subjName, setSubjName] = useState('');
  const [subjCode, setSubjCode] = useState('');
  const [subjTargetMin, setSubjTargetMin] = useState(180);

  // Inline chapter & topic inputs
  const [newChapterTitle, setNewChapterTitle] = useState('');
  const [newTopicByChapter, setNewTopicByChapter] = useState<Record<string, string>>({});

  // Exam form
  const [examTitle, setExamTitle] = useState('');
  const [examDate, setExamDate] = useState(today);
  const [examSyllabus, setExamSyllabus] = useState('');

  // Session log form
  const [logType, setLogType] = useState<'lecture' | 'revision' | 'practice' | 'homework'>('revision');
  const [logMinutes, setLogMinutes] = useState(45);
  const [logNotes, setLogNotes] = useState('');

  const activeSubject = useMemo(
    () => subjects.find((s) => s.id === selectedSubjectId) ?? subjects[0] ?? null,
    [subjects, selectedSubjectId]
  );

  const subjectChapters = useMemo(
    () => (activeSubject ? chapters.filter((c) => c.subjectId === activeSubject.id) : []),
    [activeSubject, chapters]
  );

  const dueRevisions = useMemo(
    () =>
      topics.filter(
        (t) => t.nextReviewDate && t.nextReviewDate <= today
      ),
    [topics, today]
  );

  const subjectMinutesMap = useMemo(() => {
    const map = new Map<string, number>();
    for (const l of sessionLogs) {
      map.set(l.subjectId, (map.get(l.subjectId) ?? 0) + l.durationMinutes);
    }
    return map;
  }, [sessionLogs]);

  const handleCreateSubject = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = subjName.trim();
    if (!trimmed) return;
    const id = generateId('subj');
    await db.studySubjects.put({
      id,
      name: trimmed,
      code: subjCode.trim(),
      color: '#4F46E5',
      weeklyTargetMinutes: Math.max(15, subjTargetMin),
      notes: '',
      createdAt: new Date().toISOString(),
    });
    setSelectedSubjectId(id);
    setSubjName('');
    setSubjCode('');
    setSubjectModal(false);
    pushToast({ title: 'Subject added', description: trimmed });
  };

  const handleAddChapter = async () => {
    if (!activeSubject || !newChapterTitle.trim()) return;
    await db.studyChapters.put({
      id: generateId('ch'),
      subjectId: activeSubject.id,
      title: newChapterTitle.trim(),
      order: subjectChapters.length,
      createdAt: new Date().toISOString(),
    });
    setNewChapterTitle('');
  };

  const handleAddTopic = async (chapterId: string) => {
    const raw = (newTopicByChapter[chapterId] ?? '').trim();
    if (!activeSubject || !raw) return;
    await db.studyTopics.put({
      id: generateId('top'),
      subjectId: activeSubject.id,
      chapterId,
      title: raw,
      lectureCompleted: false,
      practiceCompleted: false,
      homeworkCompleted: false,
      confidence: 3,
      reviewCount: 0,
      intervalDays: 1,
      nextReviewDate: today,
      notes: '',
    });
    setNewTopicByChapter((prev) => ({ ...prev, [chapterId]: '' }));
  };

  const handleSpacedReview = async (topic: StudyTopic, confidence: 1 | 2 | 3 | 4 | 5) => {
    const next = computeNextSpacedReview(topic.reviewCount, topic.intervalDays, confidence, today);
    await db.studyTopics.update(topic.id, {
      confidence,
      reviewCount: next.nextReviewCount,
      intervalDays: next.nextIntervalDays,
      nextReviewDate: next.nextReviewDate,
      lastReviewedDate: today,
    });
    pushToast({
      title: 'Revision logged',
      description: `Next review for "${topic.title}" scheduled in ${next.nextIntervalDays} day${next.nextIntervalDays === 1 ? '' : 's'}.`,
    });
  };

  const sendTopicToAdaptiveTasks = async (topic: StudyTopic) => {
    const now = new Date().toISOString();
    const count = await db.tasks.count();
    await db.tasks.put({
      id: generateId('task'),
      title: `Study: ${topic.title}`,
      notes: activeSubject ? `Subject: ${activeSubject.name}` : '',
      status: 'planned',
      priority: 'medium',
      tags: ['study'],
      scheduledDate: today,
      estimatedMinutes: 45,
      minimumMinutes: 20,
      allowShorten: true,
      isFixed: false,
      isRestOrMeal: false,
      recurrence: { frequency: 'none', interval: 1 },
      dependencies: [],
      subtasks: [],
      checklist: [],
      order: count,
      archived: false,
      postponedCount: 0,
      actualMinutes: 0,
      studySubjectId: topic.subjectId,
      createdAt: now,
      updatedAt: now,
    });
    pushToast({ title: 'Added to adaptive tasks', description: `Study: ${topic.title}` });
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <h1 className="text-3xl font-display font-bold tracking-tight" style={{ color: 'var(--text-primary)' }}>
            Study Workspace
          </h1>
          <p className="text-sm mt-1" style={{ color: 'var(--text-secondary)' }}>
            Organize your own subjects, chapters, spaced repetition reviews, homework, and exam countdowns.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {activeSubject && (
            <>
              <GlassButton variant="subtle" size="sm" onClick={() => setLogModal(true)}>
                Log Study Time
              </GlassButton>
              <GlassButton variant="subtle" size="sm" onClick={() => setExamModal(true)}>
                Add Exam
              </GlassButton>
            </>
          )}
          <GlassButton variant="primary" size="sm" icon={<Plus className="w-4 h-4" />} onClick={() => setSubjectModal(true)}>
            New Subject
          </GlassButton>
        </div>
      </div>

      {subjects.length === 0 ? (
        <EmptyState
          icon={<BookOpen className="w-6 h-6" />}
          title="No study subjects defined yet"
          description="Define your own courses, syllabus chapters, revision schedule, and exam dates. Nothing is pre-populated."
          actionLabel="Add First Subject"
          onAction={() => setSubjectModal(true)}
        />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left Column: Subjects + Exam Countdowns */}
          <div className="lg:col-span-4 space-y-5">
            <div className="space-y-2">
              <div className="text-xs font-medium" style={{ color: 'var(--text-muted)' }}>
                Subjects ({subjects.length})
              </div>
              <div className="space-y-2">
                {subjects.map((s) => {
                  const active = activeSubject?.id === s.id;
                  const loggedMin = subjectMinutesMap.get(s.id) ?? 0;
                  return (
                    <div
                      key={s.id}
                      onClick={() => setSelectedSubjectId(s.id)}
                      className="surface-card rounded-2xl p-4 flex items-center justify-between gap-3 cursor-pointer"
                      style={{
                        borderColor: active ? 'var(--accent)' : 'var(--border-hairline)',
                        backgroundColor: active ? 'var(--accent-soft)' : 'var(--bg-surface)',
                      }}
                    >
                      <div className="min-w-0">
                        <div className="text-sm font-semibold truncate" style={{ color: 'var(--text-primary)' }}>
                          {s.name}
                        </div>
                        <div className="text-xs mt-0.5 font-mono-num" style={{ color: 'var(--text-muted)' }}>
                          {s.code ? `${s.code} · ` : ''}
                          {formatDurationMinutes(loggedMin)} logged
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={async (e) => {
                          e.stopPropagation();
                          await db.studyTopics.where('subjectId').equals(s.id).delete();
                          await db.studyChapters.where('subjectId').equals(s.id).delete();
                          await db.studyExams.where('subjectId').equals(s.id).delete();
                          await db.studySubjects.delete(s.id);
                          pushToast({ title: 'Subject deleted' });
                        }}
                        aria-label={`Delete ${s.name}`}
                        className="p-2 cursor-pointer"
                        style={{ color: 'var(--text-muted)' }}
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Exam Countdowns */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium" style={{ color: 'var(--text-muted)' }}>
                  Exam Countdowns
                </span>
                <button
                  type="button"
                  onClick={() => setExamModal(true)}
                  className="text-xs font-medium cursor-pointer"
                  style={{ color: 'var(--accent)' }}
                >
                  + Add
                </button>
              </div>
              {exams.length === 0 ? (
                <div className="surface-card rounded-2xl p-4 text-xs" style={{ color: 'var(--text-muted)' }}>
                  No upcoming exams added.
                </div>
              ) : (
                <div className="surface-card rounded-2xl divide-y overflow-hidden" style={{ borderColor: 'var(--border-hairline)' }}>
                  {exams.map((ex) => {
                    const daysLeft = daysUntilDate(ex.examDate, today);
                    const subj = subjects.find((s) => s.id === ex.subjectId);
                    return (
                      <div key={ex.id} className="p-3.5 flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <div className="text-sm font-medium truncate" style={{ color: 'var(--text-primary)' }}>
                            {ex.title}
                          </div>
                          <div className="text-xs mt-0.5" style={{ color: 'var(--text-muted)' }}>
                            {subj?.name ?? 'General'} · <span className="font-mono-num">{ex.examDate}</span>
                          </div>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <span
                            className="text-xs font-mono-num font-semibold"
                            style={{ color: daysLeft <= 7 ? 'var(--status-warning)' : 'var(--accent)' }}
                          >
                            {daysLeft >= 0 ? `${daysLeft}d` : 'Past'}
                          </span>
                          <button
                            type="button"
                            onClick={() => void db.studyExams.delete(ex.id)}
                            className="p-1 cursor-pointer"
                            style={{ color: 'var(--text-muted)' }}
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

            {/* Spaced Repetition Due Queue */}
            {dueRevisions.length > 0 && (
              <div className="space-y-2">
                <div className="text-xs font-medium" style={{ color: 'var(--accent)' }}>
                  Due for Spaced Review ({dueRevisions.length})
                </div>
                <div className="surface-card rounded-2xl divide-y overflow-hidden" style={{ borderColor: 'var(--border-hairline)' }}>
                  {dueRevisions.slice(0, 6).map((t) => (
                    <div key={t.id} className="p-3.5 space-y-2">
                      <div className="text-sm font-medium" style={{ color: 'var(--text-primary)' }}>
                        {t.title}
                      </div>
                      <div className="flex items-center gap-1">
                        {([1, 2, 3, 4, 5] as const).map((score) => (
                          <button
                            key={score}
                            type="button"
                            onClick={() => void handleSpacedReview(t, score)}
                            className="flex-1 py-1.5 rounded-lg surface-subtle text-xs font-mono-num hover:opacity-80 cursor-pointer"
                          >
                            {score}
                          </button>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Right Column: Chapters & Topics for Active Subject */}
          <div className="lg:col-span-8 space-y-4">
            {activeSubject && (
              <>
                <div className="surface-card rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <h2 className="text-lg font-semibold" style={{ color: 'var(--text-primary)' }}>
                      {activeSubject.name}
                    </h2>
                    <div className="text-xs font-mono-num mt-0.5" style={{ color: 'var(--text-muted)' }}>
                      Weekly target: {formatDurationMinutes(activeSubject.weeklyTargetMinutes)} · Logged:{' '}
                      {formatDurationMinutes(subjectMinutesMap.get(activeSubject.id) ?? 0)}
                    </div>
                  </div>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={newChapterTitle}
                      onChange={(e) => setNewChapterTitle(e.target.value)}
                      placeholder="New chapter name..."
                      className="px-3 py-2 text-sm flex-1 sm:w-52"
                    />
                    <GlassButton variant="primary" size="sm" onClick={() => void handleAddChapter()}>
                      Add Chapter
                    </GlassButton>
                  </div>
                </div>

                {subjectChapters.length === 0 ? (
                  <div className="surface-card rounded-2xl p-6 text-sm text-center" style={{ color: 'var(--text-muted)' }}>
                    Add your first syllabus chapter above to track lectures, practice, homework, and spaced repetition.
                  </div>
                ) : (
                  <div className="space-y-4">
                    {subjectChapters.map((ch) => {
                      const chTopics = topics.filter((t) => t.chapterId === ch.id);
                      return (
                        <div key={ch.id} className="surface-card rounded-2xl p-4 space-y-3">
                          <div className="flex items-center justify-between gap-2">
                            <h3 className="text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
                              {ch.title}
                            </h3>
                            <button
                              type="button"
                              onClick={async () => {
                                await db.studyTopics.where('chapterId').equals(ch.id).delete();
                                await db.studyChapters.delete(ch.id);
                              }}
                              className="p-1.5 cursor-pointer"
                              style={{ color: 'var(--text-muted)' }}
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>

                          <div className="flex gap-2">
                            <input
                              type="text"
                              value={newTopicByChapter[ch.id] ?? ''}
                              onChange={(e) =>
                                setNewTopicByChapter((prev) => ({ ...prev, [ch.id]: e.target.value }))
                              }
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                  e.preventDefault();
                                  void handleAddTopic(ch.id);
                                }
                              }}
                              placeholder="Add topic..."
                              className="flex-1 px-3 py-1.5 text-xs"
                            />
                            <GlassButton variant="subtle" size="sm" onClick={() => void handleAddTopic(ch.id)}>
                              Add Topic
                            </GlassButton>
                          </div>

                          {chTopics.length > 0 && (
                            <div className="divide-y" style={{ borderColor: 'var(--border-hairline)' }}>
                              {chTopics.map((topic) => (
                                <div key={topic.id} className="py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                                  <div className="min-w-0">
                                    <div className="text-sm font-medium" style={{ color: 'var(--text-primary)' }}>
                                      {topic.title}
                                    </div>
                                    <div className="text-xs mt-0.5 flex flex-wrap items-center gap-2" style={{ color: 'var(--text-muted)' }}>
                                      <button
                                        type="button"
                                        onClick={() =>
                                          void db.studyTopics.update(topic.id, {
                                            lectureCompleted: !topic.lectureCompleted,
                                          })
                                        }
                                        className="inline-flex items-center gap-1 cursor-pointer"
                                        style={{
                                          color: topic.lectureCompleted ? 'var(--status-success)' : 'var(--text-muted)',
                                        }}
                                      >
                                        <CheckCircle2 className="w-3.5 h-3.5" /> Lecture
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() =>
                                          void db.studyTopics.update(topic.id, {
                                            practiceCompleted: !topic.practiceCompleted,
                                          })
                                        }
                                        className="inline-flex items-center gap-1 cursor-pointer"
                                        style={{
                                          color: topic.practiceCompleted ? 'var(--status-success)' : 'var(--text-muted)',
                                        }}
                                      >
                                        <CheckCircle2 className="w-3.5 h-3.5" /> Practice
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() =>
                                          void db.studyTopics.update(topic.id, {
                                            homeworkCompleted: !topic.homeworkCompleted,
                                          })
                                        }
                                        className="inline-flex items-center gap-1 cursor-pointer"
                                        style={{
                                          color: topic.homeworkCompleted ? 'var(--status-success)' : 'var(--text-muted)',
                                        }}
                                      >
                                        <CheckCircle2 className="w-3.5 h-3.5" /> Homework
                                      </button>
                                      {topic.nextReviewDate && (
                                        <span className="font-mono-num">· Next review {topic.nextReviewDate}</span>
                                      )}
                                    </div>
                                  </div>

                                  <div className="flex items-center gap-1.5 shrink-0">
                                    <button
                                      type="button"
                                      onClick={() => void handleSpacedReview(topic, 4)}
                                      className="px-2.5 py-1.5 rounded-lg surface-subtle text-xs inline-flex items-center gap-1 cursor-pointer"
                                      style={{ color: 'var(--accent)' }}
                                    >
                                      <RefreshCw className="w-3 h-3" /> Reviewed
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => void sendTopicToAdaptiveTasks(topic)}
                                      className="px-2.5 py-1.5 rounded-lg surface-subtle text-xs inline-flex items-center gap-1 cursor-pointer"
                                      style={{ color: 'var(--text-secondary)' }}
                                    >
                                      <Calendar className="w-3 h-3" /> Schedule
                                    </button>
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
              </>
            )}
          </div>
        </div>
      )}

      {/* Modals */}
      <BottomSheet
        open={subjectModal}
        onClose={() => setSubjectModal(false)}
        title="New Study Subject"
        footer={
          <>
            <GlassButton variant="subtle" onClick={() => setSubjectModal(false)}>
              Cancel
            </GlassButton>
            <GlassButton variant="primary" type="submit" form="subj-form">
              Create Subject
            </GlassButton>
          </>
        }
      >
        <form id="subj-form" onSubmit={handleCreateSubject} className="space-y-4">
          <div>
            <label className="block text-xs font-medium mb-1" style={{ color: 'var(--text-secondary)' }}>
              Subject Name
            </label>
            <input
              type="text"
              required
              autoFocus
              value={subjName}
              onChange={(e) => setSubjName(e.target.value)}
              placeholder="e.g., Data Structures, Constitutional Law"
              className="w-full px-3.5 py-2.5 text-sm"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1" style={{ color: 'var(--text-secondary)' }}>
                Code (optional)
              </label>
              <input
                type="text"
                value={subjCode}
                onChange={(e) => setSubjCode(e.target.value)}
                placeholder="CS 301"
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
                value={subjTargetMin}
                onChange={(e) => setSubjTargetMin(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm font-mono-num"
              />
            </div>
          </div>
        </form>
      </BottomSheet>

      <BottomSheet
        open={examModal}
        onClose={() => setExamModal(false)}
        title="Add Examination"
        footer={
          <>
            <GlassButton variant="subtle" onClick={() => setExamModal(false)}>
              Cancel
            </GlassButton>
            <GlassButton
              variant="primary"
              onClick={async () => {
                if (!activeSubject || !examTitle.trim()) return;
                await db.studyExams.put({
                  id: generateId('exam'),
                  subjectId: activeSubject.id,
                  title: examTitle.trim(),
                  examDate,
                  syllabusNotes: examSyllabus.trim(),
                  targetHours: 10,
                  createdAt: new Date().toISOString(),
                });
                setExamTitle('');
                setExamSyllabus('');
                setExamModal(false);
                pushToast({ title: 'Exam added to countdown' });
              }}
            >
              Save Exam
            </GlassButton>
          </>
        }
      >
        <div className="space-y-4">
          <div>
            <label className="block text-xs font-medium mb-1" style={{ color: 'var(--text-secondary)' }}>
              Exam Title
            </label>
            <input
              type="text"
              value={examTitle}
              onChange={(e) => setExamTitle(e.target.value)}
              placeholder="e.g., Midterm Exam"
              className="w-full px-3.5 py-2.5 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium mb-1" style={{ color: 'var(--text-secondary)' }}>
              Exam Date
            </label>
            <input
              type="date"
              value={examDate}
              onChange={(e) => setExamDate(e.target.value)}
              className="w-full px-3 py-2 text-sm font-mono-num"
            />
          </div>
          <div>
            <label className="block text-xs font-medium mb-1" style={{ color: 'var(--text-secondary)' }}>
              Syllabus Scope (optional)
            </label>
            <textarea
              rows={2}
              value={examSyllabus}
              onChange={(e) => setExamSyllabus(e.target.value)}
              placeholder="Chapters covered..."
              className="w-full px-3.5 py-2 text-sm resize-none"
            />
          </div>
        </div>
      </BottomSheet>

      <BottomSheet
        open={logModal}
        onClose={() => setLogModal(false)}
        title={`Log Study Time${activeSubject ? ` — ${activeSubject.name}` : ''}`}
        footer={
          <>
            <GlassButton variant="subtle" onClick={() => setLogModal(false)}>
              Cancel
            </GlassButton>
            <GlassButton
              variant="primary"
              onClick={async () => {
                if (!activeSubject) return;
                await db.studySessionLogs.put({
                  id: generateId('slog'),
                  subjectId: activeSubject.id,
                  sessionType: logType,
                  durationMinutes: Math.max(5, logMinutes),
                  date: today,
                  notes: logNotes.trim(),
                  createdAt: new Date().toISOString(),
                });
                setLogNotes('');
                setLogModal(false);
                pushToast({ title: 'Study session logged' });
              }}
            >
              Log Session
            </GlassButton>
          </>
        }
      >
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1" style={{ color: 'var(--text-secondary)' }}>
                Activity Type
              </label>
              <select
                value={logType}
                onChange={(e) =>
                  setLogType(e.target.value as 'lecture' | 'revision' | 'practice' | 'homework')
                }
                className="w-full px-3 py-2 text-sm"
              >
                <option value="lecture">Lecture</option>
                <option value="revision">Revision</option>
                <option value="practice">Practice</option>
                <option value="homework">Homework</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1" style={{ color: 'var(--text-secondary)' }}>
                Duration (min)
              </label>
              <input
                type="number"
                min={5}
                max={480}
                value={logMinutes}
                onChange={(e) => setLogMinutes(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm font-mono-num"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium mb-1" style={{ color: 'var(--text-secondary)' }}>
              Notes (optional)
            </label>
            <textarea
              rows={2}
              value={logNotes}
              onChange={(e) => setLogNotes(e.target.value)}
              className="w-full px-3.5 py-2 text-sm resize-none"
            />
          </div>
        </div>
      </BottomSheet>
    </div>
  );
};
