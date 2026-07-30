import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import App from "./App";

type NativeHandler = (payload: { url?: string; isActive?: boolean }) => void;

const nativeApp = vi.hoisted(() => {
  const handlers = new Map<string, NativeHandler>();
  return {
    handlers,
    getLaunchUrl: vi.fn(async () => undefined),
    addListener: vi.fn(
      async (eventName: string, handler: NativeHandler) => {
        handlers.set(eventName, handler);
        return {
          remove: vi.fn(async () => {
            handlers.delete(eventName);
          })
        };
      }
    ),
    minimizeApp: vi.fn(async () => undefined)
  };
});

const nativeNotifications = vi.hoisted(() => ({
  consumeWidgetCompletions: vi.fn(async (): Promise<string[]> => [])
}));

vi.mock("@capacitor/app", () => ({
  App: nativeApp
}));

vi.mock("./lib/platform", () => ({
  isAndroidApp: () => true
}));

vi.mock("./lib/mobileNotifications", () => ({
  syncPersistentTodoNotification: vi.fn(async () => undefined),
  consumeNativeWidgetCompletions: nativeNotifications.consumeWidgetCompletions
}));

describe("Android navigation", () => {
  beforeEach(() => {
    nativeApp.handlers.clear();
    nativeApp.getLaunchUrl.mockClear();
    nativeApp.addListener.mockClear();
    nativeApp.minimizeApp.mockClear();
    nativeNotifications.consumeWidgetCompletions.mockReset();
    nativeNotifications.consumeWidgetCompletions.mockResolvedValue([]);
    localStorage.clear();
  });

  it("closes settings before handling the desktop quick-add widget", async () => {
    const user = userEvent.setup();
    render(<App />);
    await user.click(screen.getByRole("button", { name: "设置" }));
    expect(screen.getByRole("dialog", { name: "设置" })).toBeInTheDocument();

    await act(async () => {
      nativeApp.handlers.get("appUrlOpen")?.({
        url: "qingjian://add-todo"
      });
    });

    expect(screen.queryByRole("dialog", { name: "设置" })).not.toBeInTheDocument();
    expect(
      screen.getByRole("dialog", { name: "新建待办事项" })
    ).toBeInTheDocument();
  });

  it("uses Android back for editor, settings and finally app minimization", async () => {
    const user = userEvent.setup();
    render(<App />);

    await user.click(screen.getByRole("button", { name: "添加待办事项" }));
    await act(async () => {
      nativeApp.handlers.get("backButton")?.({});
    });
    expect(
      screen.queryByRole("dialog", { name: "新建待办事项" })
    ).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "设置" }));
    await act(async () => {
      nativeApp.handlers.get("backButton")?.({});
    });
    expect(screen.queryByRole("dialog", { name: "设置" })).not.toBeInTheDocument();

    await act(async () => {
      nativeApp.handlers.get("backButton")?.({});
    });
    expect(nativeApp.minimizeApp).toHaveBeenCalledTimes(1);
  });

  it("applies a desktop widget completion without opening an editor", async () => {
    localStorage.setItem(
      "qingjian-memo-state-v1",
      JSON.stringify({
        version: 1,
        notes: [
          {
            id: "widget-todo",
            kind: "todo",
            title: "小部件完成测试",
            content: "",
            createdAt: "2026-07-30T08:00:00.000Z",
            targetAt: "",
            recurrence: {
              frequency: "none",
              month: 7,
              day: 30,
              hour: 16,
              minute: 0
            },
            recurrenceNextAt: "",
            priority: "none",
            color: "#FFD60A",
            showInNotification: true,
            order: 0,
            updatedAt: "2026-07-30T08:00:00.000Z",
            completedAt: "",
            deletedAt: ""
          }
        ],
        settings: {}
      })
    );
    nativeNotifications.consumeWidgetCompletions.mockResolvedValueOnce([
      "widget-todo"
    ]);

    render(<App />);

    await waitFor(() =>
      expect(
        screen.getByRole("region", { name: "已完成待办事项列表" })
      ).toHaveTextContent("小部件完成测试")
    );
    expect(
      screen.queryByRole("dialog", { name: /待办事项/ })
    ).not.toBeInTheDocument();
  });
});
