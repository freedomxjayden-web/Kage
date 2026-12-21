// Presentation only. The game clock, swept hit tests and input windows stay
// on the procedural rig. Sample the Blender control curves in fighter space.
import { Vector3, Quaternion, Euler, MathUtils } from "three";
import clips from "./kata.json" with { type: "json" };
import { attackWindow, ease, transition } from "./profiles.js";

const vec = (...a) => new Vector3(...a),
  up = vec(0, 1, 0);
const base = [-38, -40, -48, -46, -40, -45, -42, -35];
const settle = [
  [-0.26, 1.22, 0.41, -0.55, 0.35, 0.76],
  [-0.22, 0.89, 0.45, -0.7, -0.34, 0.61],
  [-0.39, 0.98, 0.26, -0.61, -0.51, 0.58],
  [-0.32, 1.07, 0.35, 0.03, 0.99, 0.068],
  [-0.27, 1.003, 0.44, 0.14, 0.95, 0.22],
  [0.175, 1.005, 0.39, 0.38, -0.12, -0.92],
  [-0.26, 0.91, 0.39, -0.81, -0.32, -0.48],
  [-0.27, 1.32, 0.38, -0.51, 0.76, 0.32],
];
const rad = Math.PI / 180;
const clamped = (x) => MathUtils.clamp(x, 0, 1);
function track(frames, t) {
  let i = 1;
  while (i < frames.length - 1 && frames[i][0] < t) i++;
  const a = frames[i - 1],
    b = frames[i],
    f = clamped((t - a[0]) / (b[0] - a[0]));
  return a.map((v, j) => v + (b[j] - v) * f);
}
// Force frame 52 to the existing contact instant, preserving the hold even
// when a special uses a shorter windup. The recovery yields to early cancels.
function timeMap(s, lead) {
  const { start, end, hold } = attackWindow(s);
  const apex = Math.min(start * 0.29, s.id ? 0.071 : 0.113);
  lead = Math.min(lead, apex * 0.86);
  const wait = Math.max(0.001, start - apex);
  const brake = Math.min(end + hold, end + Math.max(0, s.total - end) * 0.7);
  const t = s.age;
  if (t < wait) return 36 * Math.pow(clamped(t / wait), 1.16);
  if (t < start - lead)
    return 36 + (7 * (t - wait)) / Math.max(0.001, apex - lead);
  if (t < s.wind)
    return (
      43 +
      9 * clamped((t - start + lead) / Math.max(0.001, s.wind - start + lead))
    );
  if (t < end) return 52 + (11 * (t - s.wind)) / (end - s.wind);
  if (t < brake) return 63 + (13 * (t - end)) / Math.max(0.001, brake - end);
  return 76 + 24 * clamped((t - brake) / Math.max(0.001, s.total - brake));
}
function sample(s, index, t) {
  const profile = clips[index];
  const frames = profile[s.style] || profile.cut;
  const ready = profile.cut[0];
  const h = s.action === "attack";
  const heavy = [0, 4, 7].includes(index);
  const root = h ? track(frames, timeMap(s, heavy ? 0.082 : 0.057)) : ready;
  const chest = h ? track(frames, timeMap(s, heavy ? 0.043 : 0.031)) : ready;
  const arm = h ? track(frames, timeMap(s, 0.015)) : ready;
  const edge = h ? track(frames, timeMap(s, 0)) : ready;
  const breath = Math.sin(
    (t * Math.PI * 2) / [5, 4.4, 4.25, 4.75, 4.94, 5.66, 5.9, 5.25][index] +
      index,
  );
  const grip = vec(...arm.slice(1, 4)),
    dir = vec(...edge.slice(4, 7)).normalize();
  // An angular sweep avoids the zero-length direction of opposing endpoints.
  if (h && edge[0] >= 43 && edge[0] <= 63) {
    const strike = frames[11],
      from = edge[0] < 52 ? frames[7] : strike,
      to = edge[0] < 52 ? strike : frames[15];
    const f = (edge[0] - from[0]) / (to[0] - from[0]);
    const a = vec(...from.slice(4, 7)).normalize(),
      b = vec(...to.slice(4, 7)).normalize();
    const rot = new Quaternion().setFromUnitVectors(a, b);
    dir
      .copy(a)
      .applyQuaternion(new Quaternion().slerp(rot, 0.72 * f + 0.28 * ease(f)));
  }
  const moving = Math.min(1, Math.abs(s.speed || 0));
  const walk = moving * Math.sin(s.stride || 0);
  const rest = h ? 0 : 1;
  const y = rest * (breath * 0.01 + walk * 0.016);
  grip.y += y;
  grip.x += rest * (walk * 0.018 + breath * 0.005);
  if (!h) dir.y += breath * 0.01 + walk * 0.028;
  let pitch = chest[7] * (h ? 1.12 : 1),
    yaw = chest[8] * (h ? 1.08 : 1),
    tilt = chest[9] * (h ? 1.15 : 1),
    sink = root[10] * (h ? 1.12 : 1),
    shift = root[11] * (h ? 1.14 : 1);
  if (!h) {
    tilt += breath * 0.39;
    shift += breath * 0.006;
  }
  const ritual = s.victory || 0;
  if (ritual) {
    const v = settle[index],
      finish = ease((ritual - 0.52) / 0.43);
    grip.lerp(vec(...v.slice(0, 3)), finish);
    dir.lerp(vec(...v.slice(3)), finish);
    pitch += Math.sin(ritual * Math.PI) * 7;
  }
  if (!h) yaw = base[index];
  const turn = new Quaternion().setFromEuler(
    new Euler(pitch * rad, yaw * rad, tilt * rad, "YXZ"),
  );
  const hip = new Quaternion().setFromEuler(
    new Euler(
      0.14 * pitch * rad,
      root[8] * 0.64 * rad,
      0.28 * tilt * rad,
      "YXZ",
    ),
  );
  return { grip, dir: dir.normalize(), turn, hip, sink, shift, h: h ? 1 : 0 };
}
export function kata(s, index, t, p, menu) {
  const k = sample(s, index, t);
  if (s.contact && s.age < transition(s.contact.action, s.action)) {
    const old = sample(s.contact, index, s.contact.time ?? t);
    const amount = 1 - ease(s.age / transition(s.contact.action, s.action));
    k.grip.lerp(old.grip, amount);
    k.dir.lerp(old.dir, amount).normalize();
    k.turn.slerp(old.turn, amount);
    k.hip.slerp(old.hip, amount);
    for (const prop of ["sink", "shift", "h"])
      k[prop] += (old[prop] - k[prop]) * amount;
  }
  const spin = new Quaternion().setFromAxisAngle(up, p.spin);
  k.turn.premultiply(spin);
  k.hip.premultiply(spin);
  k.grip.applyQuaternion(spin);
  k.dir.applyQuaternion(spin);
  const bound = s.bound ? ease((s.age - s.bound) / 0.088) : 0;
  const contact =
    s.action === "attack"
      ? 1 - ease((Math.abs(s.age - s.wind) / attackWindow(s).duration) * 1.6)
      : 0;
  // Preserve the actual contact line and the guard recoil. Draw and release
  // keyframes can travel well outside that narrower portion of the swing.
  k.weight = k.h * (1 - bound) * (s.bindCut ? 0 : 1);
  k.contact = contact;
  k.body = k.h * (1 - bound) * (0.84 - 0.56 * contact);
  if (menu) k.body = 0;
  return k;
}
