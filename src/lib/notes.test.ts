import {
  isOverdue,
  makeNote,
  mergeNotes,
  nextRecurrenceAt,
  removeExpiredCompletedNotes,
  recurrenceLabel,
  refreshRecurringNotes,
  reorderNotes,
  sortNotes,
  toggleNoteCompletion
} from "./notes";
import type { MemoNote } from "../types";

function note(
  id: string,
  order: number,
  priority: MemoNote["priority"] = "none",
  createdAt = "2026-01-01T00:00:00.000Z"
): MemoNote {
  return {
    id,
    kind: "todo",
    order,
    priority,
    createdAt,
    targetAt: "",
    recurrence: {
      frequency: "none",
      month: 1,
      day: 1,
      hour: 9,
      minute: 0
    },
    recurrenceNextAt: "",
    title: id,
    content: "",
    color: "#ffffff",
    showInNotification: false,
    updatedAt: createdAt,
    completedAt: "",
    deletedAt: ""
  };
}

describe("note domain", () => {
  it("creates a valid all-optional note with a default creation time", () => {
    const result = makeNote({}, [], new Date("2026-07-29T12:00:00.000Z"));
    expect(result.title).toBe("");
    expect(result.kind).toBe("todo");
    expect(result.content).toBe("");
    expect(result.createdAt).toBe("2026-07-29T12:00:00.000Z");
    expect(result.priority).toBe("none");
    expect(result.showInNotification).toBe(false);
    expect(result.completedAt).toBe("");
    expect(result.deletedAt).toBe("");
  });

  it("creates notes with independent manual ordering", () => {
    const todo = note("todo", 7);
    const firstJournal = makeNote(
      { kind: "note", title: "first" },
      [todo],
      new Date("2026-07-29T12:00:00.000Z")
    );
    const secondJournal = makeNote(
      { kind: "note", title: "second" },
      [todo, firstJournal],
      new Date("2026-07-29T12:01:00.000Z")
    );
    expect(firstJournal.order).toBe(0);
    expect(secondJournal.order).toBe(1);
    expect(secondJournal.completedAt).toBe("");
  });

  it("sorts by priority and creation time", () => {
    const notes = [
      note("low", 0, "low", "2026-01-03T00:00:00.000Z"),
      note("urgent", 1, "urgent", "2026-01-01T00:00:00.000Z"),
      note("high", 2, "high", "2026-01-02T00:00:00.000Z")
    ];
    expect(sortNotes(notes, "priority").map((item) => item.id)).toEqual([
      "urgent",
      "high",
      "low"
    ]);
    expect(sortNotes(notes, "created-desc").map((item) => item.id)).toEqual([
      "low",
      "high",
      "urgent"
    ]);
  });

  it("keeps notes without a target time behind dated notes", () => {
    const first = note("first", 0);
    first.targetAt = "2026-08-01T00:00:00.000Z";
    const missing = note("missing", 1);
    expect(sortNotes([missing, first], "target-asc").map((item) => item.id)).toEqual([
      "first",
      "missing"
    ]);
  });

  it("reorders active notes without reviving deleted notes", () => {
    const deleted = { ...note("deleted", 8), deletedAt: "2026-01-04T00:00:00.000Z" };
    const result = reorderNotes(
      [note("a", 0), note("b", 1), note("c", 2), deleted],
      "c",
      "a",
      new Date("2026-02-01T00:00:00.000Z")
    );
    expect(sortNotes(result, "manual").map((item) => item.id)).toEqual(["c", "a", "b"]);
    expect(result.find((item) => item.id === "deleted")?.deletedAt).toBeTruthy();
  });

  it("reorders only the visible pending list and leaves completed notes untouched", () => {
    const completed = {
      ...note("done", 1),
      completedAt: "2026-01-10T00:00:00.000Z"
    };
    const result = reorderNotes(
      [note("a", 0), completed, note("b", 2)],
      "b",
      "a",
      new Date("2026-02-01T00:00:00.000Z"),
      ["a", "b"]
    );
    expect(sortNotes(result.filter((item) => !item.completedAt), "manual").map((item) => item.id))
      .toEqual(["b", "a"]);
    expect(result.find((item) => item.id === "done")?.order).toBe(1);
  });

  it("merges conflicts by each note's latest update", () => {
    const old = note("same", 0);
    const latest = { ...old, title: "new", updatedAt: "2026-03-01T00:00:00.000Z" };
    expect(mergeNotes([old], [latest])).toEqual([latest]);
  });

  it("treats legacy cloud records without a kind as todos", () => {
    const legacy = { ...note("legacy", 0) } as Partial<MemoNote>;
    delete legacy.kind;
    delete legacy.showInNotification;
    const migrated = mergeNotes([], [legacy as MemoNote])[0];
    expect(migrated.kind).toBe("todo");
    expect(migrated.showInNotification).toBe(false);
  });

  it("recognizes overdue targets", () => {
    const item = note("deadline", 0);
    item.targetAt = "2026-01-01T00:00:00.000Z";
    expect(isOverdue(item, new Date("2026-01-02T00:00:00.000Z"))).toBe(true);
  });

  it("calculates daily, monthly and yearly occurrences without drifting", () => {
    expect(
      nextRecurrenceAt(
        { frequency: "daily", month: 1, day: 1, hour: 9, minute: 30 },
        new Date(2026, 6, 30, 10, 0)
      )
    ).toBe(new Date(2026, 6, 31, 9, 30).toISOString());

    expect(
      nextRecurrenceAt(
        { frequency: "monthly", month: 1, day: 31, hour: 8, minute: 0 },
        new Date(2026, 0, 31, 9, 0)
      )
    ).toBe(new Date(2026, 1, 28, 8, 0).toISOString());

    expect(
      nextRecurrenceAt(
        { frequency: "yearly", month: 2, day: 29, hour: 7, minute: 15 },
        new Date(2028, 1, 29, 8, 0)
      )
    ).toBe(new Date(2029, 1, 28, 7, 15).toISOString());
  });

  it("completes a recurring todo and restores it at the next cycle", () => {
    const recurring = {
      ...note("daily", 0),
      targetAt: new Date(2026, 6, 30, 9, 0).toISOString(),
      recurrence: {
        frequency: "daily" as const,
        month: 7,
        day: 30,
        hour: 9,
        minute: 0
      }
    };
    const completed = toggleNoteCompletion(
      recurring,
      new Date(2026, 6, 30, 10, 0)
    );
    expect(completed.completedAt).toBeTruthy();
    expect(completed.recurrenceNextAt).toBe(
      new Date(2026, 6, 31, 9, 0).toISOString()
    );

    expect(
      refreshRecurringNotes(
        [completed],
        new Date(2026, 6, 31, 8, 59, 59)
      )[0].completedAt
    ).toBeTruthy();
    const refreshed = refreshRecurringNotes(
      [completed],
      new Date(2026, 6, 31, 9, 0)
    )[0];
    expect(refreshed.completedAt).toBe("");
    expect(refreshed.targetAt).toBe(new Date(2026, 6, 31, 9, 0).toISOString());
    expect(refreshed.recurrenceNextAt).toBe("");
    expect(recurrenceLabel(refreshed.recurrence)).toBe("每天 09:00");
  });

  it("restores an early-completed recurring todo at its upcoming target", () => {
    const targetAt = new Date(2026, 6, 31, 9, 0).toISOString();
    const recurring = {
      ...note("early-daily", 0),
      targetAt,
      recurrence: {
        frequency: "daily" as const,
        month: 7,
        day: 31,
        hour: 9,
        minute: 0
      }
    };

    const completed = toggleNoteCompletion(
      recurring,
      new Date(2026, 6, 30, 18, 0)
    );

    expect(completed.recurrenceNextAt).toBe(targetAt);
    expect(
      refreshRecurringNotes(
        [completed],
        new Date(2026, 6, 31, 9, 0)
      )[0].completedAt
    ).toBe("");
  });

  it("removes ordinary completed todos after the selected retention time", () => {
    const completed = {
      ...note("expired", 0),
      completedAt: "2026-07-30T08:00:00.000Z"
    };
    const active = note("active", 1);
    const result = removeExpiredCompletedNotes(
      [completed, active],
      "1-hour",
      new Date("2026-07-30T09:00:00.000Z")
    );

    expect(result[0].deletedAt).toBe("2026-07-30T09:00:00.000Z");
    expect(result[1].deletedAt).toBe("");
  });

  it("never auto-deletes a recurring completed todo", () => {
    const recurring = {
      ...note("recurring", 0),
      completedAt: "2026-01-01T00:00:00.000Z",
      recurrence: {
        frequency: "yearly" as const,
        month: 12,
        day: 31,
        hour: 9,
        minute: 0
      }
    };

    expect(
      removeExpiredCompletedNotes(
        [recurring],
        "1-hour",
        new Date("2026-07-30T09:00:00.000Z")
      )
    ).toBeInstanceOf(Array);
    expect(
      removeExpiredCompletedNotes(
        [recurring],
        "1-hour",
        new Date("2026-07-30T09:00:00.000Z")
      )[0].deletedAt
    ).toBe("");
  });
});
