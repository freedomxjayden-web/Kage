// Durations in simulation seconds. The centre of the strike is the combat clock's wind.
export const profiles = [
  // centre, total, evade, arc duration, follow-through, lean, hip, width, stagger
  // Tall, straight-backed, poised & graceful samurai silhouettes (zero cowering hunch or bow-legged squat!)
  [0.62, 1.3, 0.72, 0.18, 0.22, 0.042, 0.854, 0.195, 0.265],
  [0.39, 0.82, 0.48, 0.14, 0.168, 0.032, 0.858, 0.168, 0.255],
  [0.33, 0.71, 0.44, 0.125, 0.155, 0.052, 0.846, 0.175, 0.27],
  [0.535, 1.18, 0.67, 0.175, 0.193, 0.025, 0.864, 0.165, 0.255],
  [0.58, 1.25, 0.65, 0.185, 0.21, 0.038, 0.852, 0.20, 0.268],
  [0.48, 1.03, 0.53, 0.145, 0.176, 0.028, 0.862, 0.162, 0.25],
].map(([wind, total, evade, arc, follow, lean, hip, width, stagger], i) => ({
  size: [1.02, 1, 0.985, 1.03, 1.02, 1.01][i],
  wind,
  recovery: total - wind,
  evade,
  arc,
  follow,
  lean,
  hip,
  width,
  stagger,
}));

export function attackWindow(f) {
  const p = profiles[f.hero ?? f.id];
  const duration =
    p.arc * (f.style === "sweep" ? 1.15 : f.style === "bash" ? 0.84 : 1);
  const half = duration * 0.5;
  return { start: f.wind - half, end: f.wind + half, duration, hold: p.follow };
}
export const ease = (x) => {
  x = Math.max(0, Math.min(1, x));
  return x * x * (3 - 2 * x);
};
// Asymmetric wuxia whip curves (蓄壓凝滯 → 中心瞬爆 → 殘心急剎) — exact 0.50 lock at wind centre & < 45°/frame
export const whipHeavy = (x) => {
  const c = Math.max(0, Math.min(1, x));
  return c < 0.5
    ? 0.5 * (2 * c) ** 1.72
    : 1 - 0.5 * Math.max(0, 2 * (1 - c)) ** 1.88;
};
export const whipLight = (x) => {
  const c = Math.max(0, Math.min(1, x));
  return c < 0.5
    ? 0.5 * (2 * c) ** 1.56
    : 1 - 0.5 * Math.max(0, 2 * (1 - c)) ** 1.78;
};
export const transition = (prev, next) => {
  if (next === "hurt" || next === "dead") return 0.09;
  if (next === "block") return 0.085;
  if (next === "idle") return prev === "hurt" ? 0.175 : 0.18;
  if (prev === "block") return next === "attack" ? 0.08 : 0.1;
  if (prev === "dodge") return 0.082;
  return next === "dodge" ? 0.105 : 0.12;
};
