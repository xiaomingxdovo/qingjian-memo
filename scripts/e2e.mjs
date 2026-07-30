import { spawn } from "node:child_process";
import fs from "node:fs/promises";
import path from "node:path";
import { chromium } from "playwright";
import { createGitHubApiMock } from "./github-api-mock.mjs";

const port = 8791;
const baseUrl = `http://127.0.0.1:${port}`;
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
      const response = await fetch(baseUrl);
      if (response.ok) return;
    } catch {
      // Vite has not started yet.
    }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error("E2E web server did not start");
}

async function configureCloud(page, token, password) {
  await page.getByRole("button", { name: "设置" }).click();
  await page.getByRole("button", { name: /GitHub 加密同步/ }).click();
  await page
    .getByLabel(/GitHub 仓库地址/)
    .fill("https://github.com/qingjian-e2e/private-memos");
  await page.getByRole("textbox", { name: /^GitHub Token/ }).fill(token);
  await page.getByRole("textbox", { name: /^加密密码/ }).fill(password);
  const syncInterval = page.getByRole("spinbutton", { name: /同步间隔/ });
  await syncInterval.fill("15");
  if ((await syncInterval.inputValue()) !== "15") {
    throw new Error("Custom cloud sync interval was not accepted");
  }
  await page.getByRole("button", { name: "测试并同步" }).click();
  await page.getByText(/GitHub 加密文件|最新版本/).waitFor();
  await page.getByRole("button", { name: "保存设置" }).click();
}

async function assertNoHorizontalOverflow(page, label) {
  const dimensions = await page.evaluate(() => ({
    viewport: document.documentElement.clientWidth,
    content: document.documentElement.scrollWidth
  }));
  if (dimensions.content > dimensions.viewport) {
    throw new Error(`${label} has horizontal overflow: ${JSON.stringify(dimensions)}`);
  }
}

let browser;
try {
  await waitForServer();
  browser = await chromium.launch({ channel: "msedge", headless: true });
  const desktop = await browser.newContext({ viewport: { width: 430, height: 720 } });
  await github.install(desktop);
  const page = await desktop.newPage();
  await page.goto(baseUrl);

  const sortTrigger = page.getByRole("combobox", { name: "排序方式" });
  const sortBounds = await sortTrigger.boundingBox();
  if (!sortBounds) throw new Error("Sort trigger is missing");
  await page.mouse.click(sortBounds.x + 14, sortBounds.y + sortBounds.height / 2);
  await page.getByRole("listbox", { name: "选择排序方式" }).waitFor();
  await page.screenshot({ path: "test-results/sort-menu.png" });
  await page.getByRole("option", { name: "按优先级" }).click();
  await sortTrigger.click();
  await page.getByRole("option", { name: "自定义顺序" }).click();
  if (await page.getByText(/切换到“自定义顺序”/).count()) {
    throw new Error("The obsolete manual-sort hint is still visible");
  }

  await page.getByRole("button", { name: "添加待办事项" }).click();
  const notificationToggle = page.getByRole("checkbox", {
    name: "常驻手机通知栏"
  });
  if (await notificationToggle.isChecked()) {
    throw new Error("Persistent notification must be opt-in by default");
  }
  await notificationToggle.check();
  await page.getByRole("radio", { name: "每天" }).click();
  await page.getByLabel("时间", { exact: true }).fill("09:30");
  await page.getByText(/每天 09:30，完成后会在下一周期自动恢复为待办/).waitFor();
  await page.screenshot({ path: "test-results/recurring-todo-editor.png" });
  await page.getByRole("button", { name: "打开添加时间选择器" }).click();
  await page.getByRole("dialog", { name: "添加时间选择器" }).waitFor();
  await page.waitForTimeout(220);
  await page.screenshot({ path: "test-results/time-picker.png" });
  const minuteScrubber = page.getByRole("spinbutton", {
    name: "添加时间分钟"
  });
  const minuteBeforeWheel = Number(
    await minuteScrubber.getAttribute("aria-valuenow")
  );
  await minuteScrubber.hover();
  await minuteScrubber.focus();
  let minuteAfterWheel = minuteBeforeWheel;
  for (let attempt = 0; attempt < 3 && minuteAfterWheel === minuteBeforeWheel; attempt += 1) {
    await page.mouse.wheel(0, -100);
    await page.waitForTimeout(120);
    minuteAfterWheel = Number(
      await minuteScrubber.getAttribute("aria-valuenow")
    );
  }
  if (minuteAfterWheel === minuteBeforeWheel) {
    throw new Error("Minute wheel adjustment did not change the value");
  }
  const minuteBounds = await minuteScrubber.boundingBox();
  if (!minuteBounds) throw new Error("Minute drag control is missing");
  await page.mouse.move(
    minuteBounds.x + minuteBounds.width / 2,
    minuteBounds.y + minuteBounds.height / 2
  );
  await page.mouse.down();
  await page.mouse.move(
    minuteBounds.x + minuteBounds.width / 2,
    minuteBounds.y + minuteBounds.height / 2 - 21,
    { steps: 5 }
  );
  await page.mouse.up();
  await page.waitForTimeout(120);
  const minuteAfterDrag = Number(
    await minuteScrubber.getAttribute("aria-valuenow")
  );
  if (minuteAfterDrag === minuteAfterWheel) {
    throw new Error("Minute pointer dragging did not change the value");
  }
  await page.getByRole("button", { name: "添加时间分钟设为 15" }).click();
  const addTimeValue = await page
    .getByRole("textbox", { name: "添加时间", exact: true })
    .inputValue();
  if (!addTimeValue.endsWith(":15")) {
    throw new Error(`Quarter-hour shortcut failed: ${addTimeValue}`);
  }
  await page.getByRole("button", { name: "关闭添加时间选择器" }).click();
  await page
    .getByRole("dialog", { name: "添加时间选择器" })
    .waitFor({ state: "detached" });
  await page.getByPlaceholder("例如：周五提交方案").fill("跨设备验收");
  await page
    .getByPlaceholder("写下细节、想法或待办事项…")
    .fill("这条内容应在手机视图出现");
  await page.getByRole("button", { name: "紧急" }).click();
  await page.getByRole("button", { name: "保存" }).click();
  await page.getByText("跨设备验收").waitFor();
  const firstCard = page.locator(".note-card").first();
  const restingShadow = await firstCard.evaluate(
    (card) => getComputedStyle(card).boxShadow
  );
  const firstCardBounds = await firstCard.boundingBox();
  if (!firstCardBounds) throw new Error("Memo card is missing");
  await firstCard.hover({
    position: { x: firstCardBounds.width - 8, y: firstCardBounds.height / 2 }
  });
  const interactionMetrics = await page.locator(".note-card").first().evaluate((card) => {
    const cardStyle = getComputedStyle(card);
    const buttons = [...card.querySelectorAll("button")];
    const titleRow = card.querySelector("h2");
    const titleText = card.querySelector(".selectable-note-text");
    const titleRowBounds = titleRow?.getBoundingClientRect();
    const titleTextBounds = titleText?.getBoundingClientRect();
    return {
      wholeCardHovered: card.matches(":hover"),
      hoverTransform: cardStyle.transform,
      hoverShadow: cardStyle.boxShadow,
      titleRowCursor: titleRow ? getComputedStyle(titleRow).cursor : "",
      titleRowSelect: titleRow ? getComputedStyle(titleRow).userSelect : "",
      titleTextCursor: titleText ? getComputedStyle(titleText).cursor : "",
      titleTextSelect: titleText ? getComputedStyle(titleText).userSelect : "",
      titleRowWidth: titleRowBounds?.width ?? 0,
      titleTextWidth: titleTextBounds?.width ?? 0,
      buttons: buttons.map((button) => {
        const bounds = button.getBoundingClientRect();
        const icon = button.querySelector("svg");
        return {
          width: bounds.width,
          height: bounds.height,
          buttonRegion: getComputedStyle(button).getPropertyValue("-webkit-app-region"),
          iconRegion: icon
            ? getComputedStyle(icon).getPropertyValue("-webkit-app-region")
            : "",
          iconPointerEvents: icon ? getComputedStyle(icon).pointerEvents : ""
        };
      })
    };
  });
  if (
    !interactionMetrics.wholeCardHovered ||
    interactionMetrics.hoverTransform !== "none" ||
    interactionMetrics.hoverShadow === restingShadow ||
    interactionMetrics.titleRowCursor === "text" ||
    interactionMetrics.titleRowSelect === "text" ||
    interactionMetrics.titleTextCursor !== "text" ||
    interactionMetrics.titleTextSelect !== "text" ||
    interactionMetrics.titleTextWidth >= interactionMetrics.titleRowWidth ||
    interactionMetrics.buttons.some(
      (button) =>
        button.width < 44 ||
        button.height < 44 ||
        button.buttonRegion !== "no-drag" ||
        button.iconRegion !== "no-drag" ||
        button.iconPointerEvents !== "none"
    )
  ) {
    throw new Error(
      `Whole-card hover, precise text selection or button targets failed: ${JSON.stringify(interactionMetrics)}`
    );
  }

  await page.getByRole("button", { name: "添加待办事项" }).click();
  await page.getByPlaceholder("例如：周五提交方案").fill("拖动排序项");
  await page.getByRole("button", { name: "保存" }).click();
  const noPriorityCard = page
    .locator(".note-card.no-priority")
    .filter({ has: page.getByRole("heading", { name: "拖动排序项" }) });
  const noPriorityLayout = await noPriorityCard.evaluate((card) => {
    const cardBounds = card.getBoundingClientRect();
    const topBounds = card.querySelector(".note-card-top")?.getBoundingClientRect();
    const titleBounds = card.querySelector("h2")?.getBoundingClientRect();
    return {
      topHeight: topBounds?.height ?? -1,
      titleOffset: (titleBounds?.top ?? cardBounds.bottom) - cardBounds.top
    };
  });
  if (noPriorityLayout.topHeight !== 0 || noPriorityLayout.titleOffset > 28) {
    throw new Error(
      `No-priority card still has a blank header: ${JSON.stringify(noPriorityLayout)}`
    );
  }
  const handles = page.getByRole("button", { name: "拖动便签" });
  const from = await handles.nth(1).boundingBox();
  const to = await handles.nth(0).boundingBox();
  if (!from || !to) throw new Error("Drag handles are not visible");
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
  await page.mouse.down();
  await page.mouse.move(to.x + to.width / 2, to.y + to.height / 2, { steps: 12 });
  await page.mouse.up();
  await page.waitForTimeout(250);
  const titlesAfterDrag = await page.locator(".note-content-button h2").allTextContents();
  if (titlesAfterDrag[0] !== "拖动排序项") {
    throw new Error(`Immediate drag did not reorder notes: ${titlesAfterDrag.join(", ")}`);
  }
  const draggedCard = page
    .locator(".note-card")
    .filter({ has: page.getByRole("heading", { name: "拖动排序项" }) });
  await draggedCard.getByRole("button", { name: "标记为已完成" }).click();
  await page.getByRole("region", { name: "已完成待办事项列表" }).getByText("拖动排序项").waitFor();
  await page.screenshot({ path: "test-results/completed-list.png", fullPage: true });
  const remainingActiveCard = page
    .locator(".note-card")
    .filter({ has: page.getByRole("heading", { name: "跨设备验收" }) });
  await remainingActiveCard.getByRole("button", { name: "标记为已完成" }).click();
  await page.getByText("当前事项都完成了").waitFor();
  const completedEmptyState = page.locator(".empty-state.completed-empty");
  const completedEmptyMetrics = await completedEmptyState.evaluate((emptyState) => ({
    statusIcon: getComputedStyle(
      emptyState.querySelector(".empty-paper"),
      "::before"
    ).content,
    actionCount: emptyState.querySelectorAll("button").length,
    helperText: emptyState.querySelector("p")?.textContent ?? "",
    completedCountBadge: Boolean(
      document.querySelector(".completed-heading > span")
    )
  }));
  if (
    !completedEmptyMetrics.statusIcon.includes("✓") ||
    completedEmptyMetrics.actionCount ||
    completedEmptyMetrics.helperText ||
    completedEmptyMetrics.completedCountBadge
  ) {
    throw new Error(
      `Completed empty state is not minimal: ${JSON.stringify(completedEmptyMetrics)}`
    );
  }
  await page.screenshot({
    path: "test-results/completed-empty-state.png",
    fullPage: true
  });
  await remainingActiveCard.getByRole("button", { name: "恢复为未完成" }).click();
  await draggedCard.getByRole("button", { name: "恢复为未完成" }).click();
  await page
    .getByRole("region", { name: "待办事项列表" })
    .getByText("拖动排序项")
    .waitFor();

  await page
    .getByRole("button", { name: "切换功能，当前待办事项" })
    .click();
  await page.getByRole("listbox", { name: "选择功能" }).waitFor();
  await page.waitForTimeout(220);
  await page.screenshot({ path: "test-results/module-switcher.png" });
  await page.getByRole("option", { name: /笔记/ }).click();
  if (await page.getByRole("combobox", { name: "排序方式" }).count()) {
    throw new Error("Notes should use direct manual sorting without the todo sort menu");
  }
  await page.getByRole("button", { name: "添加笔记" }).click();
  await page.getByRole("dialog", { name: "新建笔记" }).waitFor();
  if (
    (await page.getByText("目标时间", { exact: true }).count()) ||
    (await page.getByText("优先级", { exact: true }).count())
  ) {
    throw new Error("Note editor contains todo-only fields");
  }
  await page.waitForTimeout(220);
  await page.screenshot({ path: "test-results/note-editor.png" });
  await page.getByPlaceholder("例如：服务器登录信息").fill("账号资料");
  await page.getByPlaceholder("写下笔记内容…").fill("仅用于笔记模块验收");
  await page.getByRole("button", { name: "保存" }).click();
  await page.getByRole("button", { name: "添加笔记" }).click();
  await page.getByPlaceholder("例如：服务器登录信息").fill("第二条笔记");
  await page.getByRole("button", { name: "保存" }).click();
  const noteList = page.getByRole("region", { name: "笔记列表" });
  await noteList.getByText("第二条笔记").waitFor();
  const noteHandles = noteList.getByRole("button", { name: "拖动便签" });
  const noteFrom = await noteHandles.nth(1).boundingBox();
  const noteTo = await noteHandles.nth(0).boundingBox();
  if (!noteFrom || !noteTo) throw new Error("Note drag handles are missing");
  await page.mouse.move(
    noteFrom.x + noteFrom.width / 2,
    noteFrom.y + noteFrom.height / 2
  );
  await page.mouse.down();
  await page.mouse.move(
    noteTo.x + noteTo.width / 2,
    noteTo.y + noteTo.height / 2,
    { steps: 12 }
  );
  await page.mouse.up();
  await page.waitForTimeout(250);
  const noteTitlesAfterDrag = await noteList
    .locator(".note-content-button h2")
    .allTextContents();
  if (noteTitlesAfterDrag[0] !== "第二条笔记") {
    throw new Error(
      `Note drag did not reorder: ${noteTitlesAfterDrag.join(", ")}`
    );
  }
  const journalCard = noteList
    .locator(".note-card")
    .filter({ has: page.getByRole("heading", { name: "账号资料" }) });
  if (await journalCard.getByRole("button", { name: "标记为已完成" }).count()) {
    throw new Error("Notes must not expose a completion action");
  }
  await journalCard.getByRole("button", { name: "删除" }).click();
  await page.getByRole("button", { name: "撤销" }).click();
  await noteList.getByText("账号资料").waitFor();
  await page.screenshot({ path: "test-results/notes-view.png", fullPage: true });
  await page
    .getByRole("button", { name: "切换功能，当前笔记" })
    .click();
  await page.getByRole("option", { name: /待办事项/ }).click();

  const token = "test-token-qingjian-e2e";
  const password = "e2e-encryption-password";
  await configureCloud(page, token, password);
  await page.screenshot({ path: "test-results/desktop.png", fullPage: true });

  const remote = github.snapshot();
  const encryptedFile = Buffer.from(remote.content, "base64").toString("utf8");
  if (
    !encryptedFile.includes("qingjian-encrypted-vault") ||
    encryptedFile.includes("跨设备验收") ||
    encryptedFile.includes("这条内容应在手机视图出现")
  ) {
    throw new Error("GitHub file encryption guard failed");
  }

  const mobile = await browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 1,
    isMobile: true,
    hasTouch: true
  });
  await github.install(mobile);
  const phone = await mobile.newPage();
  await phone.goto(baseUrl);
  await configureCloud(phone, token, password);
  await phone.getByText("跨设备验收").waitFor();
  await phone.getByText("这条内容应在手机视图出现").waitFor();
  await phone.getByText("通知栏", { exact: true }).waitFor();
  await phone
    .locator(".note-card")
    .filter({ has: phone.getByRole("heading", { name: "跨设备验收" }) })
    .getByRole("button", { name: "编辑" })
    .click();
  if (
    !(await phone
      .getByRole("checkbox", { name: "常驻手机通知栏" })
      .isChecked())
  ) {
    throw new Error("Persistent notification selection did not sync to mobile");
  }
  await phone.getByRole("button", { name: "关闭编辑" }).click();
  await phone
    .getByRole("button", { name: "切换功能，当前待办事项" })
    .click();
  await phone.getByRole("option", { name: /笔记/ }).click();
  await phone.getByText("账号资料").waitFor();
  await phone.getByText("仅用于笔记模块验收").waitFor();
  await phone
    .getByRole("button", { name: "切换功能，当前笔记" })
    .click();
  await phone.getByRole("option", { name: /待办事项/ }).click();
  await phone.screenshot({ path: "test-results/mobile.png", fullPage: true });

  await phone.reload();
  await phone.getByText("跨设备验收").waitFor();

  await phone.setViewportSize({ width: 375, height: 667 });
  await assertNoHorizontalOverflow(phone, "375px phone");
  await phone.emulateMedia({ colorScheme: "dark" });
  await phone.screenshot({ path: "test-results/mobile-dark.png", fullPage: true });

  await phone.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
  const reducedMotionDuration = await phone
    .locator(".note-card")
    .first()
    .evaluate((element) => getComputedStyle(element).transitionDuration);
  if (Number.parseFloat(reducedMotionDuration) > 0.00002) {
    throw new Error(`Reduced motion CSS is not active: ${reducedMotionDuration}`);
  }

  await phone.setViewportSize({ width: 844, height: 390 });
  await phone.getByRole("button", { name: "设置" }).click();
  await phone.getByRole("dialog", { name: "设置" }).waitFor();
  await assertNoHorizontalOverflow(phone, "phone landscape");
  await phone.screenshot({ path: "test-results/landscape-settings.png" });
  await phone.getByRole("button", { name: "关闭设置" }).click();

  await phone.setViewportSize({ width: 375, height: 667 });
  await phone.evaluate(() => {
    document.body.style.zoom = "1.25";
  });
  await assertNoHorizontalOverflow(phone, "125% text/display scale");
  await phone.evaluate(() => {
    document.body.style.zoom = "";
  });

  await page.setViewportSize({ width: 1024, height: 768 });
  await assertNoHorizontalOverflow(page, "1024px desktop");
  await page.screenshot({ path: "test-results/desktop-wide.png", fullPage: true });

  await page.setViewportSize({ width: 768, height: 1024 });
  await assertNoHorizontalOverflow(page, "768px tablet");

  console.log(
    "E2E passed: todo/note switch, reduced note editor, independent drag/delete, encrypted cross-device note sync, stable hover and responsive layouts"
  );
} finally {
  await browser?.close();
  webServer.kill("SIGTERM");
}
