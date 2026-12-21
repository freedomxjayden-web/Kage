import { evade } from "./evade.js";
import { kata } from "./kenjutsu.js";
import { secondary } from "./secondary.js";
// Built-in samurai use the same Mixamo bind pose. Work in actor metres so a
// mirrored opponent, a boss and a menu preview all use the same constraints.
import * as T from "three";

const V = (x, y, z) => new T.Vector3(x, y, z);
const Q = () => new T.Quaternion();
const forward = V(0, 0, 1),
  up = V(0, 1, 0);
const clamp = T.MathUtils.clamp;

// Keep a small set of actual heel/toe vertices, including the separate toe
// joint, instead of assuming every animation has an 85 mm ankle offset.
function soleSamples(clone) {
  let mesh;
  clone.traverse((m) => {
    if (m.isSkinnedMesh && m.material.name === "legs_mat") mesh = m;
  });
  const cells = new Map(),
    p = V();
  const { position } = mesh.geometry.attributes;
  for (let j = 0; j < position.count; j++) {
    mesh.getVertexPosition(j, p).applyMatrix4(mesh.matrixWorld);
    if (p.y > 0.105) continue;
    const key = Math.round(p.x * 24) + "/" + Math.round(p.z * 22);
    if (!cells.has(key) || cells.get(key).y > p.y)
      cells.set(key, { j, y: p.y });
  }
  const indices = Array.from(cells.values(), (c) => c.j);
  return (inv) => {
    let low = Infinity;
    for (const j of indices) {
      mesh
        .getVertexPosition(j, p)
        .applyMatrix4(mesh.matrixWorld)
        .applyMatrix4(inv);
      low = Math.min(low, p.y);
    }
    return Number.isFinite(low) ? low : 0;
  };
}

// The lightweight cloth strips have no physical colliders. On a fall, project
// their hem onto the deck, then transform the adjusted points back to bind
// space. Always start from the original vertices, including when replay seeks.
function clothContact(clone) {
  const strips = [];
  clone.traverse((mesh) => {
    if (
      !mesh.isSkinnedMesh ||
      ![
        "SamuraiCape",
        "FlowingRibbons",
        "CrowHeadbandTails",
        "VoidBlindfold",
        "CranePonytail",
      ].includes(mesh.name)
    )
      return;
    const original = mesh.geometry;
    strips.push({ mesh, original, fallen: original.clone() });
  });
  const transform = new T.Matrix4(),
    inverse = new T.Matrix4(),
    p = V();
  const correct = (fall, inv) => {
    for (const { mesh, original, fallen } of strips) {
      mesh.geometry = fall ? fallen : original;
      if (!fall) continue;
      const { position, skinIndex, skinWeight } = original.attributes;
      const dst = fallen.attributes.position;
      const { bones, boneInverses } = mesh.skeleton;
      const cache = new Map();
      for (let i = 0; i < position.count; i++) {
        // Blend in the same space as the GPU, including soft cloth joints.
        transform.elements.fill(0);
        for (let j = 0; j < 4; j++) {
          const weight = skinWeight.getComponent(i, j);
          if (!weight) continue;
          const id = skinIndex.getComponent(i, j);
          if (!cache.has(id))
            cache.set(
              id,
              inv
                .clone()
                .multiply(bones[id].matrixWorld)
                .multiply(boneInverses[id])
                .multiply(mesh.bindMatrix),
            );
          const mat = cache.get(id).elements;
          for (let k = 0; k < 16; k++) transform.elements[k] += mat[k] * weight;
        }
        inverse.copy(transform).invert();
        p.fromBufferAttribute(position, i).applyMatrix4(transform);
        if (p.y < 0.014) {
          // Fan the fabric out beside the shoulders instead of folding under the back.
          p.x += Math.sign(p.x) * (0.014 - p.y) * 0.4;
          p.y = 0.014;
        }
        p.applyMatrix4(inverse);
        dst.setXYZ(i, p.x, p.y, p.z);
      }
      dst.needsUpdate = true;
    }
  };
  correct.dispose = () => {
    for (const part of strips) part.fallen.dispose();
  };
  return correct;
}

export function createFitter(actor, clone, b, wrapper, opts, R, L, saya) {
  const { hero, rig } = actor;
  const pole = opts.stance === "pole",
    dual = opts.stance === "dual",
    iai = opts.stance === "iai";
  const shoulder = opts.stance === "shoulder";
  const embellish = secondary(clone, actor, b);
  const sole = soleSamples(clone);
  const settleCloth = clothContact(clone);
  const inv = new T.Matrix4(),
    rootQ = Q(),
    rootInv = Q();
  const point = (o) =>
    V().setFromMatrixPosition(o.matrixWorld).applyMatrix4(inv);
  const orient = (o, q) => {
    const parent = o.parent.getWorldQuaternion(Q());
    o.quaternion.copy(parent.invert()).multiply(rootQ).multiply(q);
    o.updateWorldMatrix(false, false);
  };
  const rotation = (o) => o.getWorldQuaternion(Q()).premultiply(rootInv);
  const basis = (x, y, z) =>
    Q().setFromRotationMatrix(new T.Matrix4().makeBasis(x, y, z));
  const arms = [-1, 1].map((sign) => {
    const k = sign < 0 ? "right" : "left";
    return {
      sign,
      upper: b[k + "UpperArm"],
      lower: b[k + "LowerArm"],
      hand: b[k + "Hand"],
    };
  });
  // Copy the bind-space boot and toe rotations before the mixer takes over.
  const legs = arms.map(({ sign }, i) => {
    const k = sign < 0 ? "right" : "left",
      foot = b[k + "Foot"];
    const toe = foot.children.find((c) => c.isBone && /ToeBase/.test(c.name));
    return {
      sign,
      thigh: b[k + "UpperLeg"],
      shin: b[k + "LowerLeg"],
      foot,
      toe,
      boot: foot.getWorldQuaternion(Q()),
      toeQ: toe.quaternion.clone(),
      target: actor.arms[i].foot,
    };
  });
  const handUnit = b.rightHand.getWorldScale(V()).x;
  const localPalm = V(0, 9.7, 5.4).multiplyScalar(handUnit);
  const top = arms[0].lower.position.length() * handUnit;
  const fore = arms[0].hand.position.length() * handUnit;
  const maxReach = top + fore - 0.003;
  const bladeLen = opts.bladeRangeR[1];
  const off = dual ? 0.105 : pole ? 0 : shoulder || opts.boss ? 0.2 : 0.148;
  const profile = opts.boss ? (hero === 5 ? 6 : 7) : hero;
  const drawn = R.getObjectByName("Nukitsuke");
  // Blade +Z points from guard to tip. The socket is the middle of the grip.
  function mount(weapon, grip, dir, offset, roll = 0) {
    weapon.position.copy(grip).addScaledVector(dir, offset);
    // Transport the edge around the arc without an Euler flip at the pole.
    const last = weapon.userData.carry;
    const q = weapon.quaternion;
    if (last) {
      q.premultiply(Q().setFromUnitVectors(last.axis, dir));
      q.multiply(Q().setFromAxisAngle(forward, roll - last.roll));
      last.axis.copy(dir);
      last.roll = roll;
    } else {
      q.setFromUnitVectors(forward, dir);
      weapon.rotateZ(roll);
      weapon.userData.carry = { axis: dir.clone(), roll };
    }
    // Gently restore edge alignment after a turn so rolls never accumulate.
    if (dir.z > 0.25) {
      const aligned = Q()
        .setFromUnitVectors(forward, dir)
        .multiply(Q().setFromAxisAngle(forward, roll));
      q.slerp(aligned, 1 - Math.exp(-8.8 * frameDelta));
    }
    q.normalize();
  }
  function prepare(arm, grip, dir, offset) {
    const { sign, start } = arm;
    const palm = grip.clone().addScaledVector(dir, offset);
    const towards = palm.clone().sub(start).normalize();
    const x = dir.clone().multiplyScalar(-sign);
    const z = V().crossVectors(x, towards);
    // The knuckles face outwards. Bias the pole when thrusting along the arm.
    z.addScaledVector(arm.out, -sign * 0.32);
    z.addScaledVector(x, -z.dot(x));
    if (z.lengthSq() < 1e-6) z.crossVectors(x, up);
    z.normalize();
    const y = V().crossVectors(z, x).normalize();
    arm.q = basis(x, y, z);
    arm.wrist = palm.sub(localPalm.clone().applyQuaternion(arm.q));
    return arm.wrist.clone().sub(start);
  }
  function solve(arm) {
    const { upper, lower, hand, sign, start, wrist, q, out } = arm;
    const line = wrist.clone().sub(start);
    const d = clamp(line.length(), Math.abs(top - fore) + 0.01, maxReach);
    line.normalize();
    const elbowPole = out
      .clone()
      .multiplyScalar(sign * 1.03)
      .add(V(0, -1.19, -0.18));
    elbowPole.addScaledVector(line, -line.dot(elbowPole)).normalize();
    const along = (d * d + top * top - fore * fore) / (2 * d);
    const elbow = start
      .clone()
      .addScaledVector(line, along)
      .addScaledVector(
        elbowPole,
        Math.sqrt(Math.max(0, top * top - along * along)),
      );
    const u = elbow.clone().sub(start).normalize();
    const l = wrist.clone().sub(elbow).normalize();
    // Hinge both arm segments in one plane and keep the palm on the hilt.
    const z = V().crossVectors(u, l).normalize().multiplyScalar(sign);
    const ux = V().crossVectors(u, z).normalize();
    orient(upper, basis(ux, u, z));
    const lx = V().crossVectors(l, z).normalize();
    orient(lower, basis(lx, l, z));
    orient(hand, q);
  }
  function plantLeg(leg, weight, spin, fall) {
    const { thigh, shin, foot, toe, target, sign } = leg;
    const start = point(thigh);
    const ankle = target.position.clone().applyAxisAngle(up, spin);
    ankle.y += 0.129;
    if (fall) ankle.lerp(V(sign * 0.19, 0.105, sign > 0 ? 0.49 : 0.64), fall);
    const line = ankle.sub(start);
    const a = shin.position.length() * handUnit,
      c = foot.position.length() * handUnit;
    const d = clamp(line.length(), 0.19, a + c - 0.004);
    line.normalize();
    const yaw = target.rotation.y + spin;
    const pole = V(sign * 0.14, 0, 1).applyAxisAngle(up, yaw);
    if (fall) pole.lerp(V(sign * 0.35, 1, 0), fall);
    pole.addScaledVector(line, -line.dot(pole)).normalize();
    const x = (a * a + d * d - c * c) / (2 * d);
    const knee = line
      .clone()
      .multiplyScalar(x)
      .addScaledVector(pole, Math.sqrt(Math.max(0, a * a - x * x)));
    const side = V().crossVectors(line, pole).normalize();
    const upper = knee.clone().normalize(),
      lower = line.multiplyScalar(d).sub(knee).normalize();
    for (const [bone, dir] of [
      [thigh, upper],
      [shin, lower],
    ]) {
      const targetQ = basis(side, dir, V().crossVectors(side, dir));
      orient(bone, rotation(bone).slerp(targetQ, weight));
    }
    const boot = Q().setFromAxisAngle(up, yaw).multiply(leg.boot);
    if (fall)
      boot.slerp(
        Q()
          .setFromEuler(new T.Euler(-1.44, 0.12 * sign, -0.5 * sign))
          .multiply(leg.boot),
        fall,
      );
    orient(foot, rotation(foot).slerp(boot, weight));
    toe.quaternion.slerp(leg.toeQ, weight);
  }
  const head = V(),
    chest = V(),
    hips = V();
  let contactMix = 0,
    frameDelta = 0,
    limit = Infinity,
    poiseLimit = Infinity,
    deflectSign = 1,
    fall = 0;
  function clearSegment(grip, dir, min, max, centre, radius) {
    const t = clamp(centre.clone().sub(grip).dot(dir), min, max);
    const delta = grip.clone().addScaledVector(dir, t).sub(centre);
    const gap = delta.length();
    if (gap < radius)
      grip.addScaledVector(delta, (radius - gap) / Math.max(gap, 0.0001));
  }
  function equip(
    mesh,
    source,
    paired,
    single,
    weight,
    rest,
    restDir,
    offset,
    len,
    roll,
  ) {
    const grip = source.position
      .clone()
      .lerp(rest, weight * (1 - contactMix * 0.76));
    const dir = up.clone().applyQuaternion(source.quaternion);
    // Keep active cuts close to the swept combat plane without reversing the
    // preceding wind-up when the legacy swing uses a different starting side.
    const match = clamp((dir.dot(restDir) + 0.18) * 0.81, 0, 1);
    dir.lerp(restDir, weight * (1 - contactMix * 0.63 * match));
    dir.z += weight * (1 - weight) * (iai ? 0.46 : 0.68);
    if (dir.lengthSq() < 1e-5) dir.copy(restDir);
    dir.normalize();
    if (fall) {
      // Let the weapon settle beside the body instead of following a standing guard.
      const side = single.sign;
      grip.lerp(
        V(paired ? -0.09 : 0.45 * side, paired ? 0.395 : 0.105, -0.24),
        fall,
      );
      dir.lerp(V(side * 0.96, 0.05, 0.29), fall).normalize();
    }
    const previous = mesh.userData.carry?.axis;
    if (previous && frameDelta > 0 && !fall) {
      const swing = previous.angleTo(dir);
      const step = frameDelta * 48;
      if (swing > step)
        dir.copy(
          previous
            .clone()
            .applyQuaternion(
              Q().slerp(Q().setFromUnitVectors(previous, dir), step / swing),
            ),
        );
    }
    const min = pole ? -0.76 : -offset - 0.02,
      max = len + offset + 0.035;
    // A large kasa needs additional clearance during overhead wind-ups.
    const brim = hero === 1 ? head.clone().add(V(0, 0.095, 0.015)) : null;
    const separation = pole ? 0.156 : shoulder || opts.boss ? 0.088 : 0.065;
    function align(arm) {
      return prepare(arm, grip, dir, paired ? -arm.sign * separation : 0);
    }
    const participants = paired ? arms : [single];
    const stop = Math.min(limit, poiseLimit);
    for (let j = 0; j < 16; j++) {
      // Divert the blade along the guard plane, preserving length and both
      // hand sockets. Apply inside the solve as the grip can still move.
      if (Number.isFinite(stop)) {
        grip.z = Math.min(grip.z, stop - 0.035);
        const reach = (stop - grip.z) / max;
        if (dir.z > reach) {
          const radial = Math.hypot(dir.x, dir.y);
          dir.z = reach;
          if (stop === poiseLimit && radial > 0.001) {
            // Lift the point as the opponent approaches. Keep the original
            // guard plane, including the opposite inclinations of dual blades.
            const scale = Math.sqrt(1 - reach * reach) / radial;
            dir.x *= scale;
            dir.y *= scale;
          } else {
            const sign =
              Math.abs(dir.x) > 0.08 ? Math.sign(dir.x) : deflectSign;
            dir.x =
              sign * Math.sqrt(Math.max(0, 1 - dir.y * dir.y - reach * reach));
          }
        }
      }
      const floor = grip.y + Math.min(min * dir.y, max * dir.y);
      if (floor < 0.085)
        dir.y = clamp(dir.y, (0.085 - grip.y) / max, (grip.y - 0.085) / -min);
      dir.normalize();
      for (const arm of participants) {
        const delta = align(arm);
        const d = delta.length();
        if (d > maxReach) grip.addScaledVector(delta, maxReach / d - 1);
      }
      if (brim && dir.y > 0.15) {
        const h = (brim.y - grip.y) / dir.y;
        if (h >= min && h <= max) {
          const gap = grip.clone().addScaledVector(dir, h).sub(brim);
          const d = gap.length();
          if (d < 0.385)
            grip.addScaledVector(gap, (0.385 - d) / Math.max(d, 0.001));
        }
      }
      clearSegment(grip, dir, min, max, head, 0.222);
      clearSegment(grip, dir, min, max, chest, 0.228);
      clearSegment(grip, dir, min, max, hips, 0.215);
    }
    for (const arm of participants) {
      // The clavicle can protract on the last few centimetres of a reach.
      const need = align(arm);
      if (need.length() > maxReach + 0.001) {
        const socket = arm.upper.parent,
          pivot = point(socket);
        const old = arm.start.clone().sub(pivot);
        const reach = need
          .clone()
          .normalize()
          .multiplyScalar(Math.min(0.056, need.length() - maxReach));
        const next = old.clone().add(reach).normalize();
        const swing = Q().setFromUnitVectors(old.normalize(), next);
        orient(socket, rotation(socket).premultiply(swing));
        arm.upper.updateWorldMatrix(false, false);
        arm.start = point(arm.upper);
        align(arm);
      }
      solve(arm);
    }
    mount(mesh, grip, dir, offset, roll);
  }

  const fit = (s, p, menu, t, dt) => {
    const root = actor.root;
    const key = kata(s, profile, t, p, menu);
    contactMix = key.contact;
    frameDelta = dt;
    // Perfect parries transition straight to hurt. Keep the contact limit
    // through hitstop, then release smoothly as the attacker recoils.
    const impact = s.guardLimit ? s : s.contact;
    const elapsed = s.guardLimit ? s.age - (s.bound || s.age) : s.age;
    const release = T.MathUtils.smoothstep(elapsed, 0.045, 0.16);
    limit =
      impact?.guardLimit && release < 1
        ? impact.guardLimit / root.scale.x + release * 2.4
        : Infinity;
    deflectSign =
      impact?.style === "reverse" || impact?.style === "retreat" ? 1 : -1;
    root.updateWorldMatrix(true, false);
    root.getWorldQuaternion(rootQ);
    rootInv.copy(rootQ).invert();
    inv.copy(root.matrixWorld).invert();
    wrapper.updateMatrixWorld(true);
    const attack = s.action === "attack";
    const down = s.action === "dead";
    fall = down ? T.MathUtils.smoothstep(s.age, 0.13, 0.68) : 0;
    const moving = Math.min(1, Math.abs(s.speed || 0));
    const bodyQ = rig.pelvis.quaternion
      .clone()
      .multiply(rig.spine.quaternion)
      .multiply(rig.chest.quaternion);
    const targetLook = bodyQ
      .clone()
      .multiply(rig.neck.quaternion)
      .multiply(actor.head.quaternion);
    const neutral =
      1 - Math.max(p.up, p.block, p.hurt, p.dead, p.dodge, moving, key.h);
    bodyQ.slerp(
      key.turn,
      key.body ||
        (s.action === "idle" || menu ? Math.max(0, neutral) * 0.58 : 0),
    );
    const hurt = p.hurt || 0,
      broken = s.hitPart === "破防" || s.deathblow > 0;
    const guard = p.block;
    const guardForce =
      (s.guardForce || 0) * Math.exp(-Math.max(0, s.guardAge ?? 1) * 13);
    const stride =
      s.action === "dodge"
        ? Math.sin(Math.PI * clamp(s.age / s.total, 0, 1))
        : 0;
    const direction = evade(s);
    const bank = (s.moveSide || 0) * 0.043 - 0.19 * stride * direction.x;
    bodyQ.multiply(
      Q().setFromAxisAngle(V(1, 0, 0), stride * 0.15 * direction.z),
    );
    bodyQ.multiply(
      Q().setFromEuler(
        new T.Euler(
          0.072 * guard -
            0.13 * guardForce +
            (broken ? 0.3 : s.hitPart === "頭部" ? -0.2 : 0.055) * hurt,
          0.2 * guardForce * (s.deflectDir || 1) +
            (s.hitPart === "前臂" ? 0.36 : 0.15) * hurt,
          bank - 0.105 * guard + (s.hitPart === "小腿" ? 0.22 : -0.13) * hurt,
          "YXZ",
        ),
      ),
    );
    // Align pelvis with the solver during slashes. Preserve the locomotion
    // clip's foot rhythm and hip banking when walking.
    {
      const original = rotation(b.hips);
      const q = rig.pelvis.quaternion.clone();
      q.slerp(original, attack || down ? 0 : 0.21 + 0.44 * moving).slerp(
        key.hip,
        key.body,
      );
      if (fall) {
        q.slerp(Q().setFromAxisAngle(V(1, 0, 0), -1.42), fall);
        bodyQ.slerp(Q().setFromAxisAngle(V(1, 0, 0), -1.54), fall);
      }
      orient(b.hips, q);
      const spineQ = q.clone().slerp(bodyQ, 0.55);
      orient(b.spine, spineQ);
      orient(b.spine1, spineQ.slerp(bodyQ, 0.54));
      orient(b.chest, bodyQ);
      const neckQ = bodyQ.clone().multiply(rig.neck.quaternion);
      const headQ = neckQ
        .clone()
        .multiply(actor.head.quaternion)
        .slerp(targetLook, 0.84);
      headQ.multiply(
        Q().setFromEuler(
          new T.Euler(
            0.038 + 0.065 * p.block - 0.13 * hurt,
            0.022 * Math.sin(t * 0.9),
            0,
          ),
        ),
      );
      neckQ.slerp(headQ, 0.22);
      if (fall) {
        neckQ.slerp(bodyQ, fall);
        headQ.slerp(
          bodyQ.clone().multiply(Q().setFromAxisAngle(up, 0.44)),
          fall,
        );
      }
      orient(b.neck, neckQ);
      orient(b.head, headQ);
    }
    wrapper.updateMatrixWorld(true);
    const centre = rig.pelvis.position.clone();
    centre.y +=
      key.sink * key.body * 0.36 -
      0.028 * guard -
      0.062 * hurt -
      0.018 * moving -
      0.046 * stride;
    centre.z += key.shift * key.body * 0.38 - 0.042 * guardForce;
    centre.x += bank * 0.44;
    if (fall) centre.lerp(V(0, 0.178, -0.215), fall);
    const delta = centre.sub(point(b.hips));
    // During planted phases the feet follow the game stance in world space.
    // Locomotion, kicks and airborne reactions retain their recorded stride.
    const lock = down
      ? 1
      : s.airY > 0.01
        ? 0
        : attack && s.style === "bash"
          ? 1 - p.up
          : s.action === "hurt"
            ? 1 - p.hurt
            : s.feet
              ? 1
              : 1 - 0.92 * moving;
    wrapper.position.addScaledVector(delta, lock);
    if (lock > 0) {
      wrapper.updateMatrixWorld(true);
      // Both ankles have world anchors. Lower the pelvis before solving when
      // a short leg would otherwise pull the support foot across the floor.
      if (s.feet && lock === 1 && !fall) {
        let lower = 0;
        for (const leg of legs) {
          const start = point(leg.thigh);
          const goal = leg.target.position.clone().applyAxisAngle(up, p.spin);
          const reach =
            (leg.shin.position.length() + leg.foot.position.length()) *
              handUnit -
            0.006;
          const horizontal = (goal.x - start.x) ** 2 + (goal.z - start.z) ** 2;
          lower = Math.max(
            lower,
            start.y -
              goal.y -
              0.129 -
              Math.sqrt(Math.max(0, reach * reach - horizontal)),
          );
        }
        if (lower > 0) {
          wrapper.position.y -= Math.min(0.14, lower);
          wrapper.updateMatrixWorld(true);
        }
      }
      for (const leg of legs) plantLeg(leg, lock, p.spin, fall);
      wrapper.updateMatrixWorld(true);
    }
    const height = sole(inv);
    const hop =
      s.action === "dodge"
        ? 0.052 * Math.sin(Math.PI * clamp(s.age / s.total, 0, 1))
        : 0;
    wrapper.position.x += delta.x * (1 - lock);
    wrapper.position.z += delta.z * (1 - lock);
    wrapper.position.y += (down ? 0 : p.lift + hop) - height * (1 - fall);
    wrapper.updateMatrixWorld(true);
    // Weapons are direct children of the actor's equipment group.
    hips.copy(point(b.hips));
    chest.copy(point(b.chest)).lerp(point(b.neck), 0.36);
    head
      .copy(point(b.head))
      .add(V(0, 0.09, 0.04).applyQuaternion(rotation(b.head)));
    for (const arm of arms) {
      arm.start = point(arm.upper);
      arm.out = V(1, 0, 0).applyQuaternion(bodyQ);
    }
    const rest = clamp(
      1 -
        Math.max(
          p.up,
          p.block,
          p.dodge,
          p.hurt,
          p.dead,
          s.action === "tsuba" || s.victory ? 1 : 0,
        ),
      0,
      1,
    );
    const poised = Math.max(rest, p.block);
    poiseLimit =
      !menu && Number.isFinite(s.gap) && poised > 0 && !fall
        ? Math.max(0.52, (s.gap - 0.29) / root.scale.x) + 2.4 * (1 - poised)
        : Infinity;
    const breath = Math.sin(t * 1.29) * 0.008;
    const grip = key.grip,
      dir = key.dir;
    const keep = s.victory
      ? T.MathUtils.smoothstep(s.victory, 0.54, 0.92)
      : rest;
    // Guard approaches are distinct from cuts. Deflections tilt the edge away
    // from the incoming line. Keep the underlying defensive contact plane.
    const brace = p.block * (1 - key.h);
    const defensive = [
      [-0.27, 1.18, 0.48, 0.72, 0.69, 0.07],
      [-0.21, 1.14, 0.51, 0.58, 0.81, 0.05],
      [-0.32, 1.04, 0.46, 0.76, 0.64, 0.09],
      [-0.14, 1.17, 0.47, 0.9, 0.42, 0.04],
      [-0.18, 1.09, 0.46, 0.76, 0.64, 0.03],
      [-0.26, 1.12, 0.43, 0.54, 0.84, 0.09],
      [-0.27, 1.18, 0.43, 0.79, 0.61, 0.08],
      [-0.28, 1.24, 0.46, 0.85, 0.52, 0.03],
    ][profile];
    if (brace > 0) {
      const [x, y, z, dx, dy, dz] = defensive;
      grip.lerp(V(x, y, z - 0.08 * guardForce), brace);
      dir
        .lerp(
          V(dx, dy, dz).applyAxisAngle(
            forward,
            0.32 * guardForce * (s.deflectDir || 1),
          ),
          brace,
        )
        .normalize();
    }
    const poseWeight = clamp(
      keep * (1 - key.h) + key.weight + 0.68 * brace,
      0,
      1,
    );
    const paired = !dual && !iai;
    const primary = dual ? actor.second.sword : actor.sword;
    const carry = iai && s.action === "dodge" ? 1 : poseWeight;
    if (drawn) {
      const draw =
        s.action === "attack"
          ? T.MathUtils.smoothstep(
              s.age / Math.max(0.001, s.wind),
              0.37,
              0.83,
            ) *
            (1 - T.MathUtils.smoothstep(s.age, s.wind + 0.06, s.total))
          : 1 - keep;
      drawn.visible = draw > 0.025 && s.action !== "dodge";
      drawn.scale.z = Math.max(0.01, draw);
    }
    equip(
      R,
      primary,
      paired,
      arms[0],
      carry,
      grip,
      dir.normalize(),
      off,
      bladeLen,
      p.roll,
    );
    if (dual && L) {
      // Opposite hand chambers behind the cut, then makes the returning cut.
      const backhand = s.style === "follow" || s.style === "finisher";
      const opening = attack
        ? T.MathUtils.smoothstep(s.age, 0, s.wind * 0.72) *
          (1 - T.MathUtils.smoothstep(s.age, s.wind, s.total))
        : 0;
      const lead = backhand ? opening : 0;
      const lift = opening - lead;
      const secondaryGrip = V(
        0.355 + 0.12 * lift,
        1.11 + breath + 0.17 * lift,
        0.35 - 0.15 * lift,
      )
        .lerp(V(0.13, 1.24, 0.69), lead)
        .lerp(V(0.21, 1.15, 0.48), brace);
      const secondaryDir = V(0.79, -0.37 + 0.74 * lift, 0.38 - 0.62 * lift)
        .lerp(V(-0.26, 0.12, 1), lead)
        .lerp(V(-0.72, 0.69, 0.08), brace)
        .normalize();
      equip(
        L,
        actor.sword,
        false,
        arms[1],
        clamp(rest + 0.64 * opening + 0.88 * brace, 0, 1),
        secondaryGrip.applyAxisAngle(up, p.spin),
        secondaryDir.applyAxisAngle(up, p.spin),
        0.105,
        0.54,
        -0.45,
      );
    }
    if (iai && L) {
      const d = V(-0.33, 0.14, 0.934).normalize();
      const socket = V(0.272, 0.975 + breath, 0.168);
      const hand = arms[1];
      const pull = 1 - keep;
      socket.x += 0.085 * pull;
      socket.z -= 0.15 * pull;
      socket.applyAxisAngle(up, p.spin);
      d.applyAxisAngle(up, p.spin);
      if (fall) {
        socket.lerp(V(0.45, 0.12, -0.2), fall);
        d.lerp(V(-0.46, 0.015, -0.89), fall).normalize();
      }
      const delta = prepare(hand, socket, d, 0);
      if (delta.length() > maxReach)
        socket.addScaledVector(delta, maxReach / delta.length() - 1);
      prepare(hand, socket, d, 0);
      solve(hand);
      mount(L, socket, d, 0.045);
    }
    if (saya) {
      const back = dual;
      const pos = back
        ? chest.clone().add(V(0.08, 0.12, -0.235).applyQuaternion(bodyQ))
        : hips
            .clone()
            .add(V(0.25, 0.016, 0.08).applyQuaternion(rotation(b.hips)));
      const dir = back
        ? V(0.64, 0.69, 0.08).applyQuaternion(bodyQ)
        : V(-0.155, 0.42, 0.92).applyQuaternion(rotation(b.hips));
      if (fall) {
        pos.lerp(V(0.255, 0.085, -0.075), fall);
        dir.lerp(V(-0.34, 0, 0.94), fall);
      }
      mount(saya, pos, dir.normalize(), 0);
    }
    embellish(s, p, t, dt, bodyQ, orient, rotation, point, fall);
    wrapper.updateMatrixWorld(true);
    settleCloth(fall, inv);
  };
  fit.dispose = settleCloth.dispose;
  return fit;
}
