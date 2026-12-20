import { Vector3 } from "three";
import { attackWindow, ease, whipHeavy, whipLight } from "./profiles.js";
export function phases(f, H) {
  if (f.action !== "attack")
    return {
      swing: 0,
      up: 0,
      pull: 0,
      drive: 0,
      settle: 0,
      shiver: 0,
      poised: 0,
      phase: "",
      hips: 0,
      ribs: 0,
      reach: 0,
      load: 0,
    };
  const { start, end, duration, hold } = attackWindow(f);
  const t = f.age,
    // Pronounced martial-arts anticipation hold ("定勢") right before explosive launch
    top = Math.min(start * 0.28, H ? 0.115 : 0.072);
  const load =
    f.hero === 5 &&
    ((f.style === "bash" && f.contact?.action === "block") ||
      (f.style === "dashCut" && f.contact?.action === "dodge"))
      ? 1
      : ease(t / Math.max(0.04, start - top));
  const settle = ease((t - end - hold) / Math.max(0.04, f.total - end - hold));
  const up = load * (1 - settle);
  const curve = H ? whipHeavy : whipLight;
  // Each channel passes its contact key shortly before the cutting edge (hips -> ribs -> reach -> blade).
  const channel = (lead) => curve((t - start + lead) / (duration + lead * 0.68));
  const hips = channel(H ? 0.074 : 0.056),
    ribs = channel(H ? 0.036 : 0.027),
    reach = channel(H ? 0.015 : 0.011);
  const swing = curve((t - start) / duration);
  const poised =
    t >= start - top && t < start
      ? Math.sin((Math.PI * (t - (start - top))) / Math.max(0.01, top))
      : 0;
  // Subtle blade/wrist inertial brake tremor right as the cut locks into 殘心 hold
  const after = Math.max(0, t - end);
  const shiver =
    t >= end && t < end + hold
      ? Math.sin(56 * after) * Math.exp(-15 * after) * (H ? 0.014 : 0.0065)
      : 0;
  return {
    swing,
    up,
    load,
    poised,
    shiver,
    pull: up * (1 - hips),
    drive: up * hips,
    hips,
    ribs,
    reach,
    settle,
    phase:
      t < start - top
        ? "蓄勢"
        : t < start
          ? "定勢"
          : t < end
            ? "揮刀"
            : t < end + hold
              ? "殘心"
              : "收刀",
  };
}
// Quadratic interpolant passes through the contact key at t=.5.
function arc(a, b, c, t) {
  return a * (1 - t) * (1 - 2 * t) + 4 * t * (1 - t) * b + c * t * (2 * t - 1);
}
const polar = (v) => Math.atan2(Math.hypot(v[0], v[1]), v[2]);
export function swingPath(grip, blade, key, p, hero) {
  const { up, reach, swing, settle } = p;
  const { start, contact, finish, from, to, axial } = key;
  const hand = new Vector3(
    ...start.map((x, i) => arc(x, contact[i], finish[i], reach)),
  );
  if (hero === 2) hand.x += key.name === "reverse" ? -0.105 : 0.112;
  if (hero === 3 || hero === 4) hand.z -= 0.052;
  grip.lerp(hand, up);
  if (hero === 5 && settle) {
    grip.z += up * (1 - up) * 0.66;
    grip.x += up * (1 - up) * 0.36;
  }
  const point = new Vector3(...from);
  if (axial) point.lerp(new Vector3(...to), swing);
  else {
    const angle = -(1 - swing) * polar(from) + swing * polar(to);
    const x = -from[0] * (1 - swing) + to[0] * swing;
    const y = -from[1] * (1 - swing) + to[1] * swing;
    const k = Math.sin(angle) / Math.max(0.01, Math.hypot(x, y));
    point.set(x * k, y * k, Math.cos(angle));
  }
  blade.normalize().lerp(point.normalize(), up);
  // Circumvent the face on return. The drawn sword first clears the hip.
  const opposed = key.name === "dashCut" || key.name === "rising";
  if (hero === 5) {
    blade.x +=
      up * (1 - up) * (key.axial ? 1.5 : key.name === "bash" ? -0.6 : 0.4);
    blade.y += up * (1 - up) * (key.name === "bash" ? 0.15 : 0.45);
  }
  blade.z +=
    up *
    (1 - up) *
    (hero === 5
      ? settle
        ? 0.85
        : key.name === "bash"
          ? 0
          : 1.45
      : opposed
        ? 2.9
        : settle
          ? 1.8
          : 1.56);
}
