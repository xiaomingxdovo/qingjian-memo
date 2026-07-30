import { spawn } from "node:child_process";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { _electron as electron } from "playwright";
import { createGitHubApiMock } from "./github-api-mock.mjs";

const port = 8792;
const baseUrl = `http://127.0.0.1:${port}`;
const profileDir = await fs.mkdtemp(path.join(os.tmpdir(), "qingjian-electron-profile-"));
const vitePath = path.resolve("node_modules/vite/bin/vite.js");
const webServer = spawn(
  process.execPath,
  [vitePath, "--host", "127.0.0.1", "--port", String(port), "--strictPort"],
  { cwd: process.cwd(), stdio: ["ignore", "pipe", "pipe"] }
);
const github = createGitHubApiMock();
await fs.mkdir("test-results", { recursive: true });

async function waitForServer() {
  for (let attempt = 0; attempt < 80; attempt += 1) {
    try {
      if ((await fetch(baseUrl)).ok) return;
    } catch {
      // Vite has not started yet.
    }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error("Electron E2E web server did not start");
}

let electronApp;
try {
  await waitForServer();
  electronApp = await electron.launch({
    args: ["."],
    env: {
      ...process.env,
      VITE_DEV_SERVER_URL: baseUrl,
      QINGJIAN_USER_DATA_DIR: profileDir,
      QINGJIAN_DISABLE_LOGIN_ITEM: "1"
    }
  });
  const page = await electronApp.firstWindow();
  await github.install(page);
  await page.getByText("轻笺").waitFor();

  const before = await electronApp.evaluate(({ BrowserWindow }) => {
    const window = BrowserWindow.getAllWindows()[0];
    return {
      alwaysOnTop: window.isAlwaysOnTop(),
      resizable: window.isResizable(),
      maximizable: window.isMaximizable(),
      bounds: window.getBounds()
    };
  });
  if (!before.resizable) {
    throw new Error(`Unexpected desktop window configuration: ${JSON.stringify(before)}`);
  }
  if (before.alwaysOnTop) {
    throw new Error("The main menu must not be always-on-top");
  }
  if (before.maximizable) {
    throw new Error("Native whole-body double-click maximize must be disabled");
  }
  if (before.bounds.width < 680 || before.bounds.height < 720) {
    throw new Error(`Main window default is too small: ${JSON.stringify(before.bounds)}`);
  }

  await page.getByRole("button", { name: "添加待办事项" }).click();
  await page.getByPlaceholder("例如：周五提交方案").fill("桌面窗口验收");
  await page.getByPlaceholder("写下细节、想法或待办事项…").fill("编辑窗口完整可见");
  await page.getByRole("button", { name: "选择颜色 #FF2D92" }).click();
  await page.waitForTimeout(220);
  const editorLayout = await page.evaluate(() => {
    const dialog = document.querySelector(".editor-dialog");
    const save = [...document.querySelectorAll("button")].find(
      (button) => button.textContent?.trim() === "保存"
    );
    if (!dialog || !save) return null;
    const dialogBounds = dialog.getBoundingClientRect();
    const saveBounds = save.getBoundingClientRect();
    const header = dialog.querySelector(".editor-dialog-header");
    return {
      dialogTop: dialogBounds.top,
      dialogBottom: dialogBounds.bottom,
      viewportHeight: innerHeight,
      saveVisible: saveBounds.top >= 0 && saveBounds.bottom <= innerHeight,
      previewColor: getComputedStyle(dialog).getPropertyValue("--editor-note-color").trim(),
      headerHeight: header?.getBoundingClientRect().height ?? 0,
      headerText: header?.textContent?.trim() ?? "",
      optionalLabelCount: [...dialog.querySelectorAll("em")].filter((element) =>
        element.textContent?.includes("选填")
      ).length
    };
  });
  if (
    !editorLayout ||
    editorLayout.dialogTop < 0 ||
    editorLayout.dialogBottom > editorLayout.viewportHeight ||
    !editorLayout.saveVisible ||
    editorLayout.previewColor.toLowerCase() !== "#ff2d92" ||
    editorLayout.headerHeight > 54 ||
    editorLayout.headerText ||
    editorLayout.optionalLabelCount
  ) {
    throw new Error(`Editor does not fit or preview its color: ${JSON.stringify(editorLayout)}`);
  }
  await page.screenshot({ path: "test-results/editor.png" });
  await page.getByRole("button", { name: "保存" }).click();
  await page.getByText("桌面窗口验收").waitFor();
  await page.getByRole("button", { name: "添加待办事项" }).click();
  await page.getByPlaceholder("例如：周五提交方案").fill("悬浮拖动项");
  await page.getByRole("button", { name: "保存" }).click();
  await page.getByText("悬浮拖动项").waitFor();
  await page
    .getByRole("button", { name: "切换功能，当前待办事项" })
    .click();
  await page.getByRole("option", { name: /笔记/ }).click();
  await page.getByRole("button", { name: "添加笔记" }).click();
  await page.getByPlaceholder("例如：服务器登录信息").fill("不进入悬浮窗的私密笔记");
  await page.getByPlaceholder("写下笔记内容…").fill("敏感内容只在主菜单笔记模块显示");
  await page.getByRole("button", { name: "保存" }).click();
  await page
    .getByRole("button", { name: "切换功能，当前笔记" })
    .click();
  await page.getByRole("option", { name: /待办事项/ }).click();

  const beforeCustomDrag = await electronApp.evaluate(({ BrowserWindow }) =>
    BrowserWindow.getAllWindows()[0].getBounds()
  );
  const brandBounds = await page.locator(".brand").boundingBox();
  if (!brandBounds) throw new Error("Custom title bar drag region is missing");
  await page.mouse.move(
    brandBounds.x + brandBounds.width / 2,
    brandBounds.y + brandBounds.height / 2
  );
  await page.mouse.down();
  await page.mouse.move(
    brandBounds.x + brandBounds.width / 2 + 20,
    brandBounds.y + brandBounds.height / 2 + 12
  );
  await page.mouse.up();
  await page.waitForTimeout(100);
  const afterCustomDrag = await electronApp.evaluate(({ BrowserWindow }) =>
    BrowserWindow.getAllWindows()[0].getBounds()
  );
  if (
    afterCustomDrag.x === beforeCustomDrag.x &&
    afterCustomDrag.y === beforeCustomDrag.y
  ) {
    throw new Error("Custom top-row window dragging failed");
  }
  if (
    afterCustomDrag.width !== beforeCustomDrag.width ||
    afterCustomDrag.height !== beforeCustomDrag.height
  ) {
    throw new Error(
      `Main window changed size while dragging: ${JSON.stringify({
        beforeCustomDrag,
        afterCustomDrag
      })}`
    );
  }

  const beforeBodyDrag = await electronApp.evaluate(({ BrowserWindow }) =>
    BrowserWindow.getAllWindows()[0].getBounds()
  );
  const noteFooterBounds = await page.locator(".note-meta").first().boundingBox();
  if (!noteFooterBounds) throw new Error("Main-body drag target is missing");
  await page.mouse.move(
    noteFooterBounds.x + noteFooterBounds.width / 2,
    noteFooterBounds.y + noteFooterBounds.height / 2
  );
  await page.mouse.down();
  await page.mouse.move(
    noteFooterBounds.x + noteFooterBounds.width / 2 + 18,
    noteFooterBounds.y + noteFooterBounds.height / 2 + 10
  );
  await page.mouse.up();
  await page.waitForTimeout(100);
  const afterBodyDrag = await electronApp.evaluate(({ BrowserWindow }) =>
    BrowserWindow.getAllWindows()[0].getBounds()
  );
  if (
    afterBodyDrag.x !== beforeBodyDrag.x ||
    afterBodyDrag.y !== beforeBodyDrag.y
  ) {
    throw new Error("The main window moved from outside its top row");
  }

  await page.locator(".note-meta").first().dblclick();
  await page.waitForTimeout(100);
  if (await page.evaluate(() => window.memoDesktop?.getMaximized())) {
    throw new Error("Double-clicking the main body must not maximize the window");
  }
  await page.locator(".brand").dblclick();
  if (!(await page.evaluate(() => window.memoDesktop?.getMaximized()))) {
    throw new Error("Double-clicking the top row did not maximize the window");
  }
  await page.locator(".brand").dblclick();
  if (await page.evaluate(() => window.memoDesktop?.getMaximized())) {
    throw new Error("Double-clicking the top row did not restore the window");
  }

  await page.getByRole("button", { name: "最大化" }).click();
  if (!(await page.evaluate(() => window.memoDesktop?.getMaximized()))) {
    throw new Error("Main maximize control failed");
  }
  await page.getByRole("button", { name: "还原窗口" }).click();
  if (await page.evaluate(() => window.memoDesktop?.getMaximized())) {
    throw new Error("Main restore control failed");
  }

  const floatingWindowEvent = electronApp.waitForEvent("window");
  await page.getByRole("button", { name: "显示或隐藏悬浮窗" }).click();
  let floatingPage = await floatingWindowEvent;
  await floatingPage.getByRole("main", { name: "悬浮便签列表" }).waitFor();
  await floatingPage.getByText("桌面窗口验收").waitFor();
  if (await floatingPage.getByText("不进入悬浮窗的私密笔记").count()) {
    throw new Error("Private notes must not appear in the floating window");
  }

  const windowLayout = await electronApp.evaluate(({ BrowserWindow }) =>
    BrowserWindow.getAllWindows().map((window) => ({
      floating: window.webContents.getURL().includes("window=floating"),
      alwaysOnTop: window.isAlwaysOnTop(),
      opacity: window.getOpacity()
    }))
  );
  const mainLayout = windowLayout.find((window) => !window.floating);
  const floatingLayout = windowLayout.find((window) => window.floating);
  if (
    !mainLayout ||
    mainLayout.alwaysOnTop ||
    !floatingLayout?.alwaysOnTop ||
    floatingLayout.opacity !== 1
  ) {
    throw new Error(`Independent floating window configuration failed: ${JSON.stringify(windowLayout)}`);
  }
  const floatingBeforeDrag = await electronApp.evaluate(({ BrowserWindow }) =>
    BrowserWindow.getAllWindows()
      .find((window) => window.webContents.getURL().includes("window=floating"))
      ?.getBounds()
  );
  const floatingFooterBounds = await floatingPage
    .locator(".floating-note footer")
    .first()
    .boundingBox();
  if (!floatingBeforeDrag || !floatingFooterBounds) {
    throw new Error("Floating-body drag target is missing");
  }
  await floatingPage.mouse.move(
    floatingFooterBounds.x + floatingFooterBounds.width / 2,
    floatingFooterBounds.y + floatingFooterBounds.height / 2
  );
  await floatingPage.mouse.down();
  await floatingPage.mouse.move(
    floatingFooterBounds.x + floatingFooterBounds.width / 2 + 16,
    floatingFooterBounds.y + floatingFooterBounds.height / 2 + 9
  );
  await floatingPage.mouse.up();
  await floatingPage.waitForTimeout(100);
  const floatingAfterDrag = await electronApp.evaluate(({ BrowserWindow }) =>
    BrowserWindow.getAllWindows()
      .find((window) => window.webContents.getURL().includes("window=floating"))
      ?.getBounds()
  );
  if (
    !floatingAfterDrag ||
    (floatingAfterDrag.x === floatingBeforeDrag.x &&
      floatingAfterDrag.y === floatingBeforeDrag.y)
  ) {
    throw new Error("Custom floating-body window dragging failed");
  }
  if (
    floatingAfterDrag.width !== floatingBeforeDrag.width ||
    floatingAfterDrag.height !== floatingBeforeDrag.height
  ) {
    throw new Error(
      `Floating window changed size while dragging: ${JSON.stringify({
        floatingBeforeDrag,
        floatingAfterDrag
      })}`
    );
  }

  const interactionStyles = await Promise.all([
    page.evaluate(() => ({
      bodyDrag: getComputedStyle(document.querySelector(".main-content")).getPropertyValue(
        "-webkit-app-region"
      ),
      headingDrag: getComputedStyle(
        document.querySelector(".list-heading h1")
      ).getPropertyValue("-webkit-app-region"),
      cardTopDrag: getComputedStyle(
        document.querySelector(".note-card-top")
      ).getPropertyValue("-webkit-app-region"),
      metaDrag: getComputedStyle(
        document.querySelector(".note-meta")
      ).getPropertyValue("-webkit-app-region"),
      buttonIconDrag: getComputedStyle(
        document.querySelector(".card-icon svg")
      ).getPropertyValue("-webkit-app-region"),
      buttonIconPointerEvents: getComputedStyle(
        document.querySelector(".card-icon svg")
      ).pointerEvents,
      titleDrag: getComputedStyle(
        document.querySelector(".note-content-button .selectable-note-text")
      ).getPropertyValue("-webkit-app-region"),
      titleSelect: getComputedStyle(
        document.querySelector(".note-content-button .selectable-note-text")
      ).userSelect,
      titleCursor: getComputedStyle(
        document.querySelector(".note-content-button .selectable-note-text")
      ).cursor,
      titleRowSelect: getComputedStyle(
        document.querySelector(".note-content-button h2")
      ).userSelect,
      brandSelect: getComputedStyle(document.querySelector(".brand")).userSelect
    })),
    floatingPage.evaluate(() => ({
      bodyDrag: getComputedStyle(document.querySelector(".floating-notes")).getPropertyValue(
        "-webkit-app-region"
      ),
      cardTopDrag: getComputedStyle(
        document.querySelector(".floating-note-top")
      ).getPropertyValue("-webkit-app-region"),
      footerDrag: getComputedStyle(
        document.querySelector(".floating-note footer")
      ).getPropertyValue("-webkit-app-region"),
      titleDrag: getComputedStyle(
        document.querySelector(".floating-note .selectable-note-text")
      ).getPropertyValue("-webkit-app-region"),
      titleSelect: getComputedStyle(
        document.querySelector(".floating-note .selectable-note-text")
      ).userSelect,
      titleCursor: getComputedStyle(
        document.querySelector(".floating-note .selectable-note-text")
      ).cursor,
      titleRowSelect: getComputedStyle(
        document.querySelector(".floating-note h2")
      ).userSelect,
      toolbarHeight: document
        .querySelector(".floating-toolbar")
        .getBoundingClientRect().height,
      buttonText: [...document.querySelectorAll(".floating-actions button")].map(
        (button) => button.textContent?.trim() ?? ""
      )
    }))
  ]);
  if (
    interactionStyles[0].bodyDrag !== "no-drag" ||
    interactionStyles[0].headingDrag !== "no-drag" ||
    interactionStyles[0].cardTopDrag !== "no-drag" ||
    interactionStyles[0].metaDrag !== "no-drag" ||
    interactionStyles[0].buttonIconDrag !== "no-drag" ||
    interactionStyles[0].buttonIconPointerEvents !== "none" ||
    interactionStyles[0].titleDrag !== "no-drag" ||
    interactionStyles[0].titleSelect !== "text" ||
    interactionStyles[0].titleCursor !== "text" ||
    interactionStyles[0].titleRowSelect === "text" ||
    interactionStyles[0].brandSelect !== "none" ||
    interactionStyles[1].bodyDrag !== "no-drag" ||
    interactionStyles[1].cardTopDrag !== "no-drag" ||
    interactionStyles[1].footerDrag !== "no-drag" ||
    interactionStyles[1].titleDrag !== "no-drag" ||
    interactionStyles[1].titleSelect !== "text" ||
    interactionStyles[1].titleCursor !== "text" ||
    interactionStyles[1].titleRowSelect === "text" ||
    interactionStyles[1].toolbarHeight > 50 ||
    interactionStyles[1].buttonText.some(Boolean)
  ) {
    throw new Error(`Window drag or selection rules failed: ${JSON.stringify(interactionStyles)}`);
  }

  const floatingHandles = floatingPage.getByRole("button", { name: "拖动便签" });
  const floatingFrom = await floatingHandles.nth(1).boundingBox();
  const floatingTo = await floatingHandles.nth(0).boundingBox();
  if (!floatingFrom || !floatingTo) {
    throw new Error("Floating drag handles are not visible");
  }
  await floatingPage.mouse.move(
    floatingFrom.x + floatingFrom.width / 2,
    floatingFrom.y + floatingFrom.height / 2
  );
  await floatingPage.mouse.down();
  await floatingPage.mouse.move(
    floatingTo.x + floatingTo.width / 2,
    floatingTo.y + floatingTo.height / 2,
    { steps: 10 }
  );
  await floatingPage.mouse.up();
  await floatingPage.waitForTimeout(160);
  const floatingTitlesAfterDrag = await floatingPage
    .locator(".floating-note h2")
    .allTextContents();
  if (floatingTitlesAfterDrag[0] !== "悬浮拖动项") {
    throw new Error(
      `Floating immediate drag did not reorder notes: ${floatingTitlesAfterDrag.join(", ")}`
    );
  }

  const floatingCompletedCard = floatingPage
    .locator(".floating-note")
    .filter({ has: floatingPage.getByRole("heading", { name: "悬浮拖动项" }) });
  await floatingCompletedCard
    .getByRole("button", { name: "标记为已完成" })
    .click();
  await floatingPage.getByText("悬浮拖动项").waitFor({ state: "detached" });
  const completedCard = page
    .locator(".note-card.completed")
    .filter({ has: page.getByRole("heading", { name: "悬浮拖动项" }) });
  await completedCard.waitFor();
  await completedCard.getByRole("button", { name: "恢复为未完成" }).click();
  await floatingPage.getByText("悬浮拖动项").waitFor();

  await floatingPage.getByRole("button", { name: "取消悬浮窗置顶" }).click();
  const pinOff = await electronApp.evaluate(({ BrowserWindow }) =>
    BrowserWindow.getAllWindows()
      .find((window) => window.webContents.getURL().includes("window=floating"))
      ?.isAlwaysOnTop()
  );
  if (pinOff !== false) throw new Error("Floating pin-off control failed");
  await floatingPage.getByRole("button", { name: "置顶悬浮窗" }).click();
  await floatingPage.screenshot({ path: "test-results/floating-window.png" });
  await floatingPage.emulateMedia({ colorScheme: "dark" });
  await electronApp.evaluate(({ BrowserWindow }) => {
    BrowserWindow.getAllWindows()
      .find((window) => window.webContents.getURL().includes("window=floating"))
      ?.setSize(300, 300);
  });
  const floatingScroll = await floatingPage.locator(".floating-notes").evaluate(
    (element) => {
      element.scrollTop = 0;
      const bounds = element.getBoundingClientRect();
      return {
        top: bounds.top,
        right: bounds.right,
        clientHeight: element.clientHeight,
        scrollHeight: element.scrollHeight
      };
    }
  );
  if (floatingScroll.scrollHeight <= floatingScroll.clientHeight) {
    throw new Error(
      `Floating notes did not expose a scroll range: ${JSON.stringify(floatingScroll)}`
    );
  }
  const floatingBoundsBeforeScrollbarDrag = await electronApp.evaluate(
    ({ BrowserWindow }) =>
      BrowserWindow.getAllWindows()
        .find((window) => window.webContents.getURL().includes("window=floating"))
        ?.getBounds()
  );
  const thumbHeight = Math.max(
    36,
    (floatingScroll.clientHeight * floatingScroll.clientHeight) /
      floatingScroll.scrollHeight
  );
  const scrollbarX = floatingScroll.right - 5;
  const scrollbarStartY = floatingScroll.top + thumbHeight / 2;
  await floatingPage.mouse.move(scrollbarX, scrollbarStartY);
  await floatingPage.mouse.down();
  await floatingPage.mouse.move(
    scrollbarX,
    scrollbarStartY + Math.min(70, floatingScroll.clientHeight - thumbHeight - 4),
    { steps: 8 }
  );
  await floatingPage.mouse.up();
  await floatingPage.waitForTimeout(120);
  const floatingScrollTop = await floatingPage
    .locator(".floating-notes")
    .evaluate((element) => element.scrollTop);
  const floatingBoundsAfterScrollbarDrag = await electronApp.evaluate(
    ({ BrowserWindow }) =>
      BrowserWindow.getAllWindows()
        .find((window) => window.webContents.getURL().includes("window=floating"))
        ?.getBounds()
  );
  if (
    floatingScrollTop <= 0 ||
    !floatingBoundsBeforeScrollbarDrag ||
    !floatingBoundsAfterScrollbarDrag ||
    floatingBoundsAfterScrollbarDrag.x !== floatingBoundsBeforeScrollbarDrag.x ||
    floatingBoundsAfterScrollbarDrag.y !== floatingBoundsBeforeScrollbarDrag.y
  ) {
    throw new Error(
      `Floating scrollbar drag failed or moved the window: ${JSON.stringify({
        floatingScrollTop,
        floatingBoundsBeforeScrollbarDrag,
        floatingBoundsAfterScrollbarDrag
      })}`
    );
  }
  const compactLayout = await floatingPage.evaluate(() => ({
    clientWidth: document.documentElement.clientWidth,
    scrollWidth: document.documentElement.scrollWidth,
    toolbarVisible: Boolean(document.querySelector(".floating-toolbar")),
    noteVisible: Boolean(document.querySelector(".floating-note"))
  }));
  if (
    compactLayout.scrollWidth > compactLayout.clientWidth ||
    !compactLayout.toolbarVisible ||
    !compactLayout.noteVisible
  ) {
    throw new Error(`Compact floating layout failed: ${JSON.stringify(compactLayout)}`);
  }
  await floatingPage.screenshot({ path: "test-results/floating-window-dark-compact.png" });
  await floatingPage.emulateMedia({ colorScheme: "light" });
  await electronApp.evaluate(({ BrowserWindow }) => {
    BrowserWindow.getAllWindows()
      .find((window) => window.webContents.getURL().includes("window=floating"))
      ?.setSize(360, 520);
  });

    await page.getByRole("button", { name: "设置" }).click();
    await page.getByRole("combobox", { name: "启动后显示" }).click();
    await page.getByRole("listbox", { name: "选择启动后显示" }).waitFor();
    await page.waitForTimeout(220);
    await page.screenshot({ path: "test-results/startup-view-menu.png" });
  await page.getByRole("option", { name: "恢复上次窗口状态" }).click();
  const settingsDensity = await page.locator(".settings-dialog").evaluate((dialog) => {
    const heights = (selector) =>
      [...dialog.querySelectorAll(selector)].map(
        (element) => element.getBoundingClientRect().height
      );
    return {
      headerHeight:
        dialog.querySelector(".dialog-header")?.getBoundingClientRect().height ?? 0,
      storageCardHeights: heights(".storage-cards:first-of-type button"),
      rangeCardHeights: heights(".range-control"),
      previewHeight:
        dialog.querySelector(".typography-preview")?.getBoundingClientRect().height ?? 0
    };
  });
  if (
    settingsDensity.headerHeight > 66 ||
    settingsDensity.storageCardHeights.some((height) => height > 90) ||
    settingsDensity.rangeCardHeights.some((height) => height > 82) ||
    settingsDensity.previewHeight > 125
  ) {
    throw new Error(`Settings density is still oversized: ${JSON.stringify(settingsDensity)}`);
  }
  await page.getByRole("slider", { name: "便签标题字号" }).fill("21");
  await page.getByRole("slider", { name: "便签正文字号" }).fill("17");
  await page.getByRole("slider", { name: "悬浮窗背景透明度" }).fill("36");
  await page.getByRole("slider", { name: "悬浮窗便签透明度" }).fill("64");
  await page.waitForTimeout(220);
  await page.screenshot({ path: "test-results/floating-opacity-settings.png" });
  await floatingPage.waitForFunction(
    () =>
      getComputedStyle(document.querySelector(".floating-shell"))
        .getPropertyValue("--floating-background-opacity")
        .trim() === "36%"
  );
  const appearance = await floatingPage.evaluate(() => {
    const shell = getComputedStyle(document.querySelector(".floating-shell"));
    const title = getComputedStyle(document.querySelector(".floating-note h2"));
    const content = getComputedStyle(document.querySelector(".floating-note p"));
    return {
      backgroundOpacity: shell.getPropertyValue("--floating-background-opacity").trim(),
      noteOpacity: shell.getPropertyValue("--floating-note-opacity").trim(),
      titleSize: title.fontSize,
      contentSize: content.fontSize
    };
  });
  if (
    appearance.backgroundOpacity !== "36%" ||
    appearance.noteOpacity !== "64%" ||
    appearance.titleSize !== "21px" ||
    appearance.contentSize !== "17px"
  ) {
    throw new Error(`Floating appearance preview failed: ${JSON.stringify(appearance)}`);
  }
  await floatingPage.screenshot({
    path: "test-results/floating-appearance-preview.png",
    omitBackground: true
  });
  await page.getByRole("button", { name: "保存设置" }).click();
  await page.getByRole("dialog", { name: "设置" }).waitFor({ state: "detached" });

  await floatingPage.getByRole("button", { name: "调出主菜单" }).click();
  const visibility = await electronApp.evaluate(({ BrowserWindow }) =>
    BrowserWindow.getAllWindows().map((window) => ({
      floating: window.webContents.getURL().includes("window=floating"),
      visible: window.isVisible()
    }))
  );
  if (
    visibility.find((window) => window.floating)?.visible !== true ||
    visibility.find((window) => !window.floating)?.visible !== true
  ) {
    throw new Error(`Show-main control failed: ${JSON.stringify(visibility)}`);
  }

  await page.getByRole("button", { name: "显示或隐藏悬浮窗" }).click();
  const hiddenByToggle = await electronApp.evaluate(({ BrowserWindow }) =>
    BrowserWindow.getAllWindows()
      .find((window) => window.webContents.getURL().includes("window=floating"))
      ?.isVisible()
  );
  if (hiddenByToggle !== false) throw new Error("Main floating toggle did not hide the window");
  await page.getByRole("button", { name: "显示或隐藏悬浮窗" }).click();
  await floatingPage.waitForTimeout(100);
  if (
    !(await electronApp.evaluate(({ BrowserWindow }) =>
      BrowserWindow.getAllWindows()
        .find((window) => window.webContents.getURL().includes("window=floating"))
        ?.isVisible()
    ))
  ) {
    throw new Error("Main floating toggle did not show the window");
  }

  const token = "test-token-qingjian-e2e";
  const passphrase = "electron-safe-storage-password";
  await page.getByRole("button", { name: "设置" }).click();
  await page.getByRole("button", { name: /GitHub 加密同步/ }).click();
  await page
    .getByLabel(/GitHub 仓库地址/)
    .fill("https://github.com/qingjian-e2e/private-memos");
  await page.getByRole("textbox", { name: /^GitHub Token/ }).fill(token);
  await page.getByRole("textbox", { name: /^加密密码/ }).fill(passphrase);
  await page.getByRole("button", { name: "保存设置" }).click();
  await page.getByRole("dialog", { name: "设置" }).waitFor({ state: "detached" });

  const secretResult = await page.evaluate(async ({ token, passphrase }) => {
    if (!window.memoDesktop) return null;
    const stored = await window.memoDesktop.getCloudSecrets();
    const local = localStorage.getItem("qingjian-memo-state-v1") ?? "";
    return {
      stored,
      tokenLeaked: local.includes(token),
      passphraseLeaked: local.includes(passphrase)
    };
  }, { token, passphrase });
  if (
    !secretResult ||
    secretResult.stored.token !== token ||
    secretResult.stored.passphrase !== passphrase ||
    secretResult.tokenLeaked ||
    secretResult.passphraseLeaked
  ) {
    throw new Error(`Secure credential storage failed: ${JSON.stringify(secretResult)}`);
  }

  for (let attempt = 0; attempt < 50 && github.snapshot().sequence === 0; attempt += 1) {
    await page.waitForTimeout(100);
  }
  if (github.snapshot().sequence === 0) {
    throw new Error("Electron GitHub auto-sync did not upload the encrypted file");
  }
  await page.screenshot({ path: "test-results/electron.png" });

  await electronApp.evaluate(({ BrowserWindow }) => {
    BrowserWindow.getAllWindows()
      .find((window) => !window.webContents.getURL().includes("window=floating"))
      ?.hide();
  });
  const floatingClosed = floatingPage.waitForEvent("close");
  await floatingPage.getByRole("button", { name: "关闭悬浮窗" }).click();
  await floatingClosed;
  const closedVisibility = await electronApp.evaluate(({ BrowserWindow }) => ({
    mainVisible:
      BrowserWindow.getAllWindows()
        .find((window) => !window.webContents.getURL().includes("window=floating"))
        ?.isVisible() ?? false,
    floatingCount: BrowserWindow.getAllWindows().filter((window) =>
      window.webContents.getURL().includes("window=floating")
    ).length
  }));
  if (closedVisibility.mainVisible || closedVisibility.floatingCount !== 0) {
    throw new Error(
      `Floating close must not show the main menu: ${JSON.stringify(closedVisibility)}`
    );
  }
  await page.evaluate(() => window.memoDesktop?.showMainWindow());
  await page.waitForTimeout(100);

  const reopenedFloatingEvent = electronApp.waitForEvent("window");
  await page.getByRole("button", { name: "显示或隐藏悬浮窗" }).click();
  floatingPage = await reopenedFloatingEvent;
  await floatingPage.getByRole("button", { name: "调出主菜单" }).waitFor();

  await page.getByRole("button", { name: "设置" }).click();
  await page.getByRole("button", { name: "最小化到托盘" }).click();
  await page.getByRole("button", { name: "保存设置" }).click();
  await page.getByRole("dialog", { name: "设置" }).waitFor({ state: "detached" });
  await page.getByRole("button", { name: "关闭" }).click();
  await page.waitForTimeout(150);
  const trayCloseVisibility = await electronApp.evaluate(({ BrowserWindow }) =>
    BrowserWindow.getAllWindows().map((window) => ({
      floating: window.webContents.getURL().includes("window=floating"),
      visible: window.isVisible(),
      destroyed: window.isDestroyed()
    }))
  );
  if (
    trayCloseVisibility.find((window) => !window.floating)?.visible !== false ||
    trayCloseVisibility.find((window) => !window.floating)?.destroyed !== false
  ) {
    throw new Error(`Tray close behavior failed: ${JSON.stringify(trayCloseVisibility)}`);
  }
  await floatingPage.getByRole("button", { name: "调出主菜单" }).click();
  await page.waitForTimeout(100);
  const bothVisibleAfterTray = await electronApp.evaluate(({ BrowserWindow }) =>
    BrowserWindow.getAllWindows().every((window) => window.isVisible())
  );
  if (!bothVisibleAfterTray) {
    throw new Error("Floating main-menu control did not restore the tray-hidden main window");
  }

  await page.getByRole("button", { name: "设置" }).click();
  await page.getByRole("button", { name: "直接退出" }).click();
  await page.getByRole("button", { name: "仅本地" }).click();
  await page.getByRole("checkbox", { name: /开机自启/ }).check();
  await page.getByRole("combobox", { name: "启动后显示" }).click();
  await page.getByRole("option", { name: "仅悬浮窗" }).click();
  await page.getByRole("button", { name: "保存设置" }).click();
  const appClosed = electronApp.waitForEvent("close");
  await page.getByRole("button", { name: "关闭" }).click();
  await appClosed;
  electronApp = undefined;

  electronApp = await electron.launch({
    args: ["."],
    env: {
      ...process.env,
      VITE_DEV_SERVER_URL: baseUrl,
      QINGJIAN_USER_DATA_DIR: profileDir,
      QINGJIAN_DISABLE_LOGIN_ITEM: "1"
    }
  });
  await electronApp.firstWindow();
  let startupLayout = [];
  for (let attempt = 0; attempt < 50; attempt += 1) {
    startupLayout = await electronApp.evaluate(({ BrowserWindow }) =>
      BrowserWindow.getAllWindows().map((window) => ({
        floating: window.webContents.getURL().includes("window=floating"),
        visible: window.isVisible()
      }))
    );
    if (
      startupLayout.length === 2 &&
      startupLayout.find((window) => window.floating)?.visible
    ) {
      break;
    }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  if (
    startupLayout.length !== 2 ||
    startupLayout.find((window) => !window.floating)?.visible !== false ||
    startupLayout.find((window) => window.floating)?.visible !== true
  ) {
    throw new Error(
      `The configured floating-only startup layout was not restored: ${JSON.stringify(startupLayout)}`
    );
  }
  const relaunchedMainPage = electronApp
    .windows()
    .find((window) => !window.url().includes("window=floating"));
  await relaunchedMainPage?.evaluate(() =>
    window.memoDesktop?.setStartupSettings({
      launchAtStartup: false,
      startupView: "main"
    })
  );
  await electronApp.close();
  electronApp = undefined;

  console.log(
    "Electron E2E passed: private-note floating exclusion, top-row-only main dragging, compact settings, remembered startup, immediate sorting and encrypted sync"
  );
} finally {
  await electronApp?.close();
  webServer.kill("SIGTERM");
  await fs.rm(profileDir, {
    recursive: true,
    force: true,
    maxRetries: 10,
    retryDelay: 250
  });
}
