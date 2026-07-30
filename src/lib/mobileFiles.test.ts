import { beforeEach, describe, expect, it, vi } from "vitest";
import { isAndroidApp } from "./platform";
import { shareBackupOnAndroid } from "./mobileFiles";

const native = vi.hoisted(() => ({
  writeFile: vi.fn(),
  share: vi.fn()
}));

vi.mock("@capacitor/filesystem", () => ({
  Directory: { Cache: "CACHE" },
  Encoding: { UTF8: "utf8" },
  Filesystem: { writeFile: native.writeFile }
}));
vi.mock("@capacitor/share", () => ({
  Share: { share: native.share }
}));
vi.mock("./platform", () => ({
  isAndroidApp: vi.fn()
}));

describe("shareBackupOnAndroid", () => {
  beforeEach(() => {
    native.writeFile.mockReset();
    native.share.mockReset();
    vi.mocked(isAndroidApp).mockReturnValue(false);
  });

  it("leaves browser and desktop downloads to the normal web path", async () => {
    await expect(
      shareBackupOnAndroid(new Blob(["{}"]), "backup.json")
    ).resolves.toBe(false);
    expect(native.writeFile).not.toHaveBeenCalled();
  });

  it("writes a private cache copy and opens Android's share sheet", async () => {
    vi.mocked(isAndroidApp).mockReturnValue(true);
    native.writeFile.mockResolvedValue({
      uri: "file:///cache/backups/backup.json"
    });
    native.share.mockResolvedValue({});

    await expect(
      shareBackupOnAndroid(new Blob(["{\"ok\":true}"]), "backup.json")
    ).resolves.toBe(true);
    expect(native.writeFile).toHaveBeenCalledWith(
      expect.objectContaining({
        path: "backups/backup.json",
        data: "{\"ok\":true}",
        recursive: true
      })
    );
    expect(native.share).toHaveBeenCalledWith(
      expect.objectContaining({
        files: ["file:///cache/backups/backup.json"]
      })
    );
  });
});
