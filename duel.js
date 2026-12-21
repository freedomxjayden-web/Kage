import { profiles, attackWindow } from "./animation/profiles.js";
import { travel } from "./animation/evade.js";
import { roster } from "./roster.js";
import {
  sample,
  swept,
  active,
  contact,
  front,
  armor,
  recovering,
  phase,
} from "./collision.js";
import { plant } from "./footwork.js";
export const arenaRadius = 5.15;
const angle = (x) => Math.atan2(Math.sin(x), Math.cos(x));
const target = (f, b) => Math.atan2(b.x - f.x, b.z - f.z);
import { settings } from "./tuning.js";
// Fixed-step duel simulation. Positive z points towards the viewer.
// damage, reach, pace, guard, step, invulnerability, parry
export const weapons = [
  [19, 2.02, 1.62, 0.96, 1.28, 0.304, 0.145],
  [13, 1.74, 2.26, 0.56, 1.56, 0.269, 0.125],
  [10, 1.44, 2.52, 0.46, 1.62, 0.256, 0.112],
  [15, 2.35, 1.84, 0.68, 1.32, 0.283, 0.127],
  [17, 2.19, 1.7, 0.87, 1.32, 0.285, 0.137],
  [14, 1.83, 2.08, 0.62, 1.42, 0.268, 0.13],
].map(([damage, reach, pace, guard, step, inv, perfect], i) => ({
  ...roster[i],
  ...profiles[i],
  damage,
  reach,
  pace,
  guard,
  step,
  inv,
  perfect,
}));
export const maxHP = 120;
export const styleRanks = [
  { rank: "", title: "", min: 0, color: "#cbbba0" },
  { rank: "D", title: "凡", min: 12, color: "#b5bcc8" },
  { rank: "C", title: "銳", min: 28, color: "#7cc8ff" },
  { rank: "B", title: "疾", min: 48, color: "#6ef0b4" },
  { rank: "A", title: "豪", min: 74, color: "#ffd866" },
  { rank: "S", title: "鬼", min: 105, color: "#ff8c3a" },
  { rank: "SS", title: "神", min: 145, color: "#ff3c54" },
  { rank: "SSS", title: "劍聖無雙", min: 195, color: "#ffe99e" },
];
export function rankIndex(score) {
  let r = 0;
  for (let i = 1; i < styleRanks.length; i++)
    if (score >= styleRanks[i].min) r = i;
  return r;
}
function awardStyle(f, pts, moveKey = "") {
  const repeat = moveKey && f.lastStyleKey === moveKey ? 0.5 : 1.15;
  if (moveKey) f.lastStyleKey = moveKey;
  f.styleScore = Math.min(240, (f.styleScore || 0) + pts * repeat);
  f.styleTimer = 3.2;
  f.styleRank = rankIndex(f.styleScore);
  f.maxStyleRank = Math.max(f.maxStyleRank || 0, f.styleRank);
}
function addKi(f, amount) {
  const rankMult = (f.styleRank || 0) >= 5 ? 1.38 : 1;
  f.ki = Math.min(100, (f.ki || 0) + amount * rankMult);
}
const clamp = (n, a, b) => Math.min(b, Math.max(a, n)),
  distance = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
function fighter(hero, side) {
  const id = roster[hero].frame;
  return {
    id,
    hero,
    renderIndex: hero,
    w: weapons[hero],
    blocks: 0,
    breaks: 0,
    feints: 0,
    still: 0,
    maxCombo: 0,
    maxStyleRank: 0,
    x: -side * 1.94,
    z: 0,
    airY: 0,
    airVy: 0,
    juggled: false,
    ki: 35,
    styleScore: 0,
    styleRank: 0,
    styleTimer: 0,
    lastStyleKey: "",
    hitLanded: false,
    trickStep: false,
    ultBurst: false,
    jcTimer: 0,
    jcHits: 0,
    slot: side < 0 ? 1 : 0,
    yaw: (side * Math.PI) / 2,
    stride: 0,
    vx: 0,
    vz: 0,
    pushX: 0,
    pushZ: 0,
    hp: maxHP,
    maxHp: maxHP,
    isBoss: false,
    bossId: -1,
    bossPhase: 1,
    bossScale: 1,
    bossWaveCd: 2.8,
    bossPerilCd: 4.6,
    perilous: false,
    deathblow: 0,
    posture: 0,
    blood: 0,
    mark: 0,
    koFell: false,
    hitPart: "",
    action: "idle",
    age: 0,
    total: 0,
    speed: 0,
    wind: 0,
    style: "",
    deflect: 0,
    power: 0,

    cool: 0,
    chain: 0,
    chainStep: 0,
    combo: 0,
    comboTimer: 0,
    hits: 0,
    attacks: 0,
    parries: 0,
    queued: null,
  };
}
function snapshot(f) {
  return {
    ...f,
    previous: null,
    current: null,
    contact: null,
    originRig: null,
  };
}
function enter(f, action, total = 0) {
  f.passing = false;
  f.trickStep = false;
  f.hitLanded = false;
  f.ultBurst = false;
  f.perilous = false;
  f.waveFired = false;
  f.feintRead = false;
  f.softFeinted = false;
  f.still = 0;
  f.bindCut = false;
  f.bound = false;
  f.guardLimit = 0;
  f.swung = false;
  f.contact = null;
  f.action = action;
  f.age = 0;
  f.total = total;
  f.speed = 0;
  if (action !== "idle") {
    f.moveFwd = 0;
    f.moveSide = 0;
  }
  f.resolved = false;
  f.cued = false;
  f.burst = false;
}
// Final recovery can be shortened. Invulnerability, damage and guard windows cannot.
export function cancelLead(f) {
  if (f.action === "attack" && f.style !== "special" && f.style !== "ultimate")
    return f.id ? 0.09 : 0.065;
  if (f.action === "block") return 0.085;
  if (f.action === "dodge") return f.id ? 0.06 : 0.045;
  return 0;
}
function finish(f) {
  if (
    f.action === "attack" &&
    ["cut", "sweep", "thrust", "dashCut", "bash", "launcher"].includes(f.style)
  ) {
    f.chain = f.id ? 0.58 : 0.52;
    f.chainStep = 1;
  } else if (
    f.action === "attack" &&
    (f.style === "follow" || f.style === "airCut")
  ) {
    f.chain = f.id ? 0.58 : 0.52;
    f.chainStep = 2;
  } else if (
    f.action === "attack" &&
    f.style === "finisher" &&
    f.hitLanded
  ) {
    f.chain = 0.55;
    f.chainStep = 3;
  } else {
    f.chainStep = 0;
  }
  if (f.action === "block") f.cool = 0.19;
  enter(f, "idle");
}
const dirAttack = (x, z, chain, chainStep, rivalAir = 0) =>
  rivalAir > 0.14
    ? chainStep >= 2
      ? "finisher"
      : "airCut"
    : chain > 0 && x < -0.45
      ? "launcher"
      : chain > 0 && Math.abs(z) > 0.55
        ? "spinSlash"
        : Math.abs(z) > 0.55
          ? "sweep"
          : x > 0.45
            ? "thrust"
            : x < -0.45
              ? "retreat"
              : chain > 0
                ? chainStep >= 3
                  ? "spinSlash"
                  : chainStep >= 2
                    ? "finisher"
                    : "follow"
                : "cut";
function decide(f, button, x, z, emit, rival = null) {
  // One-Tap Dedicated Launcher button ("launch" — PC E/I or Mobile touch button!)
  if (button === "launch") {
    if (
      f.action === "hurt" ||
      f.action === "dead" ||
      f.action === "tsuba" ||
      f.action === "roar"
    )
      return false;
    const canCancel =
      f.action === "idle" ||
      f.action === "dodge" ||
      (f.action === "attack" && f.resolved && f.hitLanded && f.style !== "ultimate");
    if (!canCancel) return false;
    const blendSnap = f.action !== "idle" ? snapshot(f) : null;
    f.queued = null;
    f.style = "launcher";
    f.attacks++;
    const w = f.w;
    f.wind = w.wind * 0.72;
    f.range = w.reach + 0.14;
    f.rangeHint = f.range + 0.8;
    f.advance = 0.62;
    f.damage = Math.round(w.damage * 0.94);
    f.power = f.chain = f.chainStep = 0;
    enter(f, "attack", f.wind + w.recovery * 0.74);
    if (blendSnap) f.contact = blendSnap;
    return true;
  }
  if (button === "ultimate") {
    if (
      (f.ki || 0) < 100 ||
      f.action === "hurt" ||
      f.action === "dead" ||
      f.action === "tsuba" ||
      (f.action === "attack" && f.style === "ultimate")
    )
      return false;
    const blendSnap = f.action !== "idle" ? snapshot(f) : null;
    f.ki = 0;
    f.queued = null;
    f.style = "ultimate";
    f.attacks++;
    const w = f.w;
    f.wind = f.hero === 5 ? 0.34 : f.id ? 0.36 : 0.44;
    f.range = w.reach + 1.1;
    f.rangeHint = f.range + 1.4;
    f.advance = f.hero === 5 ? 0.35 : 2.2;
    f.damage = f.hero === 5 ? 12 : Math.round(w.damage * 2.15);
    f.power = f.chain = f.chainStep = 0;
    enter(f, "attack", f.wind + 0.64);
    if (blendSnap) f.contact = blendSnap;
    awardStyle(f, 45, "ultimate");
    if (emit) emit("ultimateStart", f, rival);
    return true;
  }
  if (button === "block" && (f.cool > 0 || f.action === "block")) return false;
  let forcedStyle = null,
    fastFeint = false,
    blendSnap = null;
  if (f.action !== "idle") {
    // 0. DMC Hit-Confirm Phantom Trick-Step Cancel (瞬影取消): press Dodge right after landing a hit to flash behind rival!
    if (
      f.action === "attack" &&
      f.resolved &&
      f.hitLanded &&
      f.style !== "ultimate" &&
      button === "dodge" &&
      f.age <= attackWindow(f).end + attackWindow(f).hold + 0.06
    ) {
      blendSnap = snapshot(f);
      const keepChain = Math.max(f.chain || 0, 0.72);
      const keepStep = Math.min(2, Math.max(1, f.chainStep || 1));
      f.comboTimer = Math.max(f.comboTimer || 0, 2.4);
      enter(f, "dodge", 0.23);
      f.trickStep = true;
      f.passing = true;
      f.path = true;
      f.dx = Math.abs(x) > 0.2 ? x : 0.85;
      f.dz = Math.abs(z) > 0.2 ? z : f.slot ? -0.85 : 0.85;
      f.origin = { x: f.x, z: f.z, yaw: f.yaw };
      f.orbitStart = rival ? target(rival, f) : f.yaw + Math.PI;
      f.orbitGap = rival ? distance(f, rival) : 1.4;
      f.chain = keepChain;
      f.chainStep = keepStep;
      f.contact = blendSnap;
      awardStyle(f, 18, "trickStep");
      addKi(f, 10);
      if (emit) emit("trickStep", f, rival);
      return true;
    }
    const inWindFeint =
      f.action === "attack" &&
      f.style !== "special" &&
      f.style !== "ultimate" &&
      f.style !== "bash" &&
      f.age > 0.04 &&
      f.age < f.wind * 0.56 &&
      f.posture < 88;
    // 1. Soft-Feint (虛實變招): during attack wind-up, hold a DIFFERENT direction + Attack to whip into a new angle!
    const hasDir = Math.abs(x) > 0.45 || Math.abs(z) > 0.55;
    const altStyle = hasDir ? dirAttack(x, z, 0, 0, 0) : null;
    if (
      inWindFeint &&
      button === "attack" &&
      !f.softFeinted &&
      altStyle &&
      altStyle !== f.style
    ) {
      blendSnap = snapshot(f);
      f.posture = Math.min(95, f.posture + 14);
      f.feints++;
      f.feintTag = "虛實變招";
      if (emit) emit("feint", f);
      forcedStyle = altStyle;
      fastFeint = true;
      enter(f, "idle");
      f.softFeinted = true;
    } else if (inWindFeint && (button === "block" || button === "dodge")) {
      // 2. Attack wind-up feint: Forward+Block -> 破勢撞擊 (bash), Block -> 收刀見切, Dir+Dodge -> 殘影變步
      blendSnap = snapshot(f);
      f.posture = Math.min(
        95,
        f.posture + (button === "block" && x > 0.45 ? 8 : 10),
      );
      f.feints++;
      if (button === "block" && x > 0.45) {
        f.feintTag = "破勢變招";
        if (emit) emit("feint", f);
        button = "attack";
        forcedStyle = "bash";
      } else {
        f.feintTag = button === "block" ? "收刀見切" : "殘影變步";
        if (emit) emit("feint", f);
      }
      enter(f, "idle");
    } else if (
      // 3. Dodge-Cancel Slash (穿影閃斬 / 回馬削): press Attack past 38% of dodge (or instantly after Trick-Step!)
      f.action === "dodge" &&
      button === "attack" &&
      (f.trickStep ? f.age >= 0.12 : f.age >= f.w.evade * 0.38)
    ) {
      blendSnap = snapshot(f);
      forcedStyle =
        rival && rival.airY > 0.14
          ? "airCut"
          : f.dx < -0.45 || x < -0.45
            ? "retreat"
            : "dashCut";
      fastFeint = forcedStyle === "retreat" || f.trickStep;
      enter(f, "idle");
    } else if (
      // 4. Guard-Cancel (化守為撞 / 卸力滑步): from active block, Forward+Attack -> bash, Dodge -> slip-step!
      f.action === "block" &&
      f.age > 0.05 &&
      f.age < f.w.guard &&
      f.posture < 88 &&
      ((button === "attack" && x > 0.45) || button === "dodge")
    ) {
      blendSnap = snapshot(f);
      if (button === "attack") {
        f.posture = Math.min(95, f.posture + 8);
        forcedStyle = "bash";
      } else {
        f.posture = Math.min(95, f.posture + 8);
        f.feintTag = "卸力滑步";
        if (emit) emit("feint", f);
      }
      enter(f, "idle");
    } else {
      // 5. Branching Combo Flow: hit-confirm flows fast into follow-ups, launchers, air-cuts & 360° spin-slashes!
      const hitChain =
        f.action === "attack" &&
        f.resolved &&
        f.hitLanded &&
        button === "attack" &&
        (f.id === 1 ||
          f.combo >= 2 ||
          ["launcher", "airCut", "spinSlash"].includes(f.style)) &&
        [
          "cut",
          "sweep",
          "thrust",
          "dashCut",
          "bash",
          "follow",
          "launcher",
          "airCut",
          "finisher",
        ].includes(f.style);
      const finishLead =
        f.action === "attack"
          ? Math.max(0, f.total - attackWindow(f).end - attackWindow(f).hold)
          : Infinity;
      const lead = Math.min(
        finishLead,
        hitChain ? (f.id ? 0.19 : 0.14) : cancelLead(f),
      );
      if (f.age + 1e-8 < f.total - lead) return false;
      blendSnap = snapshot(f);
      finish(f);
    }
  }
  f.queued = null;
  let w = f.w;
  if (button === "attack") {
    let style =
      f.power > 0 && forcedStyle !== "bash"
        ? "special"
        : forcedStyle ||
          dirAttack(x, z, f.chain, f.chainStep, rival?.airY || 0);
    if (!blendSnap && (f.deflect > 0 || f.still >= 0.48))
      blendSnap = snapshot(f);
    f.style = style;
    f.counterSource = style === "special" ? f.powerSource : null;
    f.attacks++;
    const rankSpeed = (f.styleRank || 0) >= 5 && f.chain > 0 ? 0.91 : 1;
    const [wind, recovery, range, advance, mult] = {
      special: [0.273, 0.66, 2.22, 2.15, 1.72],
      finisher: [w.wind * 0.92, w.recovery + 0.16, w.reach + 0.16, 0.7, 1.42],
      sweep: [w.wind + 0.069, w.recovery, w.reach - 0.1, 0.28, 0.96],
      thrust: [w.wind + 0.053, w.recovery + 0.126, w.reach + 0.1, 0.88, 0.94],
      retreat: [
        w.wind * 0.74,
        w.recovery,
        w.reach,
        f.hero === 3 ? -0.84 : -0.44,
        0.84,
      ],
      follow: [w.wind * 0.78, w.recovery + 0.053, w.reach + 0.05, 0.36, 1.15],
      cut: [w.wind, w.recovery, w.reach, 0.26, 1],
      dashCut: [w.wind * 0.68, w.recovery * 0.92, w.reach + 0.04, 0.68, 0.96],
      bash: [f.id ? 0.28 : 0.32, 0.45, 1.48, 0.96, 0.28],
      launcher: [w.wind * 0.76, w.recovery * 0.78, w.reach + 0.08, 0.56, 0.92],
      airCut: [w.wind * 0.62, w.recovery * 0.68, w.reach + 0.14, 0.64, 0.98],
      spinSlash: [w.wind * 0.84, w.recovery * 0.92, w.reach + 0.2, 0.82, 1.28],
    }[style];
    f.draw = f.hero === 5 && style === "cut" && !fastFeint && f.still >= 0.5;
    f.meikyo = f.draw && f.still >= 1.15;
    const feintMult = (fastFeint ? 0.74 : 1) * rankSpeed;
    f.wind =
      wind * feintMult -
      (f.meikyo ? 0.178 : f.draw ? 0.157 : 0) -
      (f.hero === 3 && style === "thrust" ? 0.09 : 0);
    f.rangeHint =
      range +
      (f.hero === 2 ? 0.37 : 0.71) +
      (style === "thrust" || f.draw ? 0.52 : 0) +
      (f.meikyo ? 0.36 : 0);
    f.range = range;

    f.advance =
      advance +
      (f.hero === 2 && advance > 0 ? 0.22 : 0) +
      (fastFeint && advance > 0 ? 0.16 : 0) +
      (f.meikyo ? 0.96 : f.draw ? 0.58 : 0);
    f.damage =
      style === "bash"
        ? 4
        : Math.round(
            w.damage * mult * (f.meikyo ? 1.65 : f.draw ? 1.4 : 1),
          );
    const keepSoft = f.softFeinted;
    f.power = f.chain = f.chainStep = 0;
    enter(f, "attack", f.wind + recovery);

    f.softFeinted = keepSoft;
    if (blendSnap) f.contact = blendSnap;
  } else if (button === "block" && f.cool <= 0) {
    enter(f, "block", w.guard + 0.26);
    if (blendSnap) f.contact = blendSnap;
    if (emit) emit("guardUp", f);
  } else if (button === "dodge") {
    let d = Math.hypot(x, z);
    f.dx = d > 0.2 ? x / d : -1;
    f.dz = d > 0.2 ? z / d : 0;
    f.origin = { x: f.x, z: f.z, yaw: f.yaw };
    f.path = false;
    f.originRig = sample(f, f.time || 0);
    enter(f, "dodge", w.evade);
    if (blendSnap) f.contact = blendSnap;
    if (emit) emit("dodgeStart", f);
  } else return false;
  return true;
}
function fence(f) {
  const d = Math.hypot(f.x, f.z);
  if (d > arenaRadius) {
    f.x *= arenaRadius / d;
    f.z *= arenaRadius / d;
  }
}
export function separate(p, e) {
  fence(p);
  fence(e);
  const spacing = 0.94;
  for (let k = 0; k < 6; k++) {
    const d = distance(p, e);
    if (d >= spacing - 1e-7) return;
    const x = d ? (p.x - e.x) / d : Math.sin(p.yaw),
      z = d ? (p.z - e.z) / d : Math.cos(p.yaw);
    const move = (spacing - d) / 2;
    p.x += x * move;
    p.z += z * move;
    e.x -= x * move;
    e.z -= z * move;
    fence(p);
    fence(e);
  }
  if (distance(p, e) < spacing - 0.0001) {
    const normal = Math.atan2(p.z - e.z, p.x - e.x);
    const mx = (p.x + e.x) * 0.5,
      mz = (p.z + e.z) * 0.5;
    const k = Math.min(
      1,
      (arenaRadius - spacing * 0.5) / (Math.hypot(mx, mz) || 1),
    );
    p.x = mx * k + Math.cos(normal) * spacing * 0.5;
    p.z = mz * k + Math.sin(normal) * spacing * 0.5;
    e.x = mx * k - Math.cos(normal) * spacing * 0.5;
    e.z = mz * k - Math.sin(normal) * spacing * 0.5;
  }
}
function push(f, from, strength, hit) {
  const x = f.x - from.x,
    z = f.z - from.z,
    d = Math.hypot(x, z) || 1;
  const vx = hit?.velocity.x || 0,
    vz = hit?.velocity.z || 0,
    s = Math.hypot(vx, vz) || 1;
  const dx = x / d + (vx / s) * 0.52,
    dz = z / d + (vz / s) * 0.52;
  f.pushX = strength * dx;
  f.pushZ = strength * dz;
  f.recoilX = dx * Math.cos(f.yaw) - dz * Math.sin(f.yaw);
  f.recoilZ = -dx * Math.sin(f.yaw) - dz * Math.cos(f.yaw);
}
export class Duel {
  constructor(
    id,
    emit = () => {},
    rng = Math.random,
    opponent = id === 0 ? 1 : 0,
    level = 1,
  ) {
    this.level = level;
    this.p = fighter(id, 1);
    this.e = fighter(opponent, -1);
    this.players = [this.p, this.e];
    this.emit = emit;
    this.rng = rng;
    this.time = 0;
    this.clock = 90;
    this.aiWait = 0.65;
    this.repetition = 0;
    this.responded = false;
    this.aiX = 0;
    this.aiZ = 0;
    this.ended = false;
    this.boss = null;
    this.projectiles = [];
    this.projSeq = 0;
    this.allowExecutions = false;
  }
  setupBoss(bossCfg) {
    this.boss = bossCfg;
    const e = this.e;
    e.isBoss = true;
    e.bossId = bossCfg.id;
    e.bossPhase = 1;
    e.bossScale = bossCfg.scale || 1.5;
    e.maxHp = bossCfg.maxHP || 240;
    e.hp = e.maxHp;
    e.bossWaveCd = 2.6;
    e.bossPerilCd = 4.4;
    this.clock = 150;
    this.p.x = -2.4;
    e.x = 2.4;
  }
  spawnProjectile(owner, angleOffset = 0, kind = "ghost") {
    const yaw = owner.yaw + angleOffset;
    const speed = kind === "fire" ? 7.8 : 9.4;
    this.projectiles.push({
      id: ++this.projSeq,
      owner,
      x: owner.x + Math.sin(yaw) * 1.15,
      z: owner.z + Math.cos(yaw) * 1.15,
      vx: Math.sin(yaw) * speed,
      vz: Math.cos(yaw) * speed,
      yaw,
      radius: kind === "fire" ? 0.64 : 0.52,
      damage: kind === "fire" ? 19 : 15,
      kind,
      life: 2.2,
      reflected: false,
    });
    this.emit("projectileSpawn", owner, owner === this.p ? this.e : this.p);
  }
  input(key, x = 0, z = 0, f = this.p) {
    if (this.ended) return "ignored";
    const other = f === this.p ? this.e : this.p;
    // 《隻狼》 Sekiro Deathblow Execution (忍殺・破防處決)!
    if (
      this.allowExecutions &&
      (key === "attack" || key === "ultimate") &&
      (other.deathblow || 0) > 0 &&
      distance(f, other) < 3.45 &&
      f.action !== "hurt" &&
      f.action !== "dead" &&
      f.action !== "roar" &&
      !(f.action === "attack" && f.style === "deathblow")
    ) {
      const blendSnap = f.action !== "idle" ? snapshot(f) : null;
      // Snap cleanly into dramatic close-range execution spacing
      const ang = target(other, f);
      const gap = other.isBoss ? 1.38 : 1.12;
      f.x = other.x + Math.sin(ang) * gap;
      f.z = other.z + Math.cos(ang) * gap;
      f.yaw = target(f, other);
      f.style = "deathblow";
      f.attacks++;
      f.wind = 0.24;
      f.range = 2.6;
      f.advance = 0.4;
      f.damage = other.isBoss
        ? other.bossPhase === 1
          ? Math.max(45, other.hp - Math.round(other.maxHp * 0.49))
          : Math.max(95, other.hp)
        : other.hp;
      f.power = f.chain = f.chainStep = 0;
      other.deathblow = 0;
      enter(f, "attack", 0.78);
      if (blendSnap) f.contact = blendSnap;
      awardStyle(f, 70, "deathblow");
      addKi(f, 35);
      this.emit("deathblowStart", f, other);
      return "executed";
    }
    // Interactive Tsubazeriai (鍔迫合) locked-blade struggle!
    if (f.action === "tsuba") {
      if (f.age < 0.12) return "ignored";
      const other = f === this.p ? this.e : this.p;
      if (key === "attack") {
        const snap = snapshot(other);
        enter(other, "hurt", 0.52);
        other.contact = snap;
        other.posture = Math.min(99, other.posture + 28);
        push(other, f, 5.2);
        const selfSnap = snapshot(f);
        enter(f, "idle");
        f.contact = selfSnap;
        f.power = 1.45;
        f.powerSource = "tsuba";
        this.emit("tsubaWin", f, other);
        return "executed";
      }
      if (key === "dodge") {
        enter(other, "idle");
        enter(f, "idle");
        return decide(f, "dodge", -1, z, this.emit) ? "executed" : "ignored";
      }
      return "ignored";
    }
    if (decide(f, key, x, z, this.emit, other)) return "executed";
    if (settings.buffer > 0) {
      f.queued = { key, x, z, ttl: settings.buffer / 1000 };
      return "buffered";
    }
    return "ignored";
  }
  think(dt) {
    const a = this.e,
      b = this.p,
      d = distance(a, b),
      gap = Math.abs(Math.sin(target(a, b) - a.yaw)) * d;
    this.aiWait -= dt;
    if (b.action !== "attack") this.responded = false;
    if (b.action === "attack" && b.attacks !== this.lastAttack) {
      this.lastAttack = b.attacks;
      this.responded = false;
      const predictable =
        b.style === this.lastStyle ||
        ["cut", "follow", "finisher"].includes(b.style);
      this.lastStyle = b.style;
      this.repetition = predictable ? Math.min(4, this.repetition + 1) : 0;
      this.reaction = [0.355, 0.216, 0.156][this.level] + this.rng() * 0.089;
    }
    if (
      b.action !== "attack" &&
      (b.age > 1 || b.action === "block" || b.action === "dodge")
    )
      this.repetition = 0;
    // Decide once per visible commitment. Never inspect buffered player inputs.
    if (
      a.action === "attack" &&
      !a.feintRead &&
      a.style !== "special" &&
      a.age >= 0.092 &&
      a.age < a.wind * 0.46 &&
      a.posture < 55 &&
      b.action === "block" &&
      b.age > 0.07
    ) {
      a.feintRead = true;
      if (this.rng() < [0.04, 0.26, 0.53][this.level]) {
        decide(a, "dodge", 0.55, this.rng() < 0.5 ? 1 : -1, this.emit);
        this.aiWait = 0.22;
      }
    }
    if (
      a.action === "dodge" &&
      a.passing &&
      a.age >= a.w.evade * 0.48 &&
      d < a.w.reach + 0.48 &&
      this.level >= 1
    ) {
      decide(a, "attack", 0.6, 0, this.emit);
      this.aiWait = a.total + 0.14;
      return;
    }
    if (a.action === "tsuba") {
      if (a.age >= [0.38, 0.29, 0.21][this.level]) this.input("attack", 0, 0, a);
      return;
    }
    if (a.action === "roar") return;
    if (a.action !== "idle") return;
    // Boss AI Special Signatures: Sword-Qi / Fire-Wave Barrages & Red "危" Perilous Unblockables!
    if (a.isBoss) {
      a.bossWaveCd = Math.max(0, (a.bossWaveCd || 0) - dt);
      a.bossPerilCd = Math.max(0, (a.bossPerilCd || 0) - dt);
      if (a.bossWaveCd <= 0 && d > 1.75 && d < 6.4 && this.aiWait <= 0.08) {
        a.bossWaveCd = a.bossPhase === 2 ? 3.2 : 4.6;
        if (decide(a, "attack", 0, 1, this.emit, b)) {
          a.wind = a.bossPhase === 2 ? 0.48 : 0.56;
          a.total = a.wind + 0.62;
          a.waveShot = true;
          this.aiWait = a.total + 0.25;
          return;
        }
      }
      if (a.bossPerilCd <= 0 && d < 3.4 && this.aiWait <= 0.12) {
        a.bossPerilCd = a.bossPhase === 2 ? 4.4 : 6.2;
        if (decide(a, "attack", 1, 0, this.emit, b)) {
          a.perilous = true;
          a.wind = a.bossPhase === 2 ? 0.66 : 0.76;
          a.total = a.wind + 0.68;
          a.damage = Math.round(a.w.damage * (a.bossPhase === 2 ? 1.9 : 1.55));
          a.advance = 1.95;
          this.emit("perilous", a, b);
          this.aiWait = a.total + 0.3;
          return;
        }
      }
    }
    if (a.power > 0 && a.age > 0.09) {
      decide(a, "attack", 0, 0);
      return;
    }
    // Only respond to a visible wind-up once per attack. There is no input reading.

    if (
      b.action === "attack" &&
      b.age >= this.reaction &&
      b.age < b.wind &&
      !this.responded &&
      d < b.rangeHint
    ) {
      this.responded = true;
      const roll = this.rng() + [0.25, 0, -0.104][this.level];
      if (roll < 0.09 + this.repetition * 0.117 && decide(a, "block", 0, 0))
        return;
      if (roll < 0.2 + this.repetition * 0.177) {
        decide(
          a,
          "dodge",
          b.style === "thrust" ? 0.1 : -0.45,
          this.rng() < 0.5 ? 1 : -1,
        );
        return;
      }
    }
    if (
      this.repetition >= 2 &&
      b.action === "attack" &&
      b.age < b.wind &&
      d < b.range + 0.52
    )
      return;
    if (
      this.repetition >= 2 &&
      b.action === "attack" &&
      b.age >= b.wind &&
      d < a.w.reach + 0.21 &&
      gap < 0.63 &&
      a.age > 0.045
    ) {
      decide(a, "attack", 0, 0);
      this.aiWait = a.total + 0.31;
      return;
    }
    if (
      this.level > 0 &&
      recovering(b) &&
      !b.resolved &&
      this.aiWait < 0.22 &&
      d < a.w.reach + 0.62 &&
      a.age > 0.12
    ) {
      decide(a, "attack", d > a.w.reach || a.hero === 3 ? 1 : 0, 0, this.emit);
      this.aiWait = a.total + 0.24;
      return;
    }
    if (this.aiWait <= 0) {
      const r = this.rng();
      const cautious = a.posture > 65 || (a.hp < 45 && b.hp > a.hp + 20);
      this.aiWait = (cautious ? 0.24 : 0.17) + this.rng() * 0.24;
      // Chain AI 2-hit / 3-hit combos when in close range
      if (a.chain > 0 && d < a.w.reach + 0.36 && r < (a.id ? 0.72 : 0.58)) {
        decide(a, "attack", 0, 0, this.emit);
        this.aiWait = a.total + 0.16 + this.rng() * 0.26;
        return;
      }
      // Anti-turtle personality AI (level >= 1): punish passive guarding with 破勢撞擊 or shadow flank!
      if (
        this.level >= 1 &&
        b.action === "block" &&
        d < 1.85 &&
        r < (a.hero === 0 || a.hero === 4 ? 0.55 : 0.38)
      ) {
        if (a.hero === 2) {
          decide(a, "dodge", 0.75, r < 0.2 ? 0.85 : -0.85, this.emit);
        } else {
          // Forward + Attack during guard -> bash or aggressive thrust pressure
          decide(a, "attack", 1, 0, this.emit);
        }
        this.aiWait = a.total + 0.16;
        return;
      }
      // 5 · 無心 AI: psychological Iaido stillness standoff at mid-range, then explosive flash-draw!
      if (
        a.hero === 5 &&
        b.action === "idle" &&
        d > 1.45 &&
        d < 2.65 &&
        a.still < 0.52 &&
        r < 0.52
      ) {
        this.aiX = 0;
        this.aiZ = 0;
        this.aiWait = 0.14;
        return;
      }
      if (a.hero === 5 && a.still >= 0.5 && d < 2.38 && gap < 0.9) {
        decide(a, "attack", 0, 0, this.emit);
        this.aiWait = a.total + 0.22;
        return;
      }
      // 2 · 影鴉 AI: shadow flank passing-dodge around guarding opponents
      if (
        a.hero === 2 &&
        d < 1.8 &&
        (b.action === "block" || r < 0.24) &&
        !cautious
      ) {
        decide(a, "dodge", 0.75, r < 0.5 ? 0.85 : -0.85, this.emit);
        this.aiWait = a.total + 0.12;
        return;
      }
      // 3 · 白鶴 AI: crane back-step sweep (回馬槍) when crowded inside spear sweet-spot
      if (a.hero === 3 && d < 1.45 && r < 0.62) {
        decide(a, "attack", -1, 0, this.emit);
        this.aiWait = a.total + 0.18;
        return;
      }
      this.aiZ = r > 0.62 ? 0.62 : r < 0.22 ? -0.58 : 0;
      this.aiX =
        (cautious || a.hero === 3 || a.hero === 5) && d < a.w.reach + 0.15
          ? -0.35
          : 1;
      if (d < a.w.reach + 0.55 && gap < 1.25) {
        if (r < (cautious ? 0.52 : 0.68)) {
          const towards = a.hero === 3 || d > a.w.reach + 0.08 || r < 0.2;
          const wantSweep =
            gap > (a.hero === 4 ? 0.32 : 0.52) ||
            r <
              (a.hero === 4
                ? 0.48
                : a.hero === 0
                  ? 0.28
                  : a.hero === 3
                    ? 0
                    : 0.12);
          decide(a, "attack", towards ? 1 : 0, wantSweep ? 0.9 : 0, this.emit);
          this.aiWait =
            a.total + [0.6, 0.18, 0.12][this.level] + this.rng() * 0.34;
        } else if (r < 0.8 && d < a.w.reach + 0.1)
          decide(a, "block", 0, 0, this.emit);
        else {
          this.aiX = -0.45;
          this.aiZ = this.rng() < 0.5 ? 0.72 : -0.72;
        }
      }
    }
  }
  update(f, b, x, z, dt) {
    f.age += dt;
    if (f.guardAge != null && (f.guardAge += dt) > 0.26) {
      f.guardAge = null;
      f.guardForce = 0;
    }
    const prevStill = f.still || 0;
    f.still = f.action === "idle" && Math.hypot(x, z) < 0.1 ? prevStill + dt : 0;
    if (f.hero === 5 && prevStill < 0.5 && f.still >= 0.5)
      this.emit("koiguchi", f, b);
    if (f.hero === 5 && prevStill < 1.15 && f.still >= 1.15)
      this.emit("meikyo", f, b);
    if (f.action === "dead" && !f.koFell && f.age >= 0.68) {
      f.koFell = true;
      this.emit("koFall", f, b);
    }
    for (let k of ["cool", "power", "chain", "deflect", "comboTimer", "styleTimer", "deathblow"])
      f[k] = Math.max(0, (f[k] || 0) - dt);
    // Boss Phase 2 Blood-Moon / Thunder Awakening at 50% HP!
    if (f.isBoss && f.bossPhase === 1 && f.hp > 0 && f.hp <= f.maxHp * 0.5) {
      f.bossPhase = 2;
      f.posture = 0;
      f.deathblow = 0;
      f.hp = Math.max(f.hp, Math.round(f.maxHp * 0.5));
      enter(f, "roar", 1.02);
      push(b, f, 8.2);
      this.emit("bossPhase2", f, b);
    }
    // Fire Boss Sword-Qi / Fire-Wave Projectiles right at the swing apex!
    if (
      f.action === "attack" &&
      f.waveShot &&
      !f.waveFired &&
      f.age >= f.wind - 0.04
    ) {
      f.waveFired = true;
      f.waveShot = false;
      const kind = f.bossId === 1 ? "fire" : "ghost";
      if (f.bossPhase === 2) {
        this.spawnProjectile(f, -0.34, kind);
        this.spawnProjectile(f, 0, kind);
        this.spawnProjectile(f, 0.34, kind);
      } else {
        this.spawnProjectile(f, 0, kind);
      }
    }
    // Resolve Sekiro Deathblow Execution strike cleanly at wind apex!
    if (
      f.action === "attack" &&
      f.style === "deathblow" &&
      !f.resolved &&
      f.age >= f.wind
    ) {
      f.resolved = true;
      f.hitLanded = true;
      const dmg = Math.min(b.hp, f.damage);
      b.hp -= dmg;
      f.hits++;
      f.combo = (f.combo || 0) + 1;
      f.comboTimer = 2.4;
      f.maxCombo = Math.max(f.maxCombo, f.combo);
      b.posture = 0;
      b.hitPart = "忍殺";
      b.impact = {
        at: { x: b.x, y: 1.18, z: b.z },
        velocity: { x: Math.sin(f.yaw) * 5, z: Math.cos(f.yaw) * 5 },
      };
      f.impact = b.impact;
      f.blood = 1;
      push(b, f, 9.2);
      const snap = snapshot(b);
      enter(b, b.hp ? "hurt" : "dead", b.hp ? 0.65 : 99);
      b.contact = snap;
      this.emit("deathblowHit", f, b, dmg);
    }
    if (f.comboTimer <= 0) f.combo = 0;
    if (f.styleTimer <= 0 && f.styleScore > 0) {
      f.styleScore = Math.max(0, f.styleScore - 26 * dt);
      f.styleRank = rankIndex(f.styleScore);
    }
    if (f.chain <= 0) f.chainStep = 0;
    // DMC Air-Juggle Vertical Gravity & Ground Slam Physics
    if (f.airY > 0 || f.airVy > 0) {
      f.airVy -= 15.8 * dt;
      f.airY += f.airVy * dt;
      if (f.airY <= 0) {
        const impactVy = f.airVy;
        f.airY = 0;
        f.airVy = 0;
        f.juggled = false;
        if (impactVy < -5.2) this.emit("airSlam", f, b);
      }
    }
    // 無心 Vergil-Style Judgement Cut (次元一閃) Delayed Spatial Shatter Multi-Hit!
    if (f.jcHits > 0) {
      f.jcTimer -= dt;
      if (f.jcTimer <= 0 && b.hp > 0) {
        f.jcHits--;
        f.jcTimer = 0.085;
        const dmg = Math.min(b.hp, f.jcHits === 0 ? 18 : 11);
        b.hp -= dmg;
        f.hits++;
        f.combo = (f.combo || 0) + 1;
        f.comboTimer = 2.1;
        f.maxCombo = Math.max(f.maxCombo, f.combo);
        b.posture = Math.min(99, b.posture + 22);
        b.hitPart = "次元斬";
        b.impact = {
          at: { x: b.x, y: 1.15 + (b.airY || 0), z: b.z },
          velocity: { x: Math.sin(f.yaw), z: Math.cos(f.yaw) },
        };
        f.impact = b.impact;
        if (f.jcHits === 0) {
          push(b, f, 8.8);
          const snap = snapshot(b);
          enter(b, b.hp ? "hurt" : "dead", b.hp ? 0.56 : 99);
          b.contact = snap;
        } else {
          const snap = snapshot(b);
          enter(b, b.hp ? "hurt" : "dead", b.hp ? 0.42 : 99);
          b.contact = snap;
        }
        awardStyle(f, 22, "jc" + f.jcHits);
        this.emit("judgementShatter", f, b, dmg);
      }
    }
    if (
      f.action === "attack" &&
      f.style === "ultimate" &&
      !f.ultBurst &&
      f.age >= f.wind
    ) {
      f.ultBurst = true;
      this.emit("ultimateBurst", f, b);
      if (f.hero === 5) {
        // 無心: locks dimensional slash rifts onto rival anywhere within 4.6m!
        if (distance(f, b) < 4.6 && b.hp > 0) {
          f.resolved = true;
          f.hitLanded = true;
          f.jcTimer = 0.25;
          f.jcHits = 3;
          this.emit("judgementStart", f, b);
        }
      } else if (!f.resolved && distance(f, b) < 3.65 && front(f, b)) {
        // Elemental Ultimate shockwave / fissure / tornado / dragon beam impact!
        this.strike(f, b, {
          at: { x: b.x, y: 1.12 + (b.airY || 0), z: b.z },
          part: "軀幹",
          edge: 1,
          along: 0.72,
          velocity: { x: Math.sin(f.yaw) * 4, z: Math.cos(f.yaw) * 4 },
        });
      }
    }
    if (f.action === "idle" && f.posture > 0)
      f.posture = Math.max(0, f.posture - 15 * dt);
    // Track opponent's live incoming strike direction so defense adapts via Ukenagashi / Tate-Uke / Suriage!
    if (b.action === "attack" && !b.resolved && distance(f, b) < 3.6) {
      f.threatStyle = b.style;
      f.threatHero = b.hero;
    } else if (f.action !== "block" && f.deflect <= 0) {
      f.threatStyle = "";
    }
    if (f.action === "tsuba") {
      f.tsubaSpark = (f.tsubaSpark || 0) - dt;
      if (f.slot === 0 && f.tsubaSpark <= 0) {
        f.tsubaSpark = 0.12;
        this.emit("tsuba", f, b);
      }
      if (f.age >= f.total) {
        const snap = snapshot(f);
        enter(f, "hurt", 0.28);
        f.contact = snap;
        push(f, b, 4.4);
      }
    }
    if (f.action !== "idle" && f.age >= f.total) {
      const previous =
        f.action === "dodge" && f.total < f.w.evade ? snapshot(f) : null;
      finish(f);
      if (previous) f.contact = previous;
    }
    if (f.action === "attack" && f.style === "special" && !f.burst) {
      f.burst = true;
      this.emit("release", f, b);
    }
    if (
      f.action === "attack" &&
      !f.resolved &&
      f.age >= f.wind - (f.cueLead ?? 0.245) &&
      !f.cued
    ) {
      f.cued = true;
      this.emit("cue", f, b);
    }
    const yawGoal = target(f, b);
    const rate =
      f.action === "idle"
        ? 11
        : f.action === "block"
          ? 3.3
          : f.action === "dodge"
            ? 8
            : f.action === "attack" &&
                f.age <
                  f.wind - (f.style === "thrust" ? (f.cueLead ?? 0.245) : 0.147)
              ? 5.4
              : 0;
    f.yaw += clamp(angle(yawGoal - f.yaw), -rate * dt, rate * dt);
    if (f.queued) {
      const q = f.queued;
      q.ttl -= dt;
      if (q.ttl < -1e-8 || decide(f, q.key, q.x, q.z, this.emit, b))
        f.queued = null;
    }
    // Inputs are radial and tangential in the opponent's local lock-on frame.
    let forward = 0,
      side = 0,
      basis = yawGoal;
    if (f.action === "idle" || (f.action === "block" && f.age < f.w.guard)) {
      const mag = Math.max(1, Math.hypot(x, z));
      // Directional samurai footwork speeds: forward pressure fastest, backpedal grounded
      const dirMult = x > 0.15 ? 1.08 : x < -0.15 ? 0.88 : 1.0;
      const baseV = (f.action === "idle" ? f.w.pace * dirMult : 0.34) / mag;
      const goalFwd = x * baseV;
      const goalSide = z * baseV;
      if (f.action === "idle") {
        // Weighted martial-arts acceleration & heel-plant braking inertia (zero robotic 0->100 instant snap!)
        const activeIn = Math.hypot(x, z) > 0.08;
        const rate = activeIn
          ? f.id
            ? 19
            : 13.5
          : f.id
            ? 22
            : 15;
        const k = 1 - Math.exp(-rate * dt);
        f.moveFwd = (f.moveFwd || 0) + (goalFwd - (f.moveFwd || 0)) * k;
        f.moveSide = (f.moveSide || 0) + (goalSide - (f.moveSide || 0)) * k;
        if (!activeIn && Math.hypot(f.moveFwd, f.moveSide) < 0.03)
          f.moveFwd = f.moveSide = 0;
        forward = f.moveFwd;
        side = f.moveSide;
      } else {
        forward = goalFwd;
        side = goalSide;
      }
      // Follow the chord of the intended arc to avoid gaining range each lap.
      if (side) {
        const r = Math.max(distance(f, b), 0.94);
        const arc = (side * dt) / r;
        forward += (r * (1 - Math.cos(arc))) / dt;
        side = (r * Math.sin(arc)) / dt;
      }
    } else if (f.action === "attack") {
      basis = f.yaw;
      const span = Math.min(f.wind, f.id ? 0.21 : 0.27),
        p = (f.age - f.wind + span) / span;
      if (p > 0 && p < 1) {
        forward = (f.advance * Math.sin(Math.PI * p) * Math.PI) / (2 * span);
        const pole = (f.hero === 3 || f.hero === 4) && f.style !== "bash";
        const stopGap =
          f.style === "bash"
            ? 1.0
            : pole
              ? f.hero === 3
                ? 2.28
                : 1.82
              : f.style === "special"
                ? 1.27
                : f.style === "thrust"
                  ? 1.12
                  : 1.06;
        if (pole && distance(f, b) < stopGap && f.style !== "retreat") {
          forward = -Math.min(
            (stopGap - distance(f, b)) / dt,
            (stopGap - distance(f, b)) * 27,
          );
        }
        if (forward > 0)
          forward = Math.min(
            forward,
            Math.max(0, distance(f, b) - stopGap) / dt,
          );
      }
    } else if (f.action === "dodge") {
      const dur = f.trickStep ? 0.23 : f.w.evade;
      const u = f.age / dur,
        v = (f.w.step * (travel(u) - travel(u - dt / dur))) / dt;
      if (!f.path) {
        f.path = true;
        f.passing =
          f.dx > 0.35 && Math.abs(f.dz) > 0.35 && distance(f, b) < 1.88;
        f.orbitStart = target(b, f);
        f.orbitGap = distance(f, b);
      }
      if (f.passing) {
        const q = travel(u);
        const phi =
          f.orbitStart +
          Math.sign(f.dz || 1) *
            q *
            (f.trickStep ? 2.65 : f.hero === 2 ? 2.88 : f.id ? 2.52 : 2.26);
        const radius = f.orbitGap + ((f.trickStep ? 1.12 : 0.995) - f.orbitGap) * q;
        f.x = b.x + Math.sin(phi) * radius;
        f.z = b.z + Math.cos(phi) * radius;
      } else {
        basis = f.origin.yaw;
        forward = f.dx * v;
        side = f.dz * v;
      }
    }
    const sn = Math.sin(basis),
      cs = Math.cos(basis);
    f.speed =
      f.action === "idle"
        ? Math.hypot(forward, side) * (forward < 0 ? -1 : 1)
        : 0;
    f.x += (sn * forward - cs * side + f.pushX) * dt;
    f.z += (cs * forward + sn * side + f.pushZ) * dt;
    f.pushX *= Math.exp(-10 * dt);
    f.pushZ *= Math.exp(-10 * dt);
    f.stride += f.speed * dt * 6;
  }
  strike(a, b, hit) {
    a.impact = b.impact = hit;
    const along =
      hit.edge === 3 ? 0.65 : ((hit.edge ?? 1) + (hit.along ?? 0.5)) / 3;
    const rear = !front(b, a);
    const sweet = along >= 0.52 && along < 0.9;
    const tip = along >= 0.91;
    const close = along < 0.12;
    const flank = rear ? 12 : 0;
    const edgePressure =
      (sweet ? 7 : close ? -4 : 0) +
      (a.hero === 4 && a.style === "sweep" ? 16 : 0);
    a.contactZone = rear
      ? "背擊"
      : sweet
        ? "刃心"
        : tip
          ? "刀尖"
          : close
            ? "近柄"
            : "";

    a.resolved = true;

    const evading = b.action === "dodge" && b.age < b.w.inv;

    let blocking = b.action === "block" && b.age <= b.w.guard && front(b, a);
    let perfect =
      (evading && b.age < 0.155) || (blocking && b.age <= b.w.perfect);
    // Record the defender's near surface at impact, before recoil moves either actor.
    const guardLimit = blocking && a.style !== "bash"
      ? Math.max(0.36, distance(a, b) - 0.32 * b.bossScale)
      : 0;
    if (perfect) {
      a.guardLimit = guardLimit;
      b.deflect = blocking ? 0.22 : 0;
      b.deflectDir = a.style === "reverse" || a.style === "retreat" ? -1 : 1;
      b.power = 1.85;
      b.powerSource = blocking ? "parry" : "dodge";
      b.parries++;
      addKi(b, 28);
      awardStyle(b, 32, blocking ? "parry" : "pDodge");
      if (blocking) {
        b.guardAge = 0;
        b.guardForce = 0.58;
        b.posture = Math.max(0, b.posture - (b.hero === 4 ? 48 : 36));
        a.posture = Math.min(99, a.posture + (b.hero === 4 ? 44 : 36));
      }

      const contact = snapshot(a);
      enter(a, "hurt", 0.81);
      a.contact = contact;
      a.hitPart = "";
      push(a, b, 2.2);
      if (blocking) {
        const defence = snapshot(b);
        enter(b, "idle");
        b.contact = defence;
      } else if (!b.passing) b.total = Math.min(b.total, b.age + 0.155);
      if (contact.perilous) {
        // Perfect Dodge / Parry against a Red "危" Perilous Boss attack punishes heavily!
        a.posture = Math.min(99, a.posture + 36);
        addKi(b, 20);
        awardStyle(b, 42, "perilCounter");
      }
      this.emit(evading ? "perfectDodge" : "parry", b, a);
    } else if (evading) {
      this.emit("miss", b, a);
    } else if (
      blocking &&
      !a.perilous &&
      a.style !== "special" &&
      a.style !== "ultimate" &&
      !a.meikyo
    ) {
      b.blocks++;
      const poiseDmg = Math.round(
        (a.style === "bash"
          ? 48
          : edgePressure +
            (a.id === 0 ? 38 : 22) +
            (a.style === "finisher" ? 16 : 0)) * (this.lethal ? 1.45 : 1),
      );
      b.posture = Math.min(100, b.posture + poiseDmg);
      if (b.posture >= 100) {
        b.posture = 0;
        a.breaks++;
        b.combo = 0;
        if (!a.power) a.powerSource = "break";
        a.power = Math.max(a.power, 1.55);
        b.deathblow = 2.1;
        addKi(a, 24);
        awardStyle(a, 28, "guardBreak");
        const broken = snapshot(b);
        enter(b, "hurt", this.allowExecutions ? 1.85 : 0.76);
        b.contact = broken;
        b.hitPart = "破防";
        push(b, a, 5.4, hit);
        this.emit("guardBreak", a, b);
      } else {
        a.guardLimit = guardLimit;
        if (a.style !== "bash") a.bound = a.age;
        b.guardAge = 0;
        b.guardForce = a.style === "bash" ? 1.38 : a.id ? 0.88 : 1.16;
        b.guardSlide = a.style === "bash" || !a.id ? 0.24 : 0.14;
        const distance = a.style === "bash" ? 0.24 : a.id ? 0.105 : 0.19;
        push(b, a, 1, hit);
        const scale = (distance * 9.6) / (Math.hypot(b.pushX, b.pushZ) || 1);
        b.pushX *= scale;
        b.pushZ *= scale;
        this.emit("guard", b, a);
      }
    } else {
      const part = hit?.part || "軀幹";
      const armored =
        (armor(b) || (b.isBoss && b.action === "attack" && b.age < b.wind && !b.perilous && a.style !== "launcher")) &&
        a.style !== "special" &&
        a.style !== "ultimate";
      const counterHit = a.hero === 1 && recovering(b) && !armored;
      const lance = a.hero === 3 && a.style === "thrust";
      const zone = lance
        ? tip || sweet
          ? 1.32
          : 0.8
        : a.style === "special" || a.style === "thrust"
          ? 1
          : close
            ? 0.85
            : tip
              ? 0.9
              : 1;
      const lethalKill =
        this.lethal &&
        a.style !== "bash" &&
        !armored &&
        (part === "頭部" ||
          counterHit ||
          rear ||
          a.draw ||
          a.style === "special" ||
          a.style === "finisher");
      const rawDamage = lethalKill
        ? maxHP
        : Math.round(
            a.damage *
              (armored ? 0.55 : counterHit ? 1.25 : zone) *
              (this.lethal && a.style !== "bash" ? 2.5 : 1),
          );
      b.lastHit = {
        move: a.style,
        phase: phase(b),
        part,
        rear,
        zone: a.contactZone,
      };
      b.punished = recovering(b);
      const dmg = Math.min(b.hp, rawDamage);
      b.hp -= dmg;
      a.hits++;
      a.hitLanded = true;
      a.combo = (a.combo || 0) + 1;
      a.comboTimer = 2.1;
      a.maxCombo = Math.max(a.maxCombo, a.combo);
      b.combo = 0;
      b.styleScore = (b.styleScore || 0) * 0.55;
      b.styleRank = rankIndex(b.styleScore);
      const styleGain =
        a.style === "ultimate"
          ? 36
          : a.style === "launcher" || a.style === "spinSlash"
            ? 26
            : a.style === "airCut" || a.style === "finisher" || a.style === "special"
              ? 24
              : 16;
      awardStyle(a, styleGain, a.style);
      if (a.style !== "ultimate")
        addKi(
          a,
          a.style === "launcher" || a.style === "spinSlash" || a.style === "finisher"
            ? 19
            : 14,
        );
      addKi(b, 10);
      // 6-School signature combat depth (blood-stained blade, 影鴉破甲印, 白鶴槍尖貫穿, 赤鬼霸體反震)
      if (!armored) {
        a.blood = Math.min(
          1,
          (a.blood || 0) + (a.style === "special" || a.meikyo || !b.hp ? 0.65 : 0.36),
        );
      }
      let extraPosture = 0;
      if (a.hero === 2 && (a.combo >= 2 || rear)) {
        b.mark = (b.mark || 0) + 1;
        if (b.mark >= 3) {
          b.mark = 0;
          extraPosture += 24;
          a.contactZone = "破甲";
        }
      }
      if (lance && (tip || sweet)) {
        extraPosture += 20;
        a.contactZone = "貫穿";
      }
      b.posture = Math.min(
        95,
        b.posture +
          extraPosture +
          (a.style === "bash"
            ? 34
            : edgePressure +
              flank +
              (a.hero === 2 && a.combo > 1 ? 12 : 0) +
              (a.id === 0 ? 22 : 14) +
              (part === "頭部" ? 18 : 0) +
              (a.style === "finisher" ? 16 : 0)),
      );
      if (b.isBoss && b.hp > 0 && b.hp <= b.maxHp * 0.14 && b.bossPhase === 2) {
        b.deathblow = Math.max(b.deathblow || 0, 2.2);
      }
      if (armored && b.hp > 0) {
        b.hitPart = "霸體";
        // 赤鬼 修羅霸體反震: striking through hyper-armor shocks attacker's posture!
        if (b.hero === 0) a.posture = Math.min(95, a.posture + 18);
        this.emit("armorHit", a, b, dmg);
      } else {
        const isLaunch = a.style === "launcher" && b.hp > 0;
        const isAirHit = b.airY > 0.08 && b.hp > 0;
        const isAirSlam = isAirHit && (a.style === "finisher" || a.style === "ultimate");
        push(
          b,
          a,
          a.style === "ultimate"
            ? 9.6
            : a.style === "special" || a.meikyo
              ? 8.4
              : isLaunch
                ? 2.2
                : isAirHit && !isAirSlam
                  ? 1.8
                  : lance && (tip || sweet)
                    ? 6.8
                    : a.style === "finisher" || a.style === "spinSlash"
                      ? 6.4
                      : a.style === "bash"
                        ? 5.2
                        : a.id === 0
                          ? 4.6
                          : 3.4,
          hit,
        );
        if (isLaunch) {
          b.airY = Math.max(b.airY || 0, 0.14);
          b.airVy = 6.15;
          b.juggled = true;
          a.chain = 0.72;
          a.chainStep = 1;
        } else if (isAirSlam) {
          b.airVy = -11.8;
          b.juggled = true;
        } else if (isAirHit) {
          b.airVy = Math.max(b.airVy || 0, 3.85);
          b.juggled = true;
        }
        const struck = snapshot(b);
        enter(
          b,
          b.hp ? "hurt" : "dead",
          b.hp
            ? isLaunch
              ? 0.88
              : isAirHit
                ? 0.65
                : a.style === "ultimate"
                  ? 0.58
                  : a.style === "finisher" || a.style === "spinSlash"
                    ? 0.42
                    : a.style === "bash"
                      ? 0.38
                      : part === "頭部"
                        ? 0.36
                        : 0.285
            : 99,
        );
        b.contact = struck;
        b.hitPart = isLaunch ? "浮空" : isAirSlam ? "墜擊" : part;
        b.counter = counterHit;
        this.emit("hit", a, b, dmg);
        if (isLaunch) this.emit("launch", a, b);
      }
    }
  }
  collide() {
    const [a, b] = this.players,
      aa = active(a),
      bb = active(b);
    const ab =
      aa && contact(a, b, a.previous, a.current, b.previous, b.current);
    const ba =
      bb && contact(b, a, b.previous, b.current, a.previous, a.current);
    const clash =
      aa &&
      bb &&
      swept(
        a.current.edges,
        b.current.edges,
        a.previous.edges,
        b.previous.edges,
      );
    if (clash && (!ab || clash.t <= ab.t) && (!ba || clash.t <= ba.t)) {
      const closeLock = distance(a, b) < 1.48;
      for (const f of this.players) {
        const pose = snapshot(f);
        if (closeLock) {
          enter(f, "tsuba", 0.56);
          f.tsubaSpark = 0.08;
        } else {
          enter(f, "hurt", 0.32);
          push(f, f === a ? b : a, 5.2 - 2 * clash.angle);
        }
        f.contact = pose;
        f.impact = clash;
      }
      this.emit("clash", a, b);
      if (closeLock) this.emit("tsuba", a, b);
    } else if (ab && (!ba || ab.t <= ba.t)) this.strike(a, b, ab);
    else if (ba) this.strike(b, a, ba);
  }
  step(dt, x = 0, z = 0, ai = true) {
    if (this.ended) {
      for (let f of this.players)
        if (f.action === "dead") f.age += dt;
        else if (f.action !== "idle" && (f.age += dt) >= f.total)
          enter(f, "idle");
      return;
    }
    this.time += dt;
    this.clock = Math.max(0, this.clock - dt);
    if (ai) this.think(dt);
    const { p, e } = this;
    for (const f of this.players) {
      f.oldX = f.x;
      f.oldZ = f.z;
      f.time = this.time;
    }
    this.update(p, e, x, z, dt);
    this.update(e, p, this.aiX, this.aiZ, dt);
    separate(p, e);
    // Read an incoming parallel wind-up and close the inner line with the blade.
    // This only changes the pose; the two swept edges still have to touch.
    if (
      p.action === "attack" &&
      e.action === "attack" &&
      p.style === "cut" &&
      e.style === "cut" &&
      Math.abs(p.wind - p.age - e.wind + e.age) < 0.064 &&
      p.age < p.wind - 0.081 &&
      e.age < e.wind - 0.081 &&
      front(p, e) &&
      front(e, p)
    ) {
      p.bindCut = e.bindCut = true;
    }
    for (const f of this.players) {
      f.vx = (f.x - f.oldX) / dt;
      f.vz = (f.z - f.oldZ) / dt;
      f.gap = distance(p, e);
      plant(f, dt, settings["size" + f.id] * f.w.size);
      if (f.action === "attack" && !f.swung && f.age >= attackWindow(f).start) {
        f.swung = true;
        this.emit("swing", f, f === p ? e : p);
      }
    }
    if (
      this.players.some(
        (f) =>
          f.action === "attack" &&
          !f.resolved &&
          f.age >= attackWindow(f).start - 0.017 &&
          f.age <= attackWindow(f).end + 0.017,
      )
    ) {
      for (const f of this.players) {
        f.previous = f.current;
        f.current = sample(f, this.time);
        f.previous ??= f.current;
      }
      this.collide();
    } else {
      p.current = e.current = null;
    }
    // Update 3D Deflectable Sword-Qi & Fire-Wave Projectiles!
    if (this.projectiles.length) {
      for (let i = this.projectiles.length - 1; i >= 0; i--) {
        const pr = this.projectiles[i];
        pr.life -= dt;
        pr.x += pr.vx * dt;
        pr.z += pr.vz * dt;
        const out = Math.hypot(pr.x, pr.z) > arenaRadius + 2.4 || pr.life <= 0;
        if (out) {
          this.projectiles.splice(i, 1);
          continue;
        }
        const foe = pr.owner === p ? e : p;
        if (Math.hypot(pr.x - foe.x, pr.z - foe.z) <= pr.radius + (foe.isBoss ? 0.65 : 0.42)) {
          const evading = foe.action === "dodge" && foe.age < foe.w.inv;
          const blocking = foe.action === "block" && foe.age <= foe.w.guard && front(foe, pr);
          const parryWin = blocking && foe.age <= foe.w.perfect + 0.065;
          if (parryWin && !pr.reflected) {
            // SEKIRO PROJECTILE DEFLECT! Send the crescent wave blazing right back at the Boss!
            pr.reflected = true;
            pr.owner = foe;
            const ang = target(foe, pr.owner === p ? e : p);
            const spd = Math.hypot(pr.vx, pr.vz) * 1.48;
            pr.vx = Math.sin(ang) * spd;
            pr.vz = Math.cos(ang) * spd;
            pr.yaw = ang;
            pr.life = 1.8;
            pr.damage = Math.round(pr.damage * 1.75);
            foe.parries++;
            foe.deflect = 0.24;
            foe.power = 1.85;
            addKi(foe, 26);
            awardStyle(foe, 34, "projDeflect");
            this.emit("projectileDeflect", foe, pr.owner === p ? e : p, pr);
          } else if (evading) {
            if (foe.age < 0.16 && !pr.dodged) {
              pr.dodged = true;
              addKi(foe, 16);
              awardStyle(foe, 24, "projDodge");
              this.emit("perfectDodge", foe, pr.owner);
            }
          } else if (blocking) {
            foe.posture = Math.min(99, foe.posture + 18);
            push(foe, pr, 3.8);
            this.emit("guard", foe, pr.owner);
            this.projectiles.splice(i, 1);
          } else {
            const dmg = Math.min(foe.hp, pr.damage);
            foe.hp -= dmg;
            foe.posture = Math.min(100, foe.posture + (pr.reflected ? 44 : 18));
            foe.impact = { at: { x: pr.x, y: 1.1, z: pr.z }, velocity: { x: pr.vx, z: pr.vz } };
            pr.owner.impact = foe.impact;
            push(foe, pr, pr.reflected ? 6.8 : 4.8);
            if (foe.posture >= 100) {
              foe.posture = 0;
              foe.deathblow = 2.1;
              const snap = snapshot(foe);
              enter(foe, foe.hp ? "hurt" : "dead", foe.hp ? 1.8 : 99);
              foe.contact = snap;
              this.emit("guardBreak", pr.owner, foe);
            } else {
              const snap = snapshot(foe);
              enter(foe, foe.hp ? "hurt" : "dead", foe.hp ? 0.38 : 99);
              foe.contact = snap;
              this.emit("hit", pr.owner, foe, dmg);
            }
            this.projectiles.splice(i, 1);
          }
        }
      }
    }
    if (!p.hp || !e.hp || !this.clock) {
      this.ended = true;
      this.result = Math.sign(p.hp - e.hp);
      this.emit("end", p, e);
    }
  }
}
