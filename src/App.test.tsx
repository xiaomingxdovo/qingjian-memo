import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import App from "./App";

describe("memo workflow", () => {
  it("adds, edits, deletes and restores a memo", async () => {
    const user = userEvent.setup();
    render(<App />);

    await user.click(screen.getByRole("button", { name: "添加待办事项" }));
    expect(screen.getByRole("dialog", { name: "新建待办事项" })).toBeInTheDocument();
    expect(screen.queryByText("选填")).not.toBeInTheDocument();
    await user.type(screen.getByPlaceholderText("例如：周五提交方案"), "测试主题");
    await user.type(screen.getByPlaceholderText("写下细节、想法或待办事项…"), "测试内容");
    await user.click(screen.getByRole("button", { name: "高" }));
    await user.click(screen.getByRole("button", { name: "选择颜色 #FF2D92" }));
    expect(screen.getByRole("dialog")).toHaveStyle({
      "--editor-note-color": "#FF2D92"
    });
    await user.click(screen.getByRole("button", { name: "保存" }));

    expect(screen.getByText("测试主题")).toBeInTheDocument();
    expect(screen.getByText("测试内容")).toBeInTheDocument();
    expect(screen.getByText("高")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "编辑" }));
    const title = screen.getByDisplayValue("测试主题");
    await user.clear(title);
    await user.type(title, "修改后的主题");
    await user.click(screen.getByRole("button", { name: "保存" }));
    expect(screen.getByText("修改后的主题")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "删除" }));
    expect(screen.queryByText("修改后的主题")).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "撤销" }));
    expect(screen.getByText("修改后的主题")).toBeInTheDocument();
  });

  it("changes sort mode from a fully clickable custom menu", async () => {
    const user = userEvent.setup();
    render(<App />);
    const trigger = screen.getByRole("combobox", { name: "排序方式" });
    const icon = trigger.querySelector("svg");
    expect(icon).not.toBeNull();
    await user.click(icon!);
    expect(screen.getByRole("listbox", { name: "选择排序方式" })).toBeInTheDocument();
    await user.click(screen.getByRole("option", { name: "按优先级" }));
    expect(trigger).toHaveTextContent("按优先级");
    expect(screen.queryByText(/切换到“自定义顺序”/)).not.toBeInTheDocument();
  });

  it("moves completed notes into a separate list and can restore them", async () => {
    const user = userEvent.setup();
    render(<App />);

    await user.click(screen.getByRole("button", { name: "添加待办事项" }));
    await user.type(screen.getByPlaceholderText("例如：周五提交方案"), "等待完成");
    await user.click(screen.getByRole("button", { name: "保存" }));
    await user.click(screen.getByRole("button", { name: "标记为已完成" }));

    expect(screen.getByRole("heading", { name: "已完成" })).toBeInTheDocument();
    expect(screen.getByRole("region", { name: "已完成待办事项列表" })).toHaveTextContent(
      "等待完成"
    );
    expect(
      screen.queryByRole("region", { name: "待办事项列表" })
    ).not.toBeInTheDocument();
    expect(screen.getByText("当前事项都完成了")).toBeInTheDocument();
    expect(screen.queryByText("做得好。可以添加下一件想做的事。")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "添加新便签" })).not.toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: "已完成" }).closest(".completed-heading")
        ?.querySelector(":scope > span")
    ).toBeNull();

    await user.click(screen.getByRole("button", { name: "恢复为未完成" }));
    expect(screen.queryByRole("heading", { name: "已完成" })).not.toBeInTheDocument();
    expect(screen.getByRole("region", { name: "待办事项列表" })).toHaveTextContent(
      "等待完成"
    );
  });

  it("adjusts note typography with an adjacent live preview", async () => {
    const user = userEvent.setup();
    render(<App />);
    await user.click(screen.getByRole("button", { name: "设置" }));
    const titleSlider = screen.getByRole("slider", { name: "便签标题字号" });
    const contentSlider = screen.getByRole("slider", { name: "便签正文字号" });
    fireEvent.change(titleSlider, { target: { value: "22" } });
    fireEvent.change(contentSlider, { target: { value: "18" } });
    const preview = screen.getByRole("article", { name: "便签文字预览" });
    expect(preview.querySelector("strong")).toHaveStyle({ fontSize: "22px" });
    expect(preview.querySelector("p")).toHaveStyle({ fontSize: "18px" });
  });

  it("saves an automatic completed-todo retention period", async () => {
    const user = userEvent.setup();
    render(<App />);
    await user.click(screen.getByRole("button", { name: "设置" }));

    const trigger = screen.getByRole("combobox", {
      name: "已完成事项保留时间"
    });
    await user.click(trigger);
    await user.click(screen.getByRole("option", { name: "完成后 7 天" }));
    expect(trigger).toHaveTextContent("完成后 7 天");

    await user.click(screen.getByRole("button", { name: "保存设置" }));
    await user.click(screen.getByRole("button", { name: "设置" }));
    expect(
      screen.getByRole("combobox", { name: "已完成事项保留时间" })
    ).toHaveTextContent("完成后 7 天");
  });

  it("chooses a different dopamine preset for each newly opened note", async () => {
    const user = userEvent.setup();
    render(<App />);

    await user.click(screen.getByRole("button", { name: "添加待办事项" }));
    const firstDialog = screen.getByRole("dialog", { name: "新建待办事项" });
    const firstColor = firstDialog.style.getPropertyValue("--editor-note-color");
    await user.click(screen.getByRole("button", { name: "关闭编辑" }));

    await user.click(screen.getByRole("button", { name: "添加待办事项" }));
    const secondColor = screen
      .getByRole("dialog", { name: "新建待办事项" })
      .style.getPropertyValue("--editor-note-color");

    expect(firstColor).toMatch(/^#[0-9A-F]{6}$/);
    expect(secondColor).toMatch(/^#[0-9A-F]{6}$/);
    expect(secondColor).not.toBe(firstColor);
  });

  it("switches to notes and uses the reduced note fields with delete and drag", async () => {
    const user = userEvent.setup();
    render(<App />);

    await user.click(
      screen.getByRole("button", { name: "切换功能，当前待办事项" })
    );
    await user.click(screen.getByRole("option", { name: /笔记/ }));
    expect(screen.getByRole("heading", { name: "笔记" })).toBeInTheDocument();
    expect(screen.queryByRole("combobox", { name: "排序方式" })).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "添加笔记" }));
    expect(screen.getByRole("dialog", { name: "新建笔记" })).toBeInTheDocument();
    expect(screen.queryByText("目标时间")).not.toBeInTheDocument();
    expect(screen.queryByText("优先级")).not.toBeInTheDocument();
    await user.type(screen.getByPlaceholderText("例如：服务器登录信息"), "私人资料");
    await user.type(screen.getByPlaceholderText("写下笔记内容…"), "只在笔记列表显示");
    await user.click(screen.getByRole("button", { name: "保存" }));

    const list = screen.getByRole("region", { name: "笔记列表" });
    expect(list).toHaveTextContent("私人资料");
    expect(screen.getByRole("button", { name: "拖动便签" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "标记为已完成" })).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "删除" }));
    expect(screen.queryByText("私人资料")).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "撤销" }));
    expect(screen.getByText("私人资料")).toBeInTheDocument();
  });
});
