import { ease } from "./profiles.js";
// Asymmetric take-off and brake. Integrate distance, including a shortened perfect step.
export function travel(u) {
  const t = Math.max(0, Math.min(1, (u - 0.095) / 0.79));
  return 1 - (1 - t) ** 3 * (1 + 3 * t);
}
export function evade(s) {
  const u = s.action === "dodge" ? s.age / s.w.evade : 0;
  const plant = ease(u / 0.18) * (1 - ease((u - 0.64) / 0.36));
  const burst = ease((u - 0.065) / 0.25) * (1 - ease((u - 0.46) / 0.39));
  const land = ease((u - 0.58) / 0.18) * (1 - ease((u - 0.76) / 0.24));
  const light = s.id === 1;
  // Project world velocity back into the fighter's frame as a passing step turns.
  const mag = Math.hypot(s.vx || 0, s.vz || 0);
  const angle = s.yaw || 0;
  const x =
    s.passing && mag > 0.05
      ? (s.vx * Math.cos(angle) - s.vz * Math.sin(angle)) / mag
      : -(s.dz || 0);
  const z =
    s.passing && mag > 0.05
      ? (s.vx * Math.sin(angle) + s.vz * Math.cos(angle)) / mag
      : s.dx || 0;
  return {
    plant,
    burst,
    land,
    x,
    z,
    lean: burst * z * (light ? 0.47 : 0.31),
    tilt: -burst * x * (light ? 0.49 : 0.34),
    drop: (light ? 0.165 : 0.122) * (plant - 0.38 * burst + 0.48 * land),
  };
}
