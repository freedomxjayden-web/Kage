import { ease } from "./profiles.js";
export function guardPose(s, H) {
  const block =
    s.action === "block"
      ? ease(s.age / (H ? 0.12 : 0.092)) * ease((s.total - s.age) / 0.19)
      : s.action === "idle"
        ? ease((s.deflect || 0) / 0.19)
        : 0;
  const t = s.guardAge ?? 1;
  const recoil =
    (s.guardForce || 0) * ease(t / 0.05) * (1 - ease((t - 0.05) / 0.2));
  const ring = Math.sin(t * 92) * Math.exp(-t * 19) * (s.guardForce || 0);
  return { block, recoil, ring };
}
