import { Vector3, Quaternion } from "three";
const { sin, cos, PI, exp, abs } = Math;
const V = (...a) => new Vector3(...a);
const clamp = (x) => Math.min(1, Math.max(0, x));
const smooth = (x) => clamp(x) ** 2 * (3 - 2 * clamp(x));
// Dramatic AAA sword timing curve:
// Coiled anticipation -> explosive whip-snap across the cutting zone -> razor-sharp arrest
const snap = (x) => {
  const c = clamp(x);
  if (c < 0.32) return (c / 0.32) ** 2.6 * 0.14;
  return 0.14 + (1 - (1 - (c - 0.32) / 0.68) ** 3.2) * 0.86;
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
  const before = H ? 0.125 : 0.095,
    after = H ? 0.08 : 0.058;
  const at = f.age - f.wind,
    start = f.wind - before;
  const raw = clamp((at + before) / (before + after));
  const swing = snap(raw);
  // Hold the fierce Zanshin follow-through briefly before recovering cleanly
  const hold = H ? 0.195 : 0.11;
  const settle = smooth((at - hold) / Math.max(0.05, f.total - f.wind - hold));
  const up = smooth(f.age / Math.max(0.04, start)) * (1 - settle);
  const pull = up * (1 - smooth(raw * 1.72)),
    drive = up * smooth(raw * 1.55);
  const tail = Math.max(0, at - after);
  return {
    swing,
    up,
    settle,
    pull,
    drive,
    shiver: sin(88 * tail) * exp(-15 * tail) * drive * (H ? 1.15 : 0.45),
    phase: at < -before ? "蓄勢" : at < after ? "揮刀" : "殘心",
  };
}
export function motion(t, s, H, menu, stride, hero = s.hero) {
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
  const breath =
    sin(t * (H ? 1.75 : 2.95) + fatigue * sin(t)) *
    ((H ? 0.012 : 0.007) + 0.006 * fatigue);
  const sway = sin(t * (H ? 1.28 : 2.1)) * (H ? 0.01 : 0.007),
    walk = Math.min(1, abs(speed) * 0.6);
  const block =
    action === "block"
      ? smooth(age / 0.055) * smooth((total - age) / 0.12)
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
  const lowThrust = !H && action === "attack" && style === "thrust" ? drive : 0;
  const heavyFin =
    action === "attack" && (style === "finisher" || style === "special")
      ? 1
      : 0;

  // High-tension athletic samurai stances (always coiled knees, never goofy locked stilts or awkward forward bow!)
  const lean =
    (H ? 0.075 : 0.135) +
    fatigue * 0.11 +
    breath * 0.55 +
    drive * (H ? 0.36 + heavyFin * 0.12 : 0.24 + heavyFin * 0.1) +
    lowThrust * 0.18 -
    pull * (H ? 0.26 + heavyFin * 0.08 : 0.11) +
    0.02 * shiver +
    dodge * (H ? 0.22 : 0.36) +
    block * (H ? 0.15 : 0.06) -
    hurt * 0.44 * (s.recoilZ ?? 1) -
    headHit * 0.18 -
    guardBroken * 0.16 +
    legHit * 0.2 +
    dead * 0.98;

  // Keep hips athletically coiled so knees bend naturally with adult leg length
  const hip =
    (H ? 0.785 : 0.755) +
    breath -
    (H ? 0.115 : 0.065) * pull -
    drive * (H ? 0.135 : 0.09) -
    lowThrust * 0.12 -
    dodge * (H ? 0.14 : 0.24) -
    block * (H ? 0.09 : 0.05) -
    hurt * 0.11 -
    guardBroken * 0.13 -
    legHit * 0.14 +
    walk * (H ? 0.028 : 0.018) * cos(stride * 2) -
    dead * 0.54 -
    0.045 * fatigue;

  // Dramatic lateral shoulder tilt into the cutting plane / sidestep
  const tilt =
    (style === "follow" || style === "finisher"
      ? (drive - pull) * -0.22
      : (drive - pull) * 0.18) *
      (H ? 1.15 : 0.95) +
    dodge * (H ? 0.18 : 0.32) -
    hurt * 0.18 +
    0.086 * stagger -
    0.08 * pull;

  const stanceYaw = menu
    ? H
      ? 0.26
      : 0.58
    : (H ? -0.14 : -0.48) +
      block * (H ? 0.16 : -0.28) +
      dodge * (H ? 0.34 : 0.62) +
      walk * (H ? 0.08 : 0.04) * sin(stride);

  // Powerful kinetic torso whip: deep counter-coil on pull, explosive snap on drive
  const twist =
    (style === "follow" || (style === "special" && !H)
      ? H
        ? -0.82
        : -0.74
      : style === "sweep" || style === "finisher"
        ? H
          ? 1.28
          : 1.18
        : H
          ? 1.06
          : 0.84) *
      (drive * 1.08 - pull * 1.15) +
    hurt * (s.recoilX || 0) * 0.62 +
    (armHit * 0.48 + headHit * 0.28) * (s.recoilX >= 0 ? 1 : -1);

  const shift =
    sway -
    (H ? 0.02 : 0.05) -
    pull * (H ? 0.16 : 0.065) +
    drive * (H ? 0.21 : 0.165) +
    lowThrust * 0.11 -
    hurt * 0.095;

  // Distinct combat idle stances:
  // 赤鬼: High commanding right-side Hasso-no-kamae (八相威壓構)
  // 雪月: Low razor-sharp Waki/Gedan-gamae (低身脅構待拔)
  let grip = H
    ? V(-0.24 + sway * 0.45, 1.18 + breath - 0.11 * fatigue, 0.36 + breath)
    : V(-0.26 + sway * 0.35, 0.87 + breath - 0.07 * fatigue, 0.34 + breath);
  let blade = H ? V(-0.24, 0.66, 0.71) : V(-0.74, 0.14, 0.64);

  if (menu) {
    if (H) {
      grip.set(-0.25, 1.24 + breath, 0.34);
      blade.set(0.32, 0.89 + 0.02 * sin(t * 1.1), 0.28);
    } else {
      grip.set(-0.22, 0.89 + breath, 0.34);
      blade.set(0.86, 0.3 + 0.02 * sin(t * 1.6), 0.36);
    }
  }

  if (hero === 3) {
    grip.set(menu ? -0.14 : -0.2, 1.04 + breath, menu ? 0.4 : 0.26);
    blade.set(menu ? 0.48 : -0.22, menu ? 0.63 : 0.44, 0.87);
  }
  if (hero === 4) {
    grip.set(-0.24, 1.12 + breath, 0.35);
    blade.set(0.4, 0.62, 0.66);
  }
  if (hero === 2) {
    grip.set(menu ? 0.16 : 0.21, (menu ? 0.88 : 0.937) + breath, 0.38);
    blade.set(menu ? 0.76 : 0.71, menu ? 0.14 : 0.37, 0.62);
  }
  if (hero === 5) {
    grip.set(-0.23, 0.84 + breath, 0.31);
    blade.set(menu ? 0.75 : -0.56, 0.08, menu ? 0.4 : -0.83);
  }
  let roll = 0;
  if (action === "attack") {
    const thrust = style === "thrust",
      special = style === "special",
      finisher = style === "finisher";
    let start, finish, from, to;
    if (H) {
      // 赤鬼 (重甲流 · 大太刀)
      start = V(-0.35, 1.62, 0.16);
      finish = V(0.2, 0.82, 0.68);
      from = V(-0.56, 0.92, -0.5);
      to = V(0.34, -0.44, 0.92);
      roll = 0.34;
      if (thrust) {
        start.set(-0.25, 1.25, 0.18);
        finish.set(0.04, 1.15, 0.8);
        from.set(0.18, 0.04, 1);
        to.set(0, 0.03, 1);
        roll = 0.18;
      } else if (style === "sweep" || style === "retreat") {
        start.set(-0.38, 1.18, 0.22);
        finish.set(0.37, 0.98, 0.48);
        from.set(-1, 0.16, -0.28);
        to.set(0.95, -0.14, 0.38);
        roll = 1.46;
      } else if (style === "follow") {
        // Heavy earth-rising diagonal cleave
        start.set(0.36, 0.78, 0.3);
        finish.set(-0.3, 1.38, 0.62);
        from.set(0.76, -0.34, 0.44);
        to.set(-0.56, 0.8, 0.52);
        roll = -2.29;
      } else if (finisher) {
        // 3rd-hit combo finisher: 霸王裂空 (crushing full-arc diagonal execution)
        start.set(-0.32, 1.68, 0.16);
        finish.set(0.28, 0.74, 0.74);
        from.set(-0.52, 0.84, -0.62);
        to.set(0.38, -0.42, 0.92);
        roll = 0.4;
      } else if (special) {
        // 破月: heaven-to-earth overhead guillotine
        start.set(-0.28, 1.7, 0.2);
        finish.set(0.04, 0.72, 0.75);
        from.set(-0.44, 0.72, -0.64);
        to.set(0.1, -0.38, 0.93);
        roll = 0.22;
      }
    } else {
      // 雪月 (疾風流 · 居合打刀)
      start = V(-0.33, 0.92, 0.22);
      finish = V(0.26, 1.24, 0.66);
      from = V(-0.9, -0.06, 0.1);
      to = V(0.7, 0.36, 0.82);
      roll = 1.45;
      if (thrust) {
        // Low-crouch Gatotsu lightning thrust
        start.set(-0.26, 0.94, 0.2);
        finish.set(0.03, 0.98, 0.84);
        from.set(0.14, 0.02, 1);
        to.set(0, 0.03, 1);
        roll = 0.24;
      } else if (style === "sweep" || style === "retreat") {
        start.set(-0.36, 1.0, 0.22);
        finish.set(0.36, 1.06, 0.5);
        from.set(-1, 0.12, -0.2);
        to.set(0.96, 0.04, 0.42);
        roll = 1.52;
      } else if (finisher) {
        // 3rd-hit combo finisher: 疾風連牙 (explosive high-to-low reverse cross-cut)
        start.set(-0.32, 1.46, 0.26);
        finish.set(0.26, 0.88, 0.68);
        from.set(-0.84, 0.56, 0.16);
        to.set(0.64, -0.32, 0.92);
        roll = 1.04;
      } else if (style === "follow" || special) {
        // 燕返 / 連斬: blinding cross-rising Swallow Reversal
        start.set(0.34, 0.82, 0.32);
        finish.set(-0.28, 1.4, 0.64);
        from.set(0.72, -0.34, 0.46);
        to.set(-0.58, 0.78, 0.52);
        roll = -2.29;
      }
    }
    if (hero === 3 && style !== "sweep" && style !== "retreat") {
      start.set(-0.18, 1.07, 0.19);
      finish.set(0.04, 1.13, 0.73);
      from.set(-0.08, 0.15, 1);
      to.set(0, -0.04, 1);
      roll = 0.23;
    }
    if (hero === 4) {
      to.y = Math.max(to.y, -0.26);
      finish.y += 0.055;
    }
    if (hero === 5 && style === "cut") {
      start.set(-0.29, 0.79, 0.28);
      from.set(-0.84, 0.1, -0.46);
      to.set(0.44, 0.21, 0.92);
      roll = 1.71;
    }
    const bind = s.bound ? up * smooth((age - s.bound) / 0.067) : 0;
    roll *= up;
    grip.lerp(start.lerp(finish, swing), up);
    blade.lerp(
      from
        .lerp(to, swing)
        .add(V(0, 0, thrust ? 0 : (H ? 0.8 : 0.54) * sin(PI * swing))),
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
      grip.lerp(V(0.18, 0.94, 0.3), zanshin * 0.62);
      blade.lerp(V(-0.52, 0.06, 0.86), zanshin * 0.54);
    }
    grip.y += 0.014 * shiver;
    blade.y += 0.038 * shiver;
  }

  // Distinct guard & bladed agile dodge poses
  grip
    .lerp(H ? V(-0.02, 0.91, 0.44) : V(-0.16, 1.04, 0.43), block)
    .lerp(H ? V(-0.24, 1.02, 0.34) : V(0.32, 0.76, 0.24), dodge)
    .lerp(V(0.11, 0.91, 0.39), hurt)
    .lerp(V(0.36, 1.12, 0.22), guardBroken * 0.7)
    .lerp(V(0.24, 0.18, 0.69), dead);
  blade
    .lerp(H ? V(-0.34, 0.88, 0.36) : V(0.56, 0.72, 0.42), block)
    .lerp(H ? V(-0.54, 0.58, -0.58) : V(0.56, 0.2, -0.94), dodge)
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
