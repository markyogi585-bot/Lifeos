export type PlatformRuntime = 'web' | 'capacitor-android' | 'capacitor-ios';

export interface NotificationCapabilityInfo {
  runtime: PlatformRuntime;
  supported: boolean;
  permission: 'granted' | 'denied' | 'default' | 'unsupported';
  supportsGuaranteedNativeAlarms: boolean;
  note: string;
}

export interface LocalNotificationRequest {
  id: string;
  title: string;
  body: string;
  tag?: string;
}

export interface NotificationService {
  getCapabilities(): NotificationCapabilityInfo;
  requestPermission(): Promise<'granted' | 'denied' | 'default' | 'unsupported'>;
  sendNow(req: LocalNotificationRequest): Promise<boolean>;
}

export interface AlarmService {
  isNativeAlarmSupported(): boolean;
  scheduleExactAlarm(id: string, triggerAtEpochMs: number, label: string): Promise<{ scheduled: boolean; note: string }>;
  cancelAlarm(id: string): Promise<void>;
}

export interface HapticService {
  impact(style?: 'light' | 'medium' | 'heavy'): void;
  notification(type?: 'success' | 'warning' | 'error'): void;
}

export interface BackgroundTaskService {
  isSupported(): boolean;
  registerPeriodicSync(taskName: string, intervalMinutes: number): Promise<boolean>;
}

export interface StorageService {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
  removeItem(key: string): Promise<void>;
}

export interface StatusBarService {
  syncTheme(backgroundHex: string, isDarkText: boolean): Promise<void>;
}

export interface NavigationBarService {
  syncTheme(backgroundHex: string, isDarkIcons: boolean): Promise<void>;
}

export interface SystemThemeService {
  prefersDark(): boolean;
  subscribe(listener: (isDark: boolean) => void): () => void;
}

export interface PlatformServices {
  runtime: PlatformRuntime;
  notifications: NotificationService;
  alarms: AlarmService;
  haptics: HapticService;
  backgroundTasks: BackgroundTaskService;
  storage: StorageService;
  statusBar: StatusBarService;
  navigationBar: NavigationBarService;
  systemTheme: SystemThemeService;
}
