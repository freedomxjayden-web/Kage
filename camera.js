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
    turn = 0;
  const reduced = globalThis.matchMedia?.(
    "(prefers-reduced-motion: reduce)",
  ).matches;
  function reset() {
    axis = 0;
    centre.set(0, 1, 0);
    distance = 6;
    side = 1;
    roll = closer = shoulder = shot = turn = 0;
  }
  function event(kind, f, b) {
    if (reduced || settings.steady) return;
    if (kind === "parry" || kind === "clash" || kind === "guardBreak") {
      roll =
        (f.slot ? 1 : -1) *
        (kind === "guardBreak" ? 0.078 : kind === "parry" ? 0.062 : 0.052);
      closer =
        kind === "guardBreak" ? 0.155 : kind === "parry" ? 0.135 : 0.115;
    }
    if (kind === "hit" && f.style === "finisher") {
      roll = (f.slot ? 1 : -1) * 0.045;
      closer = Math.max(closer, 0.11);
    }
    if (kind === "release" || (kind === "hit" && !b.hp)) {
      shot = kind === "release" ? 0.58 : 0.98;
      actor = (f.slot ? -1 : 1) * side;
      closer = 0.125;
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
    closer *= Math.exp(-dt * 5);
    roll *= Math.exp(-dt * 6);
    const angle =
      axis +
      0.39 * (1 - Math.abs(shoulder)) +
      shoulder * (gap < 1.55 ? 0.81 : 1.01) +
      turn * 0.18;
    const ar = Math.max(0.27, aspect),
      relative = line - angle;
    const lateral = gap * Math.abs(Math.cos(relative)),
      depth = gap * Math.abs(Math.sin(relative));
    const tilt = 0.105 + 0.04 * Math.abs(shoulder) + 0.038 * turn;
    const fov = ar < 1 ? 41 : 35;
    const tan = Math.tan((fov * Math.PI) / 360);
    const fit =
      (lateral + (ar < 1 ? 2.15 : 1.68)) / (2 * tan * ar) + depth * 0.48;
    const target = Math.max(
      fit,
      (3.76 - 0.7 * Math.abs(shoulder)) / (2 * tan) + depth * 0.39,
    );
    distance += (target - distance) * ease(target > distance ? 10 : 4.8, dt);
    const radius = Math.max(
      distance,
      fit * 0.94,
      3.05 / (2 * tan) + depth * 0.31,
    );
    const k = ease(13, dt);
    centre.x += ((p.x + e.x) / 2 - centre.x) * k;
    centre.z += ((p.z + e.z) / 2 - centre.z) * k;
    centre.y = 1.16 + Math.abs(shoulder) * 0.14;
    const aim = centre.clone();
    aim.x += pulse.x * Math.cos(angle);
    aim.z += pulse.x * Math.sin(angle);
    aim.y += pulse.y;
    camera.position.set(
      aim.x - radius * Math.sin(angle) * Math.cos(tilt),
      aim.y + radius * Math.sin(tilt),
      aim.z + radius * Math.cos(angle) * Math.cos(tilt),
    );
    camera.fov = fov * (1 - closer - pulse.punch);
    camera.aspect = aspect;
    camera.lookAt(aim);
    camera.rotateZ(roll);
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
