import type { AmbientSoundType } from '../domain/types';
import type {
  AlarmService,
  BackgroundTaskService,
  HapticService,
  LocalNotificationRequest,
  NavigationBarService,
  NotificationCapabilityInfo,
  NotificationService,
  PlatformServices,
  StatusBarService,
  StorageService,
  SystemThemeService,
} from './interfaces';

const webNotificationService: NotificationService = {
  getCapabilities(): NotificationCapabilityInfo {
    const supported = typeof window !== 'undefined' && 'Notification' in window;
    return {
      runtime: 'web',
      supported,
      permission: supported ? Notification.permission : 'unsupported',
      supportsGuaranteedNativeAlarms: false,
      note: supported
        ? 'Browser notifications work while the browser is running. Guaranteed exact wake-up alarms and device-boot rescheduling require the native Android Capacitor build (AlarmManager + WorkManager).'
        : 'This browser does not support Web Notifications. In-app reminders remain active inside LifeOS.',
    };
  },

  async requestPermission() {
    if (typeof window === 'undefined' || !('Notification' in window)) return 'unsupported';
    try {
      return await Notification.requestPermission();
    } catch {
      return 'denied';
    }
  },

  async sendNow(req: LocalNotificationRequest): Promise<boolean> {
    if (typeof window === 'undefined' || !('Notification' in window)) return false;
    if (Notification.permission !== 'granted') return false;
    try {
      new Notification(req.title, {
        body: req.body,
        tag: req.tag ?? req.id,
        icon: '/pwa-192x192.png',
      });
      return true;
    } catch {
      return false;
    }
  },
};

const webAlarmService: AlarmService = {
  isNativeAlarmSupported: () => false,
  async scheduleExactAlarm(_id, _triggerAtEpochMs, _label) {
    return {
      scheduled: false,
      note: 'Exact background alarms require Android AlarmManager via Capacitor native plugin.',
    };
  },
  async cancelAlarm() {
    // No-op on web runtime
  },
};

const webHapticService: HapticService = {
  impact(style = 'light') {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      const ms = style === 'heavy' ? 24 : style === 'medium' ? 14 : 8;
      try {
        navigator.vibrate(ms);
      } catch {
        // Ignore if blocked by browser autoplay/gesture policy
      }
    }
  },
  notification(type = 'success') {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      const pattern = type === 'error' ? [20, 40, 20] : type === 'warning' ? [18, 30] : [10, 20, 10];
      try {
        navigator.vibrate(pattern);
      } catch {
        // Ignore
      }
    }
  },
};

const webBackgroundTaskService: BackgroundTaskService = {
  isSupported: () => false,
  async registerPeriodicSync() {
    return false;
  },
};

const webStorageService: StorageService = {
  async getItem(key) {
    try {
      return localStorage.getItem(key);
    } catch {
      return null;
    }
  },
  async setItem(key, value) {
    try {
      localStorage.setItem(key, value);
    } catch {
      // Ignore quota errors
    }
  },
  async removeItem(key) {
    try {
      localStorage.removeItem(key);
    } catch {
      // Ignore
    }
  },
};

const webStatusBarService: StatusBarService = {
  async syncTheme(backgroundHex) {
    if (typeof document === 'undefined') return;
    let meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
    if (!meta) {
      meta = document.createElement('meta');
      meta.name = 'theme-color';
      document.head.appendChild(meta);
    }
    meta.content = backgroundHex;
  },
};

const webNavigationBarService: NavigationBarService = {
  async syncTheme(_backgroundHex, _isDarkIcons) {
    // Web browsers synchronize chrome via theme-color; Capacitor Android plugin overrides this natively.
  },
};

const webSystemThemeService: SystemThemeService = {
  prefersDark() {
    if (typeof window === 'undefined' || !window.matchMedia) return false;
    return window.matchMedia('(prefers-color-scheme: dark)').matches;
  },
  subscribe(listener) {
    if (typeof window === 'undefined' || !window.matchMedia) return () => {};
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const handler = (e: MediaQueryListEvent) => listener(e.matches);
    mq.addEventListener('change', handler);
    return () => mq.removeEventListener('change', handler);
  },
};

export const platformServices: PlatformServices = {
  runtime: 'web',
  notifications: webNotificationService,
  alarms: webAlarmService,
  haptics: webHapticService,
  backgroundTasks: webBackgroundTaskService,
  storage: webStorageService,
  statusBar: webStatusBarService,
  navigationBar: webNavigationBarService,
  systemTheme: webSystemThemeService,
};

/**
 * Offline Web Audio ambient sound generator (Rain, Brown Noise, Soft Wind, Chime).
 * Works 100% offline with zero external media URLs.
 */
class AmbientAudioEngine {
  private ctx: AudioContext | null = null;
  private source: AudioBufferSourceNode | null = null;
  private gain: GainNode | null = null;
  private currentType: AmbientSoundType = 'none';

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    return this.ctx;
  }

  start(type: AmbientSoundType, volume = 0.25) {
    this.stop();
    this.currentType = type;
    if (type === 'none') return;

    const ctx = this.ensureContext();
    if (!ctx) return;

    const bufferSize = ctx.sampleRate * 3;
    const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = buffer.getChannelData(0);

    let lastOut = 0;
    for (let i = 0; i < bufferSize; i++) {
      const white = Math.random() * 2 - 1;
      if (type === 'brown_noise') {
        lastOut = (lastOut + 0.02 * white) / 1.02;
        data[i] = lastOut * 3.2;
      } else if (type === 'rain') {
        lastOut = (lastOut + 0.08 * white) / 1.08;
        data[i] = lastOut * 1.6 + white * 0.08;
      } else {
        // soft_wind
        const mod = 0.65 + 0.35 * Math.sin((i / bufferSize) * Math.PI * 2);
        lastOut = (lastOut + 0.04 * white) / 1.04;
        data[i] = lastOut * 2.2 * mod;
      }
    }

    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.loop = true;

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = type === 'rain' ? 1400 : type === 'soft_wind' ? 600 : 420;

    const gain = ctx.createGain();
    gain.gain.value = Math.max(0, Math.min(1, volume));

    src.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    src.start();

    this.source = src;
    this.gain = gain;
  }

  setVolume(volume: number) {
    if (this.gain) {
      this.gain.gain.value = Math.max(0, Math.min(1, volume));
    }
  }

  stop() {
    if (this.source) {
      try {
        this.source.stop();
        this.source.disconnect();
      } catch {
        // Ignore already stopped
      }
      this.source = null;
    }
    if (this.gain) {
      try {
        this.gain.disconnect();
      } catch {
        // Ignore
      }
      this.gain = null;
    }
    this.currentType = 'none';
  }

  playCompletionChime() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const freqs = [523.25, 659.25, 783.99];
    freqs.forEach((f, idx) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = f;
      g.gain.setValueAtTime(0.001, now + idx * 0.14);
      g.gain.exponentialRampToValueAtTime(0.12, now + idx * 0.14 + 0.04);
      g.gain.exponentialRampToValueAtTime(0.0001, now + idx * 0.14 + 0.9);
      osc.connect(g);
      g.connect(ctx.destination);
      osc.start(now + idx * 0.14);
      osc.stop(now + idx * 0.14 + 0.95);
    });
  }

  getActiveType() {
    return this.currentType;
  }
}

export const ambientAudio = new AmbientAudioEngine();
