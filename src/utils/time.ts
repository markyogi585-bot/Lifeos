import { format, parseISO, isValid, differenceInCalendarDays, addDays } from 'date-fns';

export function generateId(prefix = 'id'): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}_${crypto.randomUUID()}`;
  }
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 9)}`;
}

export function getTodayDateStr(now = new Date()): string {
  return format(now, 'yyyy-MM-dd');
}

export function getCurrentMinutesOfDay(now = new Date()): number {
  return now.getHours() * 60 + now.getMinutes();
}

export function formatMinutesToTime(minutes: number, use24Hour = false): string {
  const normalized = ((Math.round(minutes) % 1440) + 1440) % 1440;
  const h = Math.floor(normalized / 60);
  const m = normalized % 60;
  if (use24Hour) {
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
  }
  const suffix = h >= 12 ? 'PM' : 'AM';
  const displayH = h % 12 === 0 ? 12 : h % 12;
  return `${displayH}:${String(m).padStart(2, '0')} ${suffix}`;
}

export function formatMinutesToHHMM(minutes: number): string {
  const normalized = ((Math.round(minutes) % 1440) + 1440) % 1440;
  const h = Math.floor(normalized / 60);
  const m = normalized % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export function parseHHMMToMinutes(value: string): number {
  const [hRaw, mRaw] = value.split(':');
  const h = Number.parseInt(hRaw ?? '0', 10);
  const m = Number.parseInt(mRaw ?? '0', 10);
  if (Number.isNaN(h) || Number.isNaN(m)) return 0;
  return Math.max(0, Math.min(1439, h * 60 + m));
}

export function formatDurationMinutes(minutes: number): string {
  const rounded = Math.max(0, Math.round(minutes));
  const h = Math.floor(rounded / 60);
  const m = rounded % 60;
  if (h === 0) return `${m}m`;
  if (m === 0) return `${h}h`;
  return `${h}h ${m}m`;
}

export function formatSecondsClock(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  if (hrs > 0) {
    return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function safeFormatDate(dateStr: string | undefined, pattern = 'MMM d, yyyy'): string {
  if (!dateStr) return '';
  const d = parseISO(dateStr);
  return isValid(d) ? format(d, pattern) : dateStr;
}

export function daysUntilDate(targetDateStr: string, referenceDateStr = getTodayDateStr()): number {
  const target = parseISO(targetDateStr);
  const ref = parseISO(referenceDateStr);
  if (!isValid(target) || !isValid(ref)) return 0;
  return differenceInCalendarDays(target, ref);
}

export function addDaysToDateStr(dateStr: string, days: number): string {
  const d = parseISO(dateStr);
  if (!isValid(d)) return dateStr;
  return format(addDays(d, days), 'yyyy-MM-dd');
}

export function computeSleepDurationMinutes(bedMin: number, wakeMin: number): number {
  if (wakeMin >= bedMin) {
    return wakeMin - bedMin;
  }
  return 1440 - bedMin + wakeMin;
}

export const WEEKDAY_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;
export const WEEKDAY_FULL = [
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
] as const;
