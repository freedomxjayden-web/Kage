import { chromium } from "playwright";
import assert from "node:assert/strict";
const browser = await chromium.launch({ channel: "chrome" });
const page = await browser.newPage({
  viewport: { width: 390, height: 844 },
  isMobile: true,
  hasTouch: true,
  deviceScaleFactor: 1,
});
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
const url = process.env.URL || new URL("./刃影.html", import.meta.url).href;
// Exercise the physical-rotation fallback used when native locking is unavailable.
await page.addInitScript(() => {
  Element.prototype.requestFullscreen = undefined;
});
try {
  await page.goto(url);
  await page.waitForTimeout(600);
  assert.match(await page.title(), /V7.1/);
  await page.locator("#fight").tap();
  await page.locator("#rotatePrompt").waitFor({ state: "visible" });
  const clock = await page.locator("#timer").innerText();
  await page.waitForTimeout(450);
  assert.equal(await page.locator("#timer").innerText(), clock);
  await page.screenshot({ path: "output/playwright/v71-rotate.jpg" });
  await page.setViewportSize({ width: 844, height: 390 });
  await page.locator("#rotatePrompt").waitFor({ state: "hidden" });
  await page.waitForTimeout(1600);
  const bounds = await page.locator("#hud,#stick,#pad").evaluateAll((els) =>
    els.map((el) => {
      const r = el.getBoundingClientRect();
      return { x: r.x, y: r.y, w: r.width, h: r.height };
    }),
  );
  for (const r of bounds)
    assert.ok(
      r.x >= 0 && r.y >= 0 && r.x + r.w <= 844 && r.y + r.h <= 390,
      JSON.stringify(r),
    );
  for (const button of await page.locator("#pad button").all()) {
    const r = await button.boundingBox();
    assert.ok(r.width >= 60 && r.height >= 60);
  }
  const cd = await page.context().newCDPSession(page);
  const point = async (selector) => {
    const r = await page.locator(selector).boundingBox();
    return { x: r.x + r.width * 0.72, y: r.y + r.height * 0.5 };
  };
  const stick = { ...(await point("#stick")), id: 1 },
    slash = { ...(await point('[data-act="attack"]')), id: 2 };
  await cd.send("Input.dispatchTouchEvent", {
    type: "touchStart",
    touchPoints: [stick],
  });
  await cd.send("Input.dispatchTouchEvent", {
    type: "touchStart",
    touchPoints: [stick, slash],
  });
  await page.waitForTimeout(60);
  assert.ok(
    await page
      .locator('[data-act="attack"]')
      .evaluate((b) => b.classList.contains("pressed")),
  );
  assert.notEqual(
    await page.locator("#stick i").evaluate((e) => e.style.transform),
    "",
  );
  await cd.send("Input.dispatchTouchEvent", {
    type: "touchEnd",
    touchPoints: [],
  });
  await page.screenshot({ path: "output/playwright/v71-landscape.jpg" });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator("#rotatePrompt").waitFor({ state: "visible" });
  const paused = await page.locator("#timer").innerText();
  await page.waitForTimeout(600);
  assert.equal(await page.locator("#timer").innerText(), paused);
  await page.locator("#rotateBack").tap();
  await page.locator("#menu").waitFor({ state: "visible" });
  assert.ok(await page.locator("#rotatePrompt").isHidden());
  await page.setViewportSize({ width: 844, height: 390 });
  await page.locator("#wind").tap();
  await page.waitForTimeout(500);
  await page.screenshot({ path: "output/playwright/v71-face.jpg" });
  await page.setViewportSize({width:1280,height:800});
  await page.locator("#void").tap();await page.waitForTimeout(600);
  await page.screenshot({path:"output/playwright/v71-mushin.jpg"});
  assert.deepEqual(errors, []);
  console.log("V7.1 mobile checks passed", url, bounds);
} finally {
  await browser.close();
}
