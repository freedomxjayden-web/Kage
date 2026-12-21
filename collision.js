import { attackWindow } from "./animation/profiles.js";
import { Group, Vector3 } from "three";
import { warrior, bladeProfiles } from "./models.js";
const V = Vector3;
const clamp = (x) => Math.min(1, Math.max(0, x));
import { roster } from "./roster.js";
const rigs = roster.map((r) => warrior(new Group(), !r.frame, true, r.hero));
const point = (n) => new V().setFromMatrixPosition(n.matrixWorld);
const capsule = (a, b, r, part) => ({ a, b, r, part });
export function sample(f, time) {
  const rig = rigs[f.hero ?? f.id],
    { root, sword, body, head, arms } = rig;
  root.position.set(f.x, f.airY || 0, f.z);
  root.rotation.y = f.yaw;
  rig.pose(time, f);
  root.updateMatrixWorld(true);
  const scale = root.scale.x,
    hip = point(rig.rig.pelvis),
    neck = point(head);
  const chest = new V(0, 0.48, 0).applyMatrix4(body.matrixWorld);
  const flesh = [
    capsule(neck, neck, 0.15 * head.scale.x * scale, "頭部"),
    capsule(hip, chest, (f.id ? 0.174 : 0.205) * scale, "軀幹"),
  ];
  for (const [index, limb] of arms.entries()) {
    const elbow = point(limb.lower),
      knee = point(limb.shin);
    flesh.push(
      capsule(point(limb.upper), elbow, 0.102 * scale, "上臂"),
      capsule(elbow, point(rig.grips[index]), 0.073 * scale, "前臂"),
      capsule(point(limb.thigh), knee, 0.124 * scale, "大腿"),
      capsule(knee, point(limb.foot), 0.084 * scale, "小腿"),
    );
  }
  // Three connected capsules follow the curved centre of the blade, including its taper.
  const edges = [],
    { width, length, curve } = bladeProfiles[f.hero ?? f.id];
  let a = point(rig.base);
  for (let i = 1; i <= 3; i++) {
    const t =
        (bladeProfiles[f.hero ?? f.id].start || 0) +
        ((1 - (bladeProfiles[f.hero ?? f.id].start || 0)) * i) / 3,
      b =
        i === 3
          ? point(rig.tip)
          : new V(0, 0.19 + length * t, -curve * t * t).applyMatrix4(
              sword.matrixWorld,
            );
    edges.push(capsule(a, b, (width + 0.012) * scale, "刀刃"));
    a = b;
  }
  if (rig.second) {
    const off = rig.second;
    edges.push(capsule(point(off.base), point(off.tip), 0.042 * scale, "刀刃"));
  }
  return { edges, flesh };
}
const u = new V(),
  v = new V(),
  w = new V(),
  first = new V(),
  second = new V();
function closest(a, b, c, d, r) {
  u.subVectors(b, a);
  v.subVectors(d, c);
  w.subVectors(a, c);
  const A = u.lengthSq(),
    B = u.dot(v),
    C = v.lengthSq(),
    D = u.dot(w),
    E = v.dot(w),
    den = A * C - B * B;
  let s = den > 1e-12 ? clamp((B * E - C * D) / den) : 0;
  const t = C > 1e-12 ? clamp((B * s + E) / C) : 0;
  s = A > 1e-12 ? clamp((B * t - D) / A) : 0;
  first.copy(a).addScaledVector(u, s);
  second.copy(c).addScaledVector(v, t);
  if (first.distanceToSquared(second) <= r * r)
    return first.clone().lerp(second, 0.5);
}
const a = new V(),
  b = new V(),
  c = new V(),
  d = new V();
// Sweep both sets in time order. Subdivide by relative displacement, not render FPS.
export function swept(A, B, oldA = A, oldB = B) {
  let travel = 0,
    other = 0;
  for (let i = 0; i < A.length; i++)
    travel = Math.max(
      travel,
      A[i].a.distanceTo(oldA[i].a),
      A[i].b.distanceTo(oldA[i].b),
    );
  for (let i = 0; i < B.length; i++)
    other = Math.max(
      other,
      B[i].a.distanceTo(oldB[i].a),
      B[i].b.distanceTo(oldB[i].b),
    );
  const steps = Math.max(1, Math.ceil((travel + other) / 0.032));
  for (let n = 0; n <= steps; n++) {
    const t = n / steps;
    for (let i = 0; i < A.length; i++) {
      a.lerpVectors(oldA[i].a, A[i].a, t);
      b.lerpVectors(oldA[i].b, A[i].b, t);
      for (let j = 0; j < B.length; j++) {
        c.lerpVectors(oldB[j].a, B[j].a, t);
        d.lerpVectors(oldB[j].b, B[j].b, t);
        const at = closest(a, b, c, d, A[i].r + B[j].r);
        if (at)
          return {
            at,
            t,
            part: B[j].part,
            edge: i,
            along: clamp(first.clone().sub(a).dot(u) / (u.lengthSq() || 1)),
            angle: Math.abs(u.dot(v)) / (u.length() * v.length() || 1),
            velocity: A[i].b.clone().sub(oldA[i].b),
          };
      }
    }
  }
}
export const opens = (f) =>
  f.wind - (f.style === "thrust" ? 0.035 : attackWindow(f).duration * 0.36);
export const closes = (f) => attackWindow(f).end;
export const active = (f) =>
  f.action === "attack" &&
  !f.resolved &&
  f.age >= opens(f) &&
  f.age <= closes(f);
export const recovering = (f) => f.action === "attack" && f.age > closes(f);
export const armor = (f) =>
  f.action === "attack" &&
  ((f.style === "ultimate" && f.age <= closes(f)) ||
    (f.hero === 0 &&
      ["finisher", "sweep", "special"].includes(f.style) &&
      f.age >= f.wind - 0.16 &&
      f.age <= closes(f)));
export const phase = (f) =>
  f.action !== "attack"
    ? {
        idle: "待機",
        hurt: "失衡",
        block: "格擋",
        dead: "倒地",
        dodge: "閃避",
      }[f.action] || ""
    : recovering(f)
      ? "收招"
      : f.resolved
        ? "交鋒"
        : active(f)
          ? "揮刀"
          : "起手";
export function contact(att, def, prev, now, otherPrev, other) {
  const guarding =
    def.action === "block" && def.age <= def.w.guard && front(def, att);
  const hit = swept(now.edges, other.flesh, prev.edges, otherPrev.flesh);
  if (
    guarding &&
    ((att.style !== "special" && att.style !== "ultimate") ||
      def.age <= def.w.perfect)
  ) {
    const steel = swept(now.edges, other.edges, prev.edges, otherPrev.edges);
    if (steel && (!hit || steel.t <= hit.t)) return steel;
  }
  if (hit) return hit;
  if (def.action === "dodge" && def.age < 0.155 && def.originRig) {
    const shadow = swept(now.edges, def.originRig.flesh, prev.edges);
    if (shadow) return shadow;
  }
}
export function front(f, other) {
  const x = other.x - f.x,
    z = other.z - f.z;
  return Math.sin(f.yaw) * x + Math.cos(f.yaw) * z > 0.24 * Math.hypot(x, z);
}
