import type {
  CompletedRetention,
  MemoNote,
  Priority,
  RecurrenceFrequency,
  RecurrenceRule,
  SortMode
} from "../types";

const COMPLETED_RETENTION_MILLISECONDS: Record<
  CompletedRetention,
  number
> = {
  never: Number.POSITIVE_INFINITY,
  "1-hour": 60 * 60 * 1000,
  "1-day": 24 * 60 * 60 * 1000,
  "3-days": 3 * 24 * 60 * 60 * 1000,
  "7-days": 7 * 24 * 60 * 60 * 1000,
  "30-days": 30 * 24 * 60 * 60 * 1000,
  "90-days": 90 * 24 * 60 * 60 * 1000
};

export const COMPLETED_RETENTION_OPTIONS: Array<{
  value: CompletedRetention;
  label: string;
}> = [
  { value: "never", label: "永不自动删除" },
  { value: "1-hour", label: "完成后 1 小时" },
  { value: "1-day", label: "完成后 1 天" },
  { value: "3-days", label: "完成后 3 天" },
  { value: "7-days", label: "完成后 7 天" },
  { value: "30-days", label: "完成后 30 天" },
  { value: "90-days", label: "完成后 90 天" }
];

export function completedRetentionMilliseconds(
  retention: CompletedRetention
): number {
  return COMPLETED_RETENTION_MILLISECONDS[retention];
}

export function removeExpiredCompletedNotes(
  notes: MemoNote[],
  retention: CompletedRetention,
  now = new Date()
): MemoNote[] {
  const retentionMilliseconds = completedRetentionMilliseconds(retention);
  if (!Number.isFinite(retentionMilliseconds)) return notes;

  const nowTime = now.getTime();
  const timestamp = now.toISOString();
  let changed = false;
  const next = notes.map((note) => {
    if (
      note.kind === "note" ||
      note.deletedAt ||
      !note.completedAt ||
      normalizeRecurrence(note.recurrence).frequency !== "none"
    ) {
      return note;
    }
    const completedTime = Date.parse(note.completedAt);
    if (
      Number.isNaN(completedTime) ||
      completedTime + retentionMilliseconds > nowTime
    ) {
      return note;
    }
    changed = true;
    return {
      ...note,
      deletedAt: timestamp,
      updatedAt: timestamp
    };
  });
  return changed ? next : notes;
}

export const COLOR_PRESETS = [
  "#FFD60A",
  "#FF9F0A",
  "#FF375F",
  "#FF2D92",
  "#BF5AF2",
  "#5E5CE6",
  "#0A84FF",
  "#30D158"
] as const;

export const PRIORITY_META: Record<
  Priority,
  { label: string; rank: number; color: string }
> = {
  none: { label: "无优先级", rank: 0, color: "#7d817e" },
  low: { label: "低", rank: 1, color: "#248A3D" },
  medium: { label: "中", rank: 2, color: "#B25000" },
  high: { label: "高", rank: 3, color: "#E04A24" },
  urgent: { label: "紧急", rank: 4, color: "#D30F45" }
};

export const SORT_OPTIONS: Array<{ value: SortMode; label: string }> = [
  { value: "manual", label: "自定义顺序" },
  { value: "priority", label: "按优先级" },
  { value: "created-desc", label: "添加时间（新→旧）" },
  { value: "created-asc", label: "添加时间（旧→新）" },
  { value: "target-asc", label: "按目标时间" }
];

export const RECURRENCE_OPTIONS: Array<{
  value: RecurrenceFrequency;
  label: string;
}> = [
  { value: "none", label: "不重复" },
  { value: "daily", label: "每天" },
  { value: "monthly", label: "每月" },
  { value: "yearly", label: "每年" }
];

function clampInteger(
  value: unknown,
  fallback: number,
  minimum: number,
  maximum: number
): number {
  if (typeof value !== "number" || !Number.isFinite(value)) return fallback;
  return Math.min(maximum, Math.max(minimum, Math.round(value)));
}

export function recurrenceRuleFromDate(
  frequency: RecurrenceFrequency = "none",
  value = new Date()
): RecurrenceRule {
  const date = Number.isNaN(value.getTime()) ? new Date() : value;
  return {
    frequency,
    month: date.getMonth() + 1,
    day: date.getDate(),
    hour: date.getHours(),
    minute: date.getMinutes()
  };
}

export function normalizeRecurrence(
  value: unknown,
  fallbackDate = new Date()
): RecurrenceRule {
  if (!value || typeof value !== "object") {
    return recurrenceRuleFromDate("none", fallbackDate);
  }
  const raw = value as Partial<RecurrenceRule>;
  const frequency: RecurrenceFrequency =
    raw.frequency === "daily" ||
    raw.frequency === "monthly" ||
    raw.frequency === "yearly"
      ? raw.frequency
      : "none";
  const fallback = recurrenceRuleFromDate(frequency, fallbackDate);
  return {
    frequency,
    month: clampInteger(raw.month, fallback.month, 1, 12),
    day: clampInteger(raw.day, fallback.day, 1, 31),
    hour: clampInteger(raw.hour, fallback.hour, 0, 23),
    minute: clampInteger(raw.minute, fallback.minute, 0, 59)
  };
}

function daysInMonth(year: number, monthIndex: number): number {
  return new Date(year, monthIndex + 1, 0).getDate();
}

function occurrenceDate(
  year: number,
  monthIndex: number,
  rule: RecurrenceRule
): Date {
  return new Date(
    year,
    monthIndex,
    Math.min(rule.day, daysInMonth(year, monthIndex)),
    rule.hour,
    rule.minute,
    0,
    0
  );
}

export function nextRecurrenceAt(
  recurrence: RecurrenceRule,
  after = new Date()
): string {
  const rule = normalizeRecurrence(recurrence, after);
  if (rule.frequency === "none") return "";

  let candidate: Date;
  if (rule.frequency === "daily") {
    candidate = new Date(
      after.getFullYear(),
      after.getMonth(),
      after.getDate(),
      rule.hour,
      rule.minute,
      0,
      0
    );
    if (candidate.getTime() <= after.getTime()) {
      candidate.setDate(candidate.getDate() + 1);
    }
  } else if (rule.frequency === "monthly") {
    candidate = occurrenceDate(after.getFullYear(), after.getMonth(), rule);
    if (candidate.getTime() <= after.getTime()) {
      const nextMonth = after.getMonth() + 1;
      candidate = occurrenceDate(
        after.getFullYear() + Math.floor(nextMonth / 12),
        ((nextMonth % 12) + 12) % 12,
        rule
      );
    }
  } else {
    candidate = occurrenceDate(after.getFullYear(), rule.month - 1, rule);
    if (candidate.getTime() <= after.getTime()) {
      candidate = occurrenceDate(after.getFullYear() + 1, rule.month - 1, rule);
    }
  }
  return candidate.toISOString();
}

export function recurrenceLabel(recurrence: RecurrenceRule): string {
  const rule = normalizeRecurrence(recurrence);
  const time = `${String(rule.hour).padStart(2, "0")}:${String(
    rule.minute
  ).padStart(2, "0")}`;
  if (rule.frequency === "daily") return `每天 ${time}`;
  if (rule.frequency === "monthly") return `每月 ${rule.day} 日 ${time}`;
  if (rule.frequency === "yearly") {
    return `每年 ${rule.month} 月 ${rule.day} 日 ${time}`;
  }
  return "不重复";
}

export function toggleNoteCompletion(
  note: MemoNote,
  now = new Date()
): MemoNote {
  if (note.kind === "note") return note;
  const timestamp = now.toISOString();
  if (note.completedAt) {
    return {
      ...note,
      completedAt: "",
      recurrenceNextAt: "",
      updatedAt: timestamp
    };
  }

  const recurrence = normalizeRecurrence(
    note.recurrence,
    note.targetAt ? new Date(note.targetAt) : now
  );
  const targetTime = Date.parse(note.targetAt);
  const nextResetAt =
    !Number.isNaN(targetTime) && targetTime > now.getTime()
      ? new Date(targetTime).toISOString()
      : nextRecurrenceAt(recurrence, now);
  return {
    ...note,
    recurrence,
    completedAt: timestamp,
    recurrenceNextAt:
      recurrence.frequency === "none"
        ? ""
        : nextResetAt,
    updatedAt: timestamp
  };
}

export function refreshRecurringNotes(
  notes: MemoNote[],
  now = new Date()
): MemoNote[] {
  const nowTime = now.getTime();
  const timestamp = now.toISOString();
  let changed = false;
  const next = notes.map((note) => {
    if (
      note.kind === "note" ||
      !note.completedAt ||
      !note.recurrenceNextAt ||
      normalizeRecurrence(note.recurrence).frequency === "none"
    ) {
      return note;
    }
    const resetTime = Date.parse(note.recurrenceNextAt);
    if (Number.isNaN(resetTime) || resetTime > nowTime) return note;
    changed = true;
    return {
      ...note,
      targetAt: note.recurrenceNextAt,
      completedAt: "",
      recurrenceNextAt: "",
      updatedAt: timestamp
    };
  });
  return changed ? next : notes;
}

export function newId(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return crypto.randomUUID();
  }
  return `${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

export function makeNote(
  values: Partial<Omit<MemoNote, "id" | "order" | "updatedAt" | "deletedAt">>,
  existingNotes: MemoNote[],
  now = new Date()
): MemoNote {
  const timestamp = now.toISOString();
  const kind = values.kind === "note" ? "note" : "todo";
  const activeOrders = existingNotes
    .filter((note) => !note.deletedAt && note.kind === kind)
    .map((note) => note.order);
  return {
    id: newId(),
    kind,
    title: values.title ?? "",
    content: values.content ?? "",
    createdAt: values.createdAt ?? timestamp,
    targetAt: values.targetAt ?? "",
    recurrence:
      kind === "todo"
        ? normalizeRecurrence(
            values.recurrence,
            values.targetAt ? new Date(values.targetAt) : now
          )
        : recurrenceRuleFromDate("none", now),
    recurrenceNextAt: "",
    priority: values.priority ?? "none",
    color: values.color ?? COLOR_PRESETS[0],
    showInNotification:
      kind === "todo" && values.showInNotification === true,
    order: activeOrders.length ? Math.max(...activeOrders) + 1 : 0,
    updatedAt: timestamp,
    completedAt: "",
    deletedAt: ""
  };
}

function timeValue(value: string, fallback: number): number {
  if (!value) return fallback;
  const parsed = Date.parse(value);
  return Number.isNaN(parsed) ? fallback : parsed;
}

export function sortNotes(notes: MemoNote[], mode: SortMode): MemoNote[] {
  const active = notes.filter((note) => !note.deletedAt);
  return [...active].sort((a, b) => {
    if (mode === "priority") {
      return (
        PRIORITY_META[b.priority].rank - PRIORITY_META[a.priority].rank ||
        a.order - b.order
      );
    }
    if (mode === "created-desc") {
      return timeValue(b.createdAt, 0) - timeValue(a.createdAt, 0) || a.order - b.order;
    }
    if (mode === "created-asc") {
      return (
        timeValue(a.createdAt, Number.MAX_SAFE_INTEGER) -
          timeValue(b.createdAt, Number.MAX_SAFE_INTEGER) ||
        a.order - b.order
      );
    }
    if (mode === "target-asc") {
      return (
        timeValue(a.targetAt, Number.MAX_SAFE_INTEGER) -
          timeValue(b.targetAt, Number.MAX_SAFE_INTEGER) ||
        a.order - b.order
      );
    }
    return a.order - b.order;
  });
}

export function reorderNotes(
  notes: MemoNote[],
  activeId: string,
  overId: string,
  now = new Date(),
  visibleIds?: string[]
): MemoNote[] {
  const visibleIdSet = visibleIds ? new Set(visibleIds) : null;
  const active = visibleIds
    ? visibleIds
        .map((id) => notes.find((note) => note.id === id))
        .filter((note): note is MemoNote => Boolean(note && !note.deletedAt))
    : sortNotes(notes, "manual");
  const from = active.findIndex((note) => note.id === activeId);
  const to = active.findIndex((note) => note.id === overId);
  if (from < 0 || to < 0 || from === to) return notes;

  const [moved] = active.splice(from, 1);
  active.splice(to, 0, moved);
  const timestamp = now.toISOString();
  const orderById = new Map(active.map((note, index) => [note.id, index]));

  return notes.map((note) => {
    if (visibleIdSet && !visibleIdSet.has(note.id)) return note;
    const nextOrder = orderById.get(note.id);
    if (nextOrder === undefined || nextOrder === note.order) return note;
    return { ...note, order: nextOrder, updatedAt: timestamp };
  });
}

export function mergeNotes(local: MemoNote[], remote: MemoNote[]): MemoNote[] {
  const byId = new Map<string, MemoNote>();
  for (const rawNote of [...local, ...remote]) {
    const note = {
      ...rawNote,
      kind: rawNote.kind === "note" ? "note" : "todo",
      recurrence:
        rawNote.kind === "note"
          ? recurrenceRuleFromDate(
              "none",
              rawNote.targetAt ? new Date(rawNote.targetAt) : new Date()
            )
          : normalizeRecurrence(
              rawNote.recurrence,
              rawNote.targetAt ? new Date(rawNote.targetAt) : new Date()
            ),
      recurrenceNextAt:
        rawNote.kind !== "note" && typeof rawNote.recurrenceNextAt === "string"
          ? rawNote.recurrenceNextAt
          : "",
      showInNotification:
        rawNote.kind !== "note" && rawNote.showInNotification === true
    } satisfies MemoNote;
    const current = byId.get(note.id);
    if (!current || timeValue(note.updatedAt, 0) > timeValue(current.updatedAt, 0)) {
      byId.set(note.id, note);
    }
  }
  return [...byId.values()];
}

export function formatDateTime(value: string): string {
  if (!value) return "未设置";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "未设置";
  return new Intl.DateTimeFormat("zh-CN", {
    month: "numeric",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false
  }).format(date);
}

export function toDateTimeInput(value: string): string {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  const offset = date.getTimezoneOffset();
  return new Date(date.getTime() - offset * 60_000).toISOString().slice(0, 16);
}

export function fromDateTimeInput(value: string): string {
  if (!value) return "";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "" : date.toISOString();
}

export function isOverdue(note: MemoNote, now = new Date()): boolean {
  if (!note.targetAt) return false;
  const target = Date.parse(note.targetAt);
  return !Number.isNaN(target) && target < now.getTime();
}
