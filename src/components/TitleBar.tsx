import {
  Cloud,
  CloudOff,
  Copy,
  Minus,
  PictureInPicture2,
  Settings2,
  Square,
  StickyNote,
  X
} from "lucide-react";
import { useEffect, useState } from "react";
import type { SyncState } from "../types";

interface TitleBarProps {
  storageMode: "local" | "cloud";
  syncState: SyncState;
  onToggleFloating: () => void;
  onOpenSettings: () => void;
}

export function TitleBar({
  storageMode,
  syncState,
  onToggleFloating,
  onOpenSettings
}: TitleBarProps) {
  const desktop = Boolean(window.memoDesktop);
  const [maximized, setMaximized] = useState(false);

  useEffect(() => {
    if (!window.memoDesktop) return;
    void window.memoDesktop.getMaximized().then(setMaximized);
    window.memoDesktop.onMaximizedChanged(setMaximized);
    return () => window.memoDesktop?.offMaximizedChanged();
  }, []);
  const syncLabel =
    storageMode === "local"
      ? "本地"
      : syncState === "syncing"
        ? "同步中"
        : syncState === "synced"
          ? "已同步"
          : syncState === "error"
            ? "同步异常"
            : syncState === "offline"
              ? "离线"
              : "云端";

  return (
    <header
      className="title-bar"
      onDoubleClick={() => window.memoDesktop?.toggleMaximize()}
    >
      <div className="brand drag-region" aria-label="拖动窗口">
        <span className="brand-mark" aria-hidden="true">
          <StickyNote size={17} />
        </span>
        <span className="brand-text">轻笺</span>
        <span className={`storage-pill ${syncState}`}>
          {storageMode === "cloud" ? (
            syncState === "offline" || syncState === "error" ? (
              <CloudOff size={12} />
            ) : (
              <Cloud size={12} />
            )
          ) : (
            <span className="local-dot" />
          )}
          {syncLabel}
        </span>
      </div>
      <div
        className="window-actions no-drag"
        onDoubleClick={(event) => event.stopPropagation()}
      >
        {desktop && (
          <button
            className="icon-button"
            onClick={onToggleFloating}
            title="显示或隐藏悬浮窗"
            aria-label="显示或隐藏悬浮窗"
          >
            <PictureInPicture2 size={17} />
          </button>
        )}
        <button
          className="icon-button"
          onClick={onOpenSettings}
          title="设置"
          aria-label="设置"
        >
          <Settings2 size={17} />
        </button>
        {desktop && (
          <>
            <button
              className="icon-button"
              onClick={() => window.memoDesktop?.minimize()}
              title="最小化"
              aria-label="最小化"
            >
              <Minus size={17} />
            </button>
            <button
              className="icon-button"
              onClick={() =>
                void window.memoDesktop?.toggleMaximize().then(setMaximized)
              }
              title={maximized ? "还原窗口" : "最大化"}
              aria-label={maximized ? "还原窗口" : "最大化"}
            >
              {maximized ? <Copy size={15} /> : <Square size={15} />}
            </button>
            <button
              className="icon-button close-button"
              onClick={() => window.memoDesktop?.close()}
              title="关闭"
              aria-label="关闭"
            >
              <X size={17} />
            </button>
          </>
        )}
      </div>
    </header>
  );
}
