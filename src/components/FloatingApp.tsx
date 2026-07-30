import {
  closestCenter,
  DndContext,
  PointerSensor,
  useSensor,
  useSensors,
  type DragEndEvent
} from "@dnd-kit/core";
import {
  SortableContext,
  useSortable,
  verticalListSortingStrategy
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import {
  Check,
  Clock3,
  GripVertical,
  PanelTopOpen,
  Pin,
  PinOff,
  StickyNote,
  X
} from "lucide-react";
import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  type CSSProperties
} from "react";
import {
  formatDateTime,
  isOverdue,
  PRIORITY_META,
  reorderNotes,
  sortNotes
} from "../lib/notes";
import { loadState, saveState } from "../lib/storage";
import { useWindowDrag } from "../hooks/useWindowDrag";
import type { FloatingAppearance, MemoNote, PersistedState } from "../types";

interface FloatingNoteCardProps {
  note: MemoNote;
  onToggleComplete: (note: MemoNote) => void;
}

function FloatingNoteCard({
  note,
  onToggleComplete
}: FloatingNoteCardProps) {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging
  } = useSortable({ id: note.id });
  const priority = PRIORITY_META[note.priority];
  const overdue = isOverdue(note);
  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    "--note-color": note.color
  } as CSSProperties;

  return (
    <article
      ref={setNodeRef}
      className={`floating-note ${
        note.priority === "none" ? "no-priority" : ""
      } ${isDragging ? "dragging" : ""}`}
      style={style}
      data-testid={`floating-note-${note.id}`}
    >
      <span className="floating-note-accent" aria-hidden="true" />
      <div className="floating-note-top">
        {note.priority !== "none" && (
          <span
            className="priority-badge"
            style={{ "--priority-color": priority.color } as CSSProperties}
          >
            {priority.label}
          </span>
        )}
        <div className="floating-note-actions no-drag">
          <button
            className="floating-note-button drag-handle"
            aria-label="拖动便签"
            title="按住拖动排序"
            {...attributes}
            {...listeners}
          >
            <GripVertical size={15} />
          </button>
          <button
            className="floating-note-button complete-button"
            onClick={() => onToggleComplete(note)}
            aria-label="标记为已完成"
            title="标记为已完成"
          >
            <Check size={16} />
          </button>
        </div>
      </div>
      <h2>
        {note.title ? (
          <span className="selectable-note-text">{note.title}</span>
        ) : (
          "无主题"
        )}
      </h2>
      {note.content && (
        <p>
          <span className="selectable-note-text">{note.content}</span>
        </p>
      )}
      <footer>
        <span>
          <Clock3 size={12} />
          {formatDateTime(note.createdAt)}
        </span>
        {note.targetAt && (
          <span className={overdue ? "overdue" : ""}>
            {overdue ? "已逾期" : "目标"} · {formatDateTime(note.targetAt)}
          </span>
        )}
      </footer>
    </article>
  );
}

export function FloatingApp() {
  const windowDragHandlers = useWindowDrag();
  const [state, setState] = useState<PersistedState>(() => loadState());
  const [pinned, setPinned] = useState(true);
  const [appearancePreview, setAppearancePreview] =
    useState<FloatingAppearance | null>(null);

  const refresh = useCallback(() => {
    setState(loadState());
    setAppearancePreview(null);
  }, []);
  const notes = useMemo(
    () =>
      sortNotes(
        state.notes.filter(
          (note) => note.kind !== "note" && !note.completedAt
        ),
        state.settings.sortMode
      ),
    [state.notes, state.settings.sortMode]
  );
  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: { distance: 1 }
    })
  );

  const updateState = useCallback(
    (updater: (current: PersistedState) => PersistedState) => {
      setState((current) => {
        const next = updater(current);
        saveState(next, localStorage, Boolean(window.memoDesktop));
        window.memoDesktop?.notifyMemoStateChanged();
        return next;
      });
    },
    []
  );

  useEffect(() => {
    document.documentElement.dataset.window = "floating";
    void window.memoDesktop?.getFloatingAlwaysOnTop().then(setPinned);
    window.memoDesktop?.onMemoStateChanged(refresh);
    window.memoDesktop?.onFloatingAppearancePreview(setAppearancePreview);
    window.addEventListener("storage", refresh);
    return () => {
      delete document.documentElement.dataset.window;
      window.memoDesktop?.offMemoStateChanged();
      window.memoDesktop?.offFloatingAppearancePreview();
      window.removeEventListener("storage", refresh);
    };
  }, [refresh]);

  const togglePinned = async () => {
    const next = !pinned;
    const actual =
      (await window.memoDesktop?.setFloatingAlwaysOnTop(next)) ?? next;
    setPinned(actual);
  };

  const toggleComplete = (note: MemoNote) => {
    const timestamp = new Date().toISOString();
    updateState((current) => ({
      ...current,
      notes: current.notes.map((item) =>
        item.id === note.id
          ? { ...item, completedAt: timestamp, updatedAt: timestamp }
          : item
      )
    }));
  };

  const handleDragEnd = ({ active, over }: DragEndEvent) => {
    if (!over || active.id === over.id) return;
    const visibleIds = notes.map((note) => note.id);
    updateState((current) => ({
      ...current,
      notes: reorderNotes(
        current.notes,
        String(active.id),
        String(over.id),
        new Date(),
        visibleIds
      ),
      settings: { ...current.settings, sortMode: "manual" }
    }));
  };

  const appearance = appearancePreview ?? state.settings;

  return (
    <div
      className="floating-shell"
      {...windowDragHandlers}
      style={
        {
          "--note-title-size": `${appearance.noteTitleSize}px`,
          "--note-content-size": `${appearance.noteContentSize}px`,
          "--floating-background-opacity": `${
            appearance.floatingBackgroundOpacity * 100
          }%`,
          "--floating-note-opacity": `${appearance.floatingNoteOpacity * 100}%`
        } as CSSProperties
      }
    >
      <header className="floating-toolbar">
        <div className="floating-actions no-drag">
          <button
            className={pinned ? "active" : ""}
            onClick={() => void togglePinned()}
            aria-label={pinned ? "取消悬浮窗置顶" : "置顶悬浮窗"}
            title={pinned ? "取消置顶" : "置顶"}
          >
            {pinned ? <Pin size={16} /> : <PinOff size={16} />}
          </button>
          <button
            onClick={() => void window.memoDesktop?.showMainWindow()}
            aria-label="调出主菜单"
            title="主菜单"
          >
            <PanelTopOpen size={17} />
          </button>
          <button
            onClick={() => void window.memoDesktop?.closeFloatingWindow()}
            aria-label="关闭悬浮窗"
            title="关闭悬浮窗"
          >
            <X size={17} />
          </button>
        </div>
      </header>

      <main className="floating-notes" aria-label="悬浮便签列表">
        {notes.length ? (
          <DndContext
            sensors={sensors}
            collisionDetection={closestCenter}
            onDragEnd={handleDragEnd}
          >
            <SortableContext
              items={notes.map((note) => note.id)}
              strategy={verticalListSortingStrategy}
            >
              {notes.map((note) => (
                <FloatingNoteCard
                  key={note.id}
                  note={note}
                  onToggleComplete={toggleComplete}
                />
              ))}
            </SortableContext>
          </DndContext>
        ) : (
          <section className="floating-empty">
            <StickyNote size={28} />
            <strong>暂无待办便签</strong>
            <span>新便签会显示在这里，完成后自动收起</span>
          </section>
        )}
      </main>
    </div>
  );
}
