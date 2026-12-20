import assert from "node:assert/strict";
import { Duel } from "./duel.js";
import { armor, closes, opens, phase, sample } from "./collision.js";
import { config, plan, Tape, startDrillAttack } from "./session.js";
import { chapters, roster } from "./roster.js";
const dt = 1 / 120;
const hit = { part: "軀幹", velocity: { x: 1, z: 0 } };
for (const [frame, damage] of [
  [-1, 7],
  [0, 7],
  [1, 16],
  [null, 13],
]) {
  const g = new Duel(1),
    { p, e } = g;
  g.input("attack");
  if (frame !== null) {
    g.input("attack", 0, 1, e);
    e.age = opens(e) - dt;
    assert.equal(phase(e), "起手");
    e.age += dt;
    assert.equal(phase(e), "揮刀");
    e.age = closes(e) + frame * dt;
    assert.equal(armor(e), frame <= 0);
  }
  g.strike(p, e, hit);
  assert.equal(e.hp, 120 - damage);
  assert.notEqual(phase(p), "起手");
}
for (const [age, event] of [
  [0.05, "parry"],
  [0.29, "guardBreak"],
]) {
  const events = [];
  const g = new Duel(1, (e) => events.push(e)),
    { p, e } = g;
  g.input("attack");
  g.input("block", 0, 0, e);
  e.age = age;
  e.posture = 99;
  g.strike(p, e, hit);
  assert.ok(events.includes(event));
  const rewarded = age < 0.1 ? e : p;
  assert.ok(rewarded.power > 0);
  assert.equal(rewarded.powerSource, event === "parry" ? "parry" : "break");
}
for (const rng of [0, 0.99]) {
  let calls = 0;
  const g = new Duel(
    1,
    () => {},
    () => {
      calls++;
      return rng;
    },
    0,
    2,
  );
  g.input("block");
  g.input("attack", 0, 0, g.e);
  for (let i = 0; i < 25; i++) g.step(dt);
  assert.equal(g.e.feints, rng ? 0 : 1);
  assert.equal(calls, rng ? 1 : 2);
}
const draw = new Duel(5);
for (let i = 0; i < 65; i++) draw.step(dt, 0, 0, false);
draw.input("attack");
assert.ok(draw.p.draw && draw.p.damage > 17 && draw.p.wind < 0.3);
const tape = new Tape();
for (let i = 0; i < 701; i++) {
  draw.step(dt, 0, 0, false);
  tape.add(draw, dt, "", "0", [0, 1]);
}
assert.ok(Math.abs(tape.frames.length - 601) <= 1);
const end = tape.frames.at(-1);
draw.p.x += 5;
assert.notEqual(draw.p.x, end.p.x);
config.mode = 3;
chapters.forEach((c, i) => {
  config.stage = i;
  assert.equal(plan(c[3]).rival, c[3]);
});
for (const { hero } of roster) {
  for (const style of [
    "cut",
    "thrust",
    "sweep",
    "retreat",
    "follow",
    "finisher",
    "special",
  ])
    for (const gap of [1.2, 8]) {
      const g = new Duel(hero),
        { p, e } = g;
      p.x = -gap / 2;
      e.x = gap / 2;
      if (["follow", "finisher"].includes(style)) {
        p.chain = 0.3;
        p.chainStep = style === "follow" ? 1 : 2;
      }
      if (style === "special") p.power = 1;
      g.input(
        "attack",
        style === "thrust" ? 1 : style === "retreat" ? -1 : 0,
        style === "sweep" ? 1 : 0,
      );
      assert.equal(p.style, style);
      for (let i = 0; i < 150; i++) g.step(dt, 0, 0, false);
      assert.equal(p.hits, +(gap < 2), hero + " " + style + " " + gap);
    }
  for (const b of roster) {
    const g = new Duel(
      hero,
      () => {},
      () => 0.36,
      b.hero,
    );
    g.clock = 6;
    for (let n = 0; n < 730 && !g.ended; n++) {
      if (n % 67 === 0) g.input("attack", 1, 0);
      g.step(dt, 0.6, 0.1);
      if (n % 30 === 0)
        for (const f of g.players) {
          const pose = sample(f, g.time);
          assert.equal(pose.edges.length, f.hero === 2 ? 4 : 3);
          assert.ok(
            [...pose.edges, ...pose.flesh].every((s) =>
              Number.isFinite(s.a.distanceTo(s.b)),
            ),
          );
        }
    }
    assert.ok(g.ended);
  }
}
for (let k = 0; k < 3; k++)
  for (let i = 0; i < 6; i++) {
    let good = [];
    for (const j of [[12], [42], [34]][k]) {
      let ok = false;
      const g = new Duel(
        i,
        (event, a, b) => {
          if (
            event === "hit" &&
            a === g.p &&
            (k === 1
              ? a.counterSource === "parry"
              : b.punished && g.p.hp === 120)
          )
            ok = true;
        },
        Math.random,
        [3, 0, 4][k],
      );
      const { p, e } = g;
      e.x = [2.72, 1.76, 1.96][k] / 2;
      p.x = -e.x;
      for (let t = -78; t < 212; t++) {
        if (t === 0) startDrillAttack(g, k);
        if (t === j && k !== 0)
          g.input(k === 1 ? "block" : "dodge", 0, k === 2 ? 1 : 0);
        if (
          k > 0 &&
          t > j &&
          (k === 1 ? p.power : p.action === "idle") &&
          !p.attacks
        )
          g.input("attack", +(k === 2), 0);
        g.step(1 / 120, 0, k === 0 && t >= j ? 1 : 0, false);
        if (
          k === 0 &&
          e.action === "attack" &&
          e.age > e.wind + 0.09 &&
          !e.resolved &&
          p.hp === 120 &&
          Math.abs(p.z) > 0.32
        )
          ok = true;
      }
      if (ok) good.push(j);
    }
    assert.ok(good.length, "drill " + k + " hero " + i);
  }
console.log(
  "V7 passed: timing, defense, counter, draw, replay, 84 strikes, 36 pairings, 18 drills",
);
