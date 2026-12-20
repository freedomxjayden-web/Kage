import { ease } from "./profiles.js";
// Explosive front-loaded samurai take-off & grounded heel brake.
export function travel(u) {
  const t = Math.max(0, Math.min(1, (u - 0.062) / 0.81));
  return 1 - (1 - t) ** 3 * (1 + 2.65 * t);
}
export function evade(s) {
  const u = s.action === "dodge" ? s.age / s.w.evade : 0;
  const plant = ease(u / 0.14) * (1 - ease((u - 0.66) / 0.34));
  const burst = ease((u - 0.04) / 0.21) * (1 - ease((u - 0.45) / 0.4));
  const land = ease((u - 0.56) / 0.17) * (1 - ease((u - 0.74) / 0.26));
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
  // Distinct 4-way dodge kinetics: aerodynamic forward lunge, crisp back-hop, banking side-slip, passing flank twist
  const backHop = z < -0.35 ? -z : 0;
  const fwdDash = z > 0.35 ? z : 0;
  const passingTwist = s.passing ? burst * x * (light ? 0.44 : 0.32) : 0;
  return {
    plant,
    burst,
    land,
    x,
    z,
    fwdDash,
    backHop,
    passingTwist,
    lean:
      burst *
      (fwdDash * (light ? 0.52 : 0.36) -
        backHop * (light ? 0.24 : 0.18) +
        (1 - fwdDash - backHop) * z * (light ? 0.42 : 0.28)),
    tilt: -burst * x * (light ? 0.56 : 0.39),
    drop:
      (light ? 0.178 : 0.132) *
      (plant * (1 + fwdDash * 0.25 - backHop * 0.22) -
        0.34 * burst +
        0.52 * land),
  };
}
