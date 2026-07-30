import { registerPlugin } from "@capacitor/core";
import type { MemoNote } from "../types";
import { formatDateTime } from "./notes";
import { isAndroidApp } from "./platform";

export interface NotificationTodo {
  id: string;
  title: string;
  content: string;
  targetAtLabel: string;
  priorityIndicator: string;
  priorityLabel: string;
  recurrenceLabel: string;
  detail: string;
  color: string;
  showInNotification: boolean;
  completedAt: string;
  recurrenceNextAt: string;
  recurrenceNextAtLabel: string;
  order: number;
}

interface TodoNotificationsPlugin {
  getPermissionStatus(): Promise<{
    state: "granted" | "denied" | "prompt";
  }>;
  requestPermission(): Promise<{
    state: "granted" | "denied" | "prompt";
  }>;
  updateTodos(options: {
    todos: NotificationTodo[];
  }): Promise<{ displayed: boolean; count: number }>;
  consumeWidgetCompletions(): Promise<{ todoIds: string[] }>;
}

const TodoNotifications =
  registerPlugin<TodoNotificationsPlugin>("TodoNotifications");

const PRIORITY_INDICATORS: Record<MemoNote["priority"], string> = {
  none: "",
  low: "",
  medium: "",
  high: "",
  urgent: "❗"
};

const PRIORITY_LABELS: Record<MemoNote["priority"], string> = {
  none: "",
  low: "低优先级",
  medium: "中优先级",
  high: "高优先级",
  urgent: "紧急"
};

const RECURRENCE_LABELS: Record<
  MemoNote["recurrence"]["frequency"],
  string
> = {
  none: "",
  daily: "每日",
  monthly: "每月",
  yearly: "每年"
};

export function selectNativeTodos(notes: MemoNote[]): NotificationTodo[] {
  return notes
    .filter(
      (note) =>
        note.kind !== "note" &&
        !note.deletedAt
    )
    .sort((a, b) => a.order - b.order)
    .map((note) => {
      const targetAtLabel = note.targetAt
        ? `截止 ${formatDateTime(note.targetAt)}`
        : "";
      const priorityIndicator = PRIORITY_INDICATORS[note.priority];
      const priorityLabel = PRIORITY_LABELS[note.priority];
      const recurrenceLabel = RECURRENCE_LABELS[note.recurrence.frequency];
      return {
        id: note.id,
        title: note.title.trim() || "无主题待办",
        content: note.content.trim(),
        targetAtLabel,
        priorityIndicator,
        priorityLabel,
        recurrenceLabel,
        detail: [priorityIndicator, recurrenceLabel, targetAtLabel]
          .filter(Boolean)
          .join(" · "),
        color: note.color,
        showInNotification: note.showInNotification,
        completedAt: note.completedAt,
        recurrenceNextAt: note.recurrenceNextAt,
        recurrenceNextAtLabel: note.recurrenceNextAt
          ? `截止 ${formatDateTime(note.recurrenceNextAt)}`
          : "",
        order: note.order
      };
    });
}

export function selectNotificationTodos(notes: MemoNote[]): NotificationTodo[] {
  return selectNativeTodos(notes).filter(
    (todo) => todo.showInNotification && !todo.completedAt
  );
}

export async function syncPersistentTodoNotification(
  notes: MemoNote[]
): Promise<void> {
  if (!isAndroidApp()) return;

  const todos = selectNativeTodos(notes);
  const notificationTodos = todos.filter(
    (todo) => todo.showInNotification && !todo.completedAt
  );
  if (notificationTodos.length > 0) {
    let permission = await TodoNotifications.getPermissionStatus();
    if (permission.state === "prompt") {
      permission = await TodoNotifications.requestPermission();
    }
    if (permission.state !== "granted") {
      await TodoNotifications.updateTodos({ todos });
      return;
    }
  }
  await TodoNotifications.updateTodos({ todos });
}

export async function consumeNativeWidgetCompletions(): Promise<string[]> {
  if (!isAndroidApp()) return [];
  const result = await TodoNotifications.consumeWidgetCompletions();
  return Array.isArray(result.todoIds)
    ? result.todoIds.filter((value): value is string => typeof value === "string")
    : [];
}
