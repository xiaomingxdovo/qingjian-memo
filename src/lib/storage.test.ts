import {
  createBackup,
  DEFAULT_SETTINGS,
  loadState,
  parseBackup,
  saveState
} from "./storage";
import type { PersistedState } from "../types";

describe("local persistence", () => {
  it("uses safe defaults for an empty or corrupted store", () => {
    expect(loadState().notes).toEqual([]);
    localStorage.setItem("qingjian-memo-state-v1", "{bad json");
    expect(loadState().settings).toEqual(DEFAULT_SETTINGS);
  });

  it("saves and reloads state", () => {
    const state: PersistedState = {
      version: 1,
      notes: [],
      settings: { ...DEFAULT_SETTINGS, sortMode: "priority" }
    };
    saveState(state);
    expect(loadState().settings.sortMode).toBe("priority");
  });

  it("can keep desktop credentials out of localStorage and exported backups", async () => {
    const state: PersistedState = {
      version: 1,
      notes: [],
      settings: {
        ...DEFAULT_SETTINGS,
        cloud: {
          ...DEFAULT_SETTINGS.cloud,
          token: "test-secret",
          passphrase: "local encryption secret"
        }
      }
    };
    saveState(state, localStorage, true);
    expect(localStorage.getItem("qingjian-memo-state-v1")).not.toContain(
      "test-secret"
    );
    expect(loadState().settings.cloud.token).toBe("");
    expect(await createBackup(state).text()).not.toContain("local encryption secret");
  });

  it("moves legacy self-hosted cloud configuration back to local mode", () => {
    localStorage.setItem(
      "qingjian-memo-state-v1",
      JSON.stringify({
        version: 1,
        notes: [],
        settings: {
          ...DEFAULT_SETTINGS,
          storageMode: "cloud",
          cloud: {
            serverUrl: "https://old.example.com",
            syncCode: "old-sync-code",
            passphrase: "old-passphrase"
          }
        }
      })
    );
    expect(loadState().settings.storageMode).toBe("local");
    expect(loadState().settings.cloud.repositoryUrl).toBe("");
  });

  it("migrates the former whole-window opacity and clamps new appearance settings", () => {
    localStorage.setItem(
      "qingjian-memo-state-v1",
      JSON.stringify({
        version: 1,
        notes: [],
        settings: {
          ...DEFAULT_SETTINGS,
          floatingOpacity: 0.74,
          floatingBackgroundOpacity: undefined,
          floatingNoteOpacity: -2,
          noteTitleSize: 99,
          noteContentSize: 3,
          closeBehavior: "unexpected",
          launchAtStartup: "yes",
          startupView: "unexpected"
        }
      })
    );
    const settings = loadState().settings;
    expect(settings.floatingBackgroundOpacity).toBe(0.74);
    expect(settings.floatingNoteOpacity).toBe(0);
    expect(settings.noteTitleSize).toBe(24);
    expect(settings.noteContentSize).toBe(11);
    expect(settings.closeBehavior).toBe("quit");
    expect(settings.launchAtStartup).toBe(false);
    expect(settings.startupView).toBe("restore");
  });

  it("persists desktop startup preferences", () => {
    saveState({
      version: 1,
      notes: [],
      settings: {
        ...DEFAULT_SETTINGS,
        launchAtStartup: true,
        startupView: "floating"
      }
    });
    expect(loadState().settings.launchAtStartup).toBe(true);
    expect(loadState().settings.startupView).toBe("floating");
  });

  it("persists the selected main module", () => {
    saveState({
      version: 1,
      notes: [],
      settings: {
        ...DEFAULT_SETTINGS,
        activeModule: "notes"
      }
    });
    expect(loadState().settings.activeModule).toBe("notes");
  });

  it("migrates and clamps the configurable cloud sync interval", () => {
    localStorage.setItem(
      "qingjian-memo-state-v1",
      JSON.stringify({
        version: 1,
        notes: [],
        settings: {
          ...DEFAULT_SETTINGS,
          cloud: {
            ...DEFAULT_SETTINGS.cloud,
            syncIntervalSeconds: 0
          }
        }
      })
    );
    expect(loadState().settings.cloud.syncIntervalSeconds).toBe(1);

    localStorage.setItem(
      "qingjian-memo-state-v1",
      JSON.stringify({
        version: 1,
        notes: [],
        settings: {
          ...DEFAULT_SETTINGS,
          cloud: {
            ...DEFAULT_SETTINGS.cloud,
            syncIntervalSeconds: 99_999
          }
        }
      })
    );
    expect(loadState().settings.cloud.syncIntervalSeconds).toBe(3600);
  });

  it("migrates old notes without completion state as pending", () => {
    localStorage.setItem(
      "qingjian-memo-state-v1",
      JSON.stringify({
        version: 1,
        notes: [
          {
            id: "legacy-note",
            title: "旧便签",
            content: "",
            createdAt: "2026-01-01T00:00:00.000Z",
            targetAt: "",
            priority: "none",
            color: "#FFD60A",
            order: 0,
            updatedAt: "2026-01-01T00:00:00.000Z",
            deletedAt: ""
          }
        ],
        settings: DEFAULT_SETTINGS
      })
    );
    expect(loadState().notes[0].completedAt).toBe("");
    expect(loadState().notes[0].kind).toBe("todo");
    expect(loadState().notes[0].showInNotification).toBe(false);
  });

  it("rejects malformed backups", () => {
    expect(() => parseBackup('{"version":2,"notes":[]}')).toThrow("有效");
  });
});
