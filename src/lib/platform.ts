import { Capacitor } from "@capacitor/core";

export function isAndroidApp(): boolean {
  return Capacitor.isNativePlatform() && Capacitor.getPlatform() === "android";
}

export function applyPlatformMarker(): void {
  document.documentElement.dataset.platform = isAndroidApp()
    ? "android"
    : window.memoDesktop
      ? "desktop"
      : "web";
}
