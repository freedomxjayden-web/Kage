import { settings } from "./tuning.js";
import { Vector3 } from "three";
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const delta = (x) => Math.atan2(Math.sin(x), Math.cos(x));
const ease = (rate, dt) => 1 - Math.exp(-rate * dt);
export function director(camera) {
  let axis = 0,
    centre = new Vector3(),
    distance = 6,
    side = 1,
    roll = 0,
    closer = 0,
    shoulder = 0,
    shot = 0,
    actor = 1,
    turn = 0,
    tension = 0,
    intro = 0,
    killOrbit = 0,
    killSign = 1;
  const reduced = globalThis.matchMedia?.(
    "(prefers-reduced-motion: reduce)",
  ).matches;
  function reset(standoff = false) {
    axis = 0;
    centre.set(0, 1.06, 0);
    distance = 4.6;
    side = 1;
    roll = closer = shoulder = shot = turn = tension = killOrbit = 0;
    intro = standoff && !reduced && !settings.steady ? 1 : 0;
  }
  function event(kind, f, b) {
    if (reduced || settings.steady) return;
    if (["parry", "clash", "guardBreak", "guard"].includes(kind)) {
      roll =
        (f.slot ? 1 : -1) *
        (kind === "guard"
          ? 0.014
          : kind === "guardBreak"
            ? 0.068
            : kind === "parry"
              ? 0.048
              : 0.04);
      if (kind !== "guard")
        closer = Math.max(
          closer,
          kind === "guardBreak" ? 0.12 : kind === "parry" ? 0.09 : 0.075,
        );
    }
    if (kind === "trickStep") {
      roll = (f.slot ? 1 : -1) * 0.056;
      turn += (f.slot ? -1 : 1) * 0.24;
      closer = Math.max(closer, 0.07);
    }
    if (kind === "launch") {
      roll = (f.slot ? -1 : 1) * 0.045;
      closer = Math.max(closer, 0.082);
    }
    if (kind === "deathblowStart" || kind === "deathblowHit") {
      shot = 1.05;
      actor = (f.slot ? -1 : 1) * side;
      roll = (f.slot ? 1 : -1) * (kind === "deathblowStart" ? 0.095 : -0.07);
      closer = Math.max(closer, kind === "deathblowStart" ? 0.16 : 0.11);
      killOrbit = Math.max(killOrbit, 0.95);
      killSign = f.slot ? -1 : 1;
    }
    if (kind === "bossPhase2") {
      shot = 1.1;
      actor = -side;
      roll = -0.068;
      closer = Math.min(closer, 0.02);
    }
    if (kind === "ultimateStart" || kind === "judgementStart") {
      shot = 0.85;
      actor = (f.slot ? -1 : 1) * side;
      roll = (f.slot ? 1 : -1) * 0.088;
      closer = Math.max(closer, 0.145);
    }
    if (kind === "ultimateBurst" || kind === "judgementShatter") {
      roll = (f.slot ? -1 : 1) * 0.064;
      closer = Math.min(closer, 0.03);
    }
    if (kind === "hit" && (f.style === "finisher" || f.style === "spinSlash")) {
      roll = (f.slot ? 1 : -1) * 0.042;
      closer = Math.max(closer, 0.074);
    }
    if (kind === "release" || (kind === "hit" && !b.hp)) {
      shot = kind === "release" ? 0.62 : 1.15;
      actor = (f.slot ? -1 : 1) * side;
      closer = Math.max(closer, kind === "release" ? 0.095 : 0.13);
      if (kind === "hit" && !b.hp) {
        killOrbit = 1.4;
        killSign = f.slot ? -1 : 1;
      }
    }
  }
  // Keep the action line continuous across ±π. A close passing dodge lets
  // the fighters cross the screen instead of whipping the camera 180 degrees.
  function update(g, dt, aspect, pulse = { x: 0, y: 0, punch: 0 }) {
    const { p, e } = g,
      dx = e.x - p.x,
      dz = e.z - p.z,
      gap = Math.hypot(dx, dz);
    const line = Math.atan2(dz, dx);
    let error = delta(line - axis - (side < 0 ? Math.PI : 0));
    const crossing = p.passing || e.passing;
    if (Math.abs(error) > 1.64) {
      side = -side;
      error = delta(line - axis - (side < 0 ? Math.PI : 0));
    }
    const limit = crossing ? 0.27 : 2.75;
    axis += clamp(error * ease(6.6, dt), -dt * limit, dt * limit);
    turn += (clamp(error, -0.6, 0.6) - turn) * ease(4, dt);
    shot = Math.max(0, shot - dt);
    shoulder +=
      ((shot > 0 ? actor : 0) - shoulder) * ease(shot > 0 ? 9 : 5.5, dt);
    closer *= Math.exp(-dt * 4.6);
    roll *= Math.exp(-dt * 5.6);
    intro = Math.max(0, intro - dt * 0.92);
    const introEase = intro * intro * (3 - 2 * intro);
    if (killOrbit > 0) killOrbit = Math.max(0, killOrbit - dt);
    const killSweep =
      killOrbit > 0
        ? killSign * (1 - killOrbit / 1.4) * 0.42 * (reduced || settings.steady ? 0 : 1)
        : 0;
    // Ghost-of-Tsushima standoff tension: lower angle & subtly tighten lens inside lethal blade range
    const poised =
      (p.hero === 5 && p.still >= 0.45) ||
      (e.hero === 5 && e.still >= 0.45) ||
      (p.action === "attack" && p.age < p.wind) ||
      (e.action === "attack" && e.age < e.wind);
    const desiredTension =
      p.hp && e.hp
        ? clamp((2.75 - gap) / 1.3, 0, 1) * (poised ? 1 : 0.72)
        : 0;
    tension += (desiredTension - tension) * ease(4.2, dt);
    const angle =
      axis +
      0.24 * (1 - Math.abs(shoulder)) +
      shoulder * (gap < 1.55 ? 0.81 : 1.01) +
      turn * 0.18 +
      introEase * 0.28 +
      killSweep;
    const ar = Math.max(0.27, aspect),
      relative = line - angle;
    const lateral = gap * Math.abs(Math.cos(relative)),
      depth = gap * Math.abs(Math.sin(relative));
    const airMax = Math.max(p.airY || 0, e.airY || 0);
    const highGuard=[p,e].some(f=>f.hero===0||f.hero===4);
    const bossExtra = Math.max(0, (e.bossScale || 1) - 1);
    const tilt =
      0.035 -
      (reduced || settings.steady
        ? 0
        : 0.022 * tension + 0.036 * introEase + airMax * 0.045 + bossExtra * 0.055 + (killOrbit > 0 ? 0.026 : 0)) +
      0.032 * Math.abs(shoulder) +
      0.03 * turn;
    const fov = ar < 1 ? 41 : 35;
    const tan = Math.tan((fov * Math.PI) / 360);
    // ~26% tighter heroic cinema close-up framing (auto-expands cleanly for 1.82× Giant Oni Boss!)
    const fit =
      (lateral + (ar < 1 ? 2.04 : 1.88) + bossExtra * 1.15) / (2 * tan * ar) +
      depth * 0.44;
    const target = Math.max(
      fit,
      ((highGuard?3.64:3.07) - 0.34 * Math.abs(shoulder) + airMax * 0.85 + bossExtra * 1.45) /
        (2 * tan) +
        depth * 0.36,
    );
    distance += (target - distance) * ease(target > distance ? 10 : 5.2, dt);
    const radius = Math.max(
      distance,
      fit * 0.99,
      (2.68 + airMax * 0.72 + bossExtra * 1.25) / (2 * tan) + depth * 0.3,
    );
    const k = ease(13, dt);
    centre.x += ((p.x + e.x) / 2 - centre.x) * k;
    centre.z += ((p.z + e.z) / 2 - centre.z) * k;
    centre.y +=
      ((highGuard?1.32:1.08) +
        airMax * 0.46 +
        bossExtra * 0.56 +
        Math.abs(shoulder) * 0.1 -
        centre.y) *
      k;
    const aim = centre.clone();
    aim.x += pulse.x * Math.cos(angle);
    aim.z += pulse.x * Math.sin(angle);
    aim.y += pulse.y;
    camera.position.set(
      aim.x - radius * Math.sin(angle) * Math.cos(tilt),
      aim.y + radius * Math.sin(tilt),
      aim.z + radius * Math.cos(angle) * Math.cos(tilt),
    );
    camera.fov =
      reduced || settings.steady
        ? fov
        : fov -
          clamp(
            fov * closer + pulse.punch + tension * 1.65 + introEase * 1.8,
            -0.85,
            shot>0?4.8:2.65,
          );
    camera.aspect = aspect;
    camera.lookAt(aim);
    camera.rotateZ(reduced || settings.steady ? 0 : roll*.58);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
  }
  return {
    reset,
    event,
    update,
    get side() {
      return side;
    },
  };
}
