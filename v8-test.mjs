import assert from "node:assert/strict";
import { Group, Vector3, Line3 } from "three";
import { warrior } from "./models.js";
import { Duel, weapons } from "./duel.js";
import { sample } from "./collision.js";
import { motion, phases } from "./motion.js";
import { attackWindow } from "./animation/profiles.js";
import { freezeTime } from "./tuning.js";
const dt = 1 / 120,
  point = (o) => o.getWorldPosition(new Vector3()),
  deg = 180 / Math.PI;
const stats = {
  frames: 0,
  tip: Infinity,
  elbow: 180,
  maxElbow: 0,
  knee: 180,
  maxKnee: 0,
  head: Infinity,
  forearm: Infinity,
  wrist: 0,
  turn: 0,
};
const angle = (a, b, c) =>
  Math.acos(
    Math.max(
      -1,
      Math.min(
        1,
        a.clone().sub(b).normalize().dot(c.clone().sub(b).normalize()),
      ),
    ),
  ) * deg;
const moves = [
  "cut",
  "follow",
  "finisher",
  "sweep",
  "thrust",
  "retreat",
  "special",
  "bash",
  "dashCut",
  "block",
  "dodge",
];
function begin(g, style) {
  const f = g.p;
  if (style === "special") f.power = 1;
  if (style === "follow" || style === "finisher") {
    f.chain = 0.3;
    f.chainStep = style === "follow" ? 1 : 2;
  }
  if (style === "dashCut" || style === "bash") {
    g.input(style === "dashCut" ? "dodge" : "block", 1, 0);
    for (
      let i = 0;
      i < Math.ceil((style === "dashCut" ? f.total * 0.4 : 0.135) / dt);
      i++
    )
      g.step(dt, 0, 0, false);
    g.input("attack", +(style === "bash"));
  } else
    g.input(
      ["block", "dodge"].includes(style) ? style : "attack",
      style === "thrust" ? 1 : style === "retreat" ? -1 : 0,
      +(style === "sweep" || style === "dodge"),
    );
  assert.equal(f.action === "attack" ? f.style : f.action, style);
}
for (const w of weapons) {
  const { hero, frame } = w;
  const rig = warrior(new Group(), !frame, false, hero);
  const idle = motion(0, new Duel(hero).p, !frame, false, 0);
  const yaw = Math.abs((idle.pelvisYaw + idle.twist + idle.stanceYaw) * deg);
  assert.ok(yaw >= 40 && yaw <= 49);
  const old = [0.98, 0.62, 0.533, 0.89, 0.935, 0.775][hero],
    ratio = old / (w.wind + w.recovery);
  assert.ok(ratio >= 0.65 && ratio <= 0.8);
  for (const style of moves) {
    const g = new Duel(hero),
      f = g.p;
    g.e.x = 4.6;
    g.p.x = -3;
    g.step(dt, 0, 0, false);
    begin(g, style);
    let lastQ = [],
      landed = false,
      raised = false;
    const duration = f.total;
    if (f.action === "attack") {
      const { end, hold } = attackWindow(f);
      assert.ok(hold >= 0.15 && hold <= 0.25);
      for (const t of [end + 0.002, end + hold - 0.001]) {
        const cur = phases({ ...f, age: t }, !frame);
        assert.equal(cur.phase, "殘心");
        assert.equal(cur.settle, 0);
      }
    }
    for (let i = 0; i < Math.ceil(duration * 120); i++) {
      rig.pose(g.time, f);
      rig.root.updateMatrixWorld(true);
      stats.frames++;
      const head = point(rig.head),
        chest = point(rig.rig.chest),
        base = point(rig.rig.pelvis),
        spine = new Line3(base, chest.clone().lerp(head, 0.53));
      const poses = sample(f, g.time);
      const world = (v) =>
        new Vector3(
          v.x * Math.cos(f.yaw) + v.z * Math.sin(f.yaw) + f.x,
          v.y,
          v.z * Math.cos(f.yaw) - v.x * Math.sin(f.yaw) + f.z,
        );
      assert.ok(world(point(rig.tip)).distanceTo(poses.edges[2].b) < 1e-6);
      if (style === "cut" && f.age <= f.wind + 0.005) {
        if (f.feet[1].y > 0.02) raised = true;
        if (raised && f.feet[1].y === 0) landed = true;
      }
      for (const [k, bone] of rig.arms.entries()) {
        const arm = point(bone.upper),
          elbow = point(bone.lower),
          wrist = point(rig.grips[k]);
        const ankle = bone.foot.position.clone();
        ankle.y += 0.11;
        const knee = angle(bone.thigh.position, bone.shin.position, ankle);
        const elbowAngle = angle(arm, elbow, wrist);
        const hand = bone.lower.localToWorld(new Vector3(0, -0.321, 0));
        const weapon = !k && rig.second ? rig.second : rig;
        const tip = point(weapon.tip),
          edge = new Line3(point(weapon.base), tip);
        const q = weapon.sword.quaternion;
        if (lastQ[k])
          stats.turn = Math.max(
            stats.turn,
            2 * Math.acos(Math.min(1, Math.abs(q.dot(lastQ[k])))) * deg,
          );
        if (lastQ[k])
          assert.ok(
            Math.abs(q.dot(lastQ[k])) > Math.cos(Math.PI / 8),
            [hero, style, k, i, "weapon rotation"].join("/"),
          );
        lastQ[k] = q.clone();
        stats.head = Math.min(
          stats.head,
          edge.closestPointToPoint(head, true, new Vector3()).distanceTo(head),
        );
        stats.tip = Math.min(stats.tip, tip.y);
        stats.wrist = Math.max(stats.wrist, hand.distanceTo(wrist));
        stats.elbow = Math.min(stats.elbow, elbowAngle);
        stats.maxElbow = Math.max(stats.maxElbow, elbowAngle);
        stats.knee = Math.min(stats.knee, knee);
        stats.maxKnee = Math.max(stats.maxKnee, knee);
        for (const u of [0, 0.25, 0.5, 0.75, 1]) {
          const p = elbow.clone().lerp(wrist, u);
          const gap =
            spine.closestPointToPoint(p, true, new Vector3()).distanceTo(p) /
            rig.root.scale.x;
          stats.forearm = Math.min(stats.forearm, gap);
          assert.ok(gap > 0.155, [hero, style, i, k, "torso", gap].join("/"));
        }
        assert.ok(
          knee < 179 && knee > 23 && elbowAngle < 166 && elbowAngle > 25,
          [hero, style, i, k, knee, elbowAngle].join("/"),
        );
        assert.ok(tip.y > 0.012, [hero, style, i, k, "tip", tip.y].join("/"));
      }
      g.step(dt, 0, 0, false);
    }
    if (style === "cut") assert.ok(raised && landed, w.name + " lead foot");
  }
  // Display cadence changes batching only. All three runs advance 240 simulation ticks.
  const runs = [30, 60, 120].map((fps) => {
    const g = new Duel(hero);
    g.p.x = -0.95;
    g.e.x = 0.95;
    g.input("attack");
    for (let n = 0; n < fps * 2; n++)
      for (let j = 0; j < 120 / fps; j++) g.step(dt, 0, 0, false);
    return [g.e.hp, g.p.x, g.e.x, g.p.action, g.e.action, g.p.hits];
  });
  assert.deepEqual(runs[0], runs[1]);
  assert.deepEqual(runs[1], runs[2]);
}
for (const event of [
  "clash",
  "guard",
  "hit",
  "parry",
  "armorHit",
  "guardBreak",
]) {
  const stop = freezeTime(event, { id: 0 });
  assert.ok(stop >= 0.06 && stop <= 0.12);
}
console.log("V8 pose checks", stats);
assert.ok(stats.wrist < 1e-6 && stats.head > 0.19 && stats.turn < 45);
