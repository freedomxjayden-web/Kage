import assert from "node:assert/strict";
import { Group, Vector3, PerspectiveCamera } from "three";
import { Duel, separate, arenaRadius } from "./duel.js";
import { sample, swept, front } from "./collision.js";
import { director } from "./camera.js";
import { warrior } from "./models.js";

const dt = 1 / 120;
const gap = (g) => Math.hypot(g.p.x - g.e.x, g.p.z - g.e.z);
const v = (...a) => new Vector3(...a);
function pair(id, d) {
  const events = [];
  const g = new Duel(id, (k) => events.push(k));
  g.p.x = -d;
  g.e.x = 0;
  g.events = events;
  return g;
}
function step(g, n, x = 0, z = 0) {
  for (let i = 0; i < n; i++) g.step(dt, x, z, false);
}
function inputFor(g, id, button) {
  const [p, e] = g.players;
  g.p = p.id === id ? p : e;
  g.input(button);
  g.p = p;
}
function cameraTest(g, aspect) {
  const camera = new PerspectiveCamera(35, aspect, 0.045, 168);
  const rig = director(camera);
  rig.reset();
  function update() {
    rig.update(g, dt, aspect);
    for (const f of g.players)
      for (const height of [0, 1.99]) {
        const point = v(f.x, height, f.z).project(camera);
        assert.ok(
          Math.max(Math.abs(point.x), Math.abs(point.y), Math.abs(point.z)) < 1,
          JSON.stringify({ aspect, point, height, action: f.action }),
        );
      }
  }
  for (let i = 0; i < 70; i++) update();
  return { update, rig, camera };
}

for (const sign of [-1, 1]) {
  const g = pair(0, 0);
  g.p.x = g.e.x = sign * arenaRadius;
  separate(g.p, g.e);
  assert.ok(gap(g) >= 0.9399);
  for (const f of g.players)
    assert.ok(Math.hypot(f.x, f.z) <= arenaRadius + 0.000001);
  g.p.x = 0.03;
  g.p.z = sign * 0.04;
  g.e.x = g.e.z = 0;
  separate(g.p, g.e);
  assert.ok(Math.abs(gap(g) - 0.94) < 0.00001);
  assert.ok(
    Math.abs((g.p.z - g.e.z) / (g.p.x - g.e.x) - (sign * 4) / 3) < 0.0001,
  );
}
const blade = (x, y) => [
  { a: v(x, y, -0.5), b: v(x, y, 0.6), r: 0.03, part: "刀刃" },
];
const targets = [
  { a: v(0, 1.7, 0), b: v(0, 1.7, 0), r: 0.13, part: "頭部" },
  { a: v(0, 0.08, 0), b: v(0, 0.64, 0), r: 0.09, part: "小腿" },
];
const cutAt = (y) => swept(blade(2, y), targets, blade(-2, y));
assert.equal(cutAt(0.25).part, "小腿");
assert.equal(cutAt(1.7).part, "頭部");
assert.ok(cutAt(1.7).t > 0.44 && cutAt(1.7).t < 0.5);
assert.equal(cutAt(2.1), undefined);
assert.equal(
  swept(blade(1, 1), blade(-1, 1), blade(-1, 1), blade(1, 1)).part,
  "刀刃",
);
for (const id of [0, 1]) {
  for (const d of [2.1, 2.6, 3, 5]) {
    const g = pair(id, d);
    inputFor(g, 0, "attack");
    step(g, Math.round(Math.abs(g.p.w.wind - g.e.w.wind) / dt));
    inputFor(g, 1, "attack");
    step(g, Math.ceil(Math.min(g.p.w.wind, g.e.w.wind) / dt) + 6);
    assert.deepEqual(
      g.players.map((f) => f.hp),
      [120, 120],
    );
    assert.equal(g.events.includes("clash"), d < 5);
    if (d < 5) {
      assert.equal(g.p.impact.part, "刀刃");
      assert.ok(g.p.pushX < 0 && g.e.pushX > 0);
      assert.deepEqual(
        g.players.map((f) => f.action),
        ["hurt", "hurt"],
      );
    }
  }
  const actor = warrior(new Group(), !id);
  const g = pair(id, 1.52);
  g.p.x = 0;
  g.p.z = 1.52;
  g.p.yaw = Math.PI;
  g.e.yaw = Math.PI;
  g.input("attack");
  let count = 0;
  for (let n = 0; n < 120; n++) {
    if (g.p.age >= g.p.wind - 0.097 && g.e.action === "idle" && !g.e.impact) {
      g.e.yaw = Math.PI;
      inputFor(g, 1 - id, "block");
    }
    step(g, 1);
    const f = g.p;
    if (f.action !== "attack") continue;
    const { edges, flesh } = sample(f, g.time);
    actor.root.position.set(f.x, 0, f.z);
    actor.root.rotation.y = f.yaw;
    actor.pose(g.time, f);
    actor.root.updateMatrixWorld(true);
    for (const [obj, pt] of [
      [actor.tip, edges[2].b],
      [actor.base, edges[0].a],
      [actor.head, flesh[0].a],
      [actor.grips[0], flesh[3].b],
      [actor.grips[1], flesh[7].b],
    ]) {
      assert.ok(obj.getWorldPosition(v()).distanceTo(pt) < 1e-6);
    }
    count++;
    if (g.events.includes("hit") && g.e.age === 0) {
      assert.ok(!front(g.e, g.p));
      assert.ok(g.e.pushZ < 0 && g.e.recoilZ < 0);
    }
  }
  assert.ok(count > 65);
  assert.equal(g.events.filter((k) => k === "hit").length, 1);
  assert.ok(g.e.hp < 120);
  for (const aspect of [16 / 9, 390 / 844])
    for (const sign of [-1, 1]) {
      const game = pair(id, 1.5);
      const cam = cameraTest(game, aspect);
      let switched = false,
        planted = 0;
      for (
        let k = 0;
        k < Math.ceil((2 * Math.PI * 1.5) / game.p.w.pace / dt);
        k++
      ) {
        const old = game.p.feet?.map((a) => ({ ...a }));
        step(game, 1, 0, sign);
        cam.update();
        if (game.p.x > 1.4) switched = true;
        assert.ok(front(game.p, game.e) && front(game.e, game.p));
        if (
          old &&
          game.p.feet.some(
            (a, i) => a.y === 0 && a.x === old[i].x && a.z === old[i].z,
          )
        )
          planted++;
      }
      assert.ok(switched && game.p.x < -1.4);
      assert.ok(Math.abs(gap(game) - 1.5) < 1e-6);
      assert.ok(planted > 250);
      assert.equal(cam.rig.side, 1);
      game.input("dodge", 1, sign);
      for (let i = 0; i < 120; i++) {
        step(game, 1);
        cam.update();
      }
      assert.ok(game.p.x > game.e.x);
      assert.equal(cam.rig.side, -1);
      assert.ok(front(game.p, game.e));
      for (const who of game.players) {
        cam.rig.event("parry", who);
        for (let j = 0; j < 48; j++) cam.update();
        cam.rig.event("release", who);
        for (let j = 0; j < 150; j++) cam.update();
      }
    }
}
console.log(
  "Spatial checks passed: contact, clash, guard angle, recoil, IK, orbit, screen crossing and camera framing.",
);
