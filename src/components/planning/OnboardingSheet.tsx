import React, { useEffect, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Plus, Trash2 } from 'lucide-react';
import { createDefaultProfile, db } from '../../db/lifeosDb';
import type { FixedCommitmentTemplate, SchedulingMode } from '../../domain/types';
import { useAppUIStore } from '../../store/appStore';
import { platformServices } from '../../platform/webAdapters';
import {
  formatMinutesToHHMM,
  generateId,
  parseHHMMToMinutes,
  WEEKDAY_SHORT,
} from '../../utils/time';
import { BottomSheet } from '../ui/BottomSheet';
import { AnimatedToggle, GlassButton, SegmentedControl } from '../ui/GlassControls';

export const OnboardingSheet: React.FC = () => {
  const { onboardingOpen, setOnboardingOpen, pushToast } = useAppUIStore();
  const profile = useLiveQuery(() => db.profile.get('primary'));

  const [name, setName] = useState('');
  const [timezone, setTimezone] = useState('');
  const [preferredWakeMin, setPreferredWakeMin] = useState(420);
  const [preferredBedMin, setPreferredBedMin] = useState(1380);
  const [availableDailyHours, setAvailableDailyHours] = useState(8);
  const [defaultSchedulingMode, setDefaultSchedulingMode] = useState<SchedulingMode>('hybrid');
  const [personalGoalSummary, setPersonalGoalSummary] = useState('');
  const [notificationsEnabled, setNotificationsEnabled] = useState(false);
  const [commitments, setCommitments] = useState<FixedCommitmentTemplate[]>([]);
  const [newCommitTitle, setNewCommitTitle] = useState('');
  const [newCommitStart, setNewCommitStart] = useState(540);
  const [newCommitEnd, setNewCommitEnd] = useState(660);

  useEffect(() => {
    if (!onboardingOpen) return;
    const p = profile ?? createDefaultProfile();
    setName(p.name);
    setTimezone(p.timezone);
    setPreferredWakeMin(p.preferredWakeMin);
    setPreferredBedMin(p.preferredBedMin);
    setAvailableDailyHours(p.availableDailyHours);
    setDefaultSchedulingMode(p.defaultSchedulingMode);
    setPersonalGoalSummary(p.personalGoalSummary);
    setNotificationsEnabled(p.notificationPreferences.enabled);
    setCommitments(p.fixedCommitments);
  }, [onboardingOpen, profile]);

  const addCommitment = () => {
    const trimmed = newCommitTitle.trim();
    if (!trimmed) return;
    setCommitments((prev) => [
      ...prev,
      {
        id: generateId('fc'),
        title: trimmed,
        startMin: newCommitStart,
        endMin: Math.max(newCommitStart + 15, newCommitEnd),
        daysOfWeek: [1, 2, 3, 4, 5],
      },
    ]);
    setNewCommitTitle('');
  };

  const handleSave = async () => {
    const base = profile ?? createDefaultProfile();
    const now = new Date().toISOString();

    if (notificationsEnabled) {
      await platformServices.notifications.requestPermission();
    }

    await db.profile.put({
      ...base,
      name: name.trim(),
      timezone: timezone.trim() || base.timezone,
      preferredWakeMin,
      preferredBedMin,
      availableDailyHours: Math.max(1, Math.min(20, availableDailyHours)),
      defaultSchedulingMode,
      personalGoalSummary: personalGoalSummary.trim(),
      fixedCommitments: commitments,
      notificationPreferences: {
        ...base.notificationPreferences,
        enabled: notificationsEnabled,
      },
      onboardingCompleted: true,
      updatedAt: now,
    });

    // If user added fixed commitments and has no timetable yet, create a real user-configured timetable for them
    if (commitments.length > 0) {
      const existingTtCount = await db.timetables.count();
      if (existingTtCount === 0) {
        const ttId = generateId('tt');
        await db.timetables.put({
          id: ttId,
          name: 'My Routine',
          description: 'Created from your fixed commitments',
          kind: 'weekly',
          isTemplate: false,
          assignedWeekdays: [0, 1, 2, 3, 4, 5, 6],
          isDefault: true,
          createdAt: now,
          updatedAt: now,
        });
        for (const fc of commitments) {
          for (const dow of fc.daysOfWeek) {
            await db.timetableBlocks.put({
              id: generateId('blk'),
              timetableId: ttId,
              title: fc.title,
              dayOfWeek: dow,
              startMin: fc.startMin,
              endMin: fc.endMin,
              blockType: 'fixed',
              priority: 'high',
              allowShorten: false,
            });
          }
        }
      }
    }

    pushToast({ title: 'Personal setup saved', description: 'Every preference remains editable in Profile.' });
    setOnboardingOpen(false);
  };

  return (
    <BottomSheet
      open={onboardingOpen}
      onClose={() => setOnboardingOpen(false)}
      title="Configure Your LifeOS"
      subtitle="Optional personal baseline — every setting stays editable anytime."
      maxWidthClass="md:max-w-2xl"
      footer={
        <>
          <GlassButton
            variant="subtle"
            onClick={async () => {
              const base = profile ?? createDefaultProfile();
              await db.profile.put({ ...base, onboardingDismissed: true, updatedAt: new Date().toISOString() });
              setOnboardingOpen(false);
            }}
          >
            Skip for now
          </GlassButton>
          <GlassButton variant="primary" onClick={() => void handleSave()}>
            Save Setup
          </GlassButton>
        </>
      }
    >
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div>
          <label className="block text-xs font-medium mb-1" style={{ color: 'var(--text-secondary)' }}>
            Your Name
          </label>
          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Optional"
            className="w-full px-3.5 py-2 text-sm"
          />
        </div>
        <div>
          <label className="block text-xs font-medium mb-1" style={{ color: 'var(--text-secondary)' }}>
            Time Zone
          </label>
          <input
            type="text"
            value={timezone}
            onChange={(e) => setTimezone(e.target.value)}
            className="w-full px-3.5 py-2 text-sm"
          />
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div>
          <label className="block text-xs font-medium mb-1" style={{ color: 'var(--text-secondary)' }}>
            Preferred Wake-Up
          </label>
          <input
            type="time"
            value={formatMinutesToHHMM(preferredWakeMin)}
            onChange={(e) => setPreferredWakeMin(parseHHMMToMinutes(e.target.value))}
            className="w-full px-3 py-2 text-sm font-mono-num"
          />
        </div>
        <div>
          <label className="block text-xs font-medium mb-1" style={{ color: 'var(--text-secondary)' }}>
            Preferred Bedtime
          </label>
          <input
            type="time"
            value={formatMinutesToHHMM(preferredBedMin)}
            onChange={(e) => setPreferredBedMin(parseHHMMToMinutes(e.target.value))}
            className="w-full px-3 py-2 text-sm font-mono-num"
          />
        </div>
        <div>
          <label className="block text-xs font-medium mb-1" style={{ color: 'var(--text-secondary)' }}>
            Available Daily Hours
          </label>
          <input
            type="number"
            min={1}
            max={20}
            value={availableDailyHours}
            onChange={(e) => setAvailableDailyHours(Number(e.target.value))}
            className="w-full px-3 py-2 text-sm font-mono-num"
          />
        </div>
      </div>

      <div className="space-y-2">
        <label className="block text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
          Default Scheduling Style
        </label>
        <SegmentedControl
          layoutId="onboarding-mode"
          value={defaultSchedulingMode}
          onChange={setDefaultSchedulingMode}
          options={[
            { value: 'hybrid', label: 'Hybrid' },
            { value: 'flexible', label: 'Flexible' },
            { value: 'fixed', label: 'Fixed' },
          ]}
        />
      </div>

      {/* Fixed Commitments */}
      <div className="space-y-2">
        <label className="block text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
          Fixed Commitments (optional — e.g., classes, shifts, standing meetings)
        </label>
        <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
          <input
            type="text"
            value={newCommitTitle}
            onChange={(e) => setNewCommitTitle(e.target.value)}
            placeholder="Commitment title"
            className="sm:col-span-5 px-3 py-2 text-sm"
          />
          <input
            type="time"
            value={formatMinutesToHHMM(newCommitStart)}
            onChange={(e) => setNewCommitStart(parseHHMMToMinutes(e.target.value))}
            className="sm:col-span-3 px-2.5 py-2 text-sm font-mono-num"
          />
          <input
            type="time"
            value={formatMinutesToHHMM(newCommitEnd)}
            onChange={(e) => setNewCommitEnd(parseHHMMToMinutes(e.target.value))}
            className="sm:col-span-3 px-2.5 py-2 text-sm font-mono-num"
          />
          <button
            type="button"
            onClick={addCommitment}
            aria-label="Add fixed commitment"
            className="sm:col-span-1 min-h-[40px] rounded-xl flex items-center justify-center cursor-pointer"
            style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-fg)' }}
          >
            <Plus className="w-4 h-4" />
          </button>
        </div>

        {commitments.length > 0 && (
          <div className="space-y-1.5 pt-1">
            {commitments.map((fc) => (
              <div
                key={fc.id}
                className="surface-subtle rounded-xl px-3 py-2 flex items-center justify-between gap-2 text-xs"
              >
                <div className="min-w-0">
                  <span className="font-medium" style={{ color: 'var(--text-primary)' }}>
                    {fc.title}
                  </span>
                  <span className="mx-1.5" style={{ color: 'var(--text-muted)' }}>
                    ·
                  </span>
                  <span className="font-mono-num" style={{ color: 'var(--text-secondary)' }}>
                    {formatMinutesToHHMM(fc.startMin)}–{formatMinutesToHHMM(fc.endMin)}
                  </span>
                  <span className="mx-1.5" style={{ color: 'var(--text-muted)' }}>
                    ·
                  </span>
                  <span style={{ color: 'var(--text-muted)' }}>
                    {fc.daysOfWeek.map((d) => WEEKDAY_SHORT[d]).join(', ')}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setCommitments((prev) => prev.filter((c) => c.id !== fc.id))}
                  aria-label="Remove commitment"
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

      <div>
        <label className="block text-xs font-medium mb-1" style={{ color: 'var(--text-secondary)' }}>
          Personal Goals Focus (optional)
        </label>
        <textarea
          rows={2}
          value={personalGoalSummary}
          onChange={(e) => setPersonalGoalSummary(e.target.value)}
          placeholder="What matters most to you over the next few months?"
          className="w-full px-3.5 py-2 text-sm resize-none"
        />
      </div>

      <AnimatedToggle
        checked={notificationsEnabled}
        onChange={setNotificationsEnabled}
        label="Enable browser notifications"
        description="Reminders for tasks, focus completion, and habits while browser is open."
      />
    </BottomSheet>
  );
};
