import { stance, keyPose, actionLine } from "./animation/poses.js";
import { Vector3, Quaternion } from "three";
const { sin, cos, PI, abs } = Math;
const V = (...a) => new Vector3(...a);
const clamp = (x) => Math.min(1, Math.max(0, x));
const smooth = (x) => clamp(x) ** 2 * (3 - 2 * clamp(x));

import { profiles, transition } from "./animation/profiles.js";
import { phases, swingPath } from "./animation/attack.js";
import { guardPose } from "./animation/guard.js";
import { evade } from "./animation/evade.js";
import { blend, orient } from "./animation/pose-blender.js";
export { phases };

export function motion(t, s, H, menu, stride, hero = s.hero ?? (H ? 0 : 1)) {
  const {
    action = "",
    age = 0,
    total = 1,
    style = "",
    speed = 0,
    hp = 120,
  } = s;
  const timeline = phases(s, H);
  const { up, pull, drive } = timeline;
  const a = age / (total || 1),
    fatigue = clamp((45 - hp) / 38) * (1 - up);
  const calm = hero === 5 ? 0.57 : 1;
  const breath =
    sin(t * (H ? 1.36 : 1.56) + hero * 0.54) *
    (0.009 + 0.003 * fatigue) *
    calm *
    (1 - up);
  const sway = sin(t * 1.08 + hero * 0.65) * 0.012 * calm * (1 - up);
  const walk = Math.min(1, abs(speed) * 0.6);
  // Authentic martial-arts locomotion weight shift (forward pressure / back retreat / strafe banking / stop plant)
  const sy = sin(s.yaw || 0),
    cy = cos(s.yaw || 0);
  const idleMove = action === "idle" && !menu ? 1 : 0;
  const pace = s.w?.pace || 2.2;
  const fwdVel = idleMove
    ? Math.max(-1, Math.min(1, ((s.vx || 0) * sy + (s.vz || 0) * cy) / pace))
    : 0;
  const sideVel = idleMove
    ? Math.max(-1, Math.min(1, ((s.vx || 0) * cy - (s.vz || 0) * sy) / pace))
    : 0;
  const stopPulse =
    idleMove && s.stopPlant > 0 ? Math.sin(PI * (s.stopPlant / 0.18)) : 0;
  // 3-tier distance vigilance: far cinematic stroll (>3.1m) -> mid standoff (near) -> close kill-zone pressure
  const farStroll =
    idleMove && Number.isFinite(s.gap)
      ? smooth(clamp((s.gap - 3.05) / 0.85))
      : 0;
  const near =
    idleMove && Number.isFinite(s.gap)
      ? smooth(clamp((3.1 - s.gap) / 1.35))
      : 0;
  const closePressure =
    idleMove && Number.isFinite(s.gap)
      ? smooth(clamp((1.95 - s.gap) / 0.75))
      : 0;
  // 6-school living idle micro-cadence & periodic anime master poise flourish (every ~5.4s when calm)
  const live = idleMove ? (1 - up) * (1 - walk * 0.5) : 0;
  const microA =
    sin(t * (hero === 2 ? 2.4 : hero === 3 ? 1.8 : 1.15) + hero * 1.1) * live;
  const microB = cos(t * (hero === 1 ? 1.6 : 0.92) + hero * 0.7) * live;
  const fCycle = (t + hero * 1.37) % 5.4;
  const flourish =
    live && walk < 0.16 && fCycle < 1.1
      ? Math.sin((PI * fCycle) / 1.1) * (1 - closePressure * 0.6)
      : 0;
  const { block, deflect = 0, recoil, ring } = guardPose(s, H);
  const step = evade(s),
    dodge = step.plant;
  const hurt = action === "hurt" ? sin(PI * Math.sqrt(a)) : 0;
  const roar = action === "roar" ? Math.sin(PI * Math.min(1, a)) : 0;
  const tsuba = action === "tsuba" ? smooth(age / 0.08) : 0;
  const hitPart = s.hitPart || "";
  const headHit = hitPart === "頭部" ? hurt : 0;
  const guardBroken =
    hitPart === "破防" || (s.deathblow || 0) > 0
      ? Math.max(hurt, (s.deathblow || 0) > 0 ? 0.88 : 0)
      : 0;
  const armHit = hitPart === "上臂" || hitPart === "前臂" ? hurt : 0;
  const legHit = hitPart === "大腿" || hitPart === "小腿" ? hurt : 0;
  const stagger =
    hurt * (s.recoilX || 0) * 2.2 +
    hurt * sin(a * PI * 2.5) +
    fatigue * 0.22 * sin(t * 4);
  // 2-stage dramatic samurai death collapse (kneel briefly -> topple sideways/forward)
  const deadRaw = action === "dead" ? clamp(age / 0.88) : 0;
  const deadKneel = smooth(deadRaw / 0.42);
  const dead = smooth((deadRaw - 0.34) / 0.66);
  // 無心 (hero 5) Iaido stillness charge: sinks into razor-coiled sheath crouch as still -> 0.5s
  const iaiCharge =
    hero === 5 && action === "idle" && !menu
      ? smooth(clamp((s.still || 0) / 0.48))
      : 0;
  // Unlock true DMC/Nioh aerial leaps & 360° whirlwind spins for stylish moves (keeping classic 11 moves grounded)
  let lift = 0,
    spin = 0;
  if (action === "attack") {
    // Finish the turn before the active window. At contact the blade must
    // face the opponent. Use one jump envelope, never a second recovery hop.
    const spinEnd = Math.max(.06,s.wind-profiles[hero].arc*.5);
    const turn = 2*PI*smooth(age/spinEnd);
    const riseTime=Math.min(.27,s.wind), fallTime=Math.min(.31,total-s.wind);
    const flight = smooth((age-s.wind+riseTime)/Math.max(.01,riseTime)) * (1-smooth((age-s.wind)/Math.max(.01,fallTime)));
    if (style === "spinSlash") {
      spin = turn;
      lift = flight * 0.20;
    } else if (style === "airCut") {
      lift = flight * 0.48;
      spin = (s.chainStep % 2 ? 1 : -1) * 0.45 * timeline.swing;
    } else if (style === "launcher") {
      lift = flight * 0.24;
    } else if (style === "deathblow") {
      lift = flight * 0.28;
      spin = (hero === 2 ? 1 : 0) * turn;
    } else if (style === "ultimate") {
      if (hero === 0) lift = flight * 0.56;
      else if (hero === 1) {
        spin = turn;
        lift = flight * 0.4;
      } else if (hero === 2) {
        spin = turn;
        lift = flight * 0.32;
      } else if (hero === 3) {
        lift = flight * 0.28;
      } else if (hero === 4) {
        spin = turn;
        lift = flight * 0.38;
      }
      // hero === 5 (無心): ice-cold grounded Vergil Judgement Cut instant draw & sheath!
    }
  }
  const juggled = action === "hurt" && (s.airY || 0) > 0.05 ? Math.min(1, s.airY) : 0;
  const key = keyPose(hero, style);
  const linePose = actionLine(timeline, key, hero, menu);
  const profile = profiles[hero];
  const deflectDir = s.deflectDir || 1;
  const pelvisYaw =
    linePose.pelvisYaw +
    step.x * dodge * 0.24 +
    (step.passingTwist || 0) +
    deflect * 0.24 * deflectDir;
  const twist =
    linePose.twist +
    hurt * (s.recoilX || 0) * 0.38 +
    deflect * 0.38 * deflectDir +
    (step.passingTwist || 0) * 0.45;
  // Authentic Namba-aruki (難波步行): locked hips & minimal torso counter-twist while walking!
  const stanceYaw =
    block * 0.42 -
    iaiCharge * 0.06 -
    near * 0.065 +
    farStroll * 0.09 +
    sideVel * 0.075 +
    walk * (H ? 0.018 : 0.011) * sin(stride) +
    sway;
  const lean =
    profile.lean * (1 - up * 0.72) * (1 - farStroll * 0.55) +
    iaiCharge * 0.022 +
    near * 0.016 +
    closePressure * 0.014 +
    (fwdVel > 0 ? fwdVel * 0.072 : fwdVel * 0.025) +
    stopPulse * 0.022 +
    fatigue * 0.035 +
    breath * 0.52 +
    linePose.lean +
    step.lean +
    block * 0.055 +
    tsuba * 0.14 -
    recoil * 0.21 +
    ring * 0.036 -
    hurt * 0.42 * (s.recoilZ ?? 1) -
    roar * 0.36 -
    juggled * 0.48 -
    headHit * 0.2 -
    guardBroken * 0.26 +
    legHit * 0.15 +
    deadKneel * 0.24 +
    dead * 0.78;
  const hip =
    profile.hip +
    farStroll * 0.022 -
    iaiCharge * 0.026 -
    near * 0.014 -
    closePressure * 0.012 -
    Math.abs(fwdVel) * 0.02 -
    Math.abs(sideVel) * 0.015 -
    stopPulse * 0.02 +
    breath * 0.68 -
    linePose.sink * 0.78 -
    step.drop * 0.85 -
    block * (H ? 0.072 : 0.062) -
    tsuba * 0.105 -
    recoil * 0.078 -
    hurt * 0.13 -
    guardBroken * 0.15 -
    roar * 0.04 -
    legHit * 0.14 -
    // True Namba-aruki & Suriashi level center-of-gravity (virtually zero bouncy head bob!)
    walk * (H ? 0.005 : 0.0015) * cos(stride * 2) -
    deadKneel * 0.26 -
    dead * 0.32 -
    0.018 * fatigue;
  const tilt =
    linePose.tilt +
    step.tilt -
    sideVel * 0.125 -
    deflect * 0.12 * deflectDir -
    hurt * 0.22 +
    juggled * 0.32 * sin(t * 10) +
    0.058 * stagger +
    ring * 0.03 +
    dead * 0.28;
  const shift =
    sway -
    0.009 +
    fwdVel * 0.055 +
    stopPulse * 0.026 +
    linePose.shift +
    step.z * step.burst * 0.105 -
    hurt * 0.1 -
    recoil * 0.105;
  const lateral =
    linePose.lateral +
    sideVel * 0.045 +
    deflect * 0.092 * deflectDir +
    step.x * step.burst * 0.118 +
    stagger * 0.03 +
    sway * 0.56;
  const shoulderDrive = linePose.shoulderDrive;
  const ready = stance(hero, breath, sway, iaiCharge, menu);
  let { grip, blade, roll } = ready;
  if (idleMove) {
    // 2-tier cinematic samurai transition: far confident anime stroll (>3.1m) -> lethal close Kamae (<3.0m)!
    if (farStroll > 0.01) {
      if (hero === 0) {
        // 赤鬼: Warlord shoulder-carry swagger (肩扛大太刀) when strolling from afar!
        grip.lerp(V(-0.28, 1.24, 0.34), farStroll);
        blade.lerp(V(-0.34, 0.44, -0.83), farStroll);
      } else if (hero === 1) {
        // 雪月: Wandering Ronin relaxed Gedan trailing blade (下段垂刃漫步)
        grip.lerp(V(-0.22, 0.86, 0.41), farStroll);
        blade.lerp(V(-0.18, -0.34, 0.92), farStroll);
      } else if (hero === 2) {
        // 影鴉: Folded-wing low predator prowl
        grip.lerp(V(0.38, 0.84, 0.38), farStroll);
        blade.lerp(V(0.76, -0.22, 0.61), farStroll);
      } else if (hero === 3) {
        // 白鶴: Noble spearman high angled carry
        grip.lerp(V(-0.24, 1.04, 0.28), farStroll);
        blade.lerp(V(0.12, 0.54, 0.83), farStroll);
      } else if (hero === 4) {
        // 不動: Immovable monk diagonal temple march
        grip.lerp(V(-0.24, 1.02, 0.36), farStroll);
        blade.lerp(V(0.46, 0.68, 0.57), farStroll);
      }
    }
    // Living martial-arts weapon poise: responds to Suriashi walk inertia, stop-plant, proximity, and hero flourish
    grip.z += fwdVel * 0.042 + near * 0.028 + closePressure * 0.018;
    grip.y -=
      near * 0.032 +
      closePressure * 0.018 +
      stopPulse * 0.026 +
      Math.max(0, fwdVel) * 0.018;
    grip.x += sideVel * 0.032 + microA * (hero === 2 ? 0.018 : 0.008);
    blade.y -= near * 0.04 + Math.max(0, fwdVel) * 0.035 + stopPulse * 0.04;
    blade.x += sideVel * 0.045 + microB * (hero === 3 ? 0.032 : 0.016);
    if (hero === 0) blade.y += microA * 0.024 - flourish * 0.045;
    if (hero === 1) {
      roll += microB * 0.055 + flourish * 0.26;
      grip.y -= flourish * 0.016;
    }
    if (hero === 2) {
      grip.x += flourish * 0.032;
      blade.y -= flourish * 0.04;
    }
    if (hero === 3) {
      // 白鶴 Seme spear-point micro circle probe
      blade.x += Math.sin(fCycle * 5.7) * flourish * 0.045;
      blade.y += Math.cos(fCycle * 5.7) * flourish * 0.035;
    }
    if (hero === 5) {
      grip.x += iaiCharge * 0.02;
      grip.z += flourish * 0.018; // Subtle thumb koiguchi readiness nudge
    }
  }
  if (action === "attack") {
    const bind = s.bound ? up * smooth((age - s.bound) / 0.1) : 0;
    roll += (key.roll - roll) * up;
    swingPath(grip, blade, key, timeline, hero);
    if (timeline.shiver) {
      grip.y += timeline.shiver;
      blade.y += timeline.shiver * 2.2;
    }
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
  }

  // 6 DISTINCT GUARD & DODGE POSES:
  const guardGrip = (
    [
      V(-0.16, 1.018, 0.51), // 0 赤鬼: diagonal iron-wall brace
      V(-0.16, 1.04, 0.43), // 1 雪月: agile angled willow deflection
      V(0.12, 1.0, 0.44), // 2 影鴉: high tight X-cross guard (paired with off-hand)
      V(-0.14, 0.96, 0.42), // 3 白鶴: diagonal spear shaft parry
      V(-0.08, 1.02, 0.44), // 4 不動: broad central temple halberd barrier
      V(-0.04, 1.08, 0.45), // 5 無心: razor-clean upright vertical center parry
    ][hero] || V(-0.04, 1.0, 0.44)
  ).clone();

  const guardBlade = (
    [
      V(0.63, 0.74, 0.29),
      V(0.56, 0.72, 0.42),
      V(-0.58, 0.66, 0.48),
      V(0.46, 0.78, 0.42),
      V(-0.52, 0.74, 0.42),
      V(0.55, 0.8, 0.25),
    ][hero] || V(0.3, 0.86, 0.4)
  ).clone();

  // Dynamic Directional Kenjutsu Defense (受流 Ukenagashi / 立刀截停 / 摺上 Suriage / 下段封線)
  const threat = s.threatStyle || "";
  if (block > 0.01 && threat) {
    if (
      threat === "finisher" ||
      threat === "special" ||
      (threat === "cut" && s.threatHero === 0)
    ) {
      // Ukenagashi (高架斜受流): raise hilt near temple & slant Shinogi ridge diagonally to shed overhead cleave!
      guardGrip.y += 0.14;
      guardGrip.z += 0.04;
      guardBlade.lerp(V(0.84, 0.36, 0.41), 0.78);
      roll += block * 0.58;
    } else if (threat === "sweep" || threat === "reverse" || threat === "follow") {
      // Tate-Uke (立刀鐵柱截停): lock blade upright vertical against horizontal slashes!
      guardGrip.y -= 0.02;
      guardBlade.lerp(V(0.14, 0.96, 0.24), 0.72);
      roll += block * 0.35;
    } else if (threat === "thrust") {
      // Suriage (摺上斜撥): sweep blade across centerline outward-upward to deflect piercing thrust!
      guardGrip.x += 0.09;
      guardBlade.lerp(V(-0.68, 0.58, 0.45), 0.75);
      roll -= block * 0.48;
    } else if (threat === "dashCut" || threat === "retreat") {
      // Gedan-Uke (下段封線): drop guard low to jam rising cuts!
      guardGrip.y -= 0.11;
      guardBlade.lerp(V(0.48, -0.32, 0.82), 0.68);
    }
  }

  const dodgeGrip =
    [
      V(-0.24, 1.02, 0.34), // 0 赤鬼: compact grounded armored shoulder-step
      V(-0.13, 0.915, 0.456), // 1 雪月: razor-low aerodynamic gale slide
      V(0.37, 0.895, 0.45), // 2 影鴉: coiled low shinobi shadow burst
      V(-0.22, 1.08, 0.28), // 3 白鶴: tall poised crane step-back
      V(-0.19, 1.04, 0.43), // 4 不動: heavy low rock-stance slide
      V(0.26, 0.96, 0.44), // 5 無心: composed minimal sheathed iai sidestep
    ][hero] || V(0.2, 0.85, 0.3);

  const dodgeBlade =
    [
      V(-0.54, 0.58, -0.58),
      V(-0.72, 0.08, 0.67),
      V(0.86, -0.32, 0.34),
      V(-0.36, 0.52, 0.78),
      V(0.82, 0.22, 0.32),
      V(0.14, -0.26, -0.95),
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

  // Shinogi (鎬) roll presentation during block & sweeping Tai-sabaki Suriage parry arc!
  roll += deflect * 0.72 * deflectDir;
  grip.z -= recoil * 0.085 + ring * 0.015 - deflect * 0.11;
  grip.y -= recoil * 0.046 - deflect * 0.13;
  grip.x += deflect * 0.18 * deflectDir;
  blade.z -= recoil * 0.19 + ring * 0.068 - deflect * 0.22;
  blade.y += deflect * 0.34;
  blade.x += deflect * 0.32 * deflectDir;
  grip.x += step.x * step.burst * 0.26;
  grip.z +=
    step.z * step.burst * 0.22 - (step.fwdDash || 0) * step.burst * 0.06;
  grip.y -= step.drop * 0.62 - (step.backHop || 0) * step.burst * 0.08;
  // Distinct back-hop guard screen vs forward-dash tucked blade
  if (step.backHop > 0.3) blade.lerp(V(0.32, 0.74, 0.58), step.burst * 0.55);
  // Fold the arms under a high impact and let low hits drop the point.
  grip.x += armHit * 0.22 * (s.recoilX >= 0 ? 1 : -1);
  grip.y += armHit * 0.2 - legHit * 0.22;
  blade.x += armHit * 0.55;
  blade.y += headHit * 0.48 - legHit * 0.22;
  if (tsuba) {
    // Tsubazeriai (鍔迫合): locked blade guards straining shoulder-to-shoulder
    const strain = sin(t * 74) * 0.009 * tsuba;
    grip.lerp(V(0.02 + strain, 1.08 + strain * 0.6, 0.44), tsuba);
    blade.lerp(V(-0.28 + strain * 4, 0.72, 0.64), tsuba);
  }
  if (s.victory) {
    // 3-stage Samurai Victory Ritual: 殘心 (0..0.3) -> 血振 Chiburi (0.3..0.65) -> 納刀 Noto (0.65..1.0)
    const v = s.victory;
    const chiburi = smooth((v - 0.28) / 0.22) * (1 - smooth((v - 0.54) / 0.16));
    const noto = smooth((v - 0.6) / 0.34);
    const flick = smooth((v - 0.42) / 0.14);
    // Zanshin poised low vigilance
    grip.lerp(V(-0.18, 0.94, 0.44), smooth(v / 0.25) * (1 - noto));
    blade.lerp(V(-0.24, 0.22, 0.92), smooth(v / 0.25) * (1 - noto));
    // Chiburi sharp downward-outward blood flick
    if (chiburi > 0) {
      grip.lerp(V(-0.32, 1.02 - flick * 0.18, 0.38), chiburi);
      blade.lerp(
        V(-0.22 - flick * 0.68, 0.62 - flick * 0.96, 0.72 - flick * 0.44),
        chiburi,
      );
    }
    // Noto calm sheathing back to the left-hip scabbard (or poised carry for polearms)
    if (noto > 0) {
      if (hero === 3 || hero === 4) {
        grip.lerp(V(-0.22, 1.06, 0.36), noto);
        blade.lerp(V(0.16, 0.84, 0.52), noto);
      } else {
        grip.lerp(V(0.22, 0.99, 0.42), noto);
        blade.lerp(V(0.18, -0.22, -0.95), noto);
      }
    }
  }
  grip.x += stagger * 0.034;
  blade.y += breath * 0.33 + 0.009 * stagger;
  const pose = {
    hip,
    pelvisYaw,
    lateral,
    shoulderDrive,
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
    q: new Quaternion(),
    blade: blade.normalize(),
    roll,
  };
  if (s.contact && age < transition(s.contact.action, action)) {
    const old = motion(
      s.contact.time ?? t,
      s.contact,
      H,
      menu,
      s.contact.stride ?? stride,
      hero,
    );
    blend(pose, old, s);
  }
  orient(pose);
  return pose;
}
