import { attackWindow } from "./animation/profiles.js";
import { profiles, ease } from "./animation/profiles.js";
import { evade } from "./animation/evade.js";
// Stance targets are in world space. A planted heel does not rotate around the hip.
export function plant(f, dt, scale) {
  const sy = Math.sin(f.yaw),
    cy = Math.cos(f.yaw);
  const moving = Math.hypot(f.vx || 0, f.vz || 0);
  // Crisp deceleration heel-plant pulse when halting locomotion (no ice-skating stops)
  f.justStopped = false;
  if (f.wasMoving > 0.45 && moving <= 0.24 && f.action === "idle") {
    f.stopPlant = 0.18;
    f.justStopped = true;
    f.stopCount = (f.stopCount || 0) + 1;
  }
  f.stopPlant = Math.max(0, (f.stopPlant || 0) - dt);
  f.guardSlide = Math.max(0, (f.guardSlide || 0) - dt);
  f.wasMoving = moving;
  const stance = profiles[f.hero ?? f.id],
    dodge = evade(f);
  const braced =
    f.action === "block"
      ? ease(f.age / 0.125) * ease((f.total - f.age) / 0.19)
      : 0;
  const attack = f.action === "attack",
    back = attack && f.advance < 0;
  const strike = attack ? attackWindow(f) : null;
  const pushOff =
    attack && f.age > f.wind - (f.id ? 0.216 : 0.28) && f.age < f.wind;
  const lunge = attack
    ? ease((f.age - f.wind + 0.25) / 0.14) *
      (1 - ease((f.age - strike.end - strike.hold) / 0.18))
    : 0;
  const targets = [-1, 1].map((sign) => {
    const x =
        sign * (stance.width + braced * 0.037 + dodge.plant * 0.04) * scale,
      z =
        (sign * (stance.stagger + braced * 0.072) +
          (back ? Math.min(0, sign) : Math.max(0, sign)) * lunge * 0.127) *
        scale;
    const lead = attack
      ? Math.min(0.05, Math.max(0, f.wind - f.age), 0.145 / (moving + 0.001))
      : Math.min(0.057, 0.19 / (moving + 0.001));
    return {
      x: f.x + cy * x + sy * z + (f.vx || 0) * lead,
      z: f.z + cy * z - sy * x + (f.vz || 0) * lead,
      y: 0,
      yaw: f.yaw + sign * (sign > 0 ? 0.14 : 0.73),
    };
  });
  if (!f.feet) {
    f.feet = targets;
    f.swingFoot = -1;
    f.lastFoot = 1;
    return;
  }
  const errors = targets.map((t, i) =>
    Math.hypot(t.x - f.feet[i].x, t.z - f.feet[i].z),
  );
  if (f.swingFoot < 0) {
    // Authentic Koryu Okuri-ashi (送足): advancing leads with front foot (1) then immediately pulls rear foot (0);
    // retreating leads with rear foot (0) then immediately pulls front foot (1) — never crossing feet!
    const lead = back ? 0 : 1;
    const plantLead = pushOff && f.stepAttack !== f.attacks;
    const fwdMove = (f.vx || 0) * sy + (f.vz || 0) * cy;
    const okuriLead =
      f.action === "idle" && Math.abs(fwdMove) > 0.14
        ? fwdMove > 0
          ? 1
          : 0
        : -1;
    const i = plantLead
      ? lead
      : okuriLead >= 0 && errors[okuriLead] > 0.115
        ? okuriLead
        : errors[0] > errors[1]
          ? 0
          : 1;
    const followFoot = okuriLead >= 0 ? 1 - okuriLead : 1 - f.lastFoot;
    if (
      plantLead ||
      errors[i] > (braced > 0.1 ? 0.067 : moving > 0.2 ? 0.125 : 0.11) ||
      (okuriLead >= 0 && f.lastFoot === okuriLead && errors[followFoot] > 0.105)
    ) {
      f.swingFoot = plantLead
        ? lead
        : okuriLead >= 0 &&
            f.lastFoot === okuriLead &&
            errors[followFoot] > 0.105
          ? followFoot
          : okuriLead >= 0 && errors[okuriLead] > 0.115
            ? okuriLead
            : errors[1 - f.lastFoot] > 0.165
              ? 1 - f.lastFoot
              : i;
      if (plantLead) f.stepAttack = f.attacks;
      f.stepDuration = plantLead ? Math.max(0.075, f.wind - f.age - 0.061) : 0;
      f.from = { ...f.feet[f.swingFoot] };
      f.progress = 0;
    }
  }
  if (f.swingFoot >= 0) {
    const i = f.swingFoot,
      foot = f.feet[i],
      a = f.from,
      b = targets[i];
    const duration =
      f.stepDuration ||
      (braced
        ? 0.105
        : Math.max(0.068, Math.min(0.184, 0.31 / (moving + 0.1))));
    const t = (f.progress = Math.min(1, f.progress + dt / duration)),
      u = t * t * (3 - 2 * t);
    foot.x = a.x + (b.x - a.x) * u;
    foot.z = a.z + (b.z - a.z) * u;
    // Authentic Koryu Suriashi (摺足): razor-low gliding sole skim while walking, decisive lift on lunges/cuts
    const stepPeak = braced
      ? 0.016
      : attack
        ? Math.min(0.112, 0.056 + moving * 0.014)
        : Math.min(0.032, 0.014 + moving * 0.0065);
    foot.y = t === 1 ? 0 : Math.sin(Math.PI * t) * stepPeak;
    foot.yaw =
      a.yaw + Math.atan2(Math.sin(b.yaw - a.yaw), Math.cos(b.yaw - a.yaw)) * u;
    if (t >= 1) {
      f.swingFoot = -1;
      f.lastFoot = i;
      f.landed = (f.landed || 0) + 1;
    }
  }
  // Break the plant only beyond leg reach, e.g. explosive lunges or knockback.
  for (let i = 0; i < 2; i++) {
    const foot = f.feet[i],
      t = targets[i],
      d = Math.hypot(foot.x - t.x, foot.z - t.z);
    // During a full dash a trailing heel breaks contact and skims above the ground.
    const limit = dodge.burst > 0.05 ? 0.32 : 0.415;
    if (d <= limit && f.swingFoot !== i)
      foot.y = Math.max(0, foot.y - dt * 0.9);
    if (d > limit) {
      if (f.swingFoot !== i) foot.y = Math.min(0.055, (d - limit) * 0.8);
      foot.x += (t.x - foot.x) * (1 - limit / d);
      foot.z += (t.z - foot.z) * (1 - limit / d);
    }
  }
}
export function ankleLocal(f, i, scale, target) {
  const foot = f.feet[i],
    x = foot.x - f.x,
    z = foot.z - f.z,
    c = Math.cos(f.yaw),
    s = Math.sin(f.yaw);
  target.set(
    (x * c - z * s) / scale,
    0.11 + foot.y / scale,
    (x * s + z * c) / scale,
  );
  return foot.yaw - f.yaw;
}
