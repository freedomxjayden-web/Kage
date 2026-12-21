import { Vector3 } from "three";

const rad = Math.PI / 180;
const vec = (a) => new Vector3(...a);
// Local +Z faces the rival. The right side of the weapon plane is -X.
// Grip centre, tip direction and axial roll. Keep the blade outside the face.
// Authentic Koryu Five Kamae (古流五構):
// 0 赤鬼: Jōdan-no-kamae (上段火構) | 1 雪月: Chūdan Seigan (中段青眼構) | 2 影鴉: Waki-gamae (脇構藏鋒)
// 3 白鶴: Chūdan Yari (長槍鎖喉構) | 4 不動: Hassō-no-kamae (八相橫截構) | 5 無心: Sheathed Iai (左腰真納刀構)
// Expansive, upright, graceful Swordmaster Kamae (挺拔從容、大開大闔、零縮手縮腳!)
const ready = [
  [[-0.26, 1.44, 0.44], [-0.22, 0.74, 0.64], 0.28], // 0 赤鬼: towering proud warlord Jōdan
  [[-0.12, 1.03, 0.47], [0.16, 0.22, 0.96], 0.08], // 1 雪月: poised serene flowing Ronin blade
  [[0.38, 1.0, 0.48], [0.51, 0.22, 0.83], 0.68], // 2 影鴉: sleek open assassin poise
  [[-0.22, 1.06, 0.34], [0.18, 0.34, 0.92], 0.14], // 3 白鶴: tall aristocratic silver lancer
  [[-0.28, 1.15, 0.4], [0.62, 0.56, 0.55], 0.65], // 4 不動: dignified open temple-guardian Hassō
  [[0.25, 0.97, 0.42], [0.22, -0.26, -0.94], 0.38], // 5 無心: Vergil upright serene Iaido poise
];
export function stance(hero, breath, sway, charge, menu) {
  const [hand, tip, roll] = ready[hero],
    grip = vec(hand),
    blade = vec(tip);
  if (menu) {
    if (hero === 0) {
      grip.set(-0.28, 1.44, 0.41);
      blade.set(-0.36, 0.72, 0.59);
    } else if (hero === 1) {
      grip.set(-0.14, 0.98, 0.45);
      blade.set(0.42, -0.06, 0.9);
    } else if (hero === 2) {
      grip.set(0.36, 0.95, 0.45);
      blade.set(0.68, 0.1, 0.73);
    } else if (hero === 3) {
      grip.set(-0.22, 1.05, 0.32);
      blade.set(0.28, 0.42, 0.86);
    } else if (hero === 4) {
      grip.set(-0.28, 1.13, 0.39);
      blade.set(0.66, 0.54, 0.52);
    } else if (hero === 5) {
      grip.set(0.26, 0.95, 0.41);
      blade.set(0.26, -0.3, -0.92);
    }
  }
  grip.y += breath * 0.76 - charge * 0.025;
  grip.z += sway * 0.5 + (hero === 5 ? charge * 0.032 : -charge * 0.02);
  grip.x += sway * 0.25 - (hero === 5 ? 0 : charge * 0.024);
  blade.y += breath * 0.28;
  return { grip, blade, roll };
}
// Three grip keys in metres, then backswing and exit directions, edge roll
// around the handle, and chest heading in degrees. Contact is at local +Z.
const cuts = {
  diagonal: [
    [-0.385, 1.55, 0.25],
    [0.02, 1.22, 0.87],
    [0.38, 0.904, 0.53],
    [-0.68, 0.67, -0.41],
    [0.75, -0.35, 0.54],
    0.85,
    [-66, -4, 48],
  ],
  reverse: [
    [0.416, 1.245, 0.26],
    [0, 1.135, 0.88],
    [-0.39, 1.04, 0.53],
    [0.89, 0.14, -0.43],
    [-0.94, -0.085, 0.34],
    -1.47,
    [57, 3, -61],
  ],
  rising: [
    [-0.42, 0.87, 0.31],
    [0.02, 1.035, 0.87],
    [0.315, 1.54, 0.42],
    [-0.87, -0.27, -0.36],
    [0.54, 0.79, 0.32],
    2.52,
    [-65, -6, 51],
  ],
  cleave: [
    [-0.26, 1.715, 0.295],
    [0.016, 1.14, 0.78],
    [0.225, 0.865, 0.585],
    [-0.35, 0.79, -0.54],
    [0.24, -0.38, 0.91],
    0.415,
    [-52, -2, 36],
  ],
  sweep: [
    [-0.44, 1.128, 0.24],
    [0, 1.04, 0.87],
    [0.43, 0.961, 0.46],
    [-0.91, 0.11, -0.43],
    [0.946, -0.105, 0.3],
    1.47,
    [-69, -4, 55],
  ],
  retreat: [
    [0.41, 1.41, 0.27],
    [0, 1.176, 0.83],
    [-0.36, 0.972, 0.49],
    [0.823, 0.431, -0.3],
    [-0.86, -0.26, 0.48],
    -1.07,
    [52, 2, -56],
  ],
  draw: [
    [-0.35, 0.91, 0.22],
    [0.04, 1.037, 0.8],
    [0.44, 1.22, 0.43],
    [-0.76, -0.12, -0.65],
    [0.943, 0.2, 0.27],
    1.82,
    [-58, 1, 54],
  ],
  dashCut: [
    [-0.405, 0.815, 0.27],
    [0.045, 0.982, 0.876],
    [0.35, 1.376, 0.5],
    [-0.89, -0.29, -0.315],
    [0.795, 0.52, 0.33],
    2.16,
    [-62, -3, 55],
  ],
  bash: [
    [-0.25, 1.0, 0.27],
    [0.04, 1.04, 0.88],
    [0.19, 1.02, 0.78],
    [-0.89, 0.25, 0.3],
    [0.82, 0.06, 0.58],
    1.48,
    [-48, 2, 28],
  ],
  thrust: [
    [-0.32, 1.126, 0.245],
    [0.02, 1.12, 0.94],
    [0.065, 1.086, 0.88],
    [0.12, 0.083, 0.99],
    [0.035, -0.014, 1],
    0.14,
    [-58, -12, -5],
  ],
  spear: [
    [-0.3, 1.055, 0.17],
    [0.02, 1.115, 0.85],
    [0.055, 1.132, 0.81],
    [0.074, 0.153, 0.985],
    [0.01, 0.038, 1],
    0.21,
    [-64, -26, -17],
  ],
  // Per-school dramatic signature cuts (wider silhouettes & zero clone combos)
  overhead: [
    [-0.36, 1.71, 0.25],
    [0.04, 1.15, 0.85],
    [0.36, 0.82, 0.56],
    [-0.58, 0.74, -0.44],
    [0.64, -0.36, 0.68],
    0.66,
    [-72, -4, 56],
  ],
  lowSweep: [
    [-0.43, 0.86, 0.29],
    [0.03, 1.07, 0.88],
    [0.37, 1.44, 0.46],
    [-0.88, -0.26, -0.34],
    [0.72, 0.62, 0.36],
    2.24,
    [-70, -4, 60],
  ],
  twinCross: [
    [-0.43, 1.34, 0.27],
    [0.02, 1.02, 0.88],
    [0.41, 0.84, 0.5],
    [-0.82, 0.48, -0.32],
    [0.86, -0.3, 0.44],
    1.08,
    [-70, 0, 62],
  ],
  spearLow: [
    [-0.34, 0.93, 0.19],
    [0.03, 1.14, 0.86],
    [0.09, 1.24, 0.78],
    [0.14, -0.06, 0.98],
    [0.03, 0.16, 0.98],
    -0.24,
    [-68, -22, -6],
  ],
  spearHigh: [
    [-0.32, 1.22, 0.16],
    [0.02, 1.08, 0.9],
    [0.06, 1.04, 0.83],
    [0.06, 0.22, 0.97],
    [0, -0.04, 1],
    0.18,
    [-72, -26, -14],
  ],
  halberdArc: [
    [-0.45, 1.18, 0.24],
    [0, 1.04, 0.88],
    [0.45, 0.92, 0.45],
    [-0.92, 0.16, -0.42],
    [0.95, -0.14, 0.3],
    1.44,
    [-76, -5, 64],
  ],
  iaiReverse: [
    [0.43, 1.04, 0.26],
    [0, 1.08, 0.88],
    [-0.4, 1.14, 0.56],
    [0.91, 0.04, -0.4],
    [-0.94, 0.08, 0.34],
    -1.56,
    [66, 2, -64],
  ],
  // DMC / Nioh stylish aerial & whirlwind signatures
  launcher: [
    [-0.39, 0.78, 0.34],
    [0.03, 1.18, 0.86],
    [0.24, 1.66, 0.44],
    [-0.84, -0.42, -0.34],
    [0.42, 0.88, 0.26],
    2.62,
    [-68, -6, 48],
  ],
  airCut: [
    [-0.4, 1.48, 0.28],
    [0.02, 1.18, 0.9],
    [0.36, 0.88, 0.54],
    [-0.78, 0.58, -0.34],
    [0.82, -0.38, 0.46],
    0.96,
    [-72, -4, 58],
  ],
  spinSlash: [
    [-0.44, 1.14, 0.26],
    [0, 1.08, 0.9],
    [0.44, 1.06, 0.52],
    [-0.93, 0.14, -0.34],
    [0.94, -0.1, 0.32],
    1.54,
    [-74, -4, 62],
  ],
};
const sequence = [
  ["overhead", "reverse", "rising", "cleave"], // 0 赤鬼: 霸道重劈 → 反手巨掃 → 撩地上挑 → 破月裂空
  ["diagonal", "lowSweep", "reverse", "dashCut"], // 1 雪月: 疾風斜斬 → 貼地掠挑 → 迴風反斷 → 燕返
  ["twinCross", "reverse", "dashCut", "sweep"], // 2 影鴉: 雙牙斜剪 → 暗影反挑 → 飛羽突掠 → 雙星橫絞
  ["spear", "spearLow", "spearHigh", "spearHigh"], // 3 白鶴: 中門直點 → 遊龍下挑 → 鶴唳穿雲 (純槍法)
  ["halberdArc", "reverse", "sweep", "cleave"], // 4 不動: 山嵐大橫掃 → 迴風反斬 → 八方風 → 斷岳重劈
  ["draw", "iaiReverse", "rising", "draw"], // 5 無心: 居合一閃 → 反手一字橫斷 → 夢斷上挑 → 寂光一閃
];
const ultSeq = [
  "cleave",
  "spinSlash",
  "twinCross",
  "spearHigh",
  "halberdArc",
  "draw",
];
export function keyPose(hero, style) {
  if (style === "deathblow") {
    const name = hero === 3 ? "spearHigh" : hero === 5 ? "draw" : "cleave";
    const [start, contact, finish, from, to, roll, yaw] = cuts[name];
    return {
      name,
      start,
      contact,
      finish,
      from,
      to,
      roll,
      yaw,
      axial: name === "spearHigh",
      rise: false,
    };
  }
  if (style === "ultimate") {
    const name = ultSeq[hero] || "cleave";
    const [start, contact, finish, from, to, roll, yaw] = cuts[name];
    const axial = name === "spearHigh";
    return { name, start, contact, finish, from, to, roll, yaw, axial, rise: false };
  }
  const n = ["cut", "follow", "finisher", "special"].indexOf(style);
  const name =
    hero === 3 && style === "retreat"
      ? "sweep"
      : n < 0
        ? style
        : sequence[hero][n];
  const [start, contact, finish, from, to, roll, yaw] =
    cuts[name] || cuts.diagonal;
  const axial =
    name === "thrust" ||
    name === "spear" ||
    name === "spearLow" ||
    name === "spearHigh";
  const rise =
    name === "rising" ||
    name === "dashCut" ||
    name === "lowSweep" ||
    name === "launcher";
  return { name, start, contact, finish, from, to, roll, yaw, axial, rise };
}
// Dramatic wuxia C-coil at anticipation ("定勢") -> surging forward S-lunge on contact -> poised 殘心 counterbalance.
// Pelvis and ribs cross the centre line at separate times for whip torque.
export function actionLine(p, key, hero, menu) {
  const { hips, ribs, up, poised = 0 } = p;
  const [a, b, c] = key.yaw,
    side = a < 0 ? 1 : -1;
  const neutral = menu ? 26 : [-43, -46, -42, -47, -41, -46][hero];
  const at = (x, u, v, w) =>
    x < 0.5 ? u + (v - u) * (2 * x) : v + (w - v) * (2 * x - 1);
  const chest = neutral * (1 - up) + at(ribs, a, b, c) * up;
  const pelvis =
    neutral * 0.63 * (1 - up) + at(hips, a * 0.54, b * 0.52, c * 0.62) * up;
  const h = key.axial ? 1 : key.rise ? 0.8 : 0.94;
  return {
    pelvisYaw: pelvis * rad,
    twist: (chest - pelvis) * rad,
    lean:
      up *
      rad *
      at(ribs, key.rise ? 9.5 : -10.5, 24.5 * h, key.rise ? -4 : 13.5 * h),
    tilt: side * up * rad * at(ribs, 13.5, -7, -16.5),
    lateral: side * up * at(hips, -0.072, 0.044, 0.092),
    shift: up * at(hips, -0.155, key.axial ? 0.245 : 0.192, 0.118),
    sink:
      up *
        at(
          hips,
          key.rise ? 0.215 : 0.142,
          0.185,
          key.rise ? 0.048 : 0.14,
        ) +
      poised * 0.042,
    shoulderDrive: side * up * at(ribs, -0.152, 0.125, 0.092),
  };
}
