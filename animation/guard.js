import { ease } from "./profiles.js";
export function guardPose(s, H) {
  // Snappy instant guard snap-up + Sekiro deflect flick impulse on perfect parry
  const block =
    s.action === "block"
      ? ease(s.age / (H ? 0.105 : 0.088)) * ease((s.total - s.age) / 0.175)
      : s.action === "idle"
        ? ease((s.deflect || 0) / 0.19)
        : 0;
  const deflect =
    s.action === "idle" && (s.deflect || 0) > 0
      ? Math.sin(Math.PI * Math.min(1, s.deflect / 0.19))
      : 0;
  const t = s.guardAge ?? 1;
  const recoil =
    (s.guardForce || 0) * ease(t / 0.042) * (1 - ease((t - 0.042) / 0.22));
  const ring = Math.sin(t * 108) * Math.exp(-t * 17) * (s.guardForce || 0);
  return { block, deflect, recoil, ring };
}
