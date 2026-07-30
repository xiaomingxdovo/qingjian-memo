import {
  closestCenter,
  DndContext,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  type DragEndEvent
} from "@dnd-kit/core";
import {
  SortableContext,
  rectSortingStrategy,
  sortableKeyboardCoordinates
} from "@dnd-kit/sortable";
import { App as CapacitorApp } from "@capacitor/app";
import {
  CircleCheckBig,
  Plus,
  RefreshCw,
  Undo2
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { NoteCard } from "./components/NoteCard";
import { NoteEditor, type NoteDraft } from "./components/NoteEditor";
import { ModuleSwitcher } from "./components/ModuleSwitcher";
import { SettingsDialog } from "./components/SettingsDialog";
import { SortMenu } from "./components/SortMenu";
import { TitleBar } from "./components/TitleBar";
import { useWindowDrag } from "./hooks/useWindowDrag";
import { syncCloud } from "./lib/cloud";
import { shareBackupOnAndroid } from "./lib/mobileFiles";
import {
  consumeNativeWidgetCompletions,
  syncPersistentTodoNotification
} from "./lib/mobileNotifications";
import {
  completedRetentionMilliseconds,
  makeNote,
  mergeNotes,
  nextRecurrenceAt,
  normalizeRecurrence,
  refreshRecurringNotes,
  removeExpiredCompletedNotes,
  reorderNotes,
  sortNotes,
  toggleNoteCompletion
} from "./lib/notes";
import { isAndroidApp } from "./lib/platform";
import {
  createBackup,
  loadState,
  parseBackup,
  saveState
} from "./lib/storage";
import type {
  AppSettings,
  EntryKind,
  MainModule,
  MemoNote,
  PersistedState,
  SortMode,
  SyncState
} from "./types";

interface UndoState {
  noteId: string;
  title: string;
}

export default function App() {
  const windowDragHandlers = useWindowDrag(".title-bar");
  const [appState, setAppState] = useState<PersistedState>(() => loadState());
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingNote, setEditingNote] = useState<MemoNote | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [syncState, setSyncState] = useState<SyncState>("idle");
  const [syncMessage, setSyncMessage] = useState("");
  const [credentialsReady, setCredentialsReady] = useState(
    () => !window.memoDesktop
  );
  const [undoState, setUndoState] = useState<UndoState | null>(null);
  const [localMutationVersion, setLocalMutationVersion] = useState(0);
  const [recurrenceTick, setRecurrenceTick] = useState(0);
  const [completedCleanupTick, setCompletedCleanupTick] = useState(0);
  const stateRef = useRef(appState);
  const syncingRef = useRef(false);
  const syncRequestedRef = useRef(false);
  const undoTimer = useRef<number | undefined>(undefined);
  const editorOpenRef = useRef(editorOpen);
  const settingsOpenRef = useRef(settingsOpen);

  stateRef.current = appState;
  editorOpenRef.current = editorOpen;
  settingsOpenRef.current = settingsOpen;

  const markLocalMutation = useCallback(() => {
    setLocalMutationVersion((current) => current + 1);
  }, []);

  const closeEditor = useCallback(() => {
    setEditorOpen(false);
    setEditingNote(null);
  }, []);

  const closeSettings = useCallback(() => {
    setSettingsOpen(false);
  }, []);

  const openAndroidQuickAdd = useCallback(() => {
    setSettingsOpen(false);
    setAppState((current) => ({
      ...current,
      settings: { ...current.settings, activeModule: "todos" }
    }));
    setEditingNote(null);
    setEditorOpen(true);
  }, []);

  const completeAndroidTodo = useCallback(
    (todoId: string) => {
      const now = new Date();
      setAppState((current) => ({
        ...current,
        settings: { ...current.settings, activeModule: "todos" },
        notes: current.notes.map((note) =>
          note.id === todoId &&
          note.kind !== "note" &&
          !note.deletedAt &&
          !note.completedAt
            ? toggleNoteCompletion(note, now)
            : note
        )
      }));
      setSettingsOpen(false);
      setEditorOpen(false);
      setEditingNote(null);
      markLocalMutation();
    },
    [markLocalMutation]
  );

  const consumeWidgetCompletions = useCallback(async () => {
    const todoIds = await consumeNativeWidgetCompletions();
    if (todoIds.length === 0) return;
    const completedIds = new Set(todoIds);
    const hasPendingMatch = stateRef.current.notes.some(
      (note) =>
        completedIds.has(note.id) &&
        note.kind !== "note" &&
        !note.deletedAt &&
        !note.completedAt
    );
    if (!hasPendingMatch) return;

    const now = new Date();
    setAppState((current) => ({
      ...current,
      notes: current.notes.map((note) =>
        completedIds.has(note.id) &&
        note.kind !== "note" &&
        !note.deletedAt &&
        !note.completedAt
          ? toggleNoteCompletion(note, now)
          : note
      )
    }));
    markLocalMutation();
  }, [markLocalMutation]);

  useEffect(() => {
    if (!isAndroidApp()) return;
    let disposed = false;
    let removeListener: (() => Promise<void>) | undefined;
    const handleUrl = (url?: string) => {
      const normalizedUrl = url?.toLowerCase() ?? "";
      if (normalizedUrl.startsWith("qingjian://add-todo")) {
        openAndroidQuickAdd();
        return;
      }
      if (normalizedUrl.startsWith("qingjian://complete-todo")) {
        const todoId = new URL(url!).searchParams.get("todo");
        if (todoId) completeAndroidTodo(todoId);
        return;
      }
      if (normalizedUrl.startsWith("qingjian://open")) {
        const todoId = new URL(url!).searchParams.get("todo");
        setSettingsOpen(false);
        setEditorOpen(false);
        setEditingNote(null);
        setAppState((current) => ({
          ...current,
          settings: { ...current.settings, activeModule: "todos" }
        }));
        if (!todoId) return;
        const todo = stateRef.current.notes.find(
          (note) => note.id === todoId && note.kind !== "note" && !note.deletedAt
        );
        if (!todo) return;
        setEditingNote(todo);
        setEditorOpen(true);
      }
    };

    void CapacitorApp.getLaunchUrl().then((result) => handleUrl(result?.url));
    void CapacitorApp.addListener("appUrlOpen", ({ url }) => handleUrl(url)).then(
      (handle) => {
        if (disposed) {
          void handle.remove();
        } else {
          removeListener = handle.remove;
        }
      }
    );
    return () => {
      disposed = true;
      void removeListener?.();
    };
  }, [completeAndroidTodo, openAndroidQuickAdd]);

  useEffect(() => {
    if (!isAndroidApp()) return;
    let disposed = false;
    let removeListener: (() => Promise<void>) | undefined;
    const consume = () => {
      void consumeWidgetCompletions().catch((error) => {
        console.error("Unable to consume Android widget completions", error);
      });
    };

    consume();
    void CapacitorApp.addListener("appStateChange", ({ isActive }) => {
      if (isActive) consume();
    }).then((handle) => {
      if (disposed) {
        void handle.remove();
      } else {
        removeListener = handle.remove;
      }
    });
    return () => {
      disposed = true;
      void removeListener?.();
    };
  }, [consumeWidgetCompletions]);

  useEffect(() => {
    if (!isAndroidApp()) return;
    let disposed = false;
    let removeListener: (() => Promise<void>) | undefined;
    void CapacitorApp.addListener("backButton", () => {
      const openPopover = document.querySelector(
        ".datetime-popover, .choice-menu-popover, .module-popover, .sort-popover"
      );
      if (openPopover) {
        (document.activeElement ?? document.body).dispatchEvent(
          new KeyboardEvent("keydown", { key: "Escape", bubbles: true })
        );
        return;
      }
      if (editorOpenRef.current) {
        closeEditor();
        return;
      }
      if (settingsOpenRef.current) {
        closeSettings();
        return;
      }
      void CapacitorApp.minimizeApp();
    }).then((handle) => {
      if (disposed) {
        void handle.remove();
      } else {
        removeListener = handle.remove;
      }
    });
    return () => {
      disposed = true;
      void removeListener?.();
    };
  }, [closeEditor, closeSettings]);

  useEffect(() => {
    saveState(appState, localStorage, Boolean(window.memoDesktop));
    window.memoDesktop?.notifyMemoStateChanged();
    void syncPersistentTodoNotification(appState.notes).catch((error) => {
      console.error("Unable to update Android todo notification", error);
    });
  }, [appState]);

  useEffect(() => {
    if (!window.memoDesktop) return;
    const refreshFromDesktop = () => {
      const stored = loadState();
      setAppState((current) => ({
        ...stored,
        settings: {
          ...stored.settings,
          cloud: {
            ...stored.settings.cloud,
            token: current.settings.cloud.token,
            passphrase: current.settings.cloud.passphrase
          }
        }
      }));
    };
    window.memoDesktop.onMemoStateChanged(refreshFromDesktop);
    return () => window.memoDesktop?.offMemoStateChanged();
  }, []);

  useEffect(() => {
    if (!window.memoDesktop) return;
    let active = true;
    window.memoDesktop
      .getCloudSecrets()
      .then((secrets) => {
        if (!active) return;
        setAppState((current) => ({
          ...current,
          settings: {
            ...current.settings,
            cloud: { ...current.settings.cloud, ...secrets }
          }
        }));
      })
      .catch(() => {
        if (!active) return;
        setSyncState("error");
        setSyncMessage("无法读取系统安全凭据，请重新填写 GitHub Token");
      })
      .finally(() => {
        if (active) setCredentialsReady(true);
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    void window.memoDesktop?.setCloseBehavior(appState.settings.closeBehavior);
  }, [appState.settings.closeBehavior]);

  useEffect(() => {
    void window.memoDesktop?.setStartupSettings({
      launchAtStartup: appState.settings.launchAtStartup,
      startupView: appState.settings.startupView
    });
  }, [
    appState.settings.launchAtStartup,
    appState.settings.startupView
  ]);

  const activeTodos = useMemo(
    () =>
      sortNotes(
        appState.notes.filter(
          (note) => note.kind !== "note" && !note.completedAt
        ),
        appState.settings.sortMode
      ),
    [appState.notes, appState.settings.sortMode]
  );
  const journalNotes = useMemo(
    () =>
      sortNotes(
        appState.notes.filter((note) => note.kind === "note"),
        "manual"
      ),
    [appState.notes]
  );
  const completedNotes = useMemo(
    () =>
      sortNotes(
        appState.notes.filter(
          (note) => note.kind !== "note" && Boolean(note.completedAt)
        ),
        "manual"
      ).sort(
        (a, b) =>
          Date.parse(b.completedAt) - Date.parse(a.completedAt) ||
          b.order - a.order
      ),
    [appState.notes]
  );

  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: { distance: 1 }
    }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates
    })
  );

  const performSync = useCallback(async (override?: AppSettings) => {
    if (syncingRef.current) {
      syncRequestedRef.current = true;
      return;
    }
    const settings = override ?? stateRef.current.settings;
    if (settings.storageMode !== "cloud") return;

    syncingRef.current = true;
    setSyncState("syncing");
    setSyncMessage("正在安全地合并本机与云端数据…");
    try {
      const result = await syncCloud(stateRef.current.notes, settings.cloud);
      setAppState((current) => ({
        ...current,
        notes: mergeNotes(current.notes, result.notes)
      }));
      setSyncState("synced");
      const revision = (result.commitSha || result.fileSha).slice(0, 7);
      setSyncMessage(
        result.changed
          ? `${result.created ? "已创建" : "已更新"} GitHub 加密文件${revision ? ` · ${revision}` : ""}`
          : `已是最新版本${revision ? ` · ${revision}` : ""}`
      );
    } catch (error) {
      setSyncState(navigator.onLine ? "error" : "offline");
      setSyncMessage(error instanceof Error ? error.message : "同步失败，请稍后重试");
      throw error;
    } finally {
      syncingRef.current = false;
      if (syncRequestedRef.current) {
        syncRequestedRef.current = false;
        window.setTimeout(() => {
          void performSync().catch(() => undefined);
        }, 0);
      }
    }
  }, []);

  useEffect(() => {
    if (!localMutationVersion) return;
    const { settings } = appState;
    if (
      !credentialsReady ||
      settings.storageMode !== "cloud" ||
      !settings.cloud.autoSync ||
      !navigator.onLine
    ) {
      return;
    }
    void performSync().catch(() => undefined);
  }, [
    localMutationVersion,
    credentialsReady,
    appState.settings.storageMode,
    appState.settings.cloud.autoSync,
    performSync
  ]);

  useEffect(() => {
    const now = new Date();
    const refreshed = refreshRecurringNotes(appState.notes, now);
    if (refreshed !== appState.notes) {
      setAppState((current) => ({
        ...current,
        notes: refreshRecurringNotes(current.notes, now)
      }));
      markLocalMutation();
      return;
    }

    const nextReset = appState.notes.reduce((earliest, note) => {
      if (!note.completedAt || !note.recurrenceNextAt || note.deletedAt) {
        return earliest;
      }
      const value = Date.parse(note.recurrenceNextAt);
      return Number.isNaN(value) || value >= earliest ? earliest : value;
    }, Number.POSITIVE_INFINITY);
    if (!Number.isFinite(nextReset)) return;
    const delay = Math.min(
      2_147_000_000,
      Math.max(50, nextReset - now.getTime() + 50)
    );
    const timer = window.setTimeout(
      () => setRecurrenceTick((current) => current + 1),
      delay
    );
    return () => window.clearTimeout(timer);
  }, [appState.notes, markLocalMutation, recurrenceTick]);

  useEffect(() => {
    const retention = appState.settings.completedRetention;
    const now = new Date();
    const cleaned = removeExpiredCompletedNotes(
      appState.notes,
      retention,
      now
    );
    if (cleaned !== appState.notes) {
      setAppState((current) => ({
        ...current,
        notes: removeExpiredCompletedNotes(
          current.notes,
          current.settings.completedRetention,
          now
        )
      }));
      markLocalMutation();
      return;
    }

    const retentionMilliseconds =
      completedRetentionMilliseconds(retention);
    if (!Number.isFinite(retentionMilliseconds)) return;
    const nextCleanup = appState.notes.reduce((earliest, note) => {
      if (
        note.kind === "note" ||
        note.deletedAt ||
        !note.completedAt ||
        normalizeRecurrence(note.recurrence).frequency !== "none"
      ) {
        return earliest;
      }
      const completedTime = Date.parse(note.completedAt);
      if (Number.isNaN(completedTime)) return earliest;
      return Math.min(
        earliest,
        completedTime + retentionMilliseconds
      );
    }, Number.POSITIVE_INFINITY);
    if (!Number.isFinite(nextCleanup)) return;

    const timer = window.setTimeout(
      () => setCompletedCleanupTick((current) => current + 1),
      Math.min(2_147_483_647, Math.max(1, nextCleanup - Date.now()))
    );
    return () => window.clearTimeout(timer);
  }, [
    appState.notes,
    appState.settings.completedRetention,
    completedCleanupTick,
    markLocalMutation
  ]);

  useEffect(() => {
    const { settings } = appState;
    if (!credentialsReady || settings.storageMode !== "cloud") {
      setSyncState("idle");
      setSyncMessage("");
      return;
    }
    if (!settings.cloud.autoSync) return;

    const androidApp = isAndroidApp();
    let appIsActive = !androidApp || document.visibilityState === "visible";
    let consecutiveFailures = 0;
    let nextAttemptAt = 0;
    const syncIfActive = () => {
      if ((androidApp && !appIsActive) || !navigator.onLine) return;
      if (Date.now() < nextAttemptAt) return;
      void performSync()
        .then(() => {
          consecutiveFailures = 0;
          nextAttemptAt = 0;
        })
        .catch(() => {
          consecutiveFailures += 1;
          nextAttemptAt =
            Date.now() +
            Math.min(
              60_000,
              Math.max(1, settings.cloud.syncIntervalSeconds) *
                1000 *
                2 ** Math.min(consecutiveFailures, 6)
            );
        });
    };

    syncIfActive();
    const interval = window.setInterval(
      syncIfActive,
      Math.max(1, settings.cloud.syncIntervalSeconds) * 1000
    );
    const syncWhenOnline = () => {
      consecutiveFailures = 0;
      nextAttemptAt = 0;
      syncIfActive();
    };
    const setOffline = () => {
      setSyncState("offline");
      setSyncMessage("当前设备离线，本地修改会在联网后同步");
    };
    window.addEventListener("online", syncWhenOnline);
    window.addEventListener("offline", setOffline);
    window.addEventListener("focus", syncIfActive);
    let disposed = false;
    let removeAppStateListener: (() => Promise<void>) | undefined;
    if (androidApp) {
      void CapacitorApp.addListener("appStateChange", ({ isActive }) => {
        appIsActive = isActive;
        if (isActive) syncIfActive();
      }).then((handle) => {
        if (disposed) {
          void handle.remove();
        } else {
          removeAppStateListener = handle.remove;
        }
      });
    }
    return () => {
      disposed = true;
      window.clearInterval(interval);
      window.removeEventListener("online", syncWhenOnline);
      window.removeEventListener("offline", setOffline);
      window.removeEventListener("focus", syncIfActive);
      void removeAppStateListener?.();
    };
  }, [
    credentialsReady,
    appState.settings.storageMode,
    appState.settings.cloud.repositoryUrl,
    appState.settings.cloud.branch,
    appState.settings.cloud.filePath,
    appState.settings.cloud.token,
    appState.settings.cloud.passphrase,
    appState.settings.cloud.autoSync,
    appState.settings.cloud.syncIntervalSeconds,
    performSync
  ]);

  const openNewNote = () => {
    setEditingNote(null);
    setEditorOpen(true);
  };

  const setActiveModule = (activeModule: MainModule) => {
    setAppState((current) => ({
      ...current,
      settings: { ...current.settings, activeModule }
    }));
  };

  const openEditNote = (note: MemoNote) => {
    setEditingNote(note);
    setEditorOpen(true);
  };

  const saveNote = (draft: NoteDraft) => {
    const nowDate = new Date();
    const now = nowDate.toISOString();
    markLocalMutation();
    setAppState((current) => {
      if (!editingNote) {
        return {
          ...current,
          notes: [...current.notes, makeNote(draft, current.notes)]
        };
      }
      return {
        ...current,
        notes: current.notes.map((note) =>
          note.id === editingNote.id
            ? (() => {
                const recurrence = normalizeRecurrence(
                  draft.recurrence,
                  draft.targetAt ? new Date(draft.targetAt) : nowDate
                );
                const targetTime = Date.parse(draft.targetAt);
                const recurrenceNextAt =
                  !Number.isNaN(targetTime) &&
                  targetTime > nowDate.getTime()
                    ? new Date(targetTime).toISOString()
                    : nextRecurrenceAt(recurrence, nowDate);
                const nextNote = {
                  ...note,
                  ...draft,
                  recurrence,
                  recurrenceNextAt:
                    note.completedAt && recurrence.frequency !== "none"
                      ? recurrenceNextAt
                      : "",
                  updatedAt: now
                };
                return nextNote;
              })()
            : note
        )
      };
    });
    setEditorOpen(false);
    setEditingNote(null);
  };

  const deleteNote = (note: MemoNote) => {
    const timestamp = new Date().toISOString();
    markLocalMutation();
    setAppState((current) => ({
      ...current,
      notes: current.notes.map((item) =>
        item.id === note.id ? { ...item, deletedAt: timestamp, updatedAt: timestamp } : item
      )
    }));
    if (undoTimer.current) window.clearTimeout(undoTimer.current);
    setUndoState({ noteId: note.id, title: note.title || "无主题" });
    undoTimer.current = window.setTimeout(() => setUndoState(null), 5000);
  };

  const undoDelete = () => {
    if (!undoState) return;
    const timestamp = new Date().toISOString();
    markLocalMutation();
    setAppState((current) => ({
      ...current,
      notes: current.notes.map((note) =>
        note.id === undoState.noteId ? { ...note, deletedAt: "", updatedAt: timestamp } : note
      )
    }));
    setUndoState(null);
  };

  const toggleComplete = (note: MemoNote) => {
    const now = new Date();
    markLocalMutation();
    setAppState((current) => ({
      ...current,
      notes: current.notes.map((item) =>
        item.id === note.id ? toggleNoteCompletion(item, now) : item
      )
    }));
  };

  const handleDragEnd = ({ active, over }: DragEndEvent) => {
    const isJournal = appState.settings.activeModule === "notes";
    if (
      !over ||
      active.id === over.id ||
      (!isJournal && appState.settings.sortMode !== "manual")
    ) return;
    markLocalMutation();
    const visibleIds = (isJournal ? journalNotes : activeTodos).map(
      (note) => note.id
    );
    setAppState((current) => ({
      ...current,
      notes: reorderNotes(
        current.notes,
        String(active.id),
        String(over.id),
        new Date(),
        visibleIds
      )
    }));
  };

  const setSortMode = (sortMode: SortMode) => {
    setAppState((current) => ({
      ...current,
      settings: { ...current.settings, sortMode }
    }));
  };

  const saveSettings = async (settings: AppSettings) => {
    try {
      if (window.memoDesktop) {
        await window.memoDesktop.setCloudSecrets({
          token: settings.cloud.token,
          passphrase: settings.cloud.passphrase
        });
        await window.memoDesktop.setCloseBehavior(settings.closeBehavior);
        const startupApplied = await window.memoDesktop.setStartupSettings({
          launchAtStartup: settings.launchAtStartup,
          startupView: settings.startupView
        });
        if (settings.launchAtStartup && !startupApplied) {
          throw new Error("无法写入 Windows 开机启动项，请检查安全软件的启动项拦截设置");
        }
      }
      setAppState((current) => ({ ...current, settings }));
      setSettingsOpen(false);
    } catch (error) {
      setSyncState("error");
      setSyncMessage(
        error instanceof Error ? error.message : "无法保存系统安全凭据"
      );
    }
  };

  const testSync = async (settings: AppSettings) => {
    try {
      await performSync(settings);
    } catch {
      // The detailed error is rendered inside the settings dialog.
    }
  };

  const exportBackup = async () => {
    try {
      const backup = createBackup(stateRef.current);
      const filename = `轻笺备份-${new Date().toISOString().slice(0, 10)}.json`;
      if (await shareBackupOnAndroid(backup, filename)) return;

      const url = URL.createObjectURL(backup);
      const link = document.createElement("a");
      link.href = url;
      link.download = filename;
      link.click();
      URL.revokeObjectURL(url);
    } catch (error) {
      setSyncMessage(
        error instanceof Error ? error.message : "无法导出备份"
      );
      setSyncState("error");
    }
  };

  const importBackup = async (file: File) => {
    try {
      const next = parseBackup(await file.text());
      const current = stateRef.current;
      const sameRepository =
        next.settings.cloud.repositoryUrl ===
        current.settings.cloud.repositoryUrl;
      const secrets = {
        token: sameRepository ? current.settings.cloud.token : "",
        passphrase: sameRepository ? current.settings.cloud.passphrase : ""
      };
      if (window.memoDesktop) {
        await window.memoDesktop.setCloudSecrets(secrets);
      }
      markLocalMutation();
      setAppState({
        ...next,
        settings: {
          ...next.settings,
          cloud: {
            ...next.settings.cloud,
            ...secrets
          }
        }
      });
      setSyncMessage(`已从 ${file.name} 恢复 ${next.notes.filter((note) => !note.deletedAt).length} 条记录`);
      setSyncState("synced");
    } catch (error) {
      setSyncMessage(error instanceof Error ? error.message : "导入失败");
      setSyncState("error");
    }
  };

  const activeModule = appState.settings.activeModule;
  const isJournalModule = activeModule === "notes";
  const visibleEntries = isJournalModule ? journalNotes : activeTodos;
  const editorKind: EntryKind =
    editingNote?.kind ?? (isJournalModule ? "note" : "todo");
  const dragEnabled =
    isJournalModule || appState.settings.sortMode === "manual";

  return (
    <div
      className="app-shell"
      {...windowDragHandlers}
      style={
        {
          "--note-title-size": `${appState.settings.noteTitleSize}px`,
          "--note-content-size": `${appState.settings.noteContentSize}px`
        } as React.CSSProperties
      }
    >
      <a className="skip-link" href="#main-content">
        跳到记录列表
      </a>
      <TitleBar
        storageMode={appState.settings.storageMode}
        syncState={syncState}
        onToggleFloating={() =>
          void window.memoDesktop?.toggleFloatingWindow()
        }
        onOpenSettings={() => {
          setEditorOpen(false);
          setEditingNote(null);
          setSettingsOpen(true);
        }}
      />

      <main className="main-content" id="main-content" tabIndex={-1}>
        <section className="list-toolbar">
          <div className="list-heading">
            <ModuleSwitcher
              value={activeModule}
              onChange={setActiveModule}
            />
            <span className="note-summary">
              <strong>{visibleEntries.length}</strong>{" "}
              {isJournalModule ? "条笔记" : "条待完成"}
            </span>
          </div>
          {!isJournalModule && (
            <SortMenu
              value={appState.settings.sortMode}
              onChange={setSortMode}
            />
          )}
        </section>

        {visibleEntries.length ? (
          <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
            <SortableContext
              items={visibleEntries.map((note) => note.id)}
              strategy={rectSortingStrategy}
            >
              <section
                className="notes-list"
                aria-label={
                  isJournalModule ? "笔记列表" : "待办事项列表"
                }
              >
                {visibleEntries.map((note) => (
                  <NoteCard
                    key={note.id}
                    note={note}
                    dragEnabled={dragEnabled}
                    onEdit={openEditNote}
                    onDelete={deleteNote}
                    onToggleComplete={
                      isJournalModule ? undefined : toggleComplete
                    }
                  />
                ))}
              </section>
            </SortableContext>
          </DndContext>
        ) : (
          <section
            className={`empty-state ${
              !isJournalModule && completedNotes.length ? "completed-empty" : ""
            }`}
          >
            <div className="empty-paper">
              <span />
              <span />
              <span />
            </div>
            <h2>
              {isJournalModule
                ? "还没有笔记"
                : completedNotes.length
                  ? "当前事项都完成了"
                  : "还没有待办事项"}
            </h2>
            {(isJournalModule || !completedNotes.length) && (
              <>
                <p>
                  {isJournalModule
                    ? "记录想法、资料，或任何需要留存的内容。"
                    : "添加一件准备完成的事情。"}
                </p>
                <button className="primary-button" onClick={openNewNote}>
                  <Plus size={18} />
                  {isJournalModule ? "添加第一条笔记" : "添加第一个待办"}
                </button>
              </>
            )}
          </section>
        )}

        {!isJournalModule && completedNotes.length > 0 && (
          <section className="completed-section" aria-labelledby="completed-heading">
            <div className="completed-heading">
              <div>
                <CircleCheckBig size={18} aria-hidden="true" />
                <h2 id="completed-heading">已完成</h2>
              </div>
            </div>
            <section
              className="notes-list completed-notes-list"
              aria-label="已完成待办事项列表"
            >
              {completedNotes.map((note) => (
                <NoteCard
                  key={note.id}
                  note={note}
                  dragEnabled={false}
                  onEdit={openEditNote}
                  onDelete={deleteNote}
                  onToggleComplete={toggleComplete}
                />
              ))}
            </section>
          </section>
        )}
      </main>

      {appState.settings.storageMode === "cloud" && (
        <button
          className={`sync-fab ${syncState}`}
          onClick={() => void performSync().catch(() => undefined)}
          title={syncMessage || "立即同步"}
          aria-label="立即同步"
          disabled={syncState === "syncing"}
        >
          <RefreshCw size={17} className={syncState === "syncing" ? "spin" : ""} />
        </button>
      )}

      <button
        className="add-button"
        onClick={openNewNote}
        aria-label={isJournalModule ? "添加笔记" : "添加待办事项"}
      >
        <Plus size={23} />
        <span>添加</span>
      </button>

      {undoState && (
        <div className="undo-toast" role="status">
          <span>已删除“{undoState.title}”</span>
          <button onClick={undoDelete}>
            <Undo2 size={15} />
            撤销
          </button>
        </div>
      )}

      {editorOpen && (
        <NoteEditor
          note={editingNote}
          kind={editorKind}
          onCancel={closeEditor}
          onSave={saveNote}
        />
      )}

      {settingsOpen && (
        <SettingsDialog
          settings={appState.settings}
          syncState={syncState}
          syncMessage={syncMessage}
          onCancel={closeSettings}
          onSave={saveSettings}
          onSync={testSync}
          onPreviewFloatingAppearance={(value) =>
            window.memoDesktop?.previewFloatingAppearance(value)
          }
          onExport={exportBackup}
          onImport={importBackup}
        />
      )}
    </div>
  );
}
