import { selectNotificationTodos } from "./mobileNotifications";
import type { MemoNote } from "../types";

function todo(
  id: string,
  patch: Partial<MemoNote> = {}
): MemoNote {
  return {
    id,
    kind: "todo",
    title: id,
    content: "",
    createdAt: "2026-07-30T00:00:00.000Z",
    targetAt: "",
    recurrence: {
      frequency: "none",
      month: 7,
      day: 30,
      hour: 9,
      minute: 0
    },
    recurrenceNextAt: "",
    priority: "none",
    color: "#FFD60A",
    showInNotification: false,
    order: 0,
    updatedAt: "2026-07-30T00:00:00.000Z",
    completedAt: "",
    deletedAt: "",
    ...patch
  };
}

describe("Android persistent todo notification selection", () => {
  it("includes only explicitly selected pending todos in manual order", () => {
    const result = selectNotificationTodos([
      todo("later", { showInNotification: true, order: 3 }),
      todo("not-selected"),
      todo("done", {
        showInNotification: true,
        completedAt: "2026-07-30T01:00:00.000Z"
      }),
      todo("deleted", {
        showInNotification: true,
        deletedAt: "2026-07-30T01:00:00.000Z"
      }),
      todo("journal", {
        kind: "note",
        showInNotification: true
      }),
      todo("first", {
        title: " ",
        showInNotification: true,
        order: 1
      })
    ]);

    expect(result).toEqual([
      {
        id: "first",
        title: "无主题待办",
        content: "",
        targetAtLabel: "",
        priorityIndicator: "",
        priorityLabel: "",
        recurrenceLabel: "",
        detail: "",
        color: "#FFD60A",
        showInNotification: true,
        completedAt: "",
        recurrenceNextAt: "",
        recurrenceNextAtLabel: "",
        order: 1
      },
      {
        id: "later",
        title: "later",
        content: "",
        targetAtLabel: "",
        priorityIndicator: "",
        priorityLabel: "",
        recurrenceLabel: "",
        detail: "",
        color: "#FFD60A",
        showInNotification: true,
        completedAt: "",
        recurrenceNextAt: "",
        recurrenceNextAtLabel: "",
        order: 3
      }
    ]);
  });

  it("uses only one exclamation emoji for urgent notification priority", () => {
    const result = selectNotificationTodos([
      todo("release", {
        title: "发布新版本",
        showInNotification: true,
        targetAt: "2026-07-30T08:30:00.000Z",
        priority: "urgent",
        color: "#FF375F"
      })
    ]);

    expect(result[0]).toMatchObject({
      title: "发布新版本",
      targetAtLabel: expect.stringMatching(/^截止 /),
      priorityIndicator: "❗",
      priorityLabel: "紧急",
      detail: expect.stringMatching(/^❗ · 截止 /),
      color: "#FF375F"
    });
  });

  it("omits emoji for non-urgent priorities and labels recurring notifications", () => {
    const result = selectNotificationTodos([
      todo("monthly", {
        showInNotification: true,
        priority: "high",
        recurrence: {
          frequency: "monthly",
          month: 7,
          day: 30,
          hour: 9,
          minute: 0
        }
      })
    ]);

    expect(result[0]).toMatchObject({
      priorityIndicator: "",
      priorityLabel: "高优先级",
      recurrenceLabel: "每月",
      detail: "每月"
    });
  });
});
