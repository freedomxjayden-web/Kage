import { chromium } from "playwright";
import assert from "node:assert/strict";
import fs from "node:fs";
const browser = await chromium.launch({ channel: "chrome" });
const p = await browser.newPage({
  viewport: { width: 1120, height: 660 },
  hasTouch: true,
});
p.setDefaultTimeout(6500);
const errors = [];
p.on("pageerror", (e) => {
  errors.push(e.message);
  console.error(e);
});
p.on("console", (m) => {
  if (m.type() === "error") {
    console.error(m.text());
    errors.push(m.text());
  }
});
await p.addInitScript(() => {
  const queue = [];
  window.requestAnimationFrame = (fn) => queue.push(fn);
  let now;
  window.advance = (ms) => {
    now ??= performance.now();
    now += ms;
    for (const fn of queue.splice(0)) fn(now);
  };
});
fs.mkdirSync("output/playwright", { recursive: true });
const url = process.env.URL || new URL("刃影.html", import.meta.url).href;
const step = (n = 1, ms = 50) =>
  p.evaluate(
    ([n, ms]) => {
      for (let i = 0; i < n; i++) advance(ms);
    },
    [n, ms],
  );
const pic = async (name) => {
  await step(1, 0);
  await p.screenshot({
    path: "output/playwright/" + name + ".jpg",
    quality: 91,
  });
};
const click = (id) => p.locator("#" + id).click();
const set = (id, v) => p.selectOption("#" + id, String(v));
const key = (k) => p.keyboard.press(k);
const txt = (id) => p.locator("#" + id).innerText();
const hp = async (i) =>
  +(await p.locator(".health").nth(i).getAttribute("aria-valuenow"));
const back = async () => {
  if (!(await p.locator("#veil").isVisible())) await key("Escape");
  await click("back");
};
try {
  await p.goto(url);
  await step();
  assert.match(await p.title(), /V7\.[01]/);
  await click("options");
  await p.locator("#o-flash").uncheck();
  await click("done");
  for (const [i, name] of [
    "oni",
    "crow",
    "crane",
    "mountain",
    "void",
    "wind",
  ].entries()) {
    await click(name);
    await set("field", i);
    await set("mode", 5);
    if (i === 0) await set("opponent", 0);
    await step(8);
    if (i > 0 && i < 5) await pic("hero" + i);
    await click("fight");
    await click("primary");
    await step(28);
    await pic("field" + i);
    const full = (await p.locator(".health i").first().boundingBox()).width;
    await p.keyboard.down("ArrowLeft");
    await step(15);
    await p.keyboard.up("ArrowLeft");
    await key("1");
    await step(15);
    if (i === 0) {
      assert.deepEqual(await p.locator(".bar strong").allTextContents(), [
        "赤鬼",
        "赤鬼",
      ]);
      assert.ok((await hp(0)) < 120);
      await p.waitForTimeout(220);
      const [width, seal] = await p
        .locator(".bar")
        .first()
        .evaluate((el) => [
          el.querySelector(".health i").getBoundingClientRect().width,
          el.querySelector(".seals i").offsetWidth,
        ]);
      const ratio = (100 * width) / full;
      console.log({ ratio, seal, full, hp: await hp(0) });
      assert.ok(Math.abs(ratio - (await hp(0)) / 1.2) < 1 && seal === 11);
      await pic("v7hp");
    }
    await back();
    console.log("Stage", i, "OK");
  }
  await click("wind");
  await set("mode", 1);
  await set("opponent", 3);
  await click("fight");
  await click("primary");
  await step(32);
  await key("F2");
  await key("j");
  await step(12);
  assert.match(await txt("phase"), /待機/);
  await key("F2");
  await step(2);
  assert.equal(await p.locator(".bar small").first().innerText(), "");
  await key("j");
  await step(6);
  await pic("dojo");
  await back();
  await set("mode", 3);
  await set("opponent", 2);
  await click("fight");
  assert.match(await txt("content"), /空城|城主/);
  await pic("story");
  await click("primary");
  await step(29);
  await back();
  await set("mode", 4);
  await click("fight");
  await step(29);
  assert.match(await txt("lesson"), /連勝/);
  await back();
  await set("mode", 2);
  await set("opponent", 0);
  await click("fight");
  await click("primary");
  for (let i = 0; i < 24 && !(await p.locator("#review").isVisible()); i++)
    await step(14, 60);
  assert.ok(await p.locator("#review").isVisible());
  await pic("trial-end");
  await click("review");
  await step(17);
  await pic("replay");
  await click("freeze");
  await p.locator("#seek").fill("2");
  await step(1);
  await click("speed");
  await click("exitReplay");
  assert.ok(await p.locator("#back").isVisible());
  await back();
  await p.setViewportSize({ width: 390, height: 844 });
  await step(4);
  await pic("v7portrait");
  assert.deepEqual(errors, []);
  console.log("V7 browser checks passed", url);
} finally {
  await browser.close();
}
