import path from "node:path";
import { pathToFileURL } from "node:url";
import fs from "node:fs/promises";
import { chromium } from "playwright";

await fs.mkdir("build", { recursive: true });
const browser = await chromium.launch({ channel: "msedge", headless: true });
try {
  const page = await browser.newPage({ viewport: { width: 512, height: 512 } });
  await page.goto(pathToFileURL(path.resolve("public/icon.svg")).href);
  await page.screenshot({
    path: "build/icon.png",
    omitBackground: true
  });
} finally {
  await browser.close();
}
