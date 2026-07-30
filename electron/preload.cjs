const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("memoDesktop", {
  platform: process.platform,
  toggleFloatingWindow: () => ipcRenderer.invoke("floating:toggle"),
  showMainWindow: () => ipcRenderer.invoke("floating:show-main"),
  closeFloatingWindow: () => ipcRenderer.invoke("floating:close"),
  setFloatingAlwaysOnTop: (value) =>
    ipcRenderer.invoke("floating:set-always-on-top", Boolean(value)),
  getFloatingAlwaysOnTop: () => ipcRenderer.invoke("floating:get-always-on-top"),
  previewFloatingAppearance: (value) =>
    ipcRenderer.send("floating:preview-appearance", value),
  onFloatingAppearancePreview: (callback) => {
    ipcRenderer.removeAllListeners("floating:preview-appearance");
    ipcRenderer.on("floating:preview-appearance", (_event, value) => callback(value));
  },
  offFloatingAppearancePreview: () =>
    ipcRenderer.removeAllListeners("floating:preview-appearance"),
  setCloseBehavior: (value) =>
    ipcRenderer.invoke("app:set-close-behavior", value === "tray" ? "tray" : "quit"),
  setStartupSettings: (value) =>
    ipcRenderer.invoke("app:set-startup-settings", {
      launchAtStartup: Boolean(value?.launchAtStartup),
      startupView: String(value?.startupView ?? "restore")
    }),
  notifyMemoStateChanged: () => ipcRenderer.send("memo-state:changed"),
  onMemoStateChanged: (callback) => {
    ipcRenderer.removeAllListeners("memo-state:changed");
    ipcRenderer.on("memo-state:changed", () => callback());
  },
  offMemoStateChanged: () => ipcRenderer.removeAllListeners("memo-state:changed"),
  getCloudSecrets: () => ipcRenderer.invoke("secrets:get-cloud"),
  setCloudSecrets: (secrets) =>
    ipcRenderer.invoke("secrets:set-cloud", {
      token: String(secrets?.token ?? ""),
      passphrase: String(secrets?.passphrase ?? "")
    }),
  openExternal: (url) => ipcRenderer.invoke("system:open-external", String(url)),
  minimize: () => ipcRenderer.invoke("window:minimize"),
  beginWindowDrag: (screenX, screenY) =>
    ipcRenderer.send("window:drag-start", {
      screenX: Number(screenX),
      screenY: Number(screenY)
    }),
  moveWindowToCursor: (screenX, screenY) =>
    ipcRenderer.send("window:drag-move", {
      screenX: Number(screenX),
      screenY: Number(screenY)
    }),
  endWindowDrag: () => ipcRenderer.send("window:drag-end"),
  toggleMaximize: () => ipcRenderer.invoke("window:toggle-maximize"),
  getMaximized: () => ipcRenderer.invoke("window:get-maximized"),
  onMaximizedChanged: (callback) => {
    ipcRenderer.removeAllListeners("window:maximized-changed");
    ipcRenderer.on("window:maximized-changed", (_event, value) =>
      callback(Boolean(value))
    );
  },
  offMaximizedChanged: () =>
    ipcRenderer.removeAllListeners("window:maximized-changed"),
  close: () => ipcRenderer.invoke("window:close")
});
