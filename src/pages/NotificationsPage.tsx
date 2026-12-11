import React, { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { useNavigate } from 'react-router-dom';
import { Bell, Check, Clock, Info, RefreshCw, Trash2 } from 'lucide-react';
import { createDefaultProfile, db } from '../db/lifeosDb';
import type { AppNotification, NotificationPreferences } from '../domain/types';
import { platformServices } from '../platform/webAdapters';
import { useAppUIStore } from '../store/appStore';
import {
  formatMinutesToHHMM,
  generateId,
  parseHHMMToMinutes,
} from '../utils/time';
import { AnimatedToggle, EmptyState, GlassButton } from '../components/ui/GlassControls';

export const NotificationsPage: React.FC = () => {
  const navigate = useNavigate();
  const { pushToast, setReplanOpen } = useAppUIStore();

  const profile = useLiveQuery(() => db.profile.get('primary'));
  const notifications = useLiveQuery(
    () => db.notifications.orderBy('createdAt').reverse().toArray(),
    [],
    []
  );

  const [capabilities, setCapabilities] = useState(() =>
    platformServices.notifications.getCapabilities()
  );

  const prefs: NotificationPreferences =
    profile?.notificationPreferences ?? createDefaultProfile().notificationPreferences;

  const updatePrefs = async (patch: Partial<NotificationPreferences>) => {
    const base = profile ?? createDefaultProfile();
    await db.profile.put({
      ...base,
      notificationPreferences: {
        ...base.notificationPreferences,
        ...patch,
      },
      updatedAt: new Date().toISOString(),
    });
  };

  const handleRequestPermission = async () => {
    const res = await platformServices.notifications.requestPermission();
    setCapabilities(platformServices.notifications.getCapabilities());
    if (res === 'granted') {
      await updatePrefs({ enabled: true });
      pushToast({ title: 'Browser notifications enabled' });
    } else if (res === 'denied') {
      pushToast({
        title: 'Notification permission blocked',
        description: 'Enable notifications in your browser site settings if you want OS alerts.',
      });
    }
  };

  const handleSendTestReminder = async () => {
    const nowIso = new Date().toISOString();
    const id = generateId('notif');
    await db.notifications.put({
      id,
      type: 'daily_planning',
      title: 'Daily planning reminder',
      body: 'Review your active blocks or run an adaptive replan if your schedule shifted.',
      scheduledFor: nowIso,
      deliveredAt: nowIso,
      read: false,
      status: 'delivered',
      entityType: 'plan',
      createdAt: nowIso,
    });
    const delivered = await platformServices.notifications.sendNow({
      id,
      title: 'LifeOS — Daily Planning Reminder',
      body: 'Review your active blocks or adjust your remaining schedule.',
    });
    pushToast({
      title: delivered ? 'Browser & in-app reminder delivered' : 'In-app reminder recorded',
    });
  };

  const handleAction = async (
    notif: AppNotification,
    action: 'complete' | 'start' | 'snooze' | 'reschedule' | 'dismiss'
  ) => {
    if (action === 'complete') {
      await db.notifications.update(notif.id, { status: 'completed', read: true });
      if (notif.entityType === 'task' && notif.entityId) {
        await db.tasks.update(notif.entityId, {
          status: 'completed',
          completedAt: new Date().toISOString(),
        });
      }
      pushToast({ title: 'Marked complete' });
    } else if (action === 'start') {
      await db.notifications.update(notif.id, { read: true });
      navigate('/focus');
    } else if (action === 'snooze') {
      const snoozedFor = new Date(Date.now() + 15 * 60 * 1000).toISOString();
      await db.notifications.update(notif.id, {
        status: 'snoozed',
        scheduledFor: snoozedFor,
        read: true,
      });
      pushToast({ title: 'Snoozed for 15 minutes' });
    } else if (action === 'reschedule') {
      await db.notifications.update(notif.id, { read: true });
      setReplanOpen(true);
    } else {
      await db.notifications.update(notif.id, { status: 'dismissed', read: true });
    }
  };

  const visibleNotifications = notifications.filter((n) => n.status !== 'dismissed');

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-3xl font-display font-bold tracking-tight" style={{ color: 'var(--text-primary)' }}>
            Notifications
          </h1>
          <p className="text-sm mt-1" style={{ color: 'var(--text-secondary)' }}>
            Manage reminder timing, quiet hours, browser permissions, and persistent alert history.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {capabilities.supported && capabilities.permission !== 'granted' && (
            <GlassButton variant="primary" size="sm" onClick={() => void handleRequestPermission()}>
              Allow Browser Notifications
            </GlassButton>
          )}
          <GlassButton variant="subtle" size="sm" onClick={() => void handleSendTestReminder()}>
            Send Test Reminder
          </GlassButton>
        </div>
      </div>

      {/* Honest Platform Capability Notice */}
      <div className="surface-card rounded-2xl p-4 flex items-start gap-3">
        <Info className="w-4 h-4 mt-0.5 shrink-0" style={{ color: 'var(--accent)' }} />
        <div className="text-xs leading-relaxed space-y-1" style={{ color: 'var(--text-secondary)' }}>
          <div className="font-semibold" style={{ color: 'var(--text-primary)' }}>
            Web Runtime Permission: <span className="capitalize">{capabilities.permission}</span>
          </div>
          <p>{capabilities.note}</p>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Persistent In-App Notification Center */}
        <section className="lg:col-span-7 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold" style={{ color: 'var(--text-primary)' }}>
              Notification History ({visibleNotifications.length})
            </h2>
            {visibleNotifications.length > 0 && (
              <button
                type="button"
                onClick={async () => {
                  await Promise.all(
                    visibleNotifications.map((n) => db.notifications.update(n.id, { read: true }))
                  );
                }}
                className="text-xs font-medium cursor-pointer"
                style={{ color: 'var(--accent)' }}
              >
                Mark all read
              </button>
            )}
          </div>

          {visibleNotifications.length === 0 ? (
            <EmptyState
              icon={<Bell className="w-6 h-6" />}
              title="No notifications yet"
              description="Focus completions, task reminders, and schedule notifications will be recorded here with quick actions."
            />
          ) : (
            <div className="space-y-2.5">
              {visibleNotifications.map((n) => (
                <div
                  key={n.id}
                  className="surface-card rounded-2xl p-4 space-y-3"
                  style={{
                    borderColor: !n.read ? 'var(--accent-border)' : 'var(--border-hairline)',
                  }}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
                        {n.title}
                      </div>
                      <p className="text-xs mt-0.5" style={{ color: 'var(--text-secondary)' }}>
                        {n.body}
                      </p>
                      <div className="text-[11px] font-mono-num mt-1" style={{ color: 'var(--text-muted)' }}>
                        {n.type.replace('_', ' ')} · {n.status} · {n.createdAt.slice(0, 16).replace('T', ' ')}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleAction(n, 'dismiss')}
                      aria-label="Dismiss"
                      className="p-1.5 cursor-pointer"
                      style={{ color: 'var(--text-muted)' }}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    <GlassButton variant="subtle" size="sm" icon={<Check className="w-3.5 h-3.5" />} onClick={() => void handleAction(n, 'complete')}>
                      Complete
                    </GlassButton>
                    <GlassButton variant="subtle" size="sm" onClick={() => void handleAction(n, 'start')}>
                      Start
                    </GlassButton>
                    <GlassButton variant="subtle" size="sm" icon={<Clock className="w-3.5 h-3.5" />} onClick={() => void handleAction(n, 'snooze')}>
                      Snooze 15m
                    </GlassButton>
                    <GlassButton variant="subtle" size="sm" icon={<RefreshCw className="w-3.5 h-3.5" />} onClick={() => void handleAction(n, 'reschedule')}>
                      Reschedule
                    </GlassButton>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Reminder & Quiet Hours Preferences */}
        <section className="lg:col-span-5 surface-card rounded-2xl p-5 space-y-4">
          <h2 className="text-base font-semibold" style={{ color: 'var(--text-primary)' }}>
            Reminder Preferences
          </h2>

          <div>
            <label className="block text-xs font-medium mb-1" style={{ color: 'var(--text-secondary)' }}>
              Upcoming Task Lead Time (minutes)
            </label>
            <input
              type="number"
              min={0}
              max={120}
              value={prefs.upcomingTaskLeadMin}
              onChange={(e) => void updatePrefs({ upcomingTaskLeadMin: Number(e.target.value) })}
              className="w-full px-3 py-2 text-sm font-mono-num"
            />
          </div>

          <div className="divide-y" style={{ borderColor: 'var(--border-hairline)' }}>
            <AnimatedToggle
              checked={prefs.wakeUpReminder}
              onChange={(v) => void updatePrefs({ wakeUpReminder: v })}
              label="Wake-up reminders"
            />
            <AnimatedToggle
              checked={prefs.bedtimeReminder}
              onChange={(v) => void updatePrefs({ bedtimeReminder: v })}
              label="Bedtime wind-down reminders"
            />
            <AnimatedToggle
              checked={prefs.focusCompletionAlert}
              onChange={(v) => void updatePrefs({ focusCompletionAlert: v })}
              label="Focus completion alerts"
            />
            <AnimatedToggle
              checked={prefs.habitReminders}
              onChange={(v) => void updatePrefs({ habitReminders: v })}
              label="Habit reminders"
            />
            <AnimatedToggle
              checked={prefs.dailyPlanningReminder}
              onChange={(v) => void updatePrefs({ dailyPlanningReminder: v })}
              label="Daily planning reminders"
            />
            <AnimatedToggle
              checked={prefs.rescheduleSuggestions}
              onChange={(v) => void updatePrefs({ rescheduleSuggestions: v })}
              label="Rescheduling suggestions"
            />
            <AnimatedToggle
              checked={prefs.soundEnabled}
              onChange={(v) => void updatePrefs({ soundEnabled: v })}
              label="Notification sounds"
            />
            <AnimatedToggle
              checked={prefs.vibrationEnabled}
              onChange={(v) => void updatePrefs({ vibrationEnabled: v })}
              label="Haptic vibration"
            />
            <AnimatedToggle
              checked={prefs.quietHoursEnabled}
              onChange={(v) => void updatePrefs({ quietHoursEnabled: v })}
              label="Quiet hours"
              description="Silence non-urgent alerts overnight."
            />
          </div>

          {prefs.quietHoursEnabled && (
            <div className="grid grid-cols-2 gap-3 pt-1">
              <div>
                <label className="block text-xs font-medium mb-1" style={{ color: 'var(--text-secondary)' }}>
                  Quiet Start
                </label>
                <input
                  type="time"
                  value={formatMinutesToHHMM(prefs.quietStartMin)}
                  onChange={(e) => void updatePrefs({ quietStartMin: parseHHMMToMinutes(e.target.value) })}
                  className="w-full px-3 py-2 text-sm font-mono-num"
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1" style={{ color: 'var(--text-secondary)' }}>
                  Quiet End
                </label>
                <input
                  type="time"
                  value={formatMinutesToHHMM(prefs.quietEndMin)}
                  onChange={(e) => void updatePrefs({ quietEndMin: parseHHMMToMinutes(e.target.value) })}
                  className="w-full px-3 py-2 text-sm font-mono-num"
                />
              </div>
            </div>
          )}
        </section>
      </div>
    </div>
  );
};
