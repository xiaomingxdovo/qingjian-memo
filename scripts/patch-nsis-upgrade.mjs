import fs from "node:fs/promises";
import path from "node:path";

const pnpmStore = path.resolve("node_modules/.pnpm");
const entries = await fs.readdir(pnpmStore, { withFileTypes: true });
const packageDirectory = entries.find(
  (entry) => entry.isDirectory() && entry.name.startsWith("app-builder-lib@")
);

if (!packageDirectory) {
  throw new Error("Unable to locate app-builder-lib's NSIS templates");
}

const templatePath = path.join(
  pnpmStore,
  packageDirectory.name,
  "node_modules",
  "app-builder-lib",
  "templates",
  "nsis",
  "include",
  "installUtil.nsh"
);
const source = await fs.readFile(templatePath, "utf8");
const lines = source.split(/\r?\n/);
const alreadyPatched = lines.some((line) =>
  line.includes("QINGJIAN_UPGRADE_FALLBACK")
);

if (!alreadyPatched) {
  const start = lines.findIndex((line) => line.trim() === "${if} $R5 > 5");
  if (start < 0) {
    throw new Error("The expected NSIS uninstall retry block was not found");
  }
  const end = lines.findIndex(
    (line, index) => index > start && line.trim() === "${endIf}"
  );
  if (end < 0) {
    throw new Error("The NSIS uninstall retry block is incomplete");
  }

  lines.splice(
    start,
    end - start + 1,
    "    ${if} $R5 > 1",
    "      # QINGJIAN_UPGRADE_FALLBACK: old releases can return a false",
    "      # non-zero uninstall result even after the app has exited.",
    "      DetailPrint `旧版卸载组件返回 $R0，改用安全覆盖升级。`",
    "      StrCpy $R0 0",
    "      ClearErrors",
    "      Return",
    "    ${endIf}"
  );
  await fs.writeFile(templatePath, lines.join("\r\n"), "utf8");
}

const verified = await fs.readFile(templatePath, "utf8");
if (!verified.includes("QINGJIAN_UPGRADE_FALLBACK")) {
  throw new Error("The NSIS safe upgrade fallback was not applied");
}

const verifiedLines = verified.split(/\r?\n/);
const staleLabel = verifiedLines.findIndex(
  (line) => line.trim() === "OneMoreAttempt:"
);
if (staleLabel >= 0) {
  verifiedLines.splice(
    staleLabel,
    1,
    "  # The legacy manual retry label is intentionally removed."
  );
  await fs.writeFile(templatePath, verifiedLines.join("\r\n"), "utf8");
}

console.log("NSIS upgrade fallback is active");
