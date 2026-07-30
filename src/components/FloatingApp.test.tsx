import { render, screen } from "@testing-library/react";
import { FloatingApp } from "./FloatingApp";
import { DEFAULT_SETTINGS, saveState } from "../lib/storage";
import type { PersistedState } from "../types";

describe("floating window", () => {
  it("shows notes with icon-only pin, main-menu and close controls", () => {
    const state: PersistedState = {
      version: 1,
      settings: DEFAULT_SETTINGS,
      notes: [
        {
          id: "floating-note",
          kind: "todo",
          title: "悬浮窗口内容",
          content: "这里只读取笔记，不提供编辑和删除入口",
          createdAt: "2026-07-29T12:00:00.000Z",
          targetAt: "",
          priority: "medium",
          color: "#FF2D92",
          showInNotification: false,
          recurrence: {
            frequency: "none",
            month: 1,
            day: 1,
            hour: 9,
            minute: 0
          },
          recurrenceNextAt: "",
          order: 0,
          updatedAt: "2026-07-29T12:00:00.000Z",
          completedAt: "",
          deletedAt: ""
        },
        {
          id: "completed-note",
          kind: "todo",
          title: "已经完成的内容",
          content: "不应出现在悬浮窗",
          createdAt: "2026-07-29T11:00:00.000Z",
          targetAt: "",
          priority: "none",
          color: "#30D158",
          showInNotification: false,
          recurrence: {
            frequency: "none",
            month: 1,
            day: 1,
            hour: 9,
            minute: 0
          },
          recurrenceNextAt: "",
          order: 1,
          updatedAt: "2026-07-29T13:00:00.000Z",
          completedAt: "2026-07-29T13:00:00.000Z",
          deletedAt: ""
        }
      ]
    };
    saveState(state);

    render(<FloatingApp />);

    expect(screen.getByText("悬浮窗口内容")).toBeInTheDocument();
    expect(screen.getByText("这里只读取笔记，不提供编辑和删除入口")).toBeInTheDocument();
    expect(screen.queryByText("已经完成的内容")).not.toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "取消悬浮窗置顶" })
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "调出主菜单" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "关闭悬浮窗" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "拖动便签" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "标记为已完成" })).toBeInTheDocument();
    for (const button of screen.getAllByRole("button")) {
      expect(button).toHaveTextContent("");
    }
    expect(screen.queryByRole("button", { name: "编辑" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "删除" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "添加备忘" })).not.toBeInTheDocument();
  });
});
