const {
  app,
  BrowserWindow,
  ipcMain,
  Menu,
  safeStorage,
  screen,
  shell,
  Tray
} = require("electron");
const fs = require("node:fs");
const path = require("node:path");
const { spawnSync } = require("node:child_process");

if (process.env.QINGJIAN_USER_DATA_DIR) {
  app.setPath("userData", path.resolve(process.env.QINGJIAN_USER_DATA_DIR));
}

let mainWindow;
let floatingWindow;
let tray;
let closeBehavior = "quit";
let forceQuit = false;
let visibilitySnapshotSaved = false;
let windowDragState;
let desktopPreferences = {
  closeBehavior: "quit",
  launchAtStartup: false,
  startupView: "restore",
  lastVisibility: {
    mainVisible: true,
    floatingVisible: false
  }
};

function userDataFile(name) {
  return path.join(app.getPath("userData"), name);
}

function readJson(fileName) {
  try {
    return JSON.parse(fs.readFileSync(userDataFile(fileName), "utf8"));
  } catch {
    return {};
  }
}

function writeJson(fileName, value) {
  try {
    fs.mkdirSync(app.getPath("userData"), { recursive: true });
    fs.writeFileSync(userDataFile(fileName), JSON.stringify(value), "utf8");
  } catch {
    // Window geometry must never block normal app operation.
  }
}

function normalizeDesktopPreferences(value) {
  const startupView =
    value?.startupView === "main" ||
    value?.startupView === "floating" ||
    value?.startupView === "both"
      ? value.startupView
      : "restore";
  return {
    closeBehavior: value?.closeBehavior === "tray" ? "tray" : "quit",
    launchAtStartup: value?.launchAtStartup === true,
    startupView,
    lastVisibility: {
      mainVisible: value?.lastVisibility?.mainVisible !== false,
      floatingVisible: value?.lastVisibility?.floatingVisible === true
    }
  };
}

function writeDesktopPreferences() {
  writeJson("desktop-preferences.json", desktopPreferences);
}

function currentWindowVisibility() {
  return {
    mainVisible: Boolean(
      mainWindow && !mainWindow.isDestroyed() && mainWindow.isVisible()
    ),
    floatingVisible: Boolean(
      floatingWindow &&
        !floatingWindow.isDestroyed() &&
        floatingWindow.isVisible()
    )
  };
}

function rememberWindowVisibility() {
  if (visibilitySnapshotSaved) return;
  desktopPreferences.lastVisibility = currentWindowVisibility();
  writeDesktopPreferences();
}

function prepareToQuit() {
  if (!visibilitySnapshotSaved) {
    desktopPreferences.lastVisibility = currentWindowVisibility();
    writeDesktopPreferences();
    visibilitySnapshotSaved = true;
  }
  forceQuit = true;
}

function applyLoginItemSetting(enabled) {
  if (
    !app.isPackaged ||
    process.env.QINGJIAN_DISABLE_LOGIN_ITEM === "1"
  ) {
    return true;
  }

  if (process.platform === "win32") {
    const runKey = "HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run";
    const valueName =
      process.env.QINGJIAN_LOGIN_ITEM_NAME || "QingjianMemo";
    const regPath = path.join(
      process.env.SystemRoot || "C:\\Windows",
      "System32",
      "reg.exe"
    );
    const command = `"${process.execPath}" --autostart`;

    // Remove Electron's version-dependent legacy value before creating the
    // stable entry. This also prevents duplicate launches after an update.
    app.setLoginItemSettings({
      openAtLogin: false,
      path: process.execPath,
      args: ["--autostart"]
    });

    if (enabled) {
      spawnSync(
        regPath,
        [
          "ADD",
          runKey,
          "/v",
          valueName,
          "/t",
          "REG_SZ",
          "/d",
          command,
          "/f"
        ],
        { windowsHide: true, stdio: "ignore" }
      );
    } else {
      spawnSync(
        regPath,
        ["DELETE", runKey, "/v", valueName, "/f"],
        { windowsHide: true, stdio: "ignore" }
      );
    }

    const query = spawnSync(
      regPath,
      ["QUERY", runKey, "/v", valueName],
      { windowsHide: true, stdio: "ignore" }
    );
    return enabled ? query.status === 0 : query.status !== 0;
  }

  app.setLoginItemSettings({
    openAtLogin: Boolean(enabled),
    path: process.execPath,
    args: ["--autostart"]
  });
  return app.getLoginItemSettings({
    path: process.execPath,
    args: ["--autostart"]
  }).openAtLogin === Boolean(enabled);
}

function startupVisibility() {
  if (desktopPreferences.startupView === "main") {
    return { mainVisible: true, floatingVisible: false };
  }
  if (desktopPreferences.startupView === "floating") {
    return { mainVisible: false, floatingVisible: true };
  }
  if (desktopPreferences.startupView === "both") {
    return { mainVisible: true, floatingVisible: true };
  }
  const restored = desktopPreferences.lastVisibility;
  if (!restored.mainVisible && !restored.floatingVisible) {
    return { mainVisible: true, floatingVisible: false };
  }
  return restored;
}

function cloudSecretsPath() {
  return userDataFile("cloud-secrets.bin");
}

function readCloudSecrets() {
  try {
    const encrypted = fs.readFileSync(cloudSecretsPath());
    if (!safeStorage.isEncryptionAvailable()) return { token: "", passphrase: "" };
    const parsed = JSON.parse(safeStorage.decryptString(encrypted));
    return {
      token: typeof parsed.token === "string" ? parsed.token : "",
      passphrase: typeof parsed.passphrase === "string" ? parsed.passphrase : ""
    };
  } catch {
    return { token: "", passphrase: "" };
  }
}

function writeCloudSecrets(value) {
  if (!safeStorage.isEncryptionAvailable()) {
    throw new Error("当前系统无法使用安全凭据存储");
  }
  const secrets = {
    token: typeof value?.token === "string" ? value.token : "",
    passphrase: typeof value?.passphrase === "string" ? value.passphrase : ""
  };
  if (secrets.token.length > 4096 || secrets.passphrase.length > 4096) {
    throw new Error("凭据长度异常");
  }

  const target = cloudSecretsPath();
  const temporary = `${target}.tmp`;
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(temporary, safeStorage.encryptString(JSON.stringify(secrets)));
  fs.renameSync(temporary, target);
  return true;
}

function loadRenderer(window, query) {
  if (!app.isPackaged) {
    const baseUrl = process.env.VITE_DEV_SERVER_URL || "http://127.0.0.1:5173";
    const url = new URL(baseUrl);
    if (query) url.searchParams.set("window", query);
    window.loadURL(url.toString());
    return;
  }
  window.loadFile(path.join(__dirname, "..", "dist", "index.html"), {
    query: query ? { window: query } : {}
  });
}

function writeMainWindowState() {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  writeJson(
    "window-state.json",
    mainWindow.isMaximized() ? mainWindow.getNormalBounds() : mainWindow.getBounds()
  );
}

function writeFloatingWindowState() {
  if (!floatingWindow || floatingWindow.isDestroyed()) return;
  writeJson("floating-window-state.json", {
    ...floatingWindow.getBounds(),
    alwaysOnTop: floatingWindow.isAlwaysOnTop()
  });
}

function notifyMaximizedChanged() {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  mainWindow.webContents.send("window:maximized-changed", mainWindow.isMaximized());
}

function createMainWindow(showOnReady = true) {
  const saved = readJson("window-state.json");
  const workArea = screen.getPrimaryDisplay().workAreaSize;
  const width = Math.min(Math.max(saved.width || 720, 680), workArea.width);
  const height = Math.min(Math.max(saved.height || 820, 720), workArea.height);

  mainWindow = new BrowserWindow({
    width,
    height,
    x: saved.x,
    y: saved.y,
    minWidth: Math.min(520, workArea.width),
    minHeight: Math.min(600, workArea.height),
    show: false,
    frame: false,
    resizable: true,
    maximizable: false,
    backgroundColor: "#f5f5f7",
    alwaysOnTop: false,
    webPreferences: {
      preload: path.join(__dirname, "preload.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  });

  mainWindow.setMenuBarVisibility(false);
  mainWindow.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  loadRenderer(mainWindow);

  mainWindow.once("ready-to-show", () => {
    if (showOnReady) mainWindow.show();
  });
  mainWindow.on("show", rememberWindowVisibility);
  mainWindow.on("hide", rememberWindowVisibility);
  mainWindow.on("maximize", notifyMaximizedChanged);
  mainWindow.on("unmaximize", notifyMaximizedChanged);
  mainWindow.on("close", (event) => {
    writeMainWindowState();
    if (!forceQuit && closeBehavior === "tray") {
      event.preventDefault();
      mainWindow.hide();
      createTray();
      return;
    }
    prepareToQuit();
    if (floatingWindow && !floatingWindow.isDestroyed()) floatingWindow.close();
  });
  mainWindow.on("closed", () => {
    mainWindow = undefined;
  });
}

function createFloatingWindow(showOnReady = true) {
  if (floatingWindow && !floatingWindow.isDestroyed()) return floatingWindow;

  const saved = readJson("floating-window-state.json");
  floatingWindow = new BrowserWindow({
    width: saved.width || 360,
    height: saved.height || 520,
    x: saved.x,
    y: saved.y,
    minWidth: 260,
    minHeight: 200,
    show: false,
    frame: false,
    transparent: true,
    resizable: true,
    maximizable: false,
    minimizable: false,
    skipTaskbar: true,
    roundedCorners: true,
    hasShadow: true,
    backgroundColor: "#00000000",
    alwaysOnTop: saved.alwaysOnTop ?? true,
    webPreferences: {
      preload: path.join(__dirname, "preload.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  });

  floatingWindow.setMenuBarVisibility(false);
  floatingWindow.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  if (saved.alwaysOnTop ?? true) {
    floatingWindow.setAlwaysOnTop(
      true,
      process.platform === "darwin" ? "floating" : "normal"
    );
  }
  loadRenderer(floatingWindow, "floating");

  floatingWindow.once("ready-to-show", () => {
    if (showOnReady) floatingWindow.show();
  });
  floatingWindow.on("show", rememberWindowVisibility);
  floatingWindow.on("hide", rememberWindowVisibility);
  floatingWindow.on("close", writeFloatingWindowState);
  floatingWindow.on("closed", () => {
    floatingWindow = undefined;
    if (!forceQuit) rememberWindowVisibility();
  });
  return floatingWindow;
}

function toggleFloatingWindow() {
  if (floatingWindow && !floatingWindow.isDestroyed() && floatingWindow.isVisible()) {
    floatingWindow.hide();
    return false;
  }
  const window = createFloatingWindow();
  window.show();
  window.focus();
  return true;
}

function closeFloatingWindow() {
  if (!floatingWindow || floatingWindow.isDestroyed()) return false;
  floatingWindow.close();
  return true;
}

function showMainWindow() {
  if (!mainWindow || mainWindow.isDestroyed()) createMainWindow();
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.show();
  mainWindow.focus();
  return true;
}

function trayIconPath() {
  return app.isPackaged
    ? path.join(process.resourcesPath, "icon.png")
    : path.join(__dirname, "..", "build", "icon.png");
}

function createTray() {
  if (tray && !tray.isDestroyed()) return tray;
  tray = new Tray(trayIconPath());
  tray.setToolTip("轻笺备忘录");
  tray.setContextMenu(
    Menu.buildFromTemplate([
      { label: "打开主菜单", click: showMainWindow },
      { label: "显示或隐藏悬浮窗", click: toggleFloatingWindow },
      { type: "separator" },
      {
        label: "退出轻笺",
        click: () => {
          prepareToQuit();
          app.quit();
        }
      }
    ])
  );
  tray.on("click", showMainWindow);
  return tray;
}

const singleInstance = app.requestSingleInstanceLock();
if (!singleInstance) {
  app.quit();
} else {
  app.on("second-instance", (_event, argv) => {
    if (argv.includes("--quit-for-update")) {
      prepareToQuit();
      app.quit();
      return;
    }
    showMainWindow();
  });
  app.on("before-quit", () => {
    prepareToQuit();
  });

  app.whenReady().then(() => {
    if (process.argv.includes("--quit-for-update")) {
      forceQuit = true;
      app.quit();
      return;
    }

    desktopPreferences = normalizeDesktopPreferences(
      readJson("desktop-preferences.json")
    );
    closeBehavior = desktopPreferences.closeBehavior;
    if (!applyLoginItemSetting(desktopPreferences.launchAtStartup)) {
      console.error("Unable to apply the configured login item");
    }

    ipcMain.handle("floating:toggle", () => toggleFloatingWindow());
    ipcMain.handle("floating:show-main", () => showMainWindow());
    ipcMain.handle("floating:close", () => closeFloatingWindow());
    ipcMain.handle("floating:set-always-on-top", (_event, value) => {
      if (!floatingWindow || floatingWindow.isDestroyed()) return false;
      const enabled = Boolean(value);
      floatingWindow.setAlwaysOnTop(
        enabled,
        enabled && process.platform === "darwin" ? "floating" : "normal"
      );
      writeFloatingWindowState();
      return floatingWindow.isAlwaysOnTop();
    });
    ipcMain.handle(
      "floating:get-always-on-top",
      () => floatingWindow?.isAlwaysOnTop() ?? true
    );
    ipcMain.on("floating:preview-appearance", (_event, value) => {
      if (!floatingWindow || floatingWindow.isDestroyed()) return;
      floatingWindow.webContents.send("floating:preview-appearance", value);
    });
    ipcMain.handle("app:set-close-behavior", (_event, value) => {
      closeBehavior = value === "tray" ? "tray" : "quit";
      desktopPreferences.closeBehavior = closeBehavior;
      writeDesktopPreferences();
      if (closeBehavior === "tray") {
        createTray();
      } else if (tray && !tray.isDestroyed()) {
        tray.destroy();
        tray = undefined;
      }
      return true;
    });
    ipcMain.handle("app:set-startup-settings", (_event, value) => {
      desktopPreferences.launchAtStartup = value?.launchAtStartup === true;
      desktopPreferences.startupView =
        value?.startupView === "main" ||
        value?.startupView === "floating" ||
        value?.startupView === "both"
          ? value.startupView
          : "restore";
      writeDesktopPreferences();
      return applyLoginItemSetting(desktopPreferences.launchAtStartup);
    });
    ipcMain.on("memo-state:changed", (event) => {
      for (const window of BrowserWindow.getAllWindows()) {
        if (!window.isDestroyed() && window.webContents.id !== event.sender.id) {
          window.webContents.send("memo-state:changed");
        }
      }
    });
    ipcMain.handle("secrets:get-cloud", () => readCloudSecrets());
    ipcMain.handle("secrets:set-cloud", (_event, value) => writeCloudSecrets(value));
    ipcMain.handle("system:open-external", async (_event, value) => {
      try {
        const url = new URL(String(value));
        if (url.protocol !== "https:" || url.hostname !== "github.com") return false;
        await shell.openExternal(url.toString());
        return true;
      } catch {
        return false;
      }
    });
    ipcMain.handle("window:minimize", () => mainWindow?.minimize());
    ipcMain.on("window:drag-start", (event, value) => {
      const sourceWindow = BrowserWindow.fromWebContents(event.sender);
      if (
        !sourceWindow ||
        sourceWindow.isDestroyed() ||
        sourceWindow.isMaximized() ||
        (sourceWindow !== mainWindow && sourceWindow !== floatingWindow)
      ) {
        return;
      }

      windowDragState = {
        webContentsId: event.sender.id,
        window: sourceWindow,
        cursor: screen.getCursorScreenPoint(),
        rendererCursor: {
          x: Number(value?.screenX),
          y: Number(value?.screenY)
        },
        bounds: sourceWindow.getBounds()
      };
    });
    ipcMain.on("window:drag-move", (event, value) => {
      const drag = windowDragState;
      if (
        !drag ||
        drag.webContentsId !== event.sender.id ||
        drag.window.isDestroyed() ||
        drag.window.isMaximized()
      ) {
        return;
      }

      const cursor = screen.getCursorScreenPoint();
      const nativeDelta = {
        x: cursor.x - drag.cursor.x,
        y: cursor.y - drag.cursor.y
      };
      const rendererDelta = {
        x: Number(value?.screenX) - drag.rendererCursor.x,
        y: Number(value?.screenY) - drag.rendererCursor.y
      };
      const useRendererFallback =
        nativeDelta.x === 0 &&
        nativeDelta.y === 0 &&
        Number.isFinite(rendererDelta.x) &&
        Number.isFinite(rendererDelta.y);
      const delta = useRendererFallback ? rendererDelta : nativeDelta;
      drag.window.setBounds(
        {
          x: Math.round(drag.bounds.x + delta.x),
          y: Math.round(drag.bounds.y + delta.y),
          width: drag.bounds.width,
          height: drag.bounds.height
        },
        false
      );
    });
    ipcMain.on("window:drag-end", (event) => {
      if (windowDragState?.webContentsId === event.sender.id) {
        windowDragState = undefined;
      }
    });
    ipcMain.handle("window:toggle-maximize", () => {
      if (!mainWindow) return false;
      mainWindow.setMaximizable(true);
      mainWindow.isMaximized() ? mainWindow.unmaximize() : mainWindow.maximize();
      mainWindow.setMaximizable(false);
      return mainWindow.isMaximized();
    });
    ipcMain.handle("window:get-maximized", () => mainWindow?.isMaximized() ?? false);
    ipcMain.handle("window:close", () => mainWindow?.close());

    const initialVisibility = startupVisibility();
    createMainWindow(initialVisibility.mainVisible);
    if (initialVisibility.floatingVisible) createFloatingWindow(true);
    if (!initialVisibility.mainVisible && closeBehavior === "tray") createTray();
    app.on("activate", showMainWindow);
  });
}

app.on("window-all-closed", () => {
  if (process.platform !== "darwin" && closeBehavior === "quit") app.quit();
});
