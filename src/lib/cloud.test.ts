import { encryptJson } from "./crypto";
import {
  parseGitHubRepository,
  syncCloud,
  validateCloudSettings
} from "./cloud";
import type { CloudSettings, MemoNote } from "../types";

const settings: CloudSettings = {
  repositoryUrl: "https://github.com/example/private-memos",
  branch: "main",
  filePath: "qingjian/memos.enc.json",
  token: "test-token",
  passphrase: "a strong encryption password",
  autoSync: true,
  syncIntervalSeconds: 30
};

function note(title = "不会出现在仓库明文中"): MemoNote {
  return {
    id: "note-1",
    kind: "todo",
    title,
    content: "加密正文",
    createdAt: "2026-07-29T12:00:00.000Z",
    targetAt: "",
    recurrence: {
      frequency: "none",
      month: 7,
      day: 29,
      hour: 20,
      minute: 0
    },
    recurrenceNextAt: "",
    priority: "high",
    color: "#fff2b8",
    showInNotification: false,
    order: 0,
    updatedAt: "2026-07-29T12:00:00.000Z",
    completedAt: "",
    deletedAt: ""
  };
}

function githubJson(value: unknown, status = 200): Response {
  return new Response(JSON.stringify(value), {
    status,
    headers: { "Content-Type": "application/json" }
  });
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("GitHub file sync", () => {
  it("parses common repository URLs and rejects non-GitHub targets", () => {
    expect(
      parseGitHubRepository("https://github.com/example/private-memos.git")
    ).toEqual({ owner: "example", repo: "private-memos" });
    expect(() =>
      parseGitHubRepository("https://example.com/example/private-memos")
    ).toThrow("github.com");
  });

  it("requires repository, token, safe path and encryption password", () => {
    expect(() => validateCloudSettings(settings)).not.toThrow();
    expect(() =>
      validateCloudSettings({ ...settings, filePath: "../memo.json" })
    ).toThrow("文件路径");
    expect(() => validateCloudSettings({ ...settings, token: "" })).toThrow(
      "访问令牌"
    );
  });

  it("creates one encrypted GitHub file without exposing note plaintext", async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(githubJson({ message: "Not Found" }, 404))
      .mockResolvedValueOnce(
        githubJson(
          {
            content: { sha: "file-sha-123" },
            commit: { sha: "commit-sha-456" }
          },
          201
        )
      );
    vi.stubGlobal("fetch", fetchMock);

    const source = note();
    const result = await syncCloud([source], settings);

    expect(result).toMatchObject({
      changed: true,
      created: true,
      fileSha: "file-sha-123",
      commitSha: "commit-sha-456"
    });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(String(fetchMock.mock.calls[0][0])).toContain(
      "/repos/example/private-memos/contents/qingjian/memos.enc.json"
    );

    const writeInit = fetchMock.mock.calls[1][1] as RequestInit;
    const body = JSON.parse(String(writeInit.body)) as {
      branch: string;
      sha?: string;
      content: string;
    };
    const uploaded = Buffer.from(body.content, "base64").toString("utf8");
    expect(body.branch).toBe("main");
    expect(body.sha).toBeUndefined();
    expect(uploaded).toContain("qingjian-encrypted-vault");
    expect(uploaded).not.toContain(source.title);
    expect(uploaded).not.toContain(source.content);
  });

  it("does not create another commit when remote data is unchanged", async () => {
    const source = note("已经同步");
    const envelope = await encryptJson(
      { format: 1, notes: [source] },
      settings.passphrase
    );
    const content = Buffer.from(
      JSON.stringify({
        kind: "qingjian-encrypted-vault",
        version: 1,
        envelope
      })
    ).toString("base64");
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        githubJson({
          type: "file",
          encoding: "base64",
          content,
          sha: "unchanged-file-sha"
        })
      );
    vi.stubGlobal("fetch", fetchMock);

    const result = await syncCloud([source], settings);

    expect(result.changed).toBe(false);
    expect(result.fileSha).toBe("unchanged-file-sha");
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("re-reads, merges and retries after a SHA conflict", async () => {
    const local = note("本地新版本");
    const older = {
      ...local,
      title: "远端旧版本",
      updatedAt: "2026-07-29T10:00:00.000Z"
    };
    const remoteOnly = {
      ...note("另一台设备新增"),
      id: "note-2",
      updatedAt: "2026-07-29T13:00:00.000Z"
    };
    const makeRemote = async (notes: MemoNote[], sha: string) => {
      const envelope = await encryptJson(
        { format: 1, notes },
        settings.passphrase
      );
      return githubJson({
        type: "file",
        encoding: "base64",
        content: Buffer.from(
          JSON.stringify({
            kind: "qingjian-encrypted-vault",
            version: 1,
            envelope
          })
        ).toString("base64"),
        sha
      });
    };
    const firstRead = await makeRemote([older], "sha-before-conflict");
    const secondRead = await makeRemote(
      [older, remoteOnly],
      "sha-after-conflict"
    );
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(firstRead)
      .mockResolvedValueOnce(githubJson({ message: "Conflict" }, 409))
      .mockResolvedValueOnce(secondRead)
      .mockResolvedValueOnce(
        githubJson({
          content: { sha: "merged-file-sha" },
          commit: { sha: "merged-commit-sha" }
        })
      );
    vi.stubGlobal("fetch", fetchMock);

    const result = await syncCloud([local], settings);

    expect(result.changed).toBe(true);
    expect(result.notes.map((item) => item.id).sort()).toEqual([
      "note-1",
      "note-2"
    ]);
    const retryBody = JSON.parse(
      String(fetchMock.mock.calls[3][1]?.body)
    ) as { sha: string };
    expect(retryBody.sha).toBe("sha-after-conflict");
    expect(fetchMock).toHaveBeenCalledTimes(4);
  });
});
