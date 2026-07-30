import {
  BatteryCharging,
  BellRing,
  Blend,
  Check,
  ChevronRight,
  Copy,
  Download,
  ExternalLink,
  File as FileIcon,
  FolderGit2,
  Grid2X2Plus,
  GitBranch,
  HardDrive,
  ListTodo,
  PanelTop,
  Power,
  RefreshCw,
  Rocket,
  ShieldCheck,
  StickyNote,
  Timer,
  Trash2,
  Type,
  Upload,
  Eye,
  EyeOff,
  X
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { validateCloudSettings } from "../lib/cloud";
import {
  openAndroidAutoStartSettings,
  openAndroidBatterySettings,
  openAndroidNotificationSettings,
  requestQuickAddWidget,
  requestTodoListWidget
} from "../lib/deviceActions";
import { COMPLETED_RETENTION_OPTIONS } from "../lib/notes";
import { isAndroidApp } from "../lib/platform";
import type { AppSettings, FloatingAppearance, SyncState } from "../types";
import { SelectMenu } from "./SelectMenu";

interface SettingsDialogProps {
  settings: AppSettings;
  syncState: SyncState;
  syncMessage: string;
  onCancel: () => void;
  onSave: (settings: AppSettings) => void | Promise<void>;
  onSync: (settings: AppSettings) => Promise<void>;
  onPreviewFloatingAppearance: (value: FloatingAppearance) => void;
  onExport: () => void;
  onImport: (file: File) => void;
}

const TOKEN_URL =
  "https://github.com/settings/personal-access-tokens/new?name=Qingjian+Memo&description=Encrypted+memo+file+sync&contents=write";

const STARTUP_VIEW_OPTIONS = [
  { value: "restore", label: "恢复上次窗口状态" },
  { value: "main", label: "仅主菜单" },
  { value: "floating", label: "仅悬浮窗" },
  { value: "both", label: "主菜单和悬浮窗" }
] as const;

export function SettingsDialog({
  settings,
  syncState,
  syncMessage,
  onCancel,
  onSave,
  onSync,
  onPreviewFloatingAppearance,
  onExport,
  onImport
}: SettingsDialogProps) {
  const androidApp = isAndroidApp();
  const [draft, setDraft] = useState<AppSettings>(() => structuredClone(settings));
  const [copied, setCopied] = useState(false);
  const [showToken, setShowToken] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [formError, setFormError] = useState("");
  const [deviceActionMessage, setDeviceActionMessage] = useState("");
  const [widgetRequesting, setWidgetRequesting] = useState<
    "quick" | "list" | null
  >(null);
  const [saving, setSaving] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);

  const floatingAppearance = (value: AppSettings): FloatingAppearance => ({
    noteTitleSize: value.noteTitleSize,
    noteContentSize: value.noteContentSize,
    floatingBackgroundOpacity: value.floatingBackgroundOpacity,
    floatingNoteOpacity: value.floatingNoteOpacity
  });

  const closeDialog = () => {
    onPreviewFloatingAppearance(floatingAppearance(settings));
    onCancel();
  };

  useEffect(() => {
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        if (document.querySelector(".choice-menu-popover")) return;
        onPreviewFloatingAppearance(floatingAppearance(settings));
        onCancel();
      }
    };
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [onCancel, onPreviewFloatingAppearance, settings]);

  const updateAppearance = (patch: Partial<FloatingAppearance>) => {
    const next = { ...draft, ...patch };
    setDraft(next);
    onPreviewFloatingAppearance(floatingAppearance(next));
  };

  const updateCloud = <Key extends keyof AppSettings["cloud"]>(
    key: Key,
    value: AppSettings["cloud"][Key]
  ) => {
    setDraft((current) => ({
      ...current,
      cloud: { ...current.cloud, [key]: value }
    }));
    setFormError("");
  };

  const checkCloud = () => {
    if (draft.storageMode !== "cloud") return true;
    try {
      validateCloudSettings(draft.cloud);
      setFormError("");
      return true;
    } catch (error) {
      setFormError(error instanceof Error ? error.message : "请检查 GitHub 配置");
      return false;
    }
  };

  const handleSync = async () => {
    if (!checkCloud()) return;
    await onSync(draft);
  };

  const handleSave = async () => {
    if (!checkCloud()) return;
    setSaving(true);
    try {
      await onSave(draft);
    } finally {
      setSaving(false);
    }
  };

  const openTokenPage = () => {
    if (window.memoDesktop) {
      void window.memoDesktop.openExternal(TOKEN_URL);
      return;
    }
    window.open(TOKEN_URL, "_blank", "noopener,noreferrer");
  };

  const copyConfig = async () => {
    await navigator.clipboard.writeText(
      [
        `仓库：${draft.cloud.repositoryUrl.trim()}`,
        `分支：${draft.cloud.branch.trim()}`,
        `文件：${draft.cloud.filePath.trim()}`
      ].join("\n")
    );
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1600);
  };

  const runDeviceAction = async (action: () => Promise<string>) => {
    setDeviceActionMessage("");
    try {
      setDeviceActionMessage(await action());
    } catch (error) {
      setDeviceActionMessage(
        error instanceof Error ? error.message : "无法打开系统设置"
      );
    }
  };

  const handleWidgetRequest = async (kind: "quick" | "list") => {
    setWidgetRequesting(kind);
    setDeviceActionMessage("正在向系统桌面请求添加小部件…");
    try {
      setDeviceActionMessage(
        await (kind === "quick"
          ? requestQuickAddWidget()
          : requestTodoListWidget())
      );
    } catch (error) {
      setDeviceActionMessage(
        error instanceof Error ? error.message : "无法请求添加桌面小部件"
      );
    } finally {
      setWidgetRequesting(null);
    }
  };

  return (
    <div className="modal-backdrop" role="presentation" onMouseDown={closeDialog}>
      <section
        className="settings-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="settings-title"
        onMouseDown={(event) => event.stopPropagation()}
      >
        <header className="dialog-header">
          <div>
            <span className="eyebrow">数据与设备</span>
            <h2 id="settings-title">设置</h2>
          </div>
          <button className="icon-button" onClick={closeDialog} aria-label="关闭设置">
            <X size={19} />
          </button>
        </header>

        <div className="settings-scroll">
          <section className="settings-section">
            <h3>存储方式</h3>
            <div className="storage-cards">
              <button
                className={draft.storageMode === "local" ? "selected" : ""}
                onClick={() =>
                  setDraft((current) => ({ ...current, storageMode: "local" }))
                }
              >
                <HardDrive size={21} />
                <strong>仅本地</strong>
                <span>数据只保存在当前设备</span>
              </button>
              <button
                className={draft.storageMode === "cloud" ? "selected" : ""}
                onClick={() =>
                  setDraft((current) => ({ ...current, storageMode: "cloud" }))
                }
              >
                <FolderGit2 size={21} />
                <strong>GitHub 加密同步</strong>
                <span>私有仓库中只放一个密文文件</span>
              </button>
            </div>
          </section>

          <section className="settings-section completed-retention-section">
            <div className="section-heading">
              <div>
                <h3>已完成事项</h3>
                <p>按完成时间自动清理普通待办；周期待办不会被删除。</p>
              </div>
            </div>
            <div className="retention-control">
              <span>
                <strong>
                  <Trash2 size={16} aria-hidden="true" />
                  自动删除
                </strong>
                <small>
                  保存设置后，已经超过所选时间的已完成事项也会立即清理。
                </small>
              </span>
              <SelectMenu
                label="已完成事项保留时间"
                value={draft.completedRetention}
                options={COMPLETED_RETENTION_OPTIONS}
                onChange={(completedRetention) =>
                  setDraft((current) => ({
                    ...current,
                    completedRetention
                  }))
                }
              />
            </div>
          </section>

          <section className="settings-section">
            <div className="section-heading">
              <div>
                <h3>便签文字</h3>
                <p>分别调整标题和正文大小，右侧示例会立即预览。</p>
              </div>
            </div>
            <div className="typography-settings-grid">
              <div className="typography-controls">
                <label className="range-control compact">
                  <span className="range-heading">
                    <span>
                      <Type size={16} aria-hidden="true" />
                      标题字号
                    </span>
                    <output>{draft.noteTitleSize}px</output>
                  </span>
                  <input
                    type="range"
                    min="13"
                    max="24"
                    step="1"
                    value={draft.noteTitleSize}
                    style={
                      {
                        "--range-progress": `${
                          ((draft.noteTitleSize - 13) / 11) * 100
                        }%`
                      } as React.CSSProperties
                    }
                    aria-label="便签标题字号"
                    onChange={(event) =>
                      updateAppearance({ noteTitleSize: Number(event.target.value) })
                    }
                  />
                </label>
                <label className="range-control compact">
                  <span className="range-heading">
                    <span>
                      <Type size={14} aria-hidden="true" />
                      正文字号
                    </span>
                    <output>{draft.noteContentSize}px</output>
                  </span>
                  <input
                    type="range"
                    min="11"
                    max="20"
                    step="1"
                    value={draft.noteContentSize}
                    style={
                      {
                        "--range-progress": `${
                          ((draft.noteContentSize - 11) / 9) * 100
                        }%`
                      } as React.CSSProperties
                    }
                    aria-label="便签正文字号"
                    onChange={(event) =>
                      updateAppearance({ noteContentSize: Number(event.target.value) })
                    }
                  />
                </label>
              </div>
              <article className="typography-preview" aria-label="便签文字预览">
                <span className="preview-kicker">实时预览</span>
                <strong style={{ fontSize: `${draft.noteTitleSize}px` }}>
                  今天也要记录灵感
                </strong>
                <p style={{ fontSize: `${draft.noteContentSize}px` }}>
                  {androidApp
                    ? "标题与正文会同步应用到手机和电脑。"
                    : "标题与正文会同步应用到主菜单和悬浮窗。"}
                </p>
              </article>
            </div>
          </section>

          {!androidApp && (
          <section className="settings-section">
            <div className="section-heading">
              <div>
                <h3>悬浮窗透明度</h3>
                <p>背景和便签互不影响，均可从完全透明调到完全不透明。</p>
              </div>
            </div>
            <div className="opacity-controls">
              <label className="range-control">
                <span className="range-heading">
                  <span>
                    <Blend size={16} aria-hidden="true" />
                    背景透明度
                  </span>
                  <output>
                    {Math.round(draft.floatingBackgroundOpacity * 100)}%
                  </output>
                </span>
                <input
                  type="range"
                  min="0"
                  max="100"
                  step="1"
                  value={Math.round(draft.floatingBackgroundOpacity * 100)}
                  style={
                    {
                      "--range-progress": `${
                        draft.floatingBackgroundOpacity * 100
                      }%`
                    } as React.CSSProperties
                  }
                  disabled={!window.memoDesktop}
                  aria-label="悬浮窗背景透明度"
                  onChange={(event) =>
                    updateAppearance({
                      floatingBackgroundOpacity: Number(event.target.value) / 100
                    })
                  }
                />
                <span className="range-scale">
                  <span>0% 透明</span>
                  <span>100% 不透明</span>
                </span>
              </label>
              <label className="range-control">
                <span className="range-heading">
                  <span>
                    <StickyNote size={16} aria-hidden="true" />
                    便签透明度
                  </span>
                  <output>{Math.round(draft.floatingNoteOpacity * 100)}%</output>
                </span>
                <input
                  type="range"
                  min="0"
                  max="100"
                  step="1"
                  value={Math.round(draft.floatingNoteOpacity * 100)}
                  style={
                    {
                      "--range-progress": `${draft.floatingNoteOpacity * 100}%`
                    } as React.CSSProperties
                  }
                  disabled={!window.memoDesktop}
                  aria-label="悬浮窗便签透明度"
                  onChange={(event) =>
                    updateAppearance({
                      floatingNoteOpacity: Number(event.target.value) / 100
                    })
                  }
                />
                <span className="range-scale">
                  <span>0% 透明</span>
                  <span>100% 不透明</span>
                </span>
              </label>
            </div>
            {!window.memoDesktop && (
              <p className="desktop-only-hint">透明度调节仅在桌面版中生效。</p>
            )}
          </section>
          )}

          {window.memoDesktop && (
            <section className="settings-section">
              <div className="section-heading">
                <div>
                  <h3>窗口与启动</h3>
                  <p>设置开机自启、启动后的窗口，以及关闭主菜单时的行为。</p>
                </div>
              </div>
              <div className="startup-preferences">
                <label className="toggle-row compact-toggle">
                  <span>
                    <strong>开机自启</strong>
                    <small>登录 Windows 后自动启动轻笺。</small>
                  </span>
                  <input
                    type="checkbox"
                    checked={draft.launchAtStartup}
                    onChange={(event) =>
                      setDraft((current) => ({
                        ...current,
                        launchAtStartup: event.target.checked
                      }))
                    }
                  />
                  <span className="switch" aria-hidden="true" />
                </label>
                <div className="startup-view-control">
                  <span>
                    <strong>启动后显示</strong>
                    <small>“恢复上次”会记住主菜单和悬浮窗的显示状态。</small>
                  </span>
                  <SelectMenu
                    label="启动后显示"
                    value={draft.startupView}
                    options={STARTUP_VIEW_OPTIONS}
                    onChange={(startupView) =>
                      setDraft((current) => ({
                        ...current,
                        startupView
                      }))
                    }
                  />
                </div>
              </div>
              <h4 className="settings-subheading">关闭主菜单时</h4>
              <div className="storage-cards close-behavior-options">
                <button
                  className={draft.closeBehavior === "quit" ? "selected" : ""}
                  onClick={() =>
                    setDraft((current) => ({ ...current, closeBehavior: "quit" }))
                  }
                >
                  <Power size={20} />
                  <strong>直接退出</strong>
                  <span>关闭主菜单时结束程序</span>
                </button>
                <button
                  className={draft.closeBehavior === "tray" ? "selected" : ""}
                  onClick={() =>
                    setDraft((current) => ({ ...current, closeBehavior: "tray" }))
                  }
                >
                  <PanelTop size={20} />
                  <strong>最小化到托盘</strong>
                  <span>从托盘图标重新打开主菜单</span>
                </button>
              </div>
            </section>
          )}

          {androidApp && (
            <section className="settings-section android-device-section">
              <div className="section-heading">
                <div>
                  <h3>桌面快捷入口与后台</h3>
                  <p>
                    添加 1×1 快速新建按钮，或前往手机系统允许通知、自启动和后台运行。
                    只有编辑时勾选“常驻手机通知栏”的事项会显示；勾选多条后会分组并可逐条展开。
                  </p>
                </div>
              </div>
              <div className="android-tool-list">
                <button
                  type="button"
                  disabled={widgetRequesting !== null}
                  onClick={() => void handleWidgetRequest("list")}
                >
                  <span className="android-tool-icon widget">
                    <ListTodo size={19} aria-hidden="true" />
                  </span>
                  <span>
                    <strong>添加待办列表小部件</strong>
                    <small>
                      可拉伸至半屏或接近全屏，显示标题、内容、优先级、时间和完成按钮。
                    </small>
                  </span>
                  {widgetRequesting === "list" ? (
                    <RefreshCw className="sync-spin" size={17} aria-hidden="true" />
                  ) : (
                    <ChevronRight size={17} aria-hidden="true" />
                  )}
                </button>
                <button
                  type="button"
                  disabled={widgetRequesting !== null}
                  onClick={() => void handleWidgetRequest("quick")}
                >
                  <span className="android-tool-icon widget">
                    <Grid2X2Plus size={19} aria-hidden="true" />
                  </span>
                  <span>
                    <strong>添加“＋”桌面小部件</strong>
                    <small>1×1 大小，点按直接打开新建待办。</small>
                  </span>
                  {widgetRequesting === "quick" ? (
                    <RefreshCw className="sync-spin" size={17} aria-hidden="true" />
                  ) : (
                    <ChevronRight size={17} aria-hidden="true" />
                  )}
                </button>
                <button
                  type="button"
                  onClick={() =>
                    void runDeviceAction(openAndroidNotificationSettings)
                  }
                >
                  <span className="android-tool-icon">
                    <BellRing size={19} aria-hidden="true" />
                  </span>
                  <span>
                    <strong>通知权限与样式</strong>
                    <small>管理常驻待办、锁屏显示和通知通道。</small>
                  </span>
                  <ChevronRight size={17} aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={() =>
                    void runDeviceAction(openAndroidAutoStartSettings)
                  }
                >
                  <span className="android-tool-icon">
                    <Rocket size={19} aria-hidden="true" />
                  </span>
                  <span>
                    <strong>自启动管理</strong>
                    <small>优先打开手机厂商页面，找不到时进入应用详情。</small>
                  </span>
                  <ChevronRight size={17} aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={() =>
                    void runDeviceAction(openAndroidBatterySettings)
                  }
                >
                  <span className="android-tool-icon">
                    <BatteryCharging size={19} aria-hidden="true" />
                  </span>
                  <span>
                    <strong>电池优化与后台运行</strong>
                    <small>按需允许后台；轻笺本身不会启动常驻服务。</small>
                  </span>
                  <ChevronRight size={17} aria-hidden="true" />
                </button>
              </div>
              {deviceActionMessage && (
                <p className="device-action-message" role="status">
                  {deviceActionMessage}
                </p>
              )}
            </section>
          )}

          {draft.storageMode === "cloud" && (
            <section className="settings-section cloud-settings">
              <div className="section-heading">
                <div>
                  <h3>GitHub 文件同步</h3>
                  <p>建议使用私有仓库；令牌只授权该仓库的 Contents 读写权限。</p>
                </div>
                <button className="text-button" type="button" onClick={openTokenPage}>
                  <ExternalLink size={14} />
                  创建令牌
                </button>
              </div>

              {formError && (
                <div className="form-error" role="alert">
                  {formError}
                </div>
              )}

              <label className="field">
                <span>
                  GitHub 仓库地址 <em>必须是你有写入权限的仓库</em>
                </span>
                <span className="input-with-icon">
                  <FolderGit2 size={16} aria-hidden="true" />
                  <input
                    value={draft.cloud.repositoryUrl}
                    onChange={(event) =>
                      updateCloud("repositoryUrl", event.target.value)
                    }
                    placeholder="https://github.com/用户名/仓库名"
                    inputMode="url"
                    autoCapitalize="none"
                    autoCorrect="off"
                    spellCheck={false}
                  />
                </span>
              </label>

              <div className="field-grid">
                <label className="field">
                  <span>分支</span>
                  <span className="input-with-icon">
                    <GitBranch size={16} aria-hidden="true" />
                    <input
                      value={draft.cloud.branch}
                      onChange={(event) => updateCloud("branch", event.target.value)}
                      placeholder="main"
                      autoCapitalize="none"
                      autoCorrect="off"
                      spellCheck={false}
                    />
                  </span>
                </label>
                <label className="field">
                  <span>
                    文件路径 <em>不存在时自动创建</em>
                  </span>
                  <span className="input-with-icon">
                    <FileIcon size={16} aria-hidden="true" />
                    <input
                      value={draft.cloud.filePath}
                      onChange={(event) => updateCloud("filePath", event.target.value)}
                      placeholder="qingjian/memos.enc.json"
                      autoCapitalize="none"
                      autoCorrect="off"
                      spellCheck={false}
                    />
                  </span>
                </label>
              </div>

              <div className="field">
                <label htmlFor="github-token">
                  GitHub Token <em>仅保存在当前设备，不会上传</em>
                </label>
                <span className="password-input">
                  <input
                    id="github-token"
                    type={showToken ? "text" : "password"}
                    value={draft.cloud.token}
                    onChange={(event) => updateCloud("token", event.target.value)}
                    placeholder="github_pat_..."
                    autoComplete="off"
                    autoCapitalize="none"
                    spellCheck={false}
                  />
                  <button
                    type="button"
                    onClick={() => setShowToken((current) => !current)}
                    aria-label={showToken ? "隐藏 GitHub Token" : "显示 GitHub Token"}
                  >
                    {showToken ? <EyeOff size={17} /> : <Eye size={17} />}
                  </button>
                </span>
              </div>

              <div className="field">
                <label htmlFor="cloud-passphrase">
                  加密密码 <em>至少 8 位，建议使用 16 位以上的独立短语；忘记后无法恢复</em>
                </label>
                <span className="password-input">
                  <input
                    id="cloud-passphrase"
                    type={showPassword ? "text" : "password"}
                    value={draft.cloud.passphrase}
                    onChange={(event) => updateCloud("passphrase", event.target.value)}
                    placeholder="电脑和手机填写相同密码"
                    autoComplete="new-password"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((current) => !current)}
                    aria-label={showPassword ? "隐藏加密密码" : "显示加密密码"}
                  >
                    {showPassword ? <EyeOff size={17} /> : <Eye size={17} />}
                  </button>
                </span>
              </div>

              <div className="security-note">
                <ShieldCheck size={19} aria-hidden="true" />
                <div>
                  <strong>仓库中没有待办或笔记明文</strong>
                  <p>
                    标题、正文、时间和颜色会先在本机通过 AES-GCM 加密，再写入一个
                    JSON 文件。桌面版凭据由系统安全存储保护；本机解锁后内容仍可读，
                    不等同于经过安全审计的专业密码管理器。
                  </p>
                </div>
              </div>

              <label className="toggle-row">
                <span>
                  <strong>自动同步</strong>
                  <small>
                    启动、回到窗口及按下方间隔检查；无变化时不会创建提交。
                  </small>
                </span>
                <input
                  type="checkbox"
                  checked={draft.cloud.autoSync}
                  onChange={(event) => updateCloud("autoSync", event.target.checked)}
                />
                <span className="switch" aria-hidden="true" />
              </label>

              {draft.cloud.autoSync && (
                <div className="sync-interval-control">
                  <label htmlFor="sync-interval-seconds">
                    <span>
                      <Timer size={16} aria-hidden="true" />
                      同步间隔
                    </span>
                    <span className="sync-interval-input">
                      <input
                        id="sync-interval-seconds"
                        type="number"
                        inputMode="numeric"
                        min="1"
                        max="3600"
                        step="1"
                        value={draft.cloud.syncIntervalSeconds}
                        onChange={(event) =>
                          updateCloud(
                            "syncIntervalSeconds",
                            Math.min(
                              3600,
                              Math.max(1, Number(event.target.value) || 1)
                            )
                          )
                        }
                      />
                      秒
                    </span>
                  </label>
                  <div className="sync-interval-presets" aria-label="同步间隔快捷选择">
                    {[1, 5, 15, 30, 60, 300].map((seconds) => (
                      <button
                        key={seconds}
                        type="button"
                        className={
                          draft.cloud.syncIntervalSeconds === seconds
                            ? "selected"
                            : ""
                        }
                        onClick={() =>
                          updateCloud("syncIntervalSeconds", seconds)
                        }
                      >
                        {seconds < 60 ? `${seconds}秒` : `${seconds / 60}分钟`}
                      </button>
                    ))}
                  </div>
                  <p>
                    {androidApp
                      ? "手机退到后台后暂停轮询，回到轻笺立即同步，以降低内存、流量和耗电。"
                      : "1 秒会产生大量 GitHub API 请求，仅建议临时使用；通常建议 15–60 秒。"}
                  </p>
                  {draft.cloud.syncIntervalSeconds < 5 && (
                    <p className="sync-interval-warning">
                      频率很高，可能更快触发 GitHub API 限额。
                    </p>
                  )}
                </div>
              )}

              <div className="cloud-config-actions">
                <button
                  className="text-button"
                  type="button"
                  onClick={() => void copyConfig()}
                  disabled={!draft.cloud.repositoryUrl.trim()}
                >
                  {copied ? <Check size={14} /> : <Copy size={14} />}
                  {copied ? "已复制" : "复制非敏感配置"}
                </button>
              </div>

              <div className={`sync-result ${syncState}`} role="status" aria-live="polite">
                <span>
                  {syncMessage ||
                    "测试时会读取远端文件；文件不存在则创建第一份加密数据。"}
                </span>
                <button
                  className="secondary-button"
                  disabled={syncState === "syncing"}
                  onClick={() => void handleSync()}
                >
                  <RefreshCw
                    size={15}
                    className={syncState === "syncing" ? "spin" : ""}
                  />
                  {syncState === "syncing" ? "同步中" : "测试并同步"}
                </button>
              </div>
            </section>
          )}

          <section className="settings-section">
            <h3>备份与恢复</h3>
            <p className="section-description">
              备份不会包含 GitHub Token 和加密密码。
            </p>
            <div className="backup-actions">
              <button className="secondary-button" onClick={onExport}>
                <Download size={16} />
                导出 JSON 备份
              </button>
              <button
                className="secondary-button"
                onClick={() => fileInput.current?.click()}
              >
                <Upload size={16} />
                导入备份
              </button>
              <input
                ref={fileInput}
                type="file"
                accept="application/json,.json"
                hidden
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  if (file) onImport(file);
                  event.target.value = "";
                }}
              />
            </div>
          </section>
        </div>

        <footer className="dialog-footer">
          <span>
            {window.memoDesktop
              ? "敏感凭据由 Windows 安全存储保护"
              : androidApp
                ? "设置保存在当前手机；云端记录始终为加密文件"
                : "设置只保存在当前浏览器"}
          </span>
          <div>
            <button className="secondary-button" onClick={closeDialog}>
              取消
            </button>
            <button
              className="primary-button"
              disabled={saving}
              onClick={() => void handleSave()}
            >
              <Check size={17} />
              {saving ? "保存中" : "保存设置"}
            </button>
          </div>
        </footer>
      </section>
    </div>
  );
}
