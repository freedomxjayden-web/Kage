import { chromium } from "playwright";
import assert from "node:assert/strict";
import fs from "node:fs";
fs.mkdirSync("output/playwright", { recursive: true });
const b = await chromium.launch({
  channel: "chrome",
  args: ["--disable-background-timer-throttling"],
});
const p = await b.newPage({
  viewport: { width: 1280, height: 720 },
  hasTouch: true,
});
p.setDefaultTimeout(8500);
const errors = [];
p.on("pageerror", (e) => {
  errors.push(e.message);
  console.error(e.message);
});
p.on("console", (m) => {
  if (m.type() === "error") {
    errors.push(m.text());
    console.error(m.text());
  }
});
const snap = async (name, n = 480) => {
  await p.waitForTimeout(n);
  await p.screenshot({
    path: "output/playwright/" + name + ".jpg",
    quality: 91,
  });
};
const tap = (id) => p.locator("#" + id).tap();
const view = (width, height) => p.setViewportSize({ width, height });
const action = (name) => p.locator('[data-act="' + name + '"]').tap();
try {
  const url = process.env.URL || new URL("刃影.html", import.meta.url).href;
  console.log(url);
  await p.goto(url);
  await snap("oni");
  assert.equal(await p.locator("#tune").isVisible(), false);
  await tap("toggleTune");
  await snap("panel");
  for (const [name, value] of [
    ["heavy", "106"],
    ["trail", "0.29"],
    ["buffer", "175"],
    ["shake", "0"],
    ["legs0", "1.08"],
    ["head0", "1.04"],
    ["shoulder0", "1.1"],
    ["size0", "0.94"],
  ]) {
    const input = p.locator("#t-" + name);
    await input.fill(value);
    assert.equal(+(await input.inputValue()), +value);
  }
  await snap("scaled");
  await tap("resetTune");
  assert.equal(await p.locator("#t-heavy").inputValue(), "95");
  await tap("closeTune");
  await tap("help");
  await snap("guide");
  await tap("primary");
  await tap("audio");
  await tap("audio");
  await tap("wind");
  await snap("wind");
  await view(390, 844);
  await snap("mobile");
  await tap("toggleTune");
  await tap("moveTune");
  await snap("mobile-panel");
  await tap("closeTune");
  await view(1280, 720);
  await tap("fight");
  if (await p.locator("#rotatePrompt").isVisible()) await view(844, 390);
  await snap("opening");
  await p.waitForTimeout(860);
  await snap("duel", 570);
  await p.keyboard.press("j");
  await snap("strike", 235);
  await view(844, 390);
  await snap("side");
  await tap("pause");
  await snap("pause");
  const clock = await p.locator("#timer").innerText();
  await p.waitForTimeout(1150);
  assert.equal(clock, await p.locator("#timer").innerText());
  await tap("primary");
  await view(390, 844);
  await snap("small");
  assert.ok(await p.locator("#rotatePrompt").isVisible());
  await view(844, 390);
  await action("block");
  await p.waitForTimeout(1000);
  await action("dodge");
  await tap("pause");
  await tap("back");
  await tap("oni");
  await snap("mobile-oni");
  await view(844, 390);
  await snap("menu-side");
  await tap("fight");
  await p.waitForTimeout(1700);
  const session = await p.context().newCDPSession(p);
  const send = (type, touchPoints) =>
    session.send("Input.dispatchTouchEvent", { type, touchPoints });
  const point = async (s) => {
    let { x, y, width: w, height: h } = await p.locator(s).boundingBox();
    return { x: x + w / 2, y: y + h / 2 };
  };
  let stick = await point("#stick"),
    attack = await point('[data-act="attack"]');
  stick.x += 29;
  stick.id = 1;
  attack.id = 2;
  await send("touchStart", [stick]);
  await p.waitForTimeout(300);
  assert.notEqual(
    await p.locator("#stick i").evaluate((n) => n.style.transform),
    "",
  );
  await send("touchStart", [stick, attack]);
  await snap("combo", 180);
  assert.match(await p.locator(".bar small").first().innerText(), /起手/);
  await send("touchEnd", []);
  await view(1280, 720);
  await p.locator("#veil").waitFor({ state: "visible", timeout: 40000 });
  await snap("result");
  await tap("primary");
  await snap("again");
  assert.equal(await p.locator("#timer").innerText(), "90");
  await p.keyboard.press("Escape");
  await tap("back");
  await p.locator("#fight").waitFor();
  assert.deepEqual(errors, []);
  console.log("Browser checks passed");
} finally {
  await b.close();
}
