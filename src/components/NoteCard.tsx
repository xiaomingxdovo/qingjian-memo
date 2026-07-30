import {
  BellRing,
  Check,
  CircleCheckBig,
  Clock3,
  GripVertical,
  Pencil,
  Repeat2,
  Trash2
} from "lucide-react";
import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import type { MemoNote } from "../types";
import {
  formatDateTime,
  isOverdue,
  normalizeRecurrence,
  PRIORITY_META,
  recurrenceLabel
} from "../lib/notes";

interface NoteCardProps {
  note: MemoNote;
  dragEnabled: boolean;
  onEdit: (note: MemoNote) => void;
  onDelete: (note: MemoNote) => void;
  onToggleComplete?: (note: MemoNote) => void;
}

export function NoteCard({
  note,
  dragEnabled,
  onEdit,
  onDelete,
  onToggleComplete
}: NoteCardProps) {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging
  } = useSortable({
    id: note.id,
    disabled: !dragEnabled
  });

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    "--note-color": note.color
  } as React.CSSProperties;

  const overdue = isOverdue(note);
  const priority = PRIORITY_META[note.priority];
  const isJournal = note.kind === "note";
  const recurrence = normalizeRecurrence(
    note.recurrence,
    note.targetAt ? new Date(note.targetAt) : new Date()
  );

  return (
    <article
      ref={setNodeRef}
      style={style}
      className={`note-card ${
        isJournal || note.priority === "none" ? "no-priority" : ""
      } ${isJournal ? "journal-note" : ""} ${
        dragEnabled ? "with-drag" : ""
      } ${note.completedAt ? "completed" : ""} ${
        isDragging ? "dragging" : ""
      }`}
      data-testid={`note-${note.id}`}
    >
      <div className="note-accent" />
      <div className="note-card-top">
        {!isJournal && note.priority !== "none" && (
          <span
            className="priority-badge"
            style={{ "--priority-color": priority.color } as React.CSSProperties}
          >
            {priority.label}
          </span>
        )}
        <div className="card-actions">
          {dragEnabled && (
            <button
              className="card-icon drag-handle"
              title="按住拖动排序"
              aria-label="拖动便签"
              {...attributes}
              {...listeners}
            >
              <GripVertical size={17} />
            </button>
          )}
          {!isJournal && onToggleComplete && (
            <button
              className={`card-icon complete-button ${
                note.completedAt ? "active" : ""
              }`}
              onClick={() => onToggleComplete(note)}
              aria-label={note.completedAt ? "恢复为未完成" : "标记为已完成"}
              title={note.completedAt ? "恢复为未完成" : "标记为已完成"}
            >
              {note.completedAt ? <CircleCheckBig size={17} /> : <Check size={17} />}
            </button>
          )}
          <button className="card-icon" onClick={() => onEdit(note)} aria-label="编辑">
            <Pencil size={15} />
          </button>
          <button
            className="card-icon danger"
            onClick={() => onDelete(note)}
            aria-label="删除"
          >
            <Trash2 size={15} />
          </button>
        </div>
      </div>

      <div className="note-content-button">
        <h2>
          {note.title ? (
            <span className="selectable-note-text">{note.title}</span>
          ) : (
            "无主题"
          )}
        </h2>
        {note.content ? (
          <p>
            <span className="selectable-note-text">{note.content}</span>
          </p>
        ) : (
          <p className="empty-content">尚未添加内容…</p>
        )}
      </div>

      <footer className="note-meta">
        <span title="添加时间">
          <Clock3 size={13} />
          {formatDateTime(note.createdAt)}
        </span>
        {!isJournal && note.showInNotification && !note.completedAt && (
          <span className="notification-state" title="常驻手机通知栏">
            <BellRing size={13} />
            通知栏
          </span>
        )}
        {!isJournal && recurrence.frequency !== "none" && (
          <span className="recurrence-state" title="周期待办">
            <Repeat2 size={13} />
            {recurrenceLabel(recurrence)}
          </span>
        )}
        {!isJournal && note.completedAt ? (
          <span className="completed-time" title="完成时间">
            <CircleCheckBig size={13} />
            完成 · {formatDateTime(note.completedAt)}
            {note.recurrenceNextAt
              ? `，下周期 ${formatDateTime(note.recurrenceNextAt)}`
              : ""}
          </span>
        ) : !isJournal && note.targetAt ? (
          <span className={overdue ? "overdue" : ""} title="目标时间">
            {overdue ? "已逾期" : "目标"} · {formatDateTime(note.targetAt)}
          </span>
        ) : null}
      </footer>
    </article>
  );
}
