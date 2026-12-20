import { Duel, weapons, arenaRadius, cancelLead } from "./duel.js";
import assert from "node:assert/strict";
const dt = 1 / 120;
function run(g, t, x = 0, z = 0) {
  for (let i = 0; i < Math.round(t / dt); i++) g.step(dt, x, z, false);
}
function pair(id = 0, d = 1.42) {
  const ev = [];
  const g = new Duel(id, (...a) => ev.push(a[0]));
  g.events = ev;
  g.p.x = 0;
  g.e.x = d;
  return g;
}
for (let id of [0, 1]) {
  // Choose the middle of the blade rather than the hilt damage zone.
  let g = pair(id, 2.05);
  g.input("attack");
  run(g, g.p.wind + 0.06);
  assert.equal(g.e.hp, 120 - weapons[id].damage);
  run(g, g.p.total - g.p.age + 0.05);
  g.input("attack");
  assert.equal(g.p.style, "follow");
  g = pair(id, 3.5);
  g.input("attack");
  run(g, 1);
  assert.equal(g.e.hp, 120);
  g = pair(id, 2.4);
  g.input("attack", 1);
  run(g, 1);
  assert.ok(g.e.hp < 120);
  g = pair(id);
  g.input("attack", -1);
  run(g, g.p.wind + 0.05);
  assert.ok(g.p.x < -0.3);
  g = pair(id);
  g.e.z = 0.82;
  run(g, 0.2);
  g.input("attack", 1);
  run(g, g.p.wind + 0.06);
  assert.ok(g.e.hp < 120);
  // After the weapon commits, the same lateral displacement clears a thrust but not a sweep.
  for (const sign of [-1, 1])
    for (const sweep of [false, true]) {
      g = pair(id, 1.82);
      g.input("attack", sweep ? 0 : 1, sweep ? 1 : 0);
      run(g, g.p.wind - 0.145);
      g.e.z += sign * 0.94;
      run(g, 0.5);
      assert.equal(g.e.hp === 120, !sweep);
    }
  for (let button of ["dodge", "block"]) {
    for (let age of [0.08, 0.2, 0.0]) {
      g = pair(1 - id);
      g.input("attack");
      run(g, g.p.wind - age);
      if (age > 0) {
        [g.p, g.e] = [g.e, g.p];
        g.input(button);
        [g.p, g.e] = [g.e, g.p];
      }
      run(g, age + 0.04);
      if (age === 0) {
        assert.ok(g.e.hp < 120);
        continue;
      }
      assert.equal(g.e.hp, 120);
      assert.equal(g.e.parries, age < 0.1 ? 1 : 0);
      if (age < 0.1) {
        run(g, 0.175);
        [g.p, g.e] = [g.e, g.p];
        g.input("attack");
        assert.equal(g.p.style, "special");
        assert.equal(g.p.power, 0);
        [g.p, g.e] = [g.e, g.p];
        run(g, 0.32);
        assert.ok(g.p.hp < 120 - weapons[id].damage);
      }
    }
  }
  g = pair(id);
  g.input("block");
  run(g, 0.7);
  assert.equal(g.p.age < g.p.w.guard, id === 0);
  g = pair(id);
  g.clock = 0.01;
  run(g, 0.1);
  assert.equal(g.result, 0);
  g = pair(id);
  g.e.hp = 1;
  g.input("attack");
  run(g, 0.8);
  assert.equal(g.result, 1);
  g = pair(id);
  g.input("dodge");
  run(g, 0.52);
  assert.equal(g.p.action, id === 0 ? "dodge" : "idle");
}
let seed = 2347;
const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
for (let player of [0, 1]) {
  for (let strategy of ["idle", "spam", "counter", "mixed"]) {
    let score = 0,
      t = 0;
    for (let i = 0; i < 50; i++) {
      const g = new Duel(player, () => {}, rand);
      for (let k = 0; k < 11000 && !g.ended; k++) {
        let x = 0,
          z = 0;
        if (strategy === "spam" && k % 19 === 0) g.input("attack");
        if (strategy === "mixed" && k % 32 === 0)
          g.input(
            ["attack", "block", "attack", "dodge"][Math.floor(rand() * 4)],
            rand() * 2 - 1,
            rand() * 2 - 1,
          );
        if (strategy === "counter") {
          if (
            g.e.action === "attack" &&
            g.e.wind - g.e.age < 0.09 &&
            g.e.age < g.e.wind &&
            g.p.action === "idle"
          )
            g.input("block");
          if (g.p.power > 0) g.input("attack");
        }
        g.step(dt, x, z);
        assert.ok(
          g.players.every((f) => Math.hypot(f.x, f.z) <= arenaRadius + 1e-6) &&
            Math.hypot(g.p.x - g.e.x, g.p.z - g.e.z) >= 0.9399,
        );
      }
      assert.ok(g.ended);
      if (strategy === "idle") assert.equal(g.result, -1);
      t += 90 - g.clock;
      score += +(g.result === 1);
    }
    console.log({ player, strategy, wins: score, avg: (t / 50).toFixed(2) });
  }
}
console.log("All combat checks passed.");

import { settings, defaults, freezeTime } from "./tuning.js";
for (const id of [0, 1]) {
  for (const key of ["attack", "block", "dodge"]) {
    const g = pair(id, 3);
    g.input("attack");
    const gate = g.p.total - cancelLead(g.p);
    run(g, gate - 0.125);
    g.input(key);
    assert.equal(g.p.queued.key, key);
    run(g, 0.098);
    assert.ok(g.p.queued);
    run(g, 0.042);
    assert.equal(g.p.action, key);
    assert.equal(g.p.queued, null);
    if (key === "attack") assert.equal(g.p.style, "follow");
  }
  const g = pair(id, 3);
  g.input("attack");
  g.input("dodge");
  run(g, g.p.total + 0.04);
  assert.equal(g.p.action, "idle");
  settings.buffer = 0;
  g.input("attack");
  run(g, g.p.total - cancelLead(g.p) - 0.04);
  g.input("block");
  assert.equal(g.p.queued, null);
  run(g, 0.052);
  g.input("dodge");
  assert.equal(g.p.action, "dodge");
  settings.buffer = defaults.buffer;
  assert.equal(freezeTime("hit", g.p), id ? 0.065 : 0.095);
  assert.equal(freezeTime("guard", g.p), 0.075);
  assert.equal(freezeTime("parry", g.p), 0.11);
  assert.equal(freezeTime("perfectDodge", g.p), 0.11);
  assert.ok(Math.abs(freezeTime("hit", { style: "special" }) - 0.12) < 1e-6);
  const burst = pair(id);
  burst.p.power = 1;
  burst.input("attack");
  run(burst, 0.5);
  assert.equal(burst.events.filter((e) => e === "release").length, 1);
}
console.log("All cancel, buffer and feedback checks passed.");
