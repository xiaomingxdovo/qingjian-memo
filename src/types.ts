export type Priority = "none" | "low" | "medium" | "high" | "urgent";
export type EntryKind = "todo" | "note";
export type MainModule = "todos" | "notes";
export type RecurrenceFrequency = "none" | "daily" | "monthly" | "yearly";

export interface RecurrenceRule {
  frequency: RecurrenceFrequency;
  month: number;
  day: number;
  hour: number;
  minute: number;
}

export type SortMode =
  | "manual"
  | "priority"
  | "created-desc"
  | "created-asc"
  | "target-asc";

export type StartupView = "restore" | "main" | "floating" | "both";
export type CompletedRetention =
  | "never"
  | "1-hour"
  | "1-day"
  | "3-days"
  | "7-days"
  | "30-days"
  | "90-days";

export interface MemoNote {
  id: string;
  kind: EntryKind;
  title: string;
  content: string;
  createdAt: string;
  targetAt: string;
  recurrence: RecurrenceRule;
  recurrenceNextAt: string;
  priority: Priority;
  color: string;
  showInNotification: boolean;
  order: number;
  updatedAt: string;
  completedAt: string;
  deletedAt: string;
}

export interface CloudSettings {
  repositoryUrl: string;
  branch: string;
  filePath: string;
  token: string;
  passphrase: string;
  autoSync: boolean;
  syncIntervalSeconds: number;
}

export interface AppSettings {
  sortMode: SortMode;
  activeModule: MainModule;
  storageMode: "local" | "cloud";
  noteTitleSize: number;
  noteContentSize: number;
  floatingBackgroundOpacity: number;
  floatingNoteOpacity: number;
  closeBehavior: "quit" | "tray";
  launchAtStartup: boolean;
  startupView: StartupView;
  completedRetention: CompletedRetention;
  cloud: CloudSettings;
}

export type FloatingAppearance = Pick<
  AppSettings,
  | "noteTitleSize"
  | "noteContentSize"
  | "floatingBackgroundOpacity"
  | "floatingNoteOpacity"
>;

export interface PersistedState {
  version: 1;
  notes: MemoNote[];
  settings: AppSettings;
}

export type SyncState = "idle" | "syncing" | "synced" | "offline" | "error";

declare global {
  interface Window {
    memoDesktop?: {
      platform: string;
      toggleFloatingWindow: () => Promise<boolean>;
      showMainWindow: () => Promise<boolean>;
      closeFloatingWindow: () => Promise<boolean>;
      setFloatingAlwaysOnTop: (value: boolean) => Promise<boolean>;
      getFloatingAlwaysOnTop: () => Promise<boolean>;
      previewFloatingAppearance: (value: FloatingAppearance) => void;
      onFloatingAppearancePreview: (
        callback: (value: FloatingAppearance) => void
      ) => void;
      offFloatingAppearancePreview: () => void;
      setCloseBehavior: (value: AppSettings["closeBehavior"]) => Promise<boolean>;
      setStartupSettings: (value: {
        launchAtStartup: boolean;
        startupView: StartupView;
      }) => Promise<boolean>;
      notifyMemoStateChanged: () => void;
      onMemoStateChanged: (callback: () => void) => void;
      offMemoStateChanged: () => void;
      getCloudSecrets: () => Promise<Pick<CloudSettings, "token" | "passphrase">>;
      setCloudSecrets: (
        secrets: Pick<CloudSettings, "token" | "passphrase">
      ) => Promise<boolean>;
      openExternal: (url: string) => Promise<boolean>;
      minimize: () => Promise<void>;
      beginWindowDrag: (screenX: number, screenY: number) => void;
      moveWindowToCursor: (screenX: number, screenY: number) => void;
      endWindowDrag: () => void;
      toggleMaximize: () => Promise<boolean>;
      getMaximized: () => Promise<boolean>;
      onMaximizedChanged: (callback: (value: boolean) => void) => void;
      offMaximizedChanged: () => void;
      close: () => Promise<void>;
    };
  }
}
