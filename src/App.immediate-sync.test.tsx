import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import App from "./App";
import { DEFAULT_SETTINGS, saveState } from "./lib/storage";

const syncCloud = vi.hoisted(() => vi.fn());

vi.mock("./lib/cloud", () => ({
  syncCloud
}));

describe("immediate cloud synchronization", () => {
  beforeEach(() => {
    syncCloud.mockReset();
    syncCloud.mockImplementation(async (notes) => ({
      notes,
      fileSha: "file-sha",
      commitSha: "commit-sha",
      changed: true,
      created: false
    }));
    saveState({
      version: 1,
      notes: [],
      settings: {
        ...DEFAULT_SETTINGS,
        storageMode: "cloud",
        cloud: {
          repositoryUrl: "https://github.com/example/qingjian-data",
          branch: "main",
          filePath: "qingjian/memos.enc.json",
          token: "github-token",
          passphrase: "test-passphrase",
          autoSync: true,
          syncIntervalSeconds: 3600
        }
      }
    });
  });

  it("starts another cloud sync immediately after adding a todo", async () => {
    const user = userEvent.setup();
    render(<App />);

    await waitFor(() => expect(syncCloud).toHaveBeenCalled());
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "立即同步" })).not.toBeDisabled()
    );
    syncCloud.mockClear();

    await user.click(screen.getByRole("button", { name: "添加待办事项" }));
    await user.type(
      screen.getByPlaceholderText("例如：周五提交方案"),
      "立即同步测试"
    );
    await user.click(screen.getByRole("button", { name: "保存" }));

    await waitFor(() => expect(syncCloud).toHaveBeenCalledTimes(1));
    expect(syncCloud.mock.calls[0][0]).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ title: "立即同步测试" })
      ])
    );
  });
});
