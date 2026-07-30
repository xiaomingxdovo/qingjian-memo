import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  openAndroidAutoStartSettings,
  requestQuickAddWidget,
  requestTodoListWidget
} from "./deviceActions";

const native = vi.hoisted(() => ({
  pinQuickAddWidget: vi.fn(),
  pinTodoListWidget: vi.fn(),
  openNotificationSettings: vi.fn(),
  openBatterySettings: vi.fn(),
  openAppSettings: vi.fn(),
  openAutoStartSettings: vi.fn()
}));

vi.mock("@capacitor/core", () => ({
  registerPlugin: () => native
}));
vi.mock("./platform", () => ({
  isAndroidApp: () => true
}));

describe("Android device actions", () => {
  beforeEach(() => {
    for (const method of Object.values(native)) method.mockReset();
  });

  it("explains how to add the widget when pinning is unsupported", async () => {
    native.pinQuickAddWidget.mockResolvedValue({
      supported: false,
      requested: false,
      alreadyAdded: false
    });

    await expect(requestQuickAddWidget()).resolves.toContain("长按桌面");
  });

  it("reports when the quick-add widget already exists", async () => {
    native.pinQuickAddWidget.mockResolvedValue({
      supported: true,
      requested: false,
      alreadyAdded: true
    });

    await expect(requestQuickAddWidget()).resolves.toContain("已经有");
  });

  it("reports a successful resizable todo widget request", async () => {
    native.pinTodoListWidget.mockResolvedValue({
      supported: true,
      requested: true,
      alreadyAdded: false
    });

    await expect(requestTodoListWidget()).resolves.toContain("可拉伸");
  });

  it("reports when auto-start falls back to the app details page", async () => {
    native.openAutoStartSettings.mockResolvedValue({
      opened: true,
      destination: "app-details"
    });

    await expect(openAndroidAutoStartSettings()).resolves.toContain(
      "已打开应用详情"
    );
  });
});
