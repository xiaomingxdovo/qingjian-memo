import type { CloudSettings, MemoNote } from "../types";
import { decryptJson, encryptJson, type EncryptedEnvelope } from "./crypto";
import { mergeNotes } from "./notes";

const GITHUB_API_VERSION = "2022-11-28";
const encoder = new TextEncoder();
const decoder = new TextDecoder();

interface CloudDocument {
  format: 1;
  notes: MemoNote[];
}

interface EncryptedVaultFile {
  kind: "qingjian-encrypted-vault";
  version: 1;
  envelope: EncryptedEnvelope;
}

interface GitHubContentResponse {
  type: string;
  encoding: string;
  content?: string;
  sha: string;
}

interface GitHubWriteResponse {
  content?: { sha?: string };
  commit?: { sha?: string };
}

interface RemoteFile {
  sha: string;
  vault?: EncryptedVaultFile;
}

interface SyncCache {
  scope: string;
  passphrase: string;
  remoteSha: string;
  localCanonical: string;
}

let syncCache: SyncCache | undefined;

export interface GitHubRepository {
  owner: string;
  repo: string;
}

export interface SyncResult {
  notes: MemoNote[];
  fileSha: string;
  commitSha: string;
  changed: boolean;
  created: boolean;
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

function base64ToBytes(value: string): Uint8Array {
  const binary = atob(value.replace(/\s/g, ""));
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index);
  }
  return bytes;
}

function textToBase64(value: string): string {
  return bytesToBase64(encoder.encode(value));
}

function base64ToText(value: string): string {
  return decoder.decode(base64ToBytes(value));
}

function normalizeFilePath(value: string): string {
  return value.trim().replace(/^\/+/, "");
}

export function parseGitHubRepository(value: string): GitHubRepository {
  let url: URL;
  try {
    url = new URL(value.trim());
  } catch {
    throw new Error("请输入完整的 GitHub 仓库地址");
  }

  if (
    url.protocol !== "https:" ||
    !["github.com", "www.github.com"].includes(url.hostname.toLowerCase())
  ) {
    throw new Error("仓库地址应为 https://github.com/用户名/仓库名");
  }

  const parts = url.pathname.split("/").filter(Boolean);
  if (parts.length !== 2) {
    throw new Error("仓库地址应只包含用户名和仓库名");
  }
  const owner = decodeURIComponent(parts[0]);
  const repo = decodeURIComponent(parts[1]).replace(/\.git$/i, "");
  if (!owner || !repo) throw new Error("GitHub 仓库地址不完整");
  return { owner, repo };
}

export function validateCloudSettings(settings: CloudSettings): void {
  parseGitHubRepository(settings.repositoryUrl);
  const branch = settings.branch.trim();
  if (!branch || branch.length > 255 || /\s/.test(branch)) {
    throw new Error("请填写有效的 GitHub 分支名称");
  }

  const filePath = normalizeFilePath(settings.filePath);
  const pathParts = filePath.split("/");
  if (
    !filePath ||
    filePath.length > 1024 ||
    filePath.includes("\\") ||
    pathParts.some((part) => !part || part === "." || part === "..")
  ) {
    throw new Error("请填写有效的云端文件路径");
  }
  if (filePath.toLowerCase().startsWith(".github/workflows/")) {
    throw new Error("数据文件不能放在 .github/workflows 目录");
  }
  if (!settings.token.trim()) {
    throw new Error("请填写 GitHub 访问令牌");
  }
  if (settings.passphrase.length < 8) {
    throw new Error("加密密码至少需要 8 个字符");
  }
}

function contentEndpoint(settings: CloudSettings): string {
  const { owner, repo } = parseGitHubRepository(settings.repositoryUrl);
  const path = normalizeFilePath(settings.filePath)
    .split("/")
    .map(encodeURIComponent)
    .join("/");
  return `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/contents/${path}`;
}

function requestHeaders(settings: CloudSettings, hasBody = false): HeadersInit {
  return {
    Accept: "application/vnd.github+json",
    Authorization: `Bearer ${settings.token.trim()}`,
    "X-GitHub-Api-Version": GITHUB_API_VERSION,
    ...(hasBody ? { "Content-Type": "application/json" } : {})
  };
}

async function githubError(response: Response): Promise<Error> {
  const body = (await response.json().catch(() => ({}))) as { message?: string };
  if (response.status === 401) {
    return new Error("GitHub 令牌无效或已经过期");
  }
  if (response.status === 403) {
    return new Error("GitHub 拒绝访问，请检查令牌权限或 API 限额");
  }
  if (response.status === 404) {
    return new Error("找不到仓库或分支，请检查仓库地址、分支和令牌权限");
  }
  if (response.status === 422) {
    return new Error("GitHub 拒绝更新，请检查分支名称和文件路径");
  }
  return new Error(body.message || `GitHub 返回错误 ${response.status}`);
}

async function githubFetch(
  input: string,
  init: RequestInit,
  settings: CloudSettings
): Promise<Response> {
  try {
    return await fetch(input, {
      ...init,
      headers: requestHeaders(settings, Boolean(init.body))
    });
  } catch {
    throw new Error("无法连接 GitHub，请检查网络后重试");
  }
}

async function readRemote(settings: CloudSettings): Promise<RemoteFile> {
  const url = new URL(contentEndpoint(settings));
  url.searchParams.set("ref", settings.branch.trim());
  const response = await githubFetch(
    url.toString(),
    { cache: "no-store" },
    settings
  );
  if (response.status === 404) return { sha: "" };
  if (!response.ok) throw await githubError(response);

  const result = (await response.json()) as GitHubContentResponse;
  if (result.type !== "file" || result.encoding !== "base64" || !result.content) {
    throw new Error("云端路径不是可读取的文件，或文件已经超过 GitHub 接口限制");
  }

  try {
    const parsed = JSON.parse(base64ToText(result.content)) as EncryptedVaultFile;
    if (
      parsed.kind !== "qingjian-encrypted-vault" ||
      parsed.version !== 1 ||
      !parsed.envelope
    ) {
      throw new Error("invalid vault");
    }
    return { sha: result.sha, vault: parsed };
  } catch {
    throw new Error("目标文件不是有效的轻笺加密文件，请换一个文件路径");
  }
}

async function writeRemote(
  settings: CloudSettings,
  previousSha: string,
  vault: EncryptedVaultFile
): Promise<{ fileSha: string; commitSha: string } | null> {
  const response = await githubFetch(
    contentEndpoint(settings),
    {
      method: "PUT",
      body: JSON.stringify({
        message: previousSha
          ? "sync: update qingjian memo"
          : "sync: create qingjian memo",
        content: textToBase64(JSON.stringify(vault)),
        branch: settings.branch.trim(),
        ...(previousSha ? { sha: previousSha } : {})
      })
    },
    settings
  );

  if (response.status === 409) return null;
  if (response.status === 422 && !previousSha) {
    const body = (await response.clone().json().catch(() => ({}))) as {
      message?: string;
    };
    if (/sha|already exists/i.test(body.message ?? "")) return null;
  }
  if (!response.ok) throw await githubError(response);

  const result = (await response.json()) as GitHubWriteResponse;
  return {
    fileSha: result.content?.sha ?? "",
    commitSha: result.commit?.sha ?? ""
  };
}

function canonicalNotes(notes: MemoNote[]): string {
  return JSON.stringify([...notes].sort((a, b) => a.id.localeCompare(b.id)));
}

function syncScope(settings: CloudSettings): string {
  return [
    settings.repositoryUrl.trim().toLowerCase(),
    settings.branch.trim(),
    normalizeFilePath(settings.filePath)
  ].join("|");
}

function rememberSync(
  settings: CloudSettings,
  remoteSha: string,
  notes: MemoNote[]
): void {
  syncCache = {
    scope: syncScope(settings),
    passphrase: settings.passphrase,
    remoteSha,
    localCanonical: canonicalNotes(notes)
  };
}

export async function syncCloud(
  localNotes: MemoNote[],
  settings: CloudSettings
): Promise<SyncResult> {
  validateCloudSettings(settings);

  for (let attempt = 0; attempt < 3; attempt += 1) {
    const remote = await readRemote(settings);
    const localCanonical = canonicalNotes(localNotes);
    if (
      remote.sha &&
      syncCache?.scope === syncScope(settings) &&
      syncCache.passphrase === settings.passphrase &&
      syncCache.remoteSha === remote.sha &&
      syncCache.localCanonical === localCanonical
    ) {
      return {
        notes: localNotes,
        fileSha: remote.sha,
        commitSha: "",
        changed: false,
        created: false
      };
    }
    let remoteNotes: MemoNote[] | undefined;
    let merged = localNotes;

    if (remote.vault) {
      const document = await decryptJson<CloudDocument>(
        remote.vault.envelope,
        settings.passphrase
      );
      if (document.format !== 1 || !Array.isArray(document.notes)) {
        throw new Error("云端数据格式不受支持");
      }
      remoteNotes = document.notes;
      merged = mergeNotes(localNotes, remoteNotes);
    }

    if (remoteNotes && canonicalNotes(merged) === canonicalNotes(remoteNotes)) {
      rememberSync(settings, remote.sha, merged);
      return {
        notes: merged,
        fileSha: remote.sha,
        commitSha: "",
        changed: false,
        created: false
      };
    }

    const envelope = await encryptJson(
      { format: 1, notes: merged } satisfies CloudDocument,
      settings.passphrase
    );
    const written = await writeRemote(settings, remote.sha, {
      kind: "qingjian-encrypted-vault",
      version: 1,
      envelope
    });
    if (written) {
      rememberSync(settings, written.fileSha, merged);
      return {
        notes: merged,
        ...written,
        changed: true,
        created: !remote.sha
      };
    }
  }

  throw new Error("多台设备同时修改，自动重试未成功，请稍后再同步");
}
