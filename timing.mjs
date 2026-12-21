import { chromium } from "playwright";
import assert from "node:assert/strict";
import fs from "node:fs";
fs.mkdirSync("output/playwright", { recursive: true });
const b = await chromium.launch({ channel: "chrome" });
const errors = [];
try {
  for (const mode of ["parry", "evade", "guard", "cross"]) {
    const id = +(mode === "evade" || mode === "cross");
    const p = await b.newPage({ viewport: { width: 1280, height: 720 } });
    p.on("pageerror", (e) => errors.push(e.message));
    await p.addInitScript(() => {
      const queue = [];
      window.requestAnimationFrame = (cb) => queue.push(cb);
      let now;
      window.advance = (ms) => {
        now ??= performance.now();
        const callbacks = queue.splice(0);
        now += ms;
        for (let cb of callbacks) cb(now);
      };
    });
    const url = process.env.URL || new URL("刃影.html", import.meta.url).href;
    await p.goto(url);
    await p.evaluate((id) => {
      // Duel captures this function synchronously. Restore random before
      // async GLB loading so the renderer can still allocate unique IDs.
      const random = Math.random;
      Math.random = () => 0.41;
      if (id) document.querySelector("#wind").click();
      document.querySelector("#fight").click();
      Math.random = random;
    }, id);
    const step = (ms) => p.evaluate((ms) => advance(ms), ms);
    const pic = (name) =>
      p.screenshot({
        path: "output/playwright/" + name + id + ".jpg",
        quality: 92,
      });
    if (mode === "cross") {
      await p.keyboard.up("d");
      await p.keyboard.down("d");
      // F2 now pauses the simulation. Read a snapshot, then resume movement.
      const spatial = async () => {
        await p.keyboard.press("F2");
        await step(0);
        const text = await p.locator("#spatial").innerText();
        await p.keyboard.press("F2");
        return text;
      };
      const gap = async () =>
        Number((await spatial()).match(/相距 ([0-9.]+)/)[1]);
      for (let i = 0; i < 49; i++) await step(40);
      for (let i = 0; i < 12; i++) {
        await p.keyboard.up("d");
        await p.keyboard.down("d");
        await step(40);
        if ((await gap()) < 1.8) break;
      }
      assert.ok((await gap()) < 1.8);
      await p.keyboard.up("d");
      await p.keyboard.down("d");
      await p.keyboard.down("w");
      await p.keyboard.press("k");
      await p.keyboard.up("w");
      await p.keyboard.up("d");
      for (let i = 0; i < 16; i++) await step(40);
      const pos = await spatial();
      assert.match(pos, /X 2[.]|X 1[.]/);
      assert.match(pos, /Z -0[.][5-9]|Z -1[.]/);
      assert.match(pos, /朝向 (2[789]|3[0-3])[0-9]°/);
      const startGap = await gap();
      await step(0);
      await pic("cross");
      // After a side switch the right key must now move away from the opponent.
      await p.keyboard.up("d");
      await p.keyboard.down("d");
      // Allow for acceleration into the slower backpedal after landing.
      for (let i = 0; i < 7; i++) await step(40);
      await p.keyboard.up("d");
      const endGap = await gap();
      assert.ok(endGap > startGap + 0.24, `Retreat ${startGap} -> ${endGap}`);
      console.log("Verified side switch and inverted radial control", pos);
      await p.close();
      continue;
    }
    for (let i = 0; i < 130; i++) {
      await step(50);
      if ((await p.locator(".bar small").last().innerText()) === "起手") break;
    }
    assert.equal(await p.locator(".bar small").last().innerText(), "起手");
    if (mode === "guard") {
      await p.keyboard.press("l");
      for (let i = 0; i < 24; i++) {
        await step(20);
        if ((await p.locator("#feedback").innerText()) === "格擋") break;
      }
      assert.equal(await p.locator("#feedback").innerText(), "格擋");
      await step(20);
      await pic("guard");
      await p.close();
      continue;
    }
    for (let j = 0; j < (id ? 10 : 6); j++) await step(50);
    await pic("cue");
    await p.keyboard.press(id ? "k" : "l");
    for (let j = 0; j < 24; j++) {
      await step(10);
      if (
        (await p.locator("#feedback").innerText()) ===
        (id ? "極限閃避！" : "見切！")
      )
        break;
    }
    await pic("perfect");
    await p.keyboard.press("F2");
    await step(0);
    assert.match(await p.locator("#phase").innerText(), /定格/);
    await p.keyboard.press("F2");
    assert.equal(
      await p.locator("#feedback").innerText(),
      id ? "極限閃避！" : "見切！",
    );
    assert.equal(
      await p.locator("#pad [data-act=attack] span").innerText(),
      id ? "燕返" : "破月",
    );
    // Press during the perfect stop. It must execute once after hitstop or dodge recovery.
    await p.keyboard.press("j");
    for (let tick = 0; tick < 58; tick++) {
      await step(20);
      if (
        (await p.locator("#feedback").innerText()).includes(
          id ? "燕返" : "破月",
        )
      )
        break;
    }
    await step(40);
    await pic("special");
    assert.match(
      await p.locator("#feedback").innerText(),
      id ? /燕返/ : /破月/,
    );
    assert.equal(
      await p.locator("#pad [data-act=attack] span").innerText(),
      "斬擊",
    );
    console.log("Verified", await p.locator("#feedback").innerText());
    await p.close();
  }
  assert.deepEqual(errors, []);
} finally {
  await b.close();
}
