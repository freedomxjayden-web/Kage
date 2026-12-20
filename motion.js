import { Vector3, Quaternion } from "three";
const { sin, cos, PI, exp, abs } = Math;
const V = (...a) => new Vector3(...a);
const clamp = (x) => Math.min(1, Math.max(0, x));
const smooth = (x) => clamp(x) ** 2 * (3 - 2 * clamp(x));

// 3-Stage Wuxia Motion Physics Curves (蓄勢壓縮 -> 爆發大弧 -> 殘心定格):
// Heavy (赤鬼/白鶴/不動): coils deep with anticipation hold, then explodes with colossal weight
const snapHeavy = (x) => {
  const c = clamp(x);
  if (c < 0.42) return (c / 0.42) ** 3.4 * 0.1;
  return 0.1 + (1 - (1 - (c - 0.42) / 0.58) ** 4.0) * 0.9;
};
// Light (雪月/影鴉/無心): tight anticipation coil, then blinding whip-snap acceleration
const snapLight = (x) => {
  const c = clamp(x);
  if (c < 0.26) return (c / 0.26) ** 2.4 * 0.14;
  return 0.14 + (1 - (1 - (c - 0.26) / 0.74) ** 3.1) * 0.86;
};

export function phases(f, H) {
  if (f.action !== "attack")
    return {
      swing: 0,
      up: 0,
      pull: 0,
      drive: 0,
      settle: 0,
      shiver: 0,
      phase: "",
    };
  const before = H ? 0.128 : 0.092,
    after = H ? 0.082 : 0.056;
  const at = f.age - f.wind,
    start = f.wind - before;
  const raw = clamp((at + before) / (before + after));
  const swing = H ? snapHeavy(raw) : snapLight(raw);
  // Heavy weapons linger with grounded weight; light katana resets cleanly for fluid combos
  const hold = H ? 0.21 : 0.095;
  const settle = smooth((at - hold) / Math.max(0.05, f.total - f.wind - hold));
  const up = smooth(f.age / Math.max(0.04, start)) * (1 - settle);
  const pull = up * (1 - smooth(raw * (H ? 1.65 : 1.85))),
    drive = up * smooth(raw * (H ? 1.48 : 1.65));
  const tail = Math.max(0, at - after);
  return {
    swing,
    up,
    settle,
    pull,
    drive,
    shiver: sin(86 * tail) * exp(-13 * tail) * drive * (H ? 1.55 : 0.38),
    phase: at < -before ? "蓄勢" : at < after ? "揮刀" : "殘心",
  };
}

export function motion(t, s, H, menu, stride, hero = s.hero ?? (H ? 0 : 1)) {
  const {
    action = "",
    age = 0,
    total = 1,
    style = "",
    speed = 0,
    hp = 120,
  } = s;
  const { up, pull, drive, swing, shiver, settle } = phases(s, H);
  const a = age / (total || 1),
    fatigue = clamp((45 - hp) / 38) * (1 - up);
  // 無心 (hero 5) stays eerily still while charging iai draw; 赤鬼/不動 breathe deep & heavy
  const calm = hero === 5 ? 0.32 : 1;
  const breath =
    sin(t * (H ? 1.65 : hero === 2 ? 3.4 : 2.85) + fatigue * sin(t)) *
    ((H ? 0.013 : 0.007) + 0.005 * fatigue) *
    calm;
  const sway =
    sin(t * (H ? 1.22 : hero === 2 ? 2.65 : 2.05)) *
    (H ? 0.01 : 0.007) *
    calm;
  const walk = Math.min(1, abs(speed) * 0.6);
  const block =
    action === "block"
      ? smooth(age / (H ? 0.062 : 0.045)) * smooth((total - age) / 0.12)
      : action === "idle"
        ? smooth((s.deflect || 0) / 0.19)
        : 0;
  const dodge = action === "dodge" ? sin(PI * a) : 0;
  const hurt = action === "hurt" ? sin(PI * Math.sqrt(a)) : 0;
  const hitPart = s.hitPart || "";
  const headHit = hitPart === "頭部" ? hurt : 0;
  const guardBroken = hitPart === "破防" ? hurt : 0;
  const armHit = hitPart === "上臂" || hitPart === "前臂" ? hurt : 0;
  const legHit = hitPart === "大腿" || hitPart === "小腿" ? hurt : 0;
  const stagger =
    hurt * (s.recoilX || 0) * 2.2 +
    hurt * sin(a * PI * 2.5) +
    fatigue * 0.22 * sin(t * 4);
  const dead = action === "dead" ? smooth(age / 0.72) : 0;
  const lowThrust =
    action === "attack" &&
    ((!H && style === "thrust") || style === "dashCut" || style === "bash")
      ? drive
      : 0;
  const heavyFin =
    action === "attack" && (style === "finisher" || style === "special")
      ? 1
      : 0;
  // 無心 (hero 5) Iaido stillness charge: sinks into razor-coiled sheath crouch as still -> 0.5s
  const iaiCharge =
    hero === 5 && action === "idle" && !menu
      ? smooth(clamp((s.still || 0) / 0.48))
      : 0;
  // Grounded martial-arts vertical leap (微躍砸地 / 飛燕反斬 / 旋風跳斬 / 回馬跳步)
  let lift = 0;
  if (action === "attack") {
    const leapArc = sin(PI * swing) * up;
    if (style === "dashCut") lift = 0.09 * leapArc;
    else if (hero === 0 && style === "special") lift = 0.24 * leapArc;
    else if (hero === 0 && style === "finisher") lift = 0.14 * leapArc;
    else if (hero === 1 && style === "special") lift = 0.16 * leapArc;
    else if (hero === 2 && (style === "finisher" || style === "special"))
      lift = 0.15 * leapArc;
    else if (hero === 3 && style === "retreat") lift = 0.12 * leapArc;
    else if (hero === 4 && style === "special") lift = 0.1 * leapArc;
  } else if (action === "dodge" && hero === 3) {
    lift = 0.08 * dodge;
  }
  // Dramatic full-body wuxia spin on signature whirlwind finishers (keeps blade facing > 0)
  let spin = 0;
  if (action === "attack") {
    if (hero === 4 && style === "finisher") spin = 2 * PI * swing * up;
    else if (hero === 2 && style === "finisher") spin = 2 * PI * swing * up;
  }

  // Per-hero base athletic posture (6 distinct silhouettes & center-of-gravity profiles):
  // 0 赤鬼: towering heavy lean | 1 雪月: agile mid-low crouch | 2 影鴉: ultra-low predatory shinobi crouch
  // 3 白鶴: tall noble upright spearman | 4 不動: rooted sumo horse stance | 5 無心: serene upright iaido stillness
  const baseLean = [0.09, 0.16, 0.25, 0.06, 0.1, 0.06][hero] ?? 0.1;
  const baseHip = [0.785, 0.74, 0.685, 0.785, 0.742, 0.785][hero] ?? 0.77;
  const baseYaw = menu
    ? [0.26, 0.56, 0.34, 0.42, 0.2, 0.52][hero] ?? 0.35
    : [-0.14, -0.5, -0.34, -0.44, -0.2, -0.44][hero] ?? -0.25;

  const lean =
    baseLean +
    iaiCharge * 0.18 +
    fatigue * 0.1 +
    breath * 0.52 +
    drive * (H ? 0.45 + heavyFin * 0.08 : 0.32 + heavyFin * 0.1) +
    lowThrust * 0.2 +
    (hero === 3 && action === "attack" && (style === "thrust" || style === "special")
      ? drive * 0.24
      : 0) -
    pull * (H ? 0.28 + heavyFin * 0.08 : 0.16 + heavyFin * 0.06) +
    0.028 * shiver +
    dodge * (hero === 2 ? 0.52 : hero === 1 ? 0.44 : hero === 5 ? 0.24 : H ? 0.26 : 0.36) +
    block * (H ? 0.18 : hero === 2 ? 0.16 : 0.07) -
    hurt * 0.48 * (s.recoilZ ?? 1) -
    headHit * 0.2 -
    guardBroken * 0.22 +
    legHit * 0.22 +
    dead * 0.98;

  const hip =
    baseHip -
    iaiCharge * 0.115 +
    breath -
    (H ? 0.165 + heavyFin * 0.045 : 0.095 + heavyFin * 0.035) * pull -
    drive * (H ? 0.17 + heavyFin * 0.04 : 0.12 + heavyFin * 0.04) -
    lowThrust * 0.13 -
    (hero === 3 && action === "attack" && (style === "thrust" || style === "special")
      ? drive * 0.11
      : 0) -
    dodge * (hero === 2 ? 0.3 : hero === 1 ? 0.27 : hero === 3 ? 0.11 : hero === 5 ? 0.14 : H ? 0.16 : 0.23) -
    block * (H ? 0.12 : hero === 2 ? 0.11 : 0.055) -
    hurt * 0.13 -
    guardBroken * 0.16 -
    legHit * 0.15 +
    walk * (H ? 0.034 : hero === 2 ? 0.026 : 0.018) * cos(stride * 2) -
    dead * 0.54 -
    0.045 * fatigue;

  const tilt =
    (style === "follow" || style === "finisher"
      ? (drive - pull) * -0.32
      : (drive - pull) * 0.28) *
      (H ? 1.28 : hero === 5 ? 0.82 : 1.05) +
    dodge * (hero === 2 ? 0.46 : hero === 1 ? 0.4 : hero === 5 ? 0.18 : H ? 0.2 : 0.34) -
    hurt * 0.2 +
    0.095 * stagger -
    0.1 * pull;

  const stanceYaw =
    baseYaw -
    iaiCharge * 0.28 +
    (menu
      ? 0
      : block * (H ? 0.18 : hero === 5 ? 0.14 : -0.28) +
        dodge * (hero === 2 ? 0.88 : hero === 1 ? 0.68 : hero === 3 ? -0.3 : H ? 0.36 : 0.6) +
        walk * (H ? 0.095 : 0.048) * sin(stride));

  const twistAmp =
    hero === 4 && (style === "sweep" || style === "finisher" || style === "special")
      ? 1.72
      : hero === 3 && style !== "sweep" && style !== "retreat"
        ? 0.72
        : hero === 5
          ? style === "follow"
            ? -1.16
            : s.draw
              ? 1.56
              : 1.22
          : style === "follow" || (style === "special" && !H)
            ? H
              ? -1.12
              : -1.04
            : style === "sweep" || style === "finisher"
              ? H
                ? 1.62
                : 1.48
              : H
                ? 1.38
                : 1.08;

  const twist =
    twistAmp * (drive * 1.15 - pull * (H ? 1.32 : 1.15)) +
    hurt * (s.recoilX || 0) * 0.68 +
    (armHit * 0.52 + headHit * 0.32) * (s.recoilX >= 0 ? 1 : -1);

  const shift =
    sway -
    (H ? 0.02 : 0.05) -
    pull * (H ? 0.18 + heavyFin * 0.04 : 0.1 + heavyFin * 0.03) +
    drive * (H ? 0.25 + heavyFin * 0.06 : 0.22 + heavyFin * 0.05) +
    lowThrust * 0.18 +
    (hero === 3 && action === "attack" && (style === "thrust" || style === "special")
      ? drive * 0.18
      : 0) -
    hurt * 0.11;

  // 6 COMPLETELY DISTINCT IDLE & MENU STANCES:
  let grip, blade;
  if (hero === 0) {
    // 赤鬼: commanding high-right Hasso-no-kamae (八相威壓構)
    grip = V(-0.24 + sway * 0.45, 1.18 + breath - 0.11 * fatigue, 0.36 + breath);
    blade = V(-0.24, 0.66, 0.71);
    if (menu) {
      grip.set(-0.25, 1.24 + breath, 0.34);
      blade.set(0.32, 0.89 + 0.02 * sin(t * 1.1), 0.28);
    }
  } else if (hero === 1) {
    // 雪月: low predatory Waki-gamae (低身脅構)
    grip = V(-0.26 + sway * 0.35, 0.86 + breath - 0.07 * fatigue, 0.34 + breath);
    blade = V(-0.74, 0.14, 0.64);
    if (menu) {
      grip.set(-0.22, 0.89 + breath, 0.34);
      blade.set(0.86, 0.3 + 0.02 * sin(t * 1.6), 0.36);
    }
  } else if (hero === 2) {
    // 影鴉: crouched twin-fang shinobi guard (低身雙牙構)
    grip = V((menu ? 0.16 : 0.22) + sway * 0.4, (menu ? 0.88 : 0.91) + breath, 0.38);
    blade = menu ? V(0.76, 0.14, 0.62) : V(0.68, 0.34, 0.65);
  } else if (hero === 3) {
    // 白鶴: noble high-middle oblique crane spear stance (雲水斜槍勢)
    grip = V(menu ? -0.14 : -0.2, 1.04 + breath, menu ? 0.4 : 0.26);
    blade = V(menu ? 0.48 : -0.22, menu ? 0.63 : 0.44, 0.87);
  } else if (hero === 4) {
    // 不動: broad rooted mountain-monk halberd stance (山嵐橫薙構)
    grip = V(-0.24 + sway * 0.3, 1.1 + breath, 0.36);
    blade = menu ? V(0.4, 0.62, 0.66) : V(0.56, 0.46, 0.68);
  } else {
    // 無心: serene low-sheathed Iaido stance (寂光納刀構 — coils tighter & lower when charging)
    grip = V(
      -0.23 - iaiCharge * 0.06,
      0.84 - iaiCharge * 0.1 + breath,
      0.31 - iaiCharge * 0.07,
    );
    blade = V(
      menu ? 0.75 : -0.56 + iaiCharge * 0.14,
      0.08 - iaiCharge * 0.04,
      menu ? 0.4 : -0.83 - iaiCharge * 0.08,
    );
  }

  let roll = 0;
  if (action === "attack") {
    const thrust = style === "thrust",
      special = style === "special",
      finisher = style === "finisher";
    let start, finish, from, to;

    if (style === "bash") {
      // 破勢撞擊: forceful forward hilt/shoulder ram crashing straight through passive guard
      start = V(-0.24, 0.96, 0.26);
      finish = V(0.14, 1.0, 0.86);
      from = V(-0.82, 0.22, 0.52);
      to = V(0.72, 0.12, 0.68);
      roll = 1.42;
    } else if (style === "dashCut") {
      // 穿影閃斬: explosive low-to-high gliding ambush cleave straight out of dodge momentum
      start = V(-0.42, 0.78, 0.28);
      finish = V(0.38, 1.24, 0.78);
      from = V(-0.96, -0.2, 0.1);
      to = V(0.78, 0.44, 0.84);
      roll = 1.52;
    } else if (hero === 0) {
      // 0 · 赤鬼 (重甲大刀): colossal overhead deep-squat draw -> earth-splitting cleaves & leaping 破月 slam
      start = V(-0.42, 1.66, 0.26);
      finish = V(0.3, 0.78, 0.72);
      from = V(-0.6, 0.96, -0.34);
      to = V(0.4, -0.44, 0.94);
      roll = 0.36;
      if (thrust) {
        start.set(-0.3, 1.08, 0.26);
        finish.set(0.08, 0.96, 0.9);
        from.set(0.18, 0.02, 1);
        to.set(0, 0, 1);
        roll = 0.18;
      } else if (style === "sweep" || style === "retreat") {
        start.set(-0.46, 1.04, 0.28);
        finish.set(0.44, 0.88, 0.62);
        from.set(-1, 0.12, -0.34);
        to.set(0.96, -0.18, 0.48);
        roll = 1.48;
      } else if (style === "follow") {
        // Earth-skimming low upward cleave
        start.set(0.42, 0.74, 0.36);
        finish.set(-0.36, 1.44, 0.74);
        from.set(0.84, -0.34, 0.44);
        to.set(-0.62, 0.82, 0.64);
        roll = -2.29;
      } else if (finisher) {
        // 霸王裂空: colossal 240-deg diagonal execution arc
        start.set(-0.44, 1.72, 0.28);
        finish.set(0.38, 0.7, 0.8);
        from.set(-0.66, 0.88, -0.42);
        to.set(0.52, -0.42, 0.9);
        roll = 0.48;
      } else if (special) {
        // 破月: leaping heaven-splitting vertical guillotine slam
        start.set(-0.4, 1.76, 0.36);
        finish.set(0.18, 0.72, 0.86);
        from.set(-0.48, 0.86, -0.32);
        to.set(0.22, -0.38, 0.94);
        roll = 0.24;
      }
    } else if (hero === 1) {
      // 1 · 雪月 (疾風武士刀): wide-stepping sword-saint arcs, razor-low Gatotsu thrust, soaring 燕返
      start = V(-0.38, 0.88, 0.22);
      finish = V(0.34, 1.32, 0.72);
      from = V(-0.96, -0.12, -0.06);
      to = V(0.76, 0.42, 0.82);
      roll = 1.46;
      if (thrust) {
        // Ultra-low Gatotsu skimming lunge
        start.set(-0.28, 0.86, 0.24);
        finish.set(0.06, 0.88, 0.94);
        from.set(0.14, 0.01, 1);
        to.set(0, 0.02, 1);
        roll = 0.24;
      } else if (style === "sweep" || style === "retreat") {
        start.set(-0.42, 0.98, 0.22);
        finish.set(0.42, 1.06, 0.56);
        from.set(-1, 0.12, -0.34);
        to.set(0.98, 0.04, 0.48);
        roll = 1.54;
      } else if (finisher) {
        // 疾風三連: blistering wide high-to-low diagonal sever
        start.set(-0.38, 1.56, 0.24);
        finish.set(0.34, 0.82, 0.74);
        from.set(-0.92, 0.62, -0.08);
        to.set(0.72, -0.34, 0.9);
        roll = 1.04;
      } else if (style === "follow" || special) {
        // 燕返 / 連斬: soaring upward reverse swallow cut
        start.set(0.38, 0.78, 0.34);
        finish.set(-0.36, 1.42, 0.76);
        from.set(0.8, -0.34, 0.44);
        to.set(-0.62, 0.78, 0.68);
        roll = -2.29;
      }
    } else if (hero === 2) {
      // 2 · 影鴉 (雙短刀): ferocious low-slung darting twin-blade slashes & 360° whirlwind X-scissors
      start = V(-0.42, 1.24, 0.24);
      finish = V(0.36, 0.8, 0.74);
      from = V(-0.94, 0.48, 0.04);
      to = V(0.82, -0.28, 0.84);
      roll = 1.15;
      if (thrust) {
        // Low twin-fang predatory forward lunge
        start.set(-0.26, 0.82, 0.18);
        finish.set(0.1, 0.9, 0.92);
        from.set(0.18, -0.02, 1);
        to.set(-0.04, 0.04, 1);
        roll = 0.32;
      } else if (style === "sweep" || style === "retreat") {
        start.set(-0.42, 0.94, 0.26);
        finish.set(0.42, 1.02, 0.72);
        from.set(-0.98, -0.04, -0.22);
        to.set(0.96, 0.08, 0.68);
        roll = 1.56;
      } else if (style === "follow") {
        // Wide rising off-hand snap flurry
        start.set(0.38, 0.78, 0.3);
        finish.set(-0.34, 1.38, 0.72);
        from.set(0.82, -0.32, 0.36);
        to.set(-0.68, 0.72, 0.56);
        roll = -2.2;
      } else if (finisher || special) {
        // 飛羽亂舞 / 雙星: fierce outward twin-blade scissor cleave (paired with 360° spin on finisher)
        start.set(-0.34, 1.38, 0.28);
        finish.set(0.4, 0.78, 0.76);
        from.set(-0.88, 0.56, 0.08);
        to.set(0.9, -0.26, 0.86);
        roll = 1.24;
      }
    } else if (hero === 3) {
      // 3 · 白鶴 (長槍): dramatic bow-draw recoil -> surging dragon spear thrusts & sweeping 回馬槍
      start = V(-0.24, 1.05, 0.12);
      finish = V(0.06, 1.14, 0.84);
      from = V(-0.1, 0.16, 1);
      to = V(0, -0.04, 1);
      roll = 0.23;
      if (style === "follow") {
        // Spiraling lower-to-upper crane pierce
        start.set(-0.28, 0.88, 0.14);
        finish.set(0.1, 1.24, 0.84);
        from.set(-0.22, -0.1, 1);
        to.set(0.08, 0.16, 1);
        roll = -0.38;
      } else if (style === "finisher" || special) {
        // 鶴唳 / 穿雲: deep-coiled full-extension dragon spear impale
        start.set(-0.26, 1.24, 0.08);
        finish.set(0.04, 1.08, 0.9);
        from.set(-0.08, 0.24, 0.98);
        to.set(0, -0.06, 1);
        roll = 0.18;
      } else if (style === "sweep" || style === "retreat") {
        // Wide sweeping crane wing arc / 回馬槍
        start.set(-0.42, 1.02, 0.22);
        finish.set(0.42, 0.86, 0.54);
        from.set(-1, 0.1, -0.4);
        to.set(0.96, -0.18, 0.44);
        roll = 1.48;
      }
    } else if (hero === 4) {
      // 4 · 不動 (薙刀): monumental 270°-360° mountain-storm polearm sweeps & towering 斷岳 cleave
      start = V(-0.44, 1.28, 0.2);
      finish = V(0.42, 0.94, 0.62);
      from = V(-0.98, 0.38, -0.42);
      to = V(0.96, -0.22, 0.54);
      roll = 1.3;
      if (thrust) {
        start.set(-0.28, 1.12, 0.14);
        finish.set(0.08, 1.12, 0.84);
        from.set(0.14, 0.06, 1);
        to.set(0, -0.02, 1);
        roll = 0.2;
      } else if (style === "follow") {
        // Sweeping reverse mountain-wind lift
        start.set(0.42, 0.8, 0.26);
        finish.set(-0.38, 1.46, 0.66);
        from.set(0.9, -0.26, 0.24);
        to.set(-0.74, 0.78, 0.48);
        roll = -2.25;
      } else if (style === "sweep" || style === "retreat") {
        start.set(-0.46, 1.1, 0.22);
        finish.set(0.46, 1.04, 0.56);
        from.set(-1, 0.08, -0.48);
        to.set(0.98, -0.06, 0.44);
        roll = 1.52;
      } else if (finisher) {
        // 八方風: full 360° whirlwind horizontal polearm sweep
        start.set(-0.44, 1.12, 0.22);
        finish.set(0.44, 1.02, 0.6);
        from.set(-1, 0.06, -0.45);
        to.set(0.98, -0.04, 0.5);
        roll = 1.54;
      } else if (special) {
        // 斷岳: leaping towering diagonal mountain-cleave
        start.set(-0.34, 1.68, 0.2);
        finish.set(0.24, 0.72, 0.82);
        from.set(-0.56, 0.86, -0.56);
        to.set(0.36, -0.36, 0.94);
        roll = 0.42;
      }
    } else {
      // 5 · 無心 (居合刀): blinding horizontal 一閃 flash draws & razor-clean single-line splits + 血振殘心
      start = V(s.draw ? -0.38 : -0.34, s.draw ? 0.76 : 0.82, 0.24);
      finish = V(s.draw ? 0.44 : 0.36, 1.08, s.draw ? 0.76 : 0.68);
      from = V(-0.92, 0.06, -0.62);
      to = V(0.74, 0.18, 0.88);
      roll = 1.66;
      if (thrust) {
        // Straight surgical heart-line iai flash-thrust
        start.set(-0.26, 1.0, 0.18);
        finish.set(0.02, 1.04, 0.92);
        from.set(0.08, 0.02, 1);
        to.set(0, 0.02, 1);
        roll = 0.18;
      } else if (style === "sweep" || style === "retreat") {
        start.set(-0.42, 0.98, 0.24);
        finish.set(0.44, 1.02, 0.58);
        from.set(-1, 0.04, -0.38);
        to.set(0.98, 0.02, 0.48);
        roll = 1.56;
      } else if (style === "follow") {
        // Pure razor reverse-horizontal flash
        start.set(0.42, 1.02, 0.32);
        finish.set(-0.38, 1.14, 0.68);
        from.set(0.96, 0.06, 0.12);
        to.set(-0.92, 0.12, 0.56);
        roll = -1.58;
      } else if (finisher || special) {
        // 夢斷 / 一閃: lightning vertical split from high stillness
        start.set(-0.26, 1.62, 0.22);
        finish.set(0.18, 0.78, 0.78);
        from.set(-0.46, 0.82, -0.52);
        to.set(0.28, -0.34, 0.94);
        roll = 0.36;
      }
    }

    const bind = s.bound ? up * smooth((age - s.bound) / 0.067) : 0;
    roll *= up;
    const arcOut = thrust ? 0 : (H ? 0.08 : 0.07) * sin(PI * swing);
    grip.lerp(start.lerp(finish, swing).add(V(0, 0, arcOut)), up);
    blade.lerp(
      from
        .lerp(to, swing)
        .add(V(0, 0, thrust ? 0 : (H ? 0.96 : 0.64) * sin(PI * swing))),
      up,
    );
    if (s.bindCut) {
      const line =
        smooth((age - s.wind + 0.165) / 0.11) *
        (1 - smooth((age - s.wind + 0.047) / 0.078));
      grip.lerp(V(0, 1.09, 0.412), line);
      blade.lerp(V(0, 0.52, 0.9), line);
    }
    if (bind) {
      grip.lerp(V(-0.04, 1.1, 0.465), bind);
      blade.lerp(V(0.052, 0.835, 0.705), bind);
    }
    if (!H) {
      const zanshin = sin(PI * settle) ** 2;
      if (hero === 5) {
        // 無心 serene crisp chiburi (血振殘心) flick before returning to sheath
        grip.lerp(V(0.26, 0.92, 0.28), zanshin * 0.78);
        blade.lerp(V(0.76, -0.22, 0.62), zanshin * 0.72);
      } else {
        grip.lerp(V(0.22, 0.96, 0.3), zanshin * 0.68);
        blade.lerp(V(-0.56, 0.08, 0.84), zanshin * 0.6);
      }
    }
    grip.y += 0.016 * shiver;
    blade.y += 0.042 * shiver;
  }

  // 6 DISTINCT GUARD & DODGE POSES:
  const guardGrip = [
    V(-0.02, 0.91, 0.44), // 0 赤鬼: low heavy iron-wall horizontal brace
    V(-0.16, 1.04, 0.43), // 1 雪月: agile angled willow deflection
    V(0.12, 1.0, 0.44), // 2 影鴉: high tight X-cross guard (paired with off-hand)
    V(-0.14, 0.96, 0.42), // 3 白鶴: diagonal spear shaft parry
    V(-0.08, 1.02, 0.44), // 4 不動: broad central temple halberd barrier
    V(-0.04, 1.08, 0.45), // 5 無心: razor-clean upright vertical center parry
  ][hero] || V(-0.04, 1.0, 0.44);

  const guardBlade = [
    V(-0.34, 0.88, 0.36),
    V(0.56, 0.72, 0.42),
    V(-0.58, 0.66, 0.48),
    V(0.46, 0.78, 0.42),
    V(-0.52, 0.74, 0.42),
    V(0.14, 0.96, 0.24),
  ][hero] || V(0.3, 0.86, 0.4);

  const dodgeGrip = [
    V(-0.24, 1.02, 0.34), // 0 赤鬼: compact grounded armored shoulder-step
    V(0.32, 0.76, 0.24), // 1 雪月: razor-low aerodynamic gale slide
    V(0.28, 0.72, 0.32), // 2 影鴉: coiled low shinobi shadow burst
    V(-0.22, 1.08, 0.28), // 3 白鶴: tall poised crane step-back
    V(-0.26, 0.98, 0.34), // 4 不動: heavy low rock-stance slide
    V(-0.24, 0.86, 0.28), // 5 無心: composed minimal iai sidestep
  ][hero] || V(0.2, 0.85, 0.3);

  const dodgeBlade = [
    V(-0.54, 0.58, -0.58),
    V(0.56, 0.2, -0.94),
    V(0.62, 0.14, -0.78),
    V(-0.36, 0.52, 0.78),
    V(0.68, 0.32, -0.66),
    V(-0.62, 0.1, -0.78),
  ][hero] || V(0.4, 0.3, -0.8);

  grip
    .lerp(guardGrip, block)
    .lerp(dodgeGrip, dodge)
    .lerp(V(0.11, 0.91, 0.39), hurt)
    .lerp(V(0.36, 1.12, 0.22), guardBroken * 0.7)
    .lerp(V(0.24, 0.18, 0.69), dead);
  blade
    .lerp(guardBlade, block)
    .lerp(dodgeBlade, dodge)
    .lerp(V(0.65, -0.47, 0.75), hurt)
    .lerp(V(0.92, 0.18, -0.35), guardBroken * 0.75)
    .lerp(V(0.951, -0.09, 0.17), dead);

  // Fold the arms under a high impact and let low hits drop the point.
  grip.x += armHit * 0.19 * (s.recoilX >= 0 ? 1 : -1);
  grip.y += armHit * 0.18 - legHit * 0.19;
  blade.x += armHit * 0.49;
  blade.y += headHit * 0.42 - legHit * 0.19;
  if (s.victory) {
    grip.lerp(V(-0.22, 0.88, 0.31), s.victory);
    blade.lerp(V(-0.59, 0.04, -0.75), s.victory);
  }
  grip.x += sin(t * 26) * 0.0016 + stagger * 0.034;
  blade.y += 0.006 * sin(t * 17) + breath + 0.009 * stagger;
  const axis = V(0, 1, 0),
    q = new Quaternion().setFromUnitVectors(axis, blade.normalize());
  q.multiply(new Quaternion().setFromAxisAngle(axis, roll));
  const pose = {
    hip,
    lift,
    spin,
    lean,
    tilt,
    twist,
    stanceYaw,
    shift,
    breath,
    sway,
    stagger,
    block,
    dodge,
    hurt,
    dead,
    walk,
    up,
    pull,
    drive,
    grip,
    q,
  };
  if (s.contact && age < 0.115) {
    const old = motion(t, s.contact, H, menu, stride, hero),
      mix = 1 - smooth(age / 0.115);
    pose.grip.lerp(old.grip, mix);
    pose.q.slerp(old.q, mix);
    for (const k of [
      "hip",
      "lift",
      "spin",
      "lean",
      "tilt",
      "twist",
      "stanceYaw",
      "shift",
      "up",
      "drive",
      "pull",
    ])
      pose[k] += (old[k] - pose[k]) * mix;
  }
  return pose;
}
