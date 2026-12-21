// Helpers are children of the original Mixamo joints. Work relative to the
// exported rest pose so neither hitstop nor repeated previews accumulate roll.
import { Quaternion, Vector3, MathUtils } from "three";
const axis = new Vector3(0, 1, 0);
const q = () => new Quaternion();
const clamp = MathUtils.clamp;
export function secondary(clone, actor, bones) {
  const joints = new Map();
  clone.traverse((b) => {
    if (b.isBone && !b.name.startsWith("mixamorig"))
      joints.set(b.name, {
        b,
        rest: b.quaternion.clone(),
        pos: b.position.clone(),
        bind: b.getWorldQuaternion(q()),
      });
  });
  const get = (name) => joints.get(name);
  const sides = [
    ["Right", -1],
    ["Left", 1],
  ];
  const bend = (name, x, y = 0, z = 0) => {
    const j = get(name);
    if (!j) return;
    j.b.quaternion.copy(j.rest).multiply(q().set(x, y, z, 2).normalize());
  };
  const drag = [0, 0, 0],
    bank = [0, 0, 0];
  let prevTime = -10;
  return (s, p, time, dt, bodyQ, orient, rot, point, fall) => {
    const skip = Math.abs(prevTime - time) > 0.28 || time < prevTime;
    prevTime = time;
    const cycle = (time + 0.73 * actor.hero) % 4.83;
    const blink = cycle < 0.151 ? Math.sin((cycle * Math.PI) / 0.151) : 0;
    const closing = Math.max(blink, fall, p.hurt * 0.78);
    const tension = Math.max(p.block * 0.52, p.up, p.hurt);
    for (const [side, sign] of sides) {
      const k = side.toLowerCase(),
        arm = bones[k + "UpperArm"],
        elbow = bones[k + "LowerArm"];
      const lid = get(side + "Lid"),
        brow = get(side + "Brow");
      if (lid) {
        lid.b.position.copy(lid.pos);
        lid.b.position.y -= 0.88 * closing;
      }
      if (brow) {
        brow.b.position.copy(brow.pos);
        brow.b.position.y -= 0.33 * tension;
      }
      bend(side + "Brow", 0, 0, sign * tension * 0.12);
      bend(
        side + "Eye",
        -0.035 * p.pull + 0.063 * p.hurt,
        clamp(-p.twist * 0.19, -0.21, 0.21) + Math.sin(time * 1.9) * 0.033,
      );
      const upper = point(elbow).sub(point(arm)).normalize();
      const shield = get(side + "Sode");
      if (shield) {
        // Suspend the lames from the shoulder instead of inheriting arm roll.
        const down = new Vector3(sign * 0.34, -0.92, 0.12)
          .applyQuaternion(bodyQ)
          .normalize();
        const swing = q().setFromUnitVectors(down, upper);
        const shieldQ = q()
          .slerp(swing, 0.64)
          .multiply(bodyQ)
          .multiply(shield.bind);
        orient(shield.b, shieldQ);
      }
      bend(
        side + "Scapula",
        -0.11 * p.drive,
        sign * 0.085 * p.pull,
        sign * 0.072 * p.up,
      );
      const yaw = (joint, tip, twist, weight) => {
        const j = get(side + twist);
        if (!j) return;
        const rel = rot(joint).invert().multiply(rot(tip));
        // Only distribute the twist component, never the elbow/knee hinge.
        const a = 2 * Math.atan2(rel.y, rel.w);
        j.b.quaternion
          .copy(j.rest)
          .multiply(
            q().setFromAxisAngle(
              axis,
              weight * clamp(Math.atan2(Math.sin(a), Math.cos(a)), -0.94, 0.94),
            ),
          );
      };
      yaw(arm, elbow, "ArmTwist", 0.13);
      yaw(elbow, bones[k + "Hand"], "ForeArmTwist", 0.41);
      yaw(bones[k + "UpperLeg"], bones[k + "LowerLeg"], "UpLegTwist", 0.22);
      bend(
        side + "Skirt",
        0.085 * p.drive + 0.12 * p.block,
        0.06 * sign * p.up,
        0.1 * sign * p.dodge,
      );
      const relax = 0.055 * (1 - tension) + fall * 0.34;
      for (let f = 0; f < 5; f++)
        for (let j = 0; j < 3; j++)
          bend(
            side + "Digit" + f + j,
            -relax * (f === 4 ? 0.24 : 0.73) * (1 - 0.18 * j),
          );
    }
    const chin = get("Chin");
    if (chin) {
      chin.b.position.copy(chin.pos);
      chin.b.position.y -= 0.33 * p.hurt + 0.12 * p.drive;
    }
    let desired = clamp(
      (s.speed || 0) * 0.091 +
        p.drive * 0.29 +
        p.dodge * 0.39 -
        p.hurt * 0.22 +
        0.02 * Math.sin(time * 1.6),
      -0.27,
      0.57,
    );
    let turn = clamp(
      -p.twist * 0.38 - 0.41 * p.tilt + 0.14 * Math.sin(p.spin),
      -0.51,
      0.51,
    );
    for (let j = 0; j < 3; j++) {
      const gain = skip ? 1 : 1 - Math.exp(-dt * (18 - 3 * j));
      drag[j] += (desired - drag[j]) * gain;
      bank[j] += (turn - bank[j]) * gain;
      bend(
        "Mantle" + j,
        drag[j] * (1 - fall) * 0.64,
        bank[j] * 0.32,
        bank[j] * 0.55,
      );
      desired = drag[j] * 0.85;
      turn = bank[j] * 0.83;
    }
    bend("Knot", drag[1] * 0.38, 0, bank[1] * 0.36);
  };
}
