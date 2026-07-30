import { BellRing, Check, Palette, Repeat2, X } from "lucide-react";
import { useEffect, useState } from "react";
import {
  COLOR_PRESETS,
  fromDateTimeInput,
  nextRecurrenceAt,
  normalizeRecurrence,
  PRIORITY_META,
  RECURRENCE_OPTIONS,
  recurrenceLabel,
  recurrenceRuleFromDate,
  toDateTimeInput
} from "../lib/notes";
import type {
  EntryKind,
  MemoNote,
  Priority,
  RecurrenceFrequency,
  RecurrenceRule
} from "../types";
import { DateTimeField } from "./DateTimeField";

export interface NoteDraft {
  kind: EntryKind;
  title: string;
  content: string;
  createdAt: string;
  targetAt: string;
  recurrence: RecurrenceRule;
  priority: Priority;
  color: string;
  showInNotification: boolean;
}

interface NoteEditorProps {
  note: MemoNote | null;
  kind: EntryKind;
  onCancel: () => void;
  onSave: (draft: NoteDraft) => void;
}

let lastRandomPresetIndex = -1;

function randomPresetColor(): string {
  let nextIndex = Math.floor(Math.random() * COLOR_PRESETS.length);
  if (COLOR_PRESETS.length > 1 && nextIndex === lastRandomPresetIndex) {
    nextIndex = (nextIndex + 1) % COLOR_PRESETS.length;
  }
  lastRandomPresetIndex = nextIndex;
  return COLOR_PRESETS[nextIndex];
}

function initialDraft(note: MemoNote | null, kind: EntryKind): NoteDraft {
  const targetDate = note?.targetAt ? new Date(note.targetAt) : new Date();
  return {
    kind: note?.kind ?? kind,
    title: note?.title ?? "",
    content: note?.content ?? "",
    createdAt: toDateTimeInput(note?.createdAt ?? new Date().toISOString()),
    targetAt: toDateTimeInput(note?.targetAt ?? ""),
    recurrence:
      (note?.kind ?? kind) === "note"
        ? recurrenceRuleFromDate("none", targetDate)
        : normalizeRecurrence(note?.recurrence, targetDate),
    priority: note?.priority ?? "none",
    color: note?.color ?? randomPresetColor(),
    showInNotification:
      note?.kind !== "note" && note?.showInNotification === true
  };
}

export function NoteEditor({ note, kind, onCancel, onSave }: NoteEditorProps) {
  const [draft, setDraft] = useState<NoteDraft>(() => initialDraft(note, kind));
  const [customColor, setCustomColor] = useState(
    note?.color && !COLOR_PRESETS.includes(note.color as (typeof COLOR_PRESETS)[number])
      ? note.color
      : "#64D2FF"
  );

  useEffect(() => {
    const closeOnEscape = (event: KeyboardEvent) => {
      if (
        event.key === "Escape" &&
        !document.querySelector(".datetime-popover")
      ) {
        onCancel();
      }
    };
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [onCancel]);

  const update = <K extends keyof NoteDraft>(key: K, value: NoteDraft[K]) => {
    setDraft((current) => ({ ...current, [key]: value }));
  };
  const recurrenceTime = (rule: RecurrenceRule) =>
    `${String(rule.hour).padStart(2, "0")}:${String(rule.minute).padStart(
      2,
      "0"
    )}`;
  const updateRecurrence = (patch: Partial<RecurrenceRule>) => {
    setDraft((current) => {
      const recurrence = normalizeRecurrence({
        ...current.recurrence,
        ...patch
      });
      return {
        ...current,
        recurrence,
        targetAt:
          recurrence.frequency === "none"
            ? current.targetAt
            : toDateTimeInput(nextRecurrenceAt(recurrence))
      };
    });
  };
  const setRecurrenceFrequency = (frequency: RecurrenceFrequency) => {
    setDraft((current) => {
      const targetDate = current.targetAt
        ? new Date(current.targetAt)
        : new Date(Date.now() + 60 * 60 * 1000);
      const recurrence = recurrenceRuleFromDate(frequency, targetDate);
      return {
        ...current,
        recurrence,
        targetAt:
          frequency === "none"
            ? current.targetAt
            : toDateTimeInput(nextRecurrenceAt(recurrence))
      };
    });
  };
  const updateTargetAt = (value: string) => {
    setDraft((current) => {
      if (current.recurrence.frequency === "none" || !value) {
        return { ...current, targetAt: value };
      }
      return {
        ...current,
        targetAt: value,
        recurrence: recurrenceRuleFromDate(
          current.recurrence.frequency,
          new Date(value)
        )
      };
    });
  };
  const updateRecurrenceTime = (value: string) => {
    const [hour, minute] = value.split(":").map(Number);
    if (!Number.isFinite(hour) || !Number.isFinite(minute)) return;
    updateRecurrence({ hour, minute });
  };
  const isJournal = draft.kind === "note";

  return (
    <div className="modal-backdrop" role="presentation" onMouseDown={onCancel}>
      <section
        className="editor-dialog"
        style={{ "--editor-note-color": draft.color } as React.CSSProperties}
        role="dialog"
        aria-modal="true"
        aria-label={
          note
            ? isJournal
              ? "编辑笔记"
              : "编辑待办事项"
            : isJournal
              ? "新建笔记"
              : "新建待办事项"
        }
        onMouseDown={(event) => event.stopPropagation()}
      >
        <header className="dialog-header editor-dialog-header">
          <button className="icon-button" onClick={onCancel} aria-label="关闭编辑">
            <X size={19} />
          </button>
        </header>

        <div className="editor-scroll">
          <label className="field">
            <span>主题</span>
            <input
              autoFocus
              value={draft.title}
              onChange={(event) => update("title", event.target.value)}
              placeholder={
                isJournal ? "例如：服务器登录信息" : "例如：周五提交方案"
              }
              maxLength={120}
            />
          </label>

          <label className="field">
            <span>内容</span>
            <textarea
              value={draft.content}
              onChange={(event) => update("content", event.target.value)}
              placeholder={
                isJournal ? "写下笔记内容…" : "写下细节、想法或待办事项…"
              }
              rows={6}
              maxLength={20_000}
            />
          </label>

          <div className={`field-grid ${isJournal ? "single-field" : ""}`}>
            <DateTimeField
              label="添加时间"
              value={draft.createdAt}
              onChange={(value) => update("createdAt", value)}
            />
            {!isJournal && (
              <DateTimeField
                label="目标时间"
                value={draft.targetAt}
                onChange={updateTargetAt}
              />
            )}
          </div>

          {!isJournal && (
            <>
              <fieldset className="choice-field recurrence-field">
                <legend>
                  <Repeat2 size={15} aria-hidden="true" />
                  周期待办
                </legend>
                <div
                  className="recurrence-options"
                  role="radiogroup"
                  aria-label="周期待办"
                >
                  {RECURRENCE_OPTIONS.map((option) => (
                    <button
                      type="button"
                      role="radio"
                      aria-checked={
                        draft.recurrence.frequency === option.value
                      }
                      key={option.value}
                      className={
                        draft.recurrence.frequency === option.value
                          ? "selected"
                          : ""
                      }
                      onClick={() => setRecurrenceFrequency(option.value)}
                    >
                      {draft.recurrence.frequency === option.value && (
                        <Check size={13} />
                      )}
                      {option.label}
                    </button>
                  ))}
                </div>

                {draft.recurrence.frequency !== "none" && (
                  <div className="recurrence-config">
                    {draft.recurrence.frequency === "yearly" && (
                      <label>
                        <span>月份</span>
                        <select
                          value={draft.recurrence.month}
                          onChange={(event) =>
                            updateRecurrence({
                              month: Number(event.target.value)
                            })
                          }
                        >
                          {Array.from({ length: 12 }, (_, index) => index + 1).map(
                            (month) => (
                              <option key={month} value={month}>
                                {month} 月
                              </option>
                            )
                          )}
                        </select>
                      </label>
                    )}

                    {(draft.recurrence.frequency === "monthly" ||
                      draft.recurrence.frequency === "yearly") && (
                      <label>
                        <span>日期</span>
                        <input
                          type="number"
                          min={1}
                          max={31}
                          inputMode="numeric"
                          value={draft.recurrence.day}
                          onChange={(event) =>
                            updateRecurrence({ day: Number(event.target.value) })
                          }
                        />
                      </label>
                    )}

                    <label>
                      <span>时间</span>
                      <input
                        type="time"
                        value={recurrenceTime(draft.recurrence)}
                        onChange={(event) =>
                          updateRecurrenceTime(event.target.value)
                        }
                      />
                    </label>
                    <p>
                      {recurrenceLabel(draft.recurrence)}
                      ，完成后会在下一周期自动恢复为待办。
                    </p>
                  </div>
                )}
              </fieldset>

              <fieldset className="choice-field">
                <legend>优先级</legend>
                <div className="priority-options">
                  {(Object.keys(PRIORITY_META) as Priority[]).map((value) => (
                    <button
                      type="button"
                      key={value}
                      className={draft.priority === value ? "selected" : ""}
                      onClick={() => update("priority", value)}
                      style={
                        { "--priority-color": PRIORITY_META[value].color } as React.CSSProperties
                      }
                    >
                      {draft.priority === value && <Check size={13} />}
                      {PRIORITY_META[value].label}
                    </button>
                  ))}
                </div>
              </fieldset>

              <label className="toggle-row notification-toggle">
                <span>
                  <strong>
                    <BellRing size={16} aria-hidden="true" />
                    常驻手机通知栏
                  </strong>
                  <small>
                    默认关闭；通知显示主题，只有紧急事项附加 ❗，周期事项显示每日、每月或每年标签。
                  </small>
                </span>
                <input
                  type="checkbox"
                  checked={draft.showInNotification}
                  onChange={(event) =>
                    update("showInNotification", event.target.checked)
                  }
                  aria-label="常驻手机通知栏"
                />
                <span className="switch" aria-hidden="true" />
              </label>
            </>
          )}

          <fieldset className="choice-field">
            <legend>{isJournal ? "笔记颜色" : "便签颜色"}</legend>
            <div className="color-options">
              {COLOR_PRESETS.map((color) => (
                <button
                  type="button"
                  key={color}
                  className={draft.color === color ? "selected" : ""}
                  style={{ backgroundColor: color }}
                  onClick={() => update("color", color)}
                  aria-label={`选择颜色 ${color}`}
                >
                  {draft.color === color && <Check size={17} />}
                </button>
              ))}
              <label
                className={`custom-color ${draft.color === customColor ? "selected" : ""}`}
                style={{ backgroundColor: customColor }}
                title="自定义颜色"
              >
                <input
                  type="color"
                  value={customColor}
                  onChange={(event) => {
                    setCustomColor(event.target.value);
                    update("color", event.target.value);
                  }}
                />
                <span>
                  <Palette size={16} />
                </span>
              </label>
            </div>
          </fieldset>
        </div>

        <footer className="dialog-footer">
          <div>
            <button className="secondary-button" onClick={onCancel}>
              取消
            </button>
            <button
              className="primary-button"
              onClick={() =>
                onSave({
                  ...draft,
                  createdAt: fromDateTimeInput(draft.createdAt),
                  targetAt: isJournal
                    ? ""
                    : fromDateTimeInput(draft.targetAt) ||
                      (draft.recurrence.frequency === "none"
                        ? ""
                        : nextRecurrenceAt(draft.recurrence)),
                  recurrence: isJournal
                    ? recurrenceRuleFromDate("none")
                    : draft.recurrence,
                  priority: isJournal ? "none" : draft.priority,
                  showInNotification:
                    !isJournal && draft.showInNotification
                })
              }
            >
              <Check size={17} />
              保存
            </button>
          </div>
        </footer>
      </section>
    </div>
  );
}
