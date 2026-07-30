import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { DEFAULT_SETTINGS } from "../lib/storage";
import { SettingsDialog } from "./SettingsDialog";

const deviceActions = vi.hoisted(() => ({
  requestQuickAddWidget: vi.fn(),
  openAndroidNotificationSettings: vi.fn(),
  openAndroidAutoStartSettings: vi.fn(),
  openAndroidBatterySettings: vi.fn()
}));

vi.mock("../lib/platform", () => ({
  isAndroidApp: () => true
}));
vi.mock("../lib/deviceActions", () => deviceActions);

function renderSettings() {
  return render(
    <SettingsDialog
      settings={structuredClone(DEFAULT_SETTINGS)}
      syncState="idle"
      syncMessage=""
      onCancel={vi.fn()}
      onSave={vi.fn()}
      onSync={vi.fn()}
      onPreviewFloatingAppearance={vi.fn()}
      onExport={vi.fn()}
      onImport={vi.fn()}
    />
  );
}

describe("Android settings", () => {
  it("keeps shared settings and removes desktop floating-window controls", () => {
    renderSettings();

    expect(screen.queryByText("悬浮窗透明度")).not.toBeInTheDocument();
    expect(screen.queryByText("窗口与启动")).not.toBeInTheDocument();
    expect(
      screen.getByText("标题与正文会同步应用到手机和电脑。")
    ).toBeInTheDocument();
    expect(screen.getByText("桌面快捷入口与后台")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /添加“＋”桌面小部件/ })
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /自启动管理/ })
    ).toBeInTheDocument();
    expect(screen.getByText("备份与恢复")).toBeInTheDocument();
  });

  it("shows visible feedback after requesting the quick-add widget", async () => {
    const user = userEvent.setup();
    deviceActions.requestQuickAddWidget.mockResolvedValue(
      "已向系统桌面发送小部件请求。"
    );
    renderSettings();

    await user.click(
      screen.getByRole("button", { name: /添加“＋”桌面小部件/ })
    );

    expect(
      await screen.findByText("已向系统桌面发送小部件请求。")
    ).toHaveAttribute("role", "status");
  });
});
