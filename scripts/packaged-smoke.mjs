import { spawn, spawnSync } from "node:child_process";
import { once } from "node:events";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { chromium } from "playwright";

const executablePath = path.resolve("release/win-unpacked/轻笺备忘录.exe");
const profileDir = await fs.mkdtemp(path.join(os.tmpdir(), "qingjian-packaged-"));
const port = 9333;
const startupValueName = "QingjianMemoPackagedSmoke";
const startupRunKey = "HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run";
await fs.mkdir("test-results", { recursive: true });

const processHandle = spawn(
  executablePath,
  [`--remote-debugging-port=${port}`, `--user-data-dir=${profileDir}`],
  {
    stdio: "ignore",
    env: {
      ...process.env,
      QINGJIAN_LOGIN_ITEM_NAME: startupValueName
    }
  }
);

async function waitForDebugger() {
  for (let attempt = 0; attempt < 100; attempt += 1) {
    try {
      const response = await fetch(`http://127.0.0.1:${port}/json/version`);
      if (response.ok) return;
    } catch {
      // Packaged application has not exposed its debugger yet.
    }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error("Packaged application did not launch");
}

let browser;
try {
  await waitForDebugger();
  browser = await chromium.connectOverCDP(`http://127.0.0.1:${port}`);
  const pages = browser.contexts().flatMap((context) => context.pages());
  const page = pages.find((candidate) => candidate.url().startsWith("file:")) || pages[0];
  if (!page) throw new Error("Packaged application window is missing");
  await page.getByText("轻笺").waitFor({ timeout: 15_000 });

  const desktopApi = await page.evaluate(async () => {
    if (!window.memoDesktop) return null;
    await window.memoDesktop.toggleFloatingWindow();
    return window.memoDesktop.getFloatingAlwaysOnTop();
  });
  if (desktopApi !== true) {
    throw new Error("Packaged preload or floating-window IPC is unavailable");
  }

  const startupApplied = await page.evaluate(() =>
    window.memoDesktop?.setStartupSettings({
      launchAtStartup: true,
      startupView: "main"
    })
  );
  const startupQuery = spawnSync(
    "reg.exe",
    ["QUERY", startupRunKey, "/v", startupValueName],
    { windowsHide: true, encoding: "utf8" }
  );
  if (startupApplied !== true || startupQuery.status !== 0) {
    throw new Error("Packaged Windows startup registration could not be verified");
  }
  const startupRemoved = await page.evaluate(() =>
    window.memoDesktop?.setStartupSettings({
      launchAtStartup: false,
      startupView: "main"
    })
  );
  const removedQuery = spawnSync(
    "reg.exe",
    ["QUERY", startupRunKey, "/v", startupValueName],
    { windowsHide: true, encoding: "utf8" }
  );
  if (startupRemoved !== true || removedQuery.status === 0) {
    throw new Error("Packaged Windows startup registration was not removed");
  }

  await page.locator(".main-content").dblclick({ position: { x: 80, y: 180 } });
  if (await page.evaluate(() => window.memoDesktop?.getMaximized())) {
    throw new Error("Packaged main body unexpectedly maximized on double-click");
  }
  await page.locator(".brand").dblclick();
  if (!(await page.evaluate(() => window.memoDesktop?.getMaximized()))) {
    throw new Error("Packaged top row did not maximize on double-click");
  }
  await page.locator(".brand").dblclick();
  if (await page.evaluate(() => window.memoDesktop?.getMaximized())) {
    throw new Error("Packaged top row did not restore on double-click");
  }

  const packagedSortTrigger = page.getByRole("combobox", { name: "排序方式" });
  const packagedSortBounds = await packagedSortTrigger.boundingBox();
  if (!packagedSortBounds) throw new Error("Packaged sort menu is unavailable");
  await page.mouse.click(
    packagedSortBounds.x + 14,
    packagedSortBounds.y + packagedSortBounds.height / 2
  );
  await page.getByRole("listbox", { name: "选择排序方式" }).waitFor();
  await page.getByRole("option", { name: "自定义顺序" }).click();

  await page.getByRole("button", { name: "设置" }).click();
  await page.getByRole("combobox", { name: "启动后显示" }).click();
  const packagedStartupOptions = await page
    .getByRole("listbox", { name: "选择启动后显示" })
    .getByRole("option")
    .count();
  await page.getByRole("option", { name: "恢复上次窗口状态" }).click();
  const packagedSettingsMetrics = await page
    .locator(".settings-dialog")
    .evaluate((dialog) => ({
      headerHeight:
        dialog.querySelector(".dialog-header")?.getBoundingClientRect().height ?? 0,
      storageCardHeights: [...dialog.querySelectorAll(".storage-cards:first-of-type button")].map(
        (element) => element.getBoundingClientRect().height
      ),
      previewHeight:
        dialog.querySelector(".typography-preview")?.getBoundingClientRect().height ?? 0,
      hasStartupToggle: Boolean(
        [...dialog.querySelectorAll("strong")].find(
          (element) => element.textContent?.trim() === "开机自启"
        )
      )
    }));
  if (
    packagedSettingsMetrics.headerHeight > 66 ||
    packagedSettingsMetrics.storageCardHeights.some((height) => height > 90) ||
    packagedSettingsMetrics.previewHeight > 125 ||
    !packagedSettingsMetrics.hasStartupToggle ||
    packagedStartupOptions !== 4
  ) {
    throw new Error(
      `Packaged settings density or startup controls failed: ${JSON.stringify(packagedSettingsMetrics)}`
    );
  }
  await page.getByRole("button", { name: "关闭设置" }).click();

  await page.getByRole("button", { name: "添加待办事项" }).click();
  const firstEditorMetrics = await page.locator(".editor-dialog").evaluate((dialog) => {
    const header = dialog.querySelector(".editor-dialog-header");
    return {
      color: getComputedStyle(dialog).getPropertyValue("--editor-note-color").trim(),
      headerHeight: header?.getBoundingClientRect().height ?? 0,
      headerText: header?.textContent?.trim() ?? "",
      optionalLabels: [...dialog.querySelectorAll("em")].filter((element) =>
        element.textContent?.includes("选填")
      ).length
    };
  });
  await page.getByRole("button", { name: "打开添加时间选择器" }).click();
  await page.getByRole("dialog", { name: "添加时间选择器" }).waitFor();
  await page.getByRole("button", { name: "添加时间分钟设为 30" }).click();
  const packagedAddTime = await page
    .getByRole("textbox", { name: "添加时间", exact: true })
    .inputValue();
  if (!packagedAddTime.endsWith(":30")) {
    throw new Error(`Packaged quarter-hour picker failed: ${packagedAddTime}`);
  }
  await page.getByRole("button", { name: "关闭添加时间选择器" }).click();
  await page
    .getByRole("dialog", { name: "添加时间选择器" })
    .waitFor({ state: "detached" });
  await page.getByRole("button", { name: "关闭编辑" }).click();
  await page.getByRole("button", { name: "添加待办事项" }).click();
  const secondEditorColor = await page
    .locator(".editor-dialog")
    .evaluate((dialog) =>
      getComputedStyle(dialog).getPropertyValue("--editor-note-color").trim()
    );
  if (
    firstEditorMetrics.headerHeight > 54 ||
    firstEditorMetrics.headerText ||
    firstEditorMetrics.optionalLabels ||
    !firstEditorMetrics.color ||
    firstEditorMetrics.color === secondEditorColor
  ) {
    throw new Error(
      `Packaged compact editor or random color failed: ${JSON.stringify({
        ...firstEditorMetrics,
        secondEditorColor
      })}`
    );
  }
  await page.getByPlaceholder("例如：周五提交方案").fill("安装包验收");
  await page.getByRole("button", { name: "保存" }).click();
  await page.getByText("安装包验收").waitFor();
  const packagedCard = page.locator(".note-card").first();
  const restingShadow = await packagedCard.evaluate(
    (card) => getComputedStyle(card).boxShadow
  );
  const packagedCardBounds = await packagedCard.boundingBox();
  if (!packagedCardBounds) throw new Error("Packaged memo card is missing");
  await packagedCard.hover({
    position: {
      x: packagedCardBounds.width - 8,
      y: packagedCardBounds.height / 2
    }
  });
  const packagedHoverMetrics = await packagedCard.evaluate((card) => {
    const titleRow = card.querySelector("h2");
    const titleText = card.querySelector(".selectable-note-text");
    return {
      hovered: card.matches(":hover"),
      shadow: getComputedStyle(card).boxShadow,
      transform: getComputedStyle(card).transform,
      rowCursor: titleRow ? getComputedStyle(titleRow).cursor : "",
      textCursor: titleText ? getComputedStyle(titleText).cursor : "",
      textSelect: titleText ? getComputedStyle(titleText).userSelect : ""
    };
  });
  if (
    !packagedHoverMetrics.hovered ||
    packagedHoverMetrics.shadow === restingShadow ||
    packagedHoverMetrics.transform !== "none" ||
    packagedHoverMetrics.rowCursor === "text" ||
    packagedHoverMetrics.textCursor !== "text" ||
    packagedHoverMetrics.textSelect !== "text"
  ) {
    throw new Error(
      `Packaged hover or precise text selection failed: ${JSON.stringify(packagedHoverMetrics)}`
    );
  }

  await page
    .getByRole("button", { name: "切换功能，当前待办事项" })
    .click();
  await page.getByRole("option", { name: /笔记/ }).click();
  await page.getByRole("button", { name: "添加笔记" }).click();
  if (
    (await page.getByText("目标时间", { exact: true }).count()) ||
    (await page.getByText("优先级", { exact: true }).count())
  ) {
    throw new Error("Packaged note editor contains todo-only fields");
  }
  await page.getByPlaceholder("例如：服务器登录信息").fill("安装包笔记验收");
  await page.getByPlaceholder("写下笔记内容…").fill("不应进入悬浮窗");
  await page.getByRole("button", { name: "保存" }).click();
  await page.getByRole("region", { name: "笔记列表" }).waitFor();
  await page
    .getByRole("button", { name: "切换功能，当前笔记" })
    .click();
  await page.getByRole("option", { name: /待办事项/ }).click();

  let floatingPage;
  for (let attempt = 0; attempt < 50 && !floatingPage; attempt += 1) {
    floatingPage = browser
      .contexts()
      .flatMap((context) => context.pages())
      .find((candidate) => candidate.url().includes("window=floating"));
    if (!floatingPage) await new Promise((resolve) => setTimeout(resolve, 100));
  }
  if (!floatingPage) throw new Error("Packaged floating window did not open");
  await floatingPage.getByText("安装包验收").waitFor();
  if (await floatingPage.getByText("安装包笔记验收").count()) {
    throw new Error("Packaged floating window exposed a private note");
  }
  await floatingPage.getByRole("button", { name: "标记为已完成" }).click();
  await floatingPage.getByText("安装包验收").waitFor({ state: "detached" });
  await page.getByText("当前事项都完成了").waitFor();
  const packagedCompletedEmpty = await page
    .locator(".empty-state.completed-empty")
    .evaluate((emptyState) => ({
      statusIcon: getComputedStyle(
        emptyState.querySelector(".empty-paper"),
        "::before"
      ).content,
      actionCount: emptyState.querySelectorAll("button").length,
      helperCount: emptyState.querySelectorAll("p").length,
      completedCountBadge: Boolean(
        document.querySelector(".completed-heading > span")
      )
    }));
  if (
    !packagedCompletedEmpty.statusIcon.includes("✓") ||
    packagedCompletedEmpty.actionCount ||
    packagedCompletedEmpty.helperCount ||
    packagedCompletedEmpty.completedCountBadge
  ) {
    throw new Error(
      `Packaged completed empty state failed: ${JSON.stringify(packagedCompletedEmpty)}`
    );
  }
  const packagedCompletedCard = page
    .locator(".note-card.completed")
    .filter({ has: page.getByRole("heading", { name: "安装包验收" }) });
  await packagedCompletedCard.waitFor();
  await packagedCompletedCard
    .getByRole("button", { name: "恢复为未完成" })
    .click();
  await floatingPage.getByText("安装包验收").waitFor();
  await floatingPage.getByRole("button", { name: "调出主菜单" }).click();
  const windowsAfterShowMain = browser
    .contexts()
    .flatMap((context) => context.pages())
    .filter((candidate) => candidate.url().startsWith("file:"));
  if (windowsAfterShowMain.length < 2) {
    throw new Error("Floating main-menu control unexpectedly closed its own window");
  }
  await page.screenshot({ path: "test-results/packaged.png" });
  console.log(
    "Packaged smoke passed: todo/note switch, reduced note editor, private-note floating exclusion, custom time picker, compact startup settings, stable hover and window workflow"
  );
} finally {
  spawnSync(
    "reg.exe",
    ["DELETE", startupRunKey, "/v", startupValueName, "/f"],
    { windowsHide: true, stdio: "ignore" }
  );
  await browser?.close();
  processHandle.kill("SIGTERM");
  await Promise.race([
    once(processHandle, "exit"),
    new Promise((resolve) => setTimeout(resolve, 3_000))
  ]);
  await fs.rm(profileDir, {
    recursive: true,
    force: true,
    maxRetries: 10,
    retryDelay: 250
  });
}
