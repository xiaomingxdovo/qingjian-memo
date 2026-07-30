import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { DateTimeField } from "./DateTimeField";

function Harness() {
  const [value, setValue] = useState("2026-07-30T09:07");
  return <DateTimeField label="添加时间" value={value} onChange={setValue} />;
}

describe("DateTimeField", () => {
  it("toggles its custom picker and applies quarter-hour shortcuts", async () => {
    const user = userEvent.setup();
    render(<Harness />);

    await user.click(
      screen.getByRole("button", { name: "打开添加时间选择器" })
    );
    expect(
      screen.getByRole("dialog", { name: "添加时间选择器" })
    ).toBeInTheDocument();

    await user.click(
      screen.getByRole("button", { name: "添加时间分钟设为 30" })
    );
    expect(screen.getByLabelText("添加时间")).toHaveValue("2026-07-30T09:30");

    await user.click(
      screen.getByRole("button", { name: "关闭添加时间选择器" })
    );
    expect(
      screen.queryByRole("dialog", { name: "添加时间选择器" })
    ).not.toBeInTheDocument();
  });

  it("adjusts minutes with the mouse wheel and keyboard", () => {
    render(<Harness />);
    fireEvent.click(
      screen.getByRole("button", { name: "打开添加时间选择器" })
    );
    const minutes = screen.getByRole("spinbutton", {
      name: "添加时间分钟"
    });

    fireEvent.wheel(minutes, { deltaY: -100 });
    expect(minutes).toHaveAttribute("aria-valuenow", "8");
    fireEvent.keyDown(minutes, { key: "ArrowDown" });
    expect(minutes).toHaveAttribute("aria-valuenow", "7");
  });
});
