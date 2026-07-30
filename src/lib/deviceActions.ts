import { registerPlugin } from "@capacitor/core";
import { isAndroidApp } from "./platform";

interface DeviceActionsPlugin {
  pinQuickAddWidget(): Promise<{
    supported: boolean;
    requested: boolean;
    alreadyAdded: boolean;
  }>;
  pinTodoListWidget(): Promise<{
    supported: boolean;
    requested: boolean;
    alreadyAdded: boolean;
  }>;
  openNotificationSettings(): Promise<{
    opened: boolean;
    destination: string;
  }>;
  openBatterySettings(): Promise<{
    opened: boolean;
    destination: string;
  }>;
  openAppSettings(): Promise<{
    opened: boolean;
    destination: string;
  }>;
  openAutoStartSettings(): Promise<{
    opened: boolean;
    destination: "vendor" | "app-details";
  }>;
}

const DeviceActions = registerPlugin<DeviceActionsPlugin>("DeviceActions");

function requireAndroid(): void {
  if (!isAndroidApp()) throw new Error("此功能只在 Android 应用中可用");
}

export async function requestQuickAddWidget(): Promise<string> {
  requireAndroid();
  const result = await DeviceActions.pinQuickAddWidget();
  if (result.alreadyAdded) {
    return "桌面上已经有轻笺“＋”小部件，可以直接点按使用。";
  }
  if (!result.supported) {
    return "当前桌面不支持应用内添加，请长按桌面空白处，从“小部件”中选择轻笺。";
  }
  return result.requested
    ? "已打开桌面小部件确认框。"
    : "桌面暂未接受请求，请长按桌面空白处手动添加。";
}

export async function requestTodoListWidget(): Promise<string> {
  requireAndroid();
  const result = await DeviceActions.pinTodoListWidget();
  if (result.alreadyAdded) {
    return "桌面上已经有轻笺待办列表小部件，可以长按并拖动边缘调整大小。";
  }
  if (!result.supported) {
    return "当前桌面不支持应用内添加，请长按桌面空白处，从“小部件”中选择“轻笺待办”。";
  }
  return result.requested
    ? "已打开待办列表小部件确认框；添加后可拉伸到半屏或接近全屏。"
    : "桌面暂未接受请求，请长按桌面空白处手动添加“轻笺待办”。";
}

export async function openAndroidNotificationSettings(): Promise<string> {
  requireAndroid();
  const result = await DeviceActions.openNotificationSettings();
  if (!result.opened) throw new Error("系统没有提供可用的通知设置页面");
  return "已打开轻笺通知设置。";
}

export async function openAndroidBatterySettings(): Promise<string> {
  requireAndroid();
  const result = await DeviceActions.openBatterySettings();
  if (!result.opened) throw new Error("系统没有提供可用的电池设置页面");
  return "已打开电池优化设置，请按需要允许轻笺后台运行。";
}

export async function openAndroidAutoStartSettings(): Promise<string> {
  requireAndroid();
  const result = await DeviceActions.openAutoStartSettings();
  if (!result.opened) throw new Error("系统没有提供可用的自启动设置页面");
  return result.destination === "vendor"
    ? "已打开厂商自启动管理，请允许轻笺自启动。"
    : "未找到该厂商的专用页面，已打开应用详情；可继续进入电池或后台设置。";
}

export async function openAndroidAppSettings(): Promise<string> {
  requireAndroid();
  const result = await DeviceActions.openAppSettings();
  if (!result.opened) throw new Error("系统没有提供可用的应用详情页面");
  return "已打开轻笺应用详情。";
}
