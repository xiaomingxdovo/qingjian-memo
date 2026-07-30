import type { AppSettings, MemoNote, PersistedState } from "../types";
import { normalizeRecurrence, recurrenceRuleFromDate } from "./notes";

export const STORAGE_KEY = "qingjian-memo-state-v1";

export const DEFAULT_SETTINGS: AppSettings = {
  sortMode: "manual",
  activeModule: "todos",
  storageMode: "local",
  noteTitleSize: 16,
  noteContentSize: 13,
  floatingBackgroundOpacity: 0.92,
  floatingNoteOpacity: 0.88,
  closeBehavior: "quit",
  launchAtStartup: false,
  startupView: "restore",
  completedRetention: "never",
  cloud: {
    repositoryUrl: "",
    branch: "main",
    filePath: "qingjian/memos.enc.json",
    token: "",
    passphrase: "",
    autoSync: true,
    syncIntervalSeconds: 30
  }
};

const EMPTY_STATE: PersistedState = {
  version: 1,
  notes: [],
  settings: DEFAULT_SETTINGS
};

function normalizeCloudSettings(value: unknown): AppSettings["cloud"] {
  if (!value || typeof value !== "object") {
    return { ...DEFAULT_SETTINGS.cloud };
  }
  const cloud = value as Partial<AppSettings["cloud"]>;
  return {
    repositoryUrl:
      typeof cloud.repositoryUrl === "string" ? cloud.repositoryUrl : "",
    branch: typeof cloud.branch === "string" && cloud.branch ? cloud.branch : "main",
    filePath:
      typeof cloud.filePath === "string" && cloud.filePath
        ? cloud.filePath
        : DEFAULT_SETTINGS.cloud.filePath,
    token: typeof cloud.token === "string" ? cloud.token : "",
    passphrase: typeof cloud.passphrase === "string" ? cloud.passphrase : "",
    autoSync: typeof cloud.autoSync === "boolean" ? cloud.autoSync : true,
    syncIntervalSeconds:
      typeof cloud.syncIntervalSeconds === "number" &&
      Number.isFinite(cloud.syncIntervalSeconds)
        ? Math.min(3600, Math.max(1, Math.round(cloud.syncIntervalSeconds)))
        : DEFAULT_SETTINGS.cloud.syncIntervalSeconds
  };
}

function withoutCloudSecrets(state: PersistedState): PersistedState {
  return {
    ...state,
    settings: {
      ...state.settings,
      cloud: {
        ...state.settings.cloud,
        token: "",
        passphrase: ""
      }
    }
  };
}

function normalizeOpacity(value: unknown, fallback: number): number {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    return fallback;
  }
  return Math.min(1, Math.max(0, value));
}

function normalizeFontSize(
  value: unknown,
  fallback: number,
  min: number,
  max: number
): number {
  if (typeof value !== "number" || !Number.isFinite(value)) return fallback;
  return Math.round(Math.min(max, Math.max(min, value)));
}

function normalizeNote(value: unknown): MemoNote | null {
  if (!value || typeof value !== "object") return null;
  const note = value as Partial<MemoNote>;
  if (
    typeof note.id !== "string" ||
    typeof note.title !== "string" ||
    typeof note.content !== "string" ||
    typeof note.createdAt !== "string" ||
    typeof note.targetAt !== "string" ||
    typeof note.color !== "string" ||
    typeof note.order !== "number" ||
    typeof note.updatedAt !== "string" ||
    typeof note.deletedAt !== "string"
  ) {
    return null;
  }
  const priority =
    note.priority === "low" ||
    note.priority === "medium" ||
    note.priority === "high" ||
    note.priority === "urgent"
      ? note.priority
      : "none";
  return {
    ...note,
    kind: note.kind === "note" ? "note" : "todo",
    recurrence:
      note.kind === "note"
        ? recurrenceRuleFromDate(
            "none",
            note.targetAt ? new Date(note.targetAt) : new Date()
          )
        : normalizeRecurrence(
            note.recurrence,
            note.targetAt ? new Date(note.targetAt) : new Date()
          ),
    recurrenceNextAt:
      note.kind !== "note" && typeof note.recurrenceNextAt === "string"
        ? note.recurrenceNextAt
        : "",
    priority,
    showInNotification:
      note.kind !== "note" && note.showInNotification === true,
    completedAt:
      typeof note.completedAt === "string" ? note.completedAt : ""
  } as MemoNote;
}

function normalizeNotes(values: unknown[]): MemoNote[] {
  return values
    .map(normalizeNote)
    .filter((note): note is MemoNote => note !== null);
}

function normalizeSettings(
  value: Partial<AppSettings> | undefined,
  cloud: AppSettings["cloud"],
  storageMode?: unknown
): AppSettings {
  const legacyOpacity = (value as { floatingOpacity?: unknown } | undefined)
    ?.floatingOpacity;
  return {
    ...DEFAULT_SETTINGS,
    ...(value ?? {}),
    storageMode:
      storageMode === "cloud" || storageMode === "local"
        ? storageMode
        : DEFAULT_SETTINGS.storageMode,
    activeModule: value?.activeModule === "notes" ? "notes" : "todos",
    noteTitleSize: normalizeFontSize(
      value?.noteTitleSize,
      DEFAULT_SETTINGS.noteTitleSize,
      13,
      24
    ),
    noteContentSize: normalizeFontSize(
      value?.noteContentSize,
      DEFAULT_SETTINGS.noteContentSize,
      11,
      20
    ),
    floatingBackgroundOpacity: normalizeOpacity(
      value?.floatingBackgroundOpacity ?? legacyOpacity,
      DEFAULT_SETTINGS.floatingBackgroundOpacity
    ),
    floatingNoteOpacity: normalizeOpacity(
      value?.floatingNoteOpacity,
      DEFAULT_SETTINGS.floatingNoteOpacity
    ),
    closeBehavior: value?.closeBehavior === "tray" ? "tray" : "quit",
    launchAtStartup: value?.launchAtStartup === true,
    startupView:
      value?.startupView === "main" ||
      value?.startupView === "floating" ||
      value?.startupView === "both"
        ? value.startupView
        : "restore",
    completedRetention:
      value?.completedRetention === "1-hour" ||
      value?.completedRetention === "1-day" ||
      value?.completedRetention === "3-days" ||
      value?.completedRetention === "7-days" ||
      value?.completedRetention === "30-days" ||
      value?.completedRetention === "90-days"
        ? value.completedRetention
        : "never",
    cloud
  };
}

export function loadState(storage: Storage = localStorage): PersistedState {
  try {
    const raw = storage.getItem(STORAGE_KEY);
    if (!raw) return structuredClone(EMPTY_STATE);
    const parsed = JSON.parse(raw) as Partial<PersistedState>;
    if (parsed.version !== 1 || !Array.isArray(parsed.notes)) {
      return structuredClone(EMPTY_STATE);
    }
    const rawCloud = parsed.settings?.cloud as
      | (Record<string, unknown> & Partial<AppSettings["cloud"]>)
      | undefined;
    const migratedFromServer =
      Boolean(rawCloud) &&
      ("serverUrl" in rawCloud! || "syncCode" in rawCloud!);
    const storageMode =
      migratedFromServer && parsed.settings?.storageMode === "cloud"
        ? "local"
        : parsed.settings?.storageMode;

    return {
      version: 1,
      notes: normalizeNotes(parsed.notes),
      settings: normalizeSettings(
        parsed.settings,
        normalizeCloudSettings(rawCloud),
        storageMode
      )
    };
  } catch {
    return structuredClone(EMPTY_STATE);
  }
}

export function saveState(
  state: PersistedState,
  storage: Storage = localStorage,
  omitCloudSecrets = false
): void {
  storage.setItem(
    STORAGE_KEY,
    JSON.stringify(omitCloudSecrets ? withoutCloudSecrets(state) : state)
  );
}

export function createBackup(state: PersistedState): Blob {
  return new Blob([JSON.stringify(withoutCloudSecrets(state), null, 2)], {
    type: "application/json"
  });
}

export function parseBackup(raw: string): PersistedState {
  const parsed = JSON.parse(raw) as PersistedState;
  if (
    parsed.version !== 1 ||
    !Array.isArray(parsed.notes) ||
    !parsed.settings ||
    typeof parsed.settings !== "object"
  ) {
    throw new Error("这不是有效的轻笺备份文件");
  }
  return {
    version: 1,
    notes: normalizeNotes(parsed.notes),
    settings: normalizeSettings(
      parsed.settings,
      {
        ...normalizeCloudSettings(parsed.settings.cloud),
        token: "",
        passphrase: ""
      },
      parsed.settings.storageMode
    )
  };
}
