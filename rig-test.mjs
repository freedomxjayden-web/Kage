import * as T from "three";
import { warrior } from "./models.js";
import { fitBody, bindSword } from "./calibration.js";
import { Duel } from "./duel.js";
import assert from "node:assert/strict";
const V = T.Vector3,
  point = (o) => o.getWorldPosition(new V());
let count = 0,
  lowest = 10,
  clearance = 10,
  error = 0;
for (let id of [0, 1]) {
  const a = warrior(new T.Scene(), id === 0);
  for (let hp of [120, 10]) {
    for (let style of [
      "cut",
      "thrust",
      "retreat",
      "sweep",
      "special",
      "follow",
      "dodge",
      "block",
      "hurt",
    ]) {
      const g = new Duel(id),
        s = g.p;
      if (style === "special") s.power = 1;
      if (style === "follow") s.chain = 0.3;
      g.input(
        ["block", "dodge"].includes(style) ? style : "attack",
        style === "thrust" ? 1 : style === "retreat" ? -1 : 0,
        style === "sweep" ? 1 : 0,
      );
      if (style === "hurt") {
        s.action = "hurt";
        s.total = 0.285;
      }
      s.hp = hp;
      let prev;
      for (let i = 0; i <= Math.ceil(s.total * 120); i++) {
        s.age = Math.min(i / 120, s.total);
        a.pose(s.age + 4, s);
        a.root.updateMatrixWorld();
        const tip = point(a.tip),
          base = point(a.base),
          head = point(a.head);
        const proximity = new T.Line3(base, tip)
          .closestPointToPoint(head, true, new V())
          .distanceTo(head);
        clearance = Math.min(clearance, proximity);
        lowest = Math.min(lowest, tip.y);
        assert.ok(tip.y > 0.01, [id, hp, style, i, tip.y].join("/"));
        assert.ok(proximity > 0.19, [id, hp, style, i, proximity].join("/"));
        if (
          prev &&
          s.action === "attack" &&
          style !== "thrust" &&
          Math.abs(s.age - s.wind) < 0.02
        ) {
          const facing = tip
            .clone()
            .sub(prev)
            .normalize()
            .dot(new V(0, 0, 1).applyQuaternion(a.sword.quaternion));
          assert.ok(facing > 0, [id, hp, style, i, facing].join("/"));
        }
        prev = tip;
        for (let i = 0; i < 2; i++) {
          const wrist = a.arms[i].lower.localToWorld(new V(0, -0.321, 0));
          error = Math.max(error, wrist.distanceTo(point(a.grips[i])));
        }
        count++;
      }
    }
  }
  assert.ok(error < 1e-6);
  const dummy = new T.Group();
  function mark(name, x, y, z) {
    let n = new T.Group();
    n.name = name;
    n.position.set(x, y, z);
    dummy.add(n);
    return n;
  }
  const feet = mark("Soles", 0, 0, 1),
    top = mark("Crown", 0, 0, 3);
  mark("Forward", 0, -1, 1);
  const rear = mark("PalmRear", 0, -0.35, 2),
    front = mark("PalmFront", 0, -0.55, 2);
  mark("EdgeSide", 0, -0.55, 1.9);
  const model = fitBody(dummy, 1.77);
  assert.ok(
    Math.abs(point(top).y - 1.77) < 1e-6 && point(feet).length() < 1e-6,
  );
  a.root.add(model);
  a.root.position.set(-1, 0, 0.24);
  a.root.rotation.y = 1.33;
  const sync = bindSword(a, model);
  for (let i = 0; i < 20; i++) {
    dummy.rotation.x = i * 0.01;
    sync();
    assert.ok(
      a.sword.localToWorld(new V(0, -0.126, 0)).distanceTo(point(rear)) < 1e-6,
    );
    assert.ok(
      a.sword.localToWorld(new V(0, 0.048, 0)).distanceTo(point(front)) < 1e-6,
    );
  }
}
console.log({ count, lowest, clearance, error });
