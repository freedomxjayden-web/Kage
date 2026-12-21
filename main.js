import { installMobile } from "./mobile.js";
import { roster, fields, chapters, drills } from "./roster.js";
import {
  prefs,
  config,
  plan,
  menuControls,
  records,
  save,
  Tape,
  trials,
  bosses,
} from "./session.js";
import {
  loadBuiltinGLB,
  loadSharedAnims,
  loadCustomGLBFile,
  attachGLBSkin,
  detachGLBSkin,
} from "./glb-rig.js";
import { setupOptions } from "./controls.js";
import { phase, armor } from "./collision.js";
import { director } from "./camera.js";
import { createAudio } from "./audio.js";
import { pipeline } from "./vista.js";
import { effects } from "./effects.js";
import { installPanel, freezeTime, settings } from "./tuning.js";
import { phases } from "./motion.js";
import { stage, trail } from "./stage.js";
import { startDrillAttack } from "./session.js";
import { Duel, weapons, maxHP, styleRanks } from "./duel.js";
import * as T from "three";
import { warrior } from "./models.js";
import { landscape } from "./landscape.js";
const $ = (id) => document.getElementById(id),
  heroes = weapons.map((w) => w.name);
const scene = new T.Scene(),
  camera = new T.PerspectiveCamera(35, 1, 0.045, 168);
const renderer = new T.WebGLRenderer({
  antialias: true,
  alpha: true,
  canvas: $("world"),
});
const optics = pipeline(renderer, scene, camera),
  cameraRig = director(camera);
let dim = 1;
// Kurosawa / Ghost of Tsushima Chiaroscuro lighting: deep shadow contrast + razor-sharp golden & moonlight rim edges
const lights = new T.HemisphereLight(0xffe7cf, 0x1d2034, 0.48);
scene.add(lights);
function light(x, y, z, c, i) {
  let l = new T.DirectionalLight(c, i);
  l.position.set(x, y, z);
  scene.add(l);
  return l;
}
light(-3.6, 5.4, 3.2, 0xffd5a2, 2.25);
light(3.4, 2.8, -4.6, 0xff823a, 2.55);
light(5.2, 1.2, 1.4, 0x8ea8e6, 0.44);
const rim = light(-2.8, 3.2, -4.5, 0xc7e8ff, 1.35);
const cast = roster.map((r) => warrior(scene, !r.frame, false, r.hero));
const HERO_GLBS = {
  0: {
    file: "hero_oni",
    height: 1.92,
    stance: "shoulder",
    label: "赤鬼・修羅重甲",
    weaponR: { position: [-0.052, 0.102, 0.052], rotation: [-168.3, 84, -0.8], scale: 1.0 },
    bladeRangeR: [0.06, 1.18],
    scabbard: { position: [0.16, -0.02, -0.04], rotation: [-18, -12, 16], scale: 1.0 },
  },
  1: {
    file: "hero_wind",
    height: 1.76,
    stance: "chudan",
    label: "雪月・白衣斗笠",
    weaponR: { position: [-0.051, 0.102, 0.052], rotation: [-168.3, 84, -0.8], scale: 1.0 },
    bladeRangeR: [0.05, 0.88],
    scabbard: { position: [0.15, -0.02, -0.04], rotation: [-18, -12, 16], scale: 0.96 },
  },
  2: {
    file: "hero_crow",
    height: 1.74,
    stance: "dual",
    label: "影鴉・暗影雙刀",
    weaponR: { position: [-0.048, 0.098, 0.05], rotation: [-168.3, 84, -0.8], scale: 1.0 },
    bladeRangeR: [0.04, 0.56],
    weaponL: { position: [0.048, 0.096, 0.048], rotation: [12, -84, 178], scale: 1.0 },
    bladeRangeL: [0.04, 0.54],
    scabbardBone: "chest",
    scabbard: { position: [0.04, 0.12, -0.17], rotation: [14, 10, 42], scale: 1.0 },
  },
  3: {
    file: "hero_crane",
    height: 1.84,
    stance: "pole",
    preferThrust: true,
    label: "白鶴・銀甲長槍",
    weaponR: { position: [-0.05, 0.10, 0.05], rotation: [-168.3, 84, -0.8], scale: 1.0 },
    bladeRangeR: [1.14, 1.65],
  },
  4: {
    file: "hero_mountain",
    height: 1.88,
    stance: "pole",
    label: "不動・僧兵薙刀",
    weaponR: { position: [-0.05, 0.10, 0.05], rotation: [-168.3, 84, -0.8], scale: 1.0 },
    bladeRangeR: [0.94, 1.56],
  },
  5: {
    file: "hero_void",
    height: 1.80,
    stance: "iai",
    label: "無心・蒙眼居合",
    weaponR: { position: [-0.051, 0.102, 0.052], rotation: [-168.3, 84, -0.8], scale: 1.0 },
    bladeRangeR: [0.05, 0.95],
    weaponL: { position: [0.04, 0.06, 0.04], rotation: [-168, -82, 16], scale: 0.96 },
  },
};
const heroLoading = new WeakSet();
function equipBuiltinHeroGLB(actor, heroIdx) {
  const cfg = HERO_GLBS[heroIdx];
  if (!cfg || !actor || heroLoading.has(actor)) return;
  if (actor.glbSkin && actor.glbSkin.builtin) return;
  heroLoading.add(actor);
  Promise.all([loadBuiltinGLB(cfg.file), loadSharedAnims()])
    .then(([asset, animations]) => {
      if (!actor.glbSkin || actor.glbSkin.builtin) {
        attachGLBSkin(actor, asset, {
          ...cfg,
          animations: animations.length ? animations : asset.animations,
          builtin: true,
        });
      }
    })
    .catch((err) => console.warn("Hero GLB load fallback:", err))
    .finally(() => heroLoading.delete(actor));
}
equipBuiltinHeroGLB(cast[0], 0);
const syncMenu = menuControls(() => pick(selected));
const names = {
  cut: "斬擊",
  thrust: "突刺",
  sweep: "橫掃",
  retreat: "退斬",
  follow: "連斬",
  finisher: "終結斬",
  special: "反擊",
  dashCut: "穿影閃斬",
  bash: "破勢撞擊",
  launcher: "浮空上挑",
  airCut: "空中連斬",
  spinSlash: "旋風迴斬",
  ultimate: "覺醒奧義",
  deathblow: "忍殺處決",
};
let contract,
  tape,
  record = [],
  playhead = -1,
  replaySpeed = 0.5,
  playing = false,
  wave = 0,
  carry = maxHP,
  retry = 0,
  coach = "",
  pending2 = null,
  challenge = false,
  done = false,
  summary = "",
  attempt = 0,
  streak = 0;
const isTraining = () => config.mode === 1;
const isLocal = () => config.mode === 5;
const choices = $("choices");
const glyphs = ["#heavy", "#sword"];
const emblems = [
  "M7 8L25 15 44 43 38 49 13 23ZM56 8L40 14 21 44 28 49 53 22ZM15 42L20 37 28 45 13 60 8 55 19 44ZM38 45L46 37 50 41 45 45 56 56 51 61Z",
  "M54 3L47 25 41 23 9 57 6 54 38 20 34 16ZM33 12L51 30 48 33 30 15Z",
  "M53 2Q62 28 39 37L33 31Q50 18 53 2ZM6 56L34 27 39 32 11 61ZM26 27L41 41 44 38 29 24Z",
  "M5 49Q41 35 59 6Q49 36 10 55ZM25 32L34 47 30 49 21 34ZM6 54L18 49 20 54 7 60Z",
];
for (const r of roster) {
  const b = document.createElement("button");
  b.id = ["oni", "wind", "crow", "crane", "mountain", "void"][r.hero];
  b.className = "tile";
  b.innerHTML =
    (r.hero < 2
      ? '<svg><use href="' + glyphs[r.hero] + '"/></svg>'
      : '<svg viewBox="0 0 64 64"><path d="' +
        emblems[r.hero - 2] +
        '"/></svg>') +
    "<div>" +
    r.name +
    "<small>" +
    r.weapon +
    "</small></div>";
  b.onclick = () => pick(r.hero);
  choices.append(b);
}

const fx = effects(scene, cast, camera, rim);
const sfx = createAudio();
optics.setThunder(() => sfx.thunder());
const toggleTune = installPanel();
let previewActor = null,
  previewIdx = 0,
  fpsAcc = 0,
  fpsFrames = 0;
let poseTime = 0,
  pending = null;
let selected = 0,
  menu = true,
  aspect = 1,
  height = 1,
  time = 0,
  last = performance.now(),
  transition = 0;
function size() {
  aspect = innerWidth / innerHeight;
  renderer.setPixelRatio(
    Math.min(
      devicePixelRatio,
      [1, 1.5, 2][prefs.quality],
      [1050, 1680, 2160][prefs.quality] / Math.max(innerWidth, innerHeight),
    ),
  );
  renderer.setSize(innerWidth, innerHeight);
  if (menu) landscape($("sky"));
  optics.resize();
  $("dust").width = innerWidth;
  $("dust").height = innerHeight;
}
function frame(y) {
  camera.aspect = aspect;
  camera.fov = (2 * Math.atan(height / 24) * 180) / Math.PI;
  // Subtle heroic low-angle cinema shot looking slightly UP at the samurai silhouette
  camera.position.set(0, y - 0.18, 12);
  camera.lookAt(0, y + 0.04, 0);
  camera.updateProjectionMatrix();
}
function pick(i) {
  if (selected !== i) sfx.tone(610, 335, 0.24, 0.095);
  selected = i;
  equipBuiltinHeroGLB(cast[i], i);
  previewActor = null;
  previewIdx = 0;
  transition = 0.38;
  $("hero").textContent = heroes[i];
  $("school").textContent = roster[i].school;
  $("trait").textContent = roster[i].tip;
  syncMenu(i);
  const stats = roster[i].stats;
  $("stats").innerHTML = ["傷害", "移速", "閃避", "格擋"]
    .map(
      (s, j) =>
        "<div>" +
        s +
        '<span aria-label="' +
        stats[j] +
        '/5">' +
        Array.from(
          { length: 5 },
          (_, k) => '<i class="' + (k < stats[j] ? "lit" : "") + '"></i>',
        ).join("") +
        "</span></div>",
    )
    .join("");
  Array.from(choices.children).forEach((b, j) =>
    b.setAttribute("aria-pressed", i === j),
  );
  const ig = $("importGlb");
  if (ig) {
    const hasCustom = !!(cast[i]?.glbSkin && !cast[i].glbSkin.builtin);
    ig.classList.toggle("loaded", hasCustom);
    ig.textContent = hasCustom ? "還原模型" : "匯入GLB";
  }
}

function triggerMenuStrike() {
  if (!menu || dialog) return;
  sfx.unlock();
  const w = weapons[selected];
  const styles = ["cut", "follow", "finisher"];
  const style = styles[previewIdx++ % styles.length];
  const wind = style === "follow" ? w.wind * 0.8 : style === "finisher" ? w.wind * 0.92 : w.wind;
  const total = wind + w.recovery + (style === "finisher" ? 0.16 : 0.04);
  previewActor = {
    hero: selected,
    id: roster[selected].frame,
    w,
    action: "attack",
    style,
    age: 0,
    wind,
    total,
    swung: false,
    draw: selected === 5 && style === "cut",
    hp: maxHP,
    yaw: -0.78,
  };
}
$("previewStrike").onclick = triggerMenuStrike;

// 1-Click & Drag-and-Drop Custom .glb Skinned Character Importer!
async function applyCustomGLB(file) {
  if (!file) return;
  try {
    const gltfScene = await loadCustomGLBFile(file);
    const actor = cast[selected];
    attachGLBSkin(actor, gltfScene, {
      height: 1.82,
      label: file.name.replace(/\.[^.]+$/, ""),
    });
    const btn = $("importGlb");
    if (btn) {
      btn.classList.add("loaded");
      btn.textContent = "已換模";
    }
    $("trait").textContent =
      "已套用自訂 3D 骨骼模型「" +
      file.name +
      "」！所有連招、浮空與奧義自動綁定完成。";
    sfx.tone(760, 480, 0.28, 0.14);
  } catch (err) {
    console.error("GLB import failed:", err);
    $("trait").textContent = "GLB 模型讀取失敗，請確認檔案為有效 .glb 骨骼模型。";
  }
}
const glbFileInput = $("glbFile");
const importGlbBtn = $("importGlb");
if (importGlbBtn && glbFileInput) {
  importGlbBtn.onclick = () => {
    if (cast[selected].glbSkin && !cast[selected].glbSkin.builtin) {
      detachGLBSkin(cast[selected]);
      equipBuiltinHeroGLB(cast[selected], selected);
      importGlbBtn.classList.remove("loaded");
      importGlbBtn.textContent = "匯入GLB";
      $("trait").textContent = roster[selected].tip;
      return;
    }
    glbFileInput.value = "";
    glbFileInput.click();
  };
  glbFileInput.onchange = () => applyCustomGLB(glbFileInput.files?.[0]);
}
window.addEventListener("dragover", (e) => {
  if (menu) e.preventDefault();
});
window.addEventListener("drop", (e) => {
  if (!menu) return;
  const f = e.dataTransfer?.files?.[0];
  if (f && /\.(glb|gltf)$/i.test(f.name)) {
    e.preventDefault();
    applyCustomGLB(f);
  }
});

function display(dt) {
  let small = aspect <= 1;
  height = small
    ? Math.max(2.74, 1.46 / aspect)
    : Math.max(1.86, 2.02 / aspect);
  const top =
    2.02 +
    (settings["size" + roster[selected].frame] - 1) * 1.7 +
    (settings["legs" + roster[selected].frame] - 1) * 0.853;
  frame(top - height * (small ? 0.42 : 0.425));
  transition = Math.max(0, transition - dt);
  if (previewActor) {
    previewActor.age += dt;
    if (!previewActor.swung && previewActor.age >= previewActor.wind - 0.06) {
      previewActor.swung = true;
      sfx.combat("swing", previewActor, null, 0.25);
    }
    if (previewActor.age >= previewActor.total) previewActor = null;
  }
  cast.forEach(({ root, pose }, i) => {
    root.visible = i === selected;
    if (!root.visible) return;
    // Dramatic bladed 3/4 cinema profile (facing toward left-center like a movie poster)
    root.rotation.y =
      -0.78 + 0.036 * Math.sin(time * 0.74) + transition ** 2 * 2;
    const shiftX = small ? 0.104 : aspect < 1.5 ? 0.228 : 0.188;
    root.position.set(shiftX * aspect * height, 0, 0);
    pose(time, previewActor || {}, !previewActor, dt);
    if (previewActor) trails[i](previewActor, dt);
    else trails[i](null, 0);
  });
}
const sparks = Array.from({ length: 86 }, () => [
  Math.random(),
  Math.random(),
  Math.random(),
]);
function embers() {
  const c = $("dust").getContext("2d"),
    w = innerWidth,
    h = innerHeight;
  c.clearRect(0, 0, w, h);
  sparks.forEach(([x, y, q]) => {
    const u = ((x + time * (0.024 + q * 0.042)) % 1) * w,
      v =
        ((y + 99 - time * (0.018 + q * 0.067)) % 1) * h +
        16 * Math.sin(time * 1.4 + x * 64);
    c.fillStyle =
      "rgba(255," +
      (q > 0.76 ? 66 : 144) +
      ",40," +
      (0.3 + 0.35 * Math.sin(time * 2 + y * 66)) +
      ")";
    c.beginPath();
    c.ellipse(
      u,
      v,
      1 + q * q * q * 7,
      0.6 + q,
      Math.sin(time * 2 + 73 * y) * 0.53 - 0.48,
      0,
      6.29,
    );
    c.fill();
  });
}
const intervals = [];
const mobile = installMobile(() => {
  clearInput();
  pending = pending2 = null;
  acc = 0;
});
function loop(now) {
  if (!menu && !paused && playhead < 0 && $("tune").hidden && now > last) {
    intervals.push(now - last);
    if (intervals.length > 180) intervals.shift();
  }
  const dt = Math.max(0, Math.min(0.075, (now - last) / 1000));
  last = now;
  time += dt;
  if (!menu && !options.open) pollPad();
  if (menu) display(dt);
  else if (playhead >= 0) replay(dt);
  else if (!options.open) play(dt);
  sfx.updateAmbient(
    !menu && !duel?.ended,
    paused ||
      mobile.blocked ||
      options.open ||
      playhead >= 0 ||
      !$("tune").hidden,
    slow,
    time,
    duel?.players,
    dt,
    panOf,
    contract?.place ?? 0,
  );
  optics.draw(
    menu,
    paused || mobile.blocked || options.open || !$("tune").hidden ? 0 : dt,
    dim,
    prefs.quality === 0,
    prefs.film !== false,
    !!prefs.kurosawa,
  );
  if (prefs.fps) {
    fpsAcc += dt;
    fpsFrames++;
    if (fpsAcc >= 0.35) {
      const fm = $("fpsMeter");
      if (fm) fm.textContent = Math.round(fpsFrames / fpsAcc) + " FPS";
      fpsAcc = fpsFrames = 0;
    }
  }
  if (menu) embers();
  if (!$("tune").hidden) {
    const f = duel?.p;
    $("spatial").hidden = menu;
    if (!menu) {
      const gap = Math.hypot(f.x - duel.e.x, f.z - duel.e.z);
      const yaw =
        Math.round(((((f.yaw * 180) / Math.PI) % 360) + 360) % 360) % 360;
      const sorted = [...intervals].sort((a, b) => a - b);
      const stats = sorted.length
        ? Math.round(
            (1000 * sorted.length) / sorted.reduce((a, b) => a + b, 0),
          ) +
          " FPS　P95 " +
          sorted[Math.ceil(sorted.length * 0.95) - 1].toFixed(1) +
          " ms"
        : "";
      $("spatial").textContent =
        `X ${f.x.toFixed(2)}　Z ${f.z.toFixed(2)}　朝向 ${yaw}°
相距 ${gap.toFixed(2)} m　上次接觸 ${f.impact?.part || "—"}
${stats}`;
    }
    $("phase").textContent = menu
      ? "選角預覽"
      : paused
        ? "暫停"
        : stop > 0
          ? "定格 " + Math.round(stop * 1000) + " ms"
          : (phases(f, !f.id).phase ||
              {
                block: "格擋",
                idle: "待機",
                dodge: "閃避",
                hurt: "受創",
                dead: "倒地",
              }[f.action]) + (f.queued ? " · 已緩衝" : "");
  }
  requestAnimationFrame(loop);
}
size();
pick(0);
window.addEventListener("resize", size);
requestAnimationFrame(loop);

const { set, frame: rails, choose } = stage(scene, optics.dome),
  trails = cast.map(makeTrail);
function makeTrail(a) {
  const main = trail(scene, a),
    off = a.second
      ? trail(scene, { ...a.second, id: 1, hero: a.hero, offhand: true, parentActor: a })
      : null;
  return (f, dt) => {
    main(f, dt);
    off?.(f, dt);
  };
}
const mirrors = new Map();
function mirrorActor(hero) {
  if (!mirrors.has(hero)) {
    const a = warrior(scene, !roster[hero].frame, false, hero, true);
    mirrors.set(hero, cast.length);
    cast.push(a);
    trails.push(makeTrail(a));
    fx.register(a);
    equipBuiltinHeroGLB(a, hero);
  }
  return mirrors.get(hero);
}
const bossActors = new Map();
function getBossActor(bossCfg) {
  if (!bossActors.has(bossCfg.id)) {
    const a = warrior(
      scene,
      !roster[bossCfg.hero].frame,
      false,
      bossCfg.hero,
      false,
    );
    bossActors.set(bossCfg.id, cast.length);
    cast.push(a);
    trails.push(makeTrail(a));
    fx.register(a);
    Promise.all([loadBuiltinGLB(bossCfg.glb), loadSharedAnims()])
      .then(([asset, animations]) => {
        attachGLBSkin(a, asset, {
          height: bossCfg.id === 1 ? 1.94 : 1.88,
          stance: bossCfg.stance || "chudan",
          animations: animations.length ? animations : asset.animations,
          weaponR: { position: [-0.052, 0.102, 0.052], rotation: [-168.3, 84, -0.8], scale: 1.0 },
          bladeRangeR: [0.06, 1.32],
          builtin: true,
          label: bossCfg.name,
        });
      })
      .catch((err) => console.warn("Boss GLB fallback:", err));
  }
  return bossActors.get(bossCfg.id);
}
let duel,
  paused = false,
  ready = 0,
  over = 0,
  acc = 0,
  stop = 0,
  slow = 0,
  info = 0,
  dialog = "",
  roundNo = 1,
  wins = [0, 0],
  totalHits = 0,
  totalParries = 0;
document.addEventListener("pointerdown", sfx.unlock);
$("audio").onclick = () => {
  const on = sfx.toggle();
  $("audio").classList.toggle("off", !on);
  $("audio").setAttribute("aria-label", on ? "關閉音效" : "開啟音效");
};
function message(text, sec = 0.64) {
  const el = $("feedback");
  delete el.dataset.side;
  el.textContent = text;
  el.classList.remove("pop");
  void el.offsetWidth;
  el.classList.add("pop");
  info = sec;
}
function panOf(f) {
  if (!f) return 0;
  const p = new T.Vector3(f.x || 0, 1, f.z || 0).project(camera);
  return Math.max(-0.8, Math.min(0.8, p.x * 0.75));
}
function feedback(kind, f, b, damage) {
  const isPlayer = f === duel.p;
  if (
    mobile?.touch &&
    prefs.haptics &&
    playhead < 0 &&
    [
      "hit",
      "parry",
      "perfectDodge",
      "guardBreak",
      "guard",
      "launch",
      "ultimateBurst",
      "deathblowHit",
      "bossPhase2",
      "projectileDeflect",
      "perilous",
    ].includes(kind)
  ) {
    navigator.vibrate?.(
      kind === "deathblowHit" || kind === "bossPhase2" || kind === "ultimateBurst"
        ? [45, 25, 65]
        : kind === "launch" || kind === "projectileDeflect" || kind === "guardBreak"
          ? [24, 14, 34]
          : kind === "hit"
            ? f.id
              ? 14
              : 26
            : kind === "guard"
              ? 8
              : 24,
    );
  }
  if (isTraining()) trainEvent(kind, f, b);
  if (
    config.mode === 2 &&
    config.stage === 3 &&
    kind === "hit" &&
    isPlayer &&
    f.style === "special" &&
    ["parry", "dodge"].includes(f.counterSource)
  ) {
    challenge = true;
  }
  const pan = panOf(b || f);
  cameraRig.event(kind, f, b);
  if (kind === "perilous") {
    const ps = $("perilSign");
    if (ps) {
      ps.hidden = false;
      ps.style.animation = "none";
      void ps.offsetWidth;
      ps.style.animation = "";
      setTimeout(() => (ps.hidden = true), 720);
    }
    message("【危】不可防禦殺招 · 極限閃避！", 0.85);
    optics.pulse(0.65, 0);
    fx.notify(kind, f, b);
    sfx.combat(kind, f, b, panOf(f));
    return;
  }
  if (kind === "bossPhase2") {
    const bName = contract?.boss?.phase2Name || "第二階段覺醒";
    bars[1].querySelector("strong").textContent = bName;
    message("【" + bName + "】血月狂暴！", 1.55);
    slow = Math.max(slow, 0.45);
    optics.setBloodMoon(true);
    optics.pulse(1.2, 0.35);
    fx.notify(kind, f, b);
    sfx.combat(kind, f, b, 0);
    return;
  }
  if (kind === "deathblowStart") {
    message("【忍殺・處決】！", 1.1);
    slow = Math.max(slow, 0.42);
    optics.pulse(0.95, 0.25);
    fx.notify(kind, f, b);
    sfx.combat(kind, f, b, pan);
    return;
  }
  if (kind === "deathblowHit") {
    stop = Math.max(stop, 0.14);
    slow = Math.max(slow, 0.55);
    optics.pulse(1.25, !b.hp ? 0.96 : 0.42);
    message("忍殺！  −" + damage, 1.15);
    fx.notify(kind, f, b);
    sfx.combat(kind, f, b, pan);
    return;
  }
  if (kind === "projectileSpawn") {
    sfx.combat(kind, f, b, panOf(f));
    return;
  }
  if (kind === "projectileDeflect") {
    message("劍氣彈反！", 0.85);
    stop = Math.max(stop, 0.1);
    slow = Math.max(slow, 0.16);
    optics.pulse(0.92, 0);
    fx.notify(kind, f, b);
    sfx.combat(kind, f, b, pan);
    return;
  }
  if (kind === "trickStep") {
    if (isPlayer) message("瞬影取消！", 0.56);
    optics.pulse(0.45, 0);
    fx.notify(kind, f, b);
    sfx.combat(kind, f, b, panOf(f));
    return;
  }
  if (kind === "launch") {
    message((isPlayer ? "" : isLocal() ? "二人・" : "對手・") + "浮空挑飛！", 0.72);
    slow = Math.max(slow, 0.14);
    optics.pulse(0.62, 0);
    fx.notify(kind, f, b);
    sfx.combat(kind, f, b, pan);
    return;
  }
  if (kind === "airSlam") {
    message("蒼穹墜擊！", 0.65);
    optics.pulse(0.75, 0);
    fx.notify(kind, f, b);
    sfx.combat(kind, f, b, panOf(f));
    return;
  }
  if (kind === "ultimateStart") {
    message(
      (isPlayer ? "【奧義】" : isLocal() ? "二人奧義・" : "對手奧義・") +
        f.w.ultimate +
        "！",
      1.15,
    );
    slow = Math.max(slow, 0.28);
    optics.pulse(0.95, 0);
    fx.notify(kind, f, b);
    sfx.combat(kind, f, b, panOf(f));
    return;
  }
  if (kind === "ultimateBurst") {
    stop = Math.max(stop, 0.11);
    optics.pulse(1.15, 0.24);
    fx.notify(kind, f, b);
    sfx.combat(kind, f, b, pan);
    return;
  }
  if (kind === "judgementStart") {
    message("寂光 · 次元一閃！", 0.95);
    slow = Math.max(slow, 0.34);
    fx.notify(kind, f, b);
    sfx.combat(kind, f, b, pan);
    return;
  }
  if (kind === "judgementShatter") {
    stop = Math.max(stop, 0.085);
    optics.pulse(0.95, !b.hp ? 0.92 : 0.28);
    if (!b.hp) slow = Math.max(slow, 0.68);
    message(
      "次元碎裂 −" + damage + (f.combo >= 2 ? `  ${f.combo} 連擊！` : ""),
      0.72,
    );
    fx.notify(kind, f, b);
    sfx.combat(kind, f, b, pan);
    return;
  }
  if (kind === "guardUp" || kind === "dodgeStart") {
    fx.notify(kind, f, b);
    sfx.combat(kind, f, b, panOf(f));
    return;
  }
  if (kind === "tsuba") {
    if (isPlayer) message("鍔迫合！快按斬擊搶先手", 0.55);
    fx.notify(kind, f, b);
    sfx.combat(kind, f, b, pan);
    return;
  }
  if (kind === "tsubaWin") {
    message((isPlayer ? "" : isLocal() ? "二人・" : "對手・") + "壓刀破勢！", 0.72);
    slow = Math.max(slow, 0.18);
    fx.notify("parry", f, b);
    sfx.combat(kind, f, b, pan);
    return;
  }
  if (kind === "koFall") {
    fx.notify(kind, f, b);
    sfx.combat(kind, f, b, panOf(f));
    return;
  }
  if (kind === "meikyo") {
    if (isPlayer) message("極 · 明鏡止水（破防一閃）", 0.78);
    optics.pulse(0.35, 0);
    sfx.combat(kind, f, b, panOf(f));
    return;
  }
  if (kind === "koiguchi") {
    if (isPlayer) message("鯉口解鎖 · 居合就緒", 0.55);
    sfx.combat(kind, f, b, panOf(f));
    return;
  }
  if (kind === "feint") {
    if (isPlayer) message(f.feintTag || "虛招變勢", 0.44);
    fx.notify(kind, f, b);
    sfx.combat(kind, f, b, panOf(f));
    return;
  }
  if (kind === "release") {
    fx.notify(kind, f, b);
    sfx.combat(kind, f, b, panOf(f));
    return;
  }
  if (kind === "cue") {
    if (!isPlayer || isLocal()) sfx.combat(kind, f, b, panOf(f));
    return;
  }
  if (kind === "swing") {
    fx.notify(kind, f, b);
    sfx.combat(kind, f, b, panOf(f));
    return;
  }
  if (kind === "end") {
    if (
      config.mode === 2 &&
      ((config.stage === 2 && duel.clock <= 0) ||
        (config.stage === 3 && !challenge))
    )
      duel.result = -1;
    if (isTraining() && config.stage < 3) duel.result = challenge ? 1 : -1;
    const { p, e } = duel;
    const loser = duel.result === 1 ? e : p;
    const h = loser.lastHit;
    const reason =
      config.mode === 2 && config.stage === 3 && !challenge
        ? "未完成完美防守反擊"
        : duel.clock <= 0
          ? "時間到"
          : h
            ? (h.rear ? "背後" : h.phase) +
              "遭" +
              names[h.move] +
              "擊中" +
              h.part
            : "";
    record.push({
      result: duel.result,
      shots: p.attacks,
      hits: p.hits,
      blocks: p.blocks,
      parries: p.parries,
      breaks: p.breaks,
      combo: p.maxCombo,
      reason,
    });
    totalHits += duel.p.hits;
    totalParries += duel.p.parries;
    if (duel.result > 0) wins[0]++;
    else if (duel.result < 0) wins[1]++;
    over = 2.25;
    return;
  }
  const perfect = kind === "parry" || kind === "perfectDodge";
  if (perfect) {
    message(
      (isPlayer ? "" : isLocal() ? "二人・" : "對手・") +
        (kind === "parry" ? "見切！" : "極限閃避！"),
      1.02,
    );
    optics.pulse(0.85, 0);
    slow = 0.2;
  } else if (kind === "guardBreak") {
    message((isPlayer ? "" : isLocal() ? "二人・" : "對手・") + "破防！", 0.96);
    optics.pulse(1.0, 0);
    slow = 0.17;
  } else if (kind === "armorHit") {
    message((isPlayer ? "對手・" : "") + "修羅霸體  −" + damage, 0.68);
  } else if (kind === "hit") {
    const attackName = {
      follow: "連斬",
      finisher: f.w.finisher,
      special: f.w.special,
      sweep: "橫掃",
      retreat: "退斬",
      cut: "斬擊",
      thrust: "突刺",
      dashCut: "穿影閃斬",
      bash: "破勢撞擊",
      launcher: "浮空挑飛",
      airCut: "空中連斬",
      spinSlash: "旋風迴斬",
      ultimate: f.w.ultimate,
    };
    const tag = f.meikyo
      ? " · 明鏡止水"
      : b.counter
        ? " · 破綻斬"
        : b.hitPart === "頭部"
          ? " · 要害"
          : f.contactZone === "破甲"
            ? " · 破甲"
            : f.contactZone === "貫穿"
              ? " · 貫穿"
              : f.contactZone === "背擊"
                ? " · 背擊"
                : f.draw
                  ? " · 拔刀"
                  : "";
    const comboTag = f.combo >= 2 ? `  ${f.combo} 連擊！` : "";
    message(
      (isPlayer ? "" : isLocal() ? "二人・" : "對手・") +
        attackName[f.style] +
        tag +
        "  −" +
        damage +
        comboTag,
      f.style === "finisher" || f.style === "special" ? 0.92 : 0.68,
    );
    if (f.style === "finisher" || f.style === "special" || f.meikyo) {
      slow = 0.16;
      optics.pulse(0.95, 0);
    } else $("feedback").dataset.side = b.slot;
    if (!b.hp) {
      slow = Math.max(slow, 0.68);
      stop = Math.max(stop, 0.12);
      // Kurosawa 90ms B&W ink kill flash + radial chroma impact on fatal blow!
      optics.pulse(1.15, 0.92);
    }
  } else {
    message(
      kind === "clash" ? "拼刀！" : kind === "guard" ? "格擋" : "閃避",
      kind === "clash" ? 0.62 : 0.48,
    );
    if (kind === "clash") slow = Math.max(slow, 0.09);
  }
  if (kind === "miss") {
    sfx.combat(kind, f, b, pan);
    return;
  }
  stop = Math.max(stop, freezeTime(kind, f));
  fx.notify(kind, f, b);
  sfx.combat(kind, f, b, pan);
}
const bars = Array.from(document.querySelectorAll(".bar")),
  keys = new Set(),
  buttons = Array.from(document.querySelectorAll("[data-act]"));
const options = setupOptions(size, buttons);
let axis = [0, 0],
  padAxes = [0, 0],
  padButtons = [],
  pointer = null;
function move() {
  const key = (...codes) => +codes.some((code) => keys.has(code));
  return [
    cameraRig.side *
      (axis[0] ||
        padAxes[0] ||
        key("KeyD", isLocal() ? "" : "ArrowRight") -
          key("KeyA", isLocal() ? "" : "ArrowLeft")),
    cameraRig.side *
      (axis[1] ||
        padAxes[1] ||
        key("KeyS", isLocal() ? "" : "ArrowDown") -
          key("KeyW", isLocal() ? "" : "ArrowUp")),
  ];
}
function move2() {
  return [
    cameraRig.side * (+keys.has("ArrowLeft") - keys.has("ArrowRight")),
    cameraRig.side * (+keys.has("ArrowUp") - keys.has("ArrowDown")),
  ];
}
function pollPad() {
  const gamepad = navigator.getGamepads?.()?.[0];
  if (!gamepad) {
    padButtons = [];
    padAxes = [0, 0];
    return;
  }
  padAxes = [0, 1].map((i) =>
    Math.abs(gamepad.axes[i]) > 0.22 ? gamepad.axes[i] : 0,
  );
  for (const [i, b] of [4, 1, 0, 9, 3, 2].entries()) {
    const pressed = gamepad.buttons[b]?.pressed;
    if (pressed && !padButtons[i]) {
      if (i === 3 && playhead < 0 && !duel.ended) {
        if (paused) closePanel();
        else panel("pause");
      } else if (i === 4) {
        triggerUltimate();
      } else if (i === 5) {
        triggerLaunch();
      } else if (i < 3) {
        action(buttons[i]);
        buttons[i].classList.remove("pressed");
      }
    }
    padButtons[i] = pressed;
  }
}
function resetStick() {
  pointer = null;
  axis = [0, 0];
  $("stick").firstChild.style.transform = "";
}
function clearInput() {
  keys.clear();
  pending = pending2 = null;
  resetStick();
  buttons.forEach((b) => b.classList.remove("pressed", "buffered"));
}
function action(b) {
  if (locked()) return;
  b.classList.add("pressed");
  if (stop > 0) pending = [b.dataset.act, ...move()];
  else {
    const state = duel.input(b.dataset.act, ...move());
    b.classList.toggle("buffered", state === "buffered");
    if (state === "buffered")
      setTimeout(() => b.classList.remove("buffered"), 200);
  }
}
function triggerLaunch(target = duel?.p) {
  if (locked() || !target) return;
  const dirs = target === duel.p ? move() : move2();
  if (stop > 0) {
    if (target === duel.p) pending = ["launch", ...dirs];
    else pending2 = ["launch", ...dirs, target];
  } else {
    duel.input("launch", ...dirs, target);
  }
}
const launchBtn = $("launchBtn");
if (launchBtn) {
  launchBtn.onpointerdown = (e) => {
    e.preventDefault();
    launchBtn.classList.add("pressed");
    triggerLaunch(duel?.p);
  };
  launchBtn.onpointerup = launchBtn.onpointercancel = () =>
    launchBtn.classList.remove("pressed");
  launchBtn.onclick = (e) => {
    if (e.detail === 0) triggerLaunch(duel?.p);
  };
}
function triggerUltimate(target = duel?.p) {
  if (locked() || !target) return;
  const dirs = target === duel.p ? move() : move2();
  if (stop > 0) {
    if (target === duel.p) pending = ["ultimate", ...dirs];
    else pending2 = ["ultimate", ...dirs, target];
  } else {
    duel.input("ultimate", ...dirs, target);
  }
}
const ultBtn = $("ultBtn");
if (ultBtn) {
  ultBtn.onpointerdown = (e) => {
    e.preventDefault();
    ultBtn.classList.add("pressed");
    triggerUltimate(duel?.p);
  };
  ultBtn.onpointerup = ultBtn.onpointercancel = () =>
    ultBtn.classList.remove("pressed");
  ultBtn.onclick = (e) => {
    if (e.detail === 0) triggerUltimate(duel?.p);
  };
}
for (let b of buttons) {
  b.onpointerdown = (e) => {
    e.preventDefault();
    b.setPointerCapture(e.pointerId);
    action(b);
  };
  b.onlostpointercapture = () => b.classList.remove("pressed");
  b.onclick = (e) => {
    if (e.detail === 0) {
      action(b);
      b.classList.remove("pressed");
    }
  };
}
const joystick = $("stick");
function steer(e) {
  if (e.pointerId !== pointer) return;
  let r = joystick.getBoundingClientRect(),
    x = e.clientX - r.left - r.width / 2,
    z = e.clientY - r.top - r.height / 2,
    d = Math.max(r.width * 0.34, Math.hypot(x, z));
  const raw = Math.min(1, Math.hypot(x, z) / d);
  const strength = raw < 0.105 ? 0 : Math.pow((raw - 0.105) / 0.895, 0.82);
  const length = Math.hypot(x, z) || 1;
  axis = [(x / length) * strength, (z / length) * strength];
  joystick.firstChild.style.transform =
    "translate(" +
    (x / d) * r.width * 0.29 +
    "px," +
    (z / d) * r.width * 0.29 +
    "px)";
}
joystick.onpointerdown = (e) => {
  if (pointer !== null || locked()) return;
  pointer = e.pointerId;
  joystick.setPointerCapture(pointer);
  steer(e);
};
joystick.onpointermove = steer;
joystick.onlostpointercapture = (e) => {
  if (e.pointerId === pointer) resetStick();
};
const mapping2 = ["Digit3", "Digit2", "Digit1"];
function locked() {
  return (
    menu ||
    mobile.blocked ||
    ready > 0.25 ||
    paused ||
    options.open ||
    playhead >= 0 ||
    !$("tune").hidden ||
    duel.ended
  );
}
document.addEventListener("pointerdown", () =>
  document.body.classList.remove("clean"),
);
$("toggleTune").addEventListener("click", clearInput);
options.addEventListener("close", clearInput);
window.onkeydown = (e) => {
  if (e.repeat || options.open) return;
  if (playhead >= 0) {
    if (e.code === "Escape") exitReplay();
    return;
  }
  if (menu && e.target.tagName === "SELECT") return;
  if (e.code === "F2" && !dialog) {
    e.preventDefault();
    clearInput();
    toggleTune();
    return;
  }
  if (e.code === "Escape" && !$("tune").hidden) {
    clearInput();
    toggleTune();
    return;
  }
  if (
    e.target.closest?.("#tune") &&
    [
      "ArrowLeft",
      "ArrowRight",
      "ArrowUp",
      "ArrowDown",
      "Enter",
      "Space",
    ].includes(e.code)
  )
    return;
  if (!$("tune").hidden) return;
  sfx.unlock();
  if (e.code === "Escape") {
    if (dialog === "intro") beginFight();
    else if (dialog && dialog !== "end") closePanel();
    else if (!menu && !duel.ended) panel("pause");
    return;
  }
  if (dialog) return;
  if (menu) {
    if (e.code === "Space") {
      e.preventDefault();
      triggerMenuStrike();
      return;
    }
    if (e.code === "ArrowLeft" || e.code === "ArrowRight")
      pick((selected + (e.code === "ArrowLeft" ? 5 : 1)) % 6);
    if (
      e.code === "Enter" &&
      (document.activeElement.tagName !== "BUTTON" ||
        document.activeElement.classList.contains("tile"))
    ) {
      e.preventDefault();
      start();
    }
    return;
  }
  keys.add(e.code);
  if (prefs.keys.includes(e.code)) {
    document.body.classList.add("clean");
    action(buttons[prefs.keys.indexOf(e.code)]);
  }
  if (e.code === "KeyR" || e.code === "KeyU") {
    document.body.classList.add("clean");
    triggerUltimate(duel?.p);
  }
  if (e.code === "KeyE" || e.code === "KeyI") {
    document.body.classList.add("clean");
    triggerLaunch(duel?.p);
  }
  const alt = e.code.replace("Numpad", "Digit");
  if (isLocal() && alt === "Digit4" && !locked()) {
    triggerUltimate(duel?.e);
  }
  if (isLocal() && mapping2.includes(alt) && !locked()) {
    const cmd = [
      buttons[mapping2.indexOf(alt)].dataset.act,
      ...move2(),
      duel.e,
    ];
    if (stop > 0) pending2 = cmd;
    else duel.input(...cmd);
  }
};
window.onkeyup = (e) => {
  keys.delete(e.code);
  buttons[prefs.keys.indexOf(e.code)]?.classList.remove("pressed");
};
window.onblur = () => {
  clearInput();
  if (!menu && !paused && !duel.ended && playhead < 0 && !options.open)
    panel("pause");
};
function closePanel() {
  dialog = "";
  paused = false;
  $("veil").hidden = true;
  document.activeElement?.blur();
  clearInput();
}
function panel(type) {
  paused = true;
  dialog = type;
  clearInput();
  $("veil").hidden = false;
  $("veil").querySelector("article").scrollTop = 0;
  $("review").hidden = type !== "end" || !tape?.frames.length;
  const help = type === "help",
    end = type === "end";
  $("veil").querySelector("h2").textContent = help
    ? "決鬥指南"
    : end
      ? wins[0] > wins[1]
        ? "勝利"
        : wins[0] < wins[1]
          ? "落敗"
          : "平手"
      : "暫停";
  $("content").innerHTML = help ? guide() : end ? summary : pauseText();
  $("primary").textContent = help
    ? "明白"
    : end
      ? done
        ? "下一關"
        : "再戰一局"
      : "繼續決鬥";
  $("back").hidden = menu;
  $("primary").onclick = end
    ? () => {
        if (done) config.stage++;
        syncMenu(selected);
        start();
      }
    : closePanel;
}
$("help").onclick = () => panel("help");
$("pause").onclick = () => panel("pause");
function swap(home) {
  closePanel();
  menu = home;
  mobile.battle(!home);
  intervals.length = 0;
  $("menu").hidden = !home;
  $("arena").hidden = home;
  set.visible = !home;
  $("help").hidden = !home;
  $("pause").hidden = home;
  fx.reset();
  pending = pending2 = null;
  $("options").hidden = !home;
  $("lesson").textContent = "";
  $("chain").textContent = "";
  const sr = $("styleRank");
  if (sr) sr.hidden = true;
  const ps = $("perilSign");
  if (ps) ps.hidden = true;
  const dbp = $("deathblowPrompt");
  if (dbp) dbp.hidden = true;
  optics.setBloodMoon(false);
  poseTime = 0;
  trails.forEach((t) => t(null));
  $("sky").hidden = $("dust").hidden = !home;
  if (home) {
    landscape($("sky"));
    optics.season(0);
    lights.intensity = 0.85;
  }
  cameraRig.reset();
  dim = 1;
  $("vignette")?.classList.remove("danger");
  document.body.classList.remove("cinema-bars");
}
$("back").onclick = () => {
  swap(true);
  pick(selected);
};
$("fight").onclick = start;
function startRound() {
  fx.reset();
  trails.forEach((t) => t(null));
  cameraRig.reset(true);
  dim = 1;
  contract = plan(selected, wave);
  const { place, rival, level } = contract;
  choose(place);
  optics.season(place);
  optics.setBloodMoon(false);
  fx.season(place);
  lights.intensity = [0.85, 0.58, 1.1, 0.42, 0.94, 0.64][place];

  duel = new Duel(selected, feedback, Math.random, rival, level);
  equipBuiltinHeroGLB(cast[selected], selected);
  if (!contract.boss) equipBuiltinHeroGLB(cast[rival], rival);
  duel.lethal = config.mode === 6;
  duel.allowExecutions = true;
  if (contract.boss) {
    duel.setupBoss(contract.boss);
    duel.e.renderIndex = getBossActor(contract.boss);
  } else if (selected === rival) {
    duel.e.renderIndex = mirrorActor(rival);
  }
  cast.forEach(
    (a, i) => (a.root.visible = i === selected || i === duel.e.renderIndex),
  );
  tape = new Tape();
  pending = pending2 = null;
  retry = 0;
  coach = "";
  challenge = false;
  info = 0;
  $("feedback").textContent = "";
  clearInput();
  if (config.mode === 2) {
    if (config.stage === 0) duel.p.hp = duel.e.hp = 1;
    if (config.stage === 1) duel.p.hp = 45;
    if (config.stage === 2) duel.clock = 30;
  }
  if (config.mode === 4) duel.p.hp = carry;
  if (isTraining()) {
    const gap = [2.72, 1.76, 1.96, 2.1][config.stage];
    duel.p.x = -gap / 2;
    duel.e.x = gap / 2;
  }
  bars[0].querySelector("span").textContent = isLocal() ? "一人" : "玩家";
  bars[1].querySelector("span").textContent = isLocal()
    ? "二人"
    : contract.boss
      ? "妖鬼"
      : isTraining()
        ? "師範"
        : "電腦";
  bars.forEach(
    (bar) =>
      (bar.querySelector(".seals").hidden = ![0, 5, 6].includes(config.mode)),
  );

  acc = stop = slow = over = info = 0;
  ready = 1.35;
  bars.forEach(
    (bar, i) =>
      (bar.querySelector("strong").textContent =
        i === 1 && contract.boss
          ? contract.boss.name
          : duel.players[i].w.name),
  );
  sfx.resetSteps();
  sfx.gong();
}
function start() {
  if (mobile.touch) void mobile.enter();
  wave = 0;
  carry = maxHP;
  record = [];
  done = false;
  attempt = streak = 0;
  swap(false);
  roundNo = 1;
  wins = [0, 0];
  totalHits = 0;
  totalParries = 0;
  startRound();
  if (config.mode !== 0 && config.mode !== 4) intro();
}
function hud(game = duel) {
  bars.forEach((bar, i) => {
    const f = game.players[i];
    const hp = bar.querySelector(".health");
    const cap = f.maxHp || maxHP;
    if (hp.getAttribute("aria-valuenow") !== String(f.hp)) {
      hp.setAttribute("aria-valuenow", f.hp);
      hp.setAttribute("aria-valuemax", cap);
      hp.querySelector("i").style.width = hp.querySelector("b").style.width =
        (f.hp * 100) / cap + "%";
    }
    const poise = bar.querySelector(".poise");
    if (poise) {
      poise.firstElementChild.style.width = Math.min(100, f.posture) + "%";
      poise.classList.toggle("danger", f.posture >= 70);
    }
    const kiBar = bar.querySelector(".ki");
    if (kiBar) {
      const kPct = Math.min(100, Math.max(0, f.ki || 0));
      kiBar.firstElementChild.style.width = kPct + "%";
      kiBar.classList.toggle("ready", kPct >= 100);
    }
    const seals = bar.querySelectorAll(".seals i");
    seals.forEach((s, k) =>
      s.classList.toggle("won", k < (game.wins || wins)[i]),
    );
    const ki = bar.querySelector(".kiSeal");
    if (ki) ki.hidden = !(f.power > 0 || (f.hero === 5 && f.still >= 1.15));
    bar.querySelector("small").textContent =
      f.power > 0
        ? f.w.special + "  " + f.power.toFixed(1) + " 秒"
        : f.action === "block" && f.age < f.w.guard
          ? "格擋中"
          : armor(f)
            ? "修羅霸體"
            : f.hero === 5 && f.still >= 1.15
              ? "明鏡止水"
              : f.hero === 5 && f.still >= 0.5
                ? "居合就緒"
                : phase(f) === "起手"
                  ? f.style === "finisher"
                    ? "終結起手"
                    : "起手"
                  : "";
  });
  $("timer").textContent = isTraining() ? "∞" : Math.ceil(game.clock);
  const roundLabel = ![0, 5, 6].includes(config.mode)
    ? contract.title
    : wins[0] === 1 && wins[1] === 1
      ? "決勝局"
      : roundNo === 1
        ? config.mode === 6
          ? "真劍 · 立合"
          : "第一回合 · 立合"
        : "第二回合 · 立合";
  $("prompt").textContent =
    over > 0.25 && [0, 5, 6].includes(config.mode) && wins[0] < 2 && wins[1] < 2
      ? duel.result > 0
        ? "勝"
        : duel.result < 0
          ? "敗"
          : "平局"
      : ready > 0.58
        ? roundLabel
        : ready > 0
          ? "拔刀！"
          : "";
  document.body.classList.toggle(
    "cinema-bars",
    !menu && (ready > 0.22 || over > 0.2),
  );
  $("vignette")?.classList.toggle(
    "danger",
    !menu && game && game.p.hp > 0 && game.p.hp <= 36,
  );
  const canExec = (game.e.deathblow || 0) > 0 && game.e.hp > 0;
  const dbp = $("deathblowPrompt");
  if (dbp) dbp.hidden = !canExec;
  buttons[2].classList.toggle("deathblow", canExec);
  buttons[2].classList.toggle("power", !canExec && game.p.power > 0);
  buttons[2].querySelector("span").textContent = canExec
    ? "忍殺"
    : game.p.power > 0
      ? game.p.w.special
      : "斬擊";
  if (ultBtn) {
    const readyUlt = (game.p.ki || 0) >= 100;
    ultBtn.classList.toggle("ready", readyUlt);
    ultBtn.querySelector("span").textContent = readyUlt
      ? game.p.w.ultimate.slice(0, 2)
      : Math.floor(game.p.ki || 0) + "%";
  }
  // DMC Live Calligraphy Style Rank Panel (D -> SSS)
  const srEl = $("styleRank");
  if (srEl) {
    const rk = game.p.styleRank || 0;
    srEl.hidden = rk === 0;
    if (rk > 0) {
      const infoRank = styleRanks[rk] || styleRanks[1];
      const prevRank = srEl.dataset.rank;
      const prevCombo = srEl.dataset.combo;
      srEl.style.setProperty("--rank-color", infoRank.color);
      $("styleLetter").textContent = infoRank.rank;
      $("styleTitle").textContent = infoRank.title;
      $("styleHits").textContent =
        (game.p.combo > 1 ? game.p.combo + " HIT · " : "") +
        Math.round(game.p.styleScore || 0) +
        " PT";
      const curMin = infoRank.min;
      const nextMin = styleRanks[rk + 1]?.min ?? 240;
      const pct = Math.min(
        100,
        Math.max(4, (((game.p.styleScore || 0) - curMin) / (nextMin - curMin)) * 100),
      );
      $("styleFill").style.width = pct + "%";
      if (prevRank !== String(rk) || prevCombo !== String(game.p.combo)) {
        srEl.dataset.rank = String(rk);
        srEl.dataset.combo = String(game.p.combo);
        srEl.classList.remove("pop");
        void srEl.offsetWidth;
        srEl.classList.add("pop");
      }
    }
  }
  if (info <= 0) $("feedback").textContent = "";
  const f = game.p;
  $("chain").textContent =
    (f.ki || 0) >= 100
      ? "【劍意已滿】按 R / U 發動奧義 · " + f.w.ultimate
      : f.chainStep
        ? "第" +
          (f.chainStep + 1) +
          "段：斬連擊 · 後＋斬浮空 · 側＋斬360°旋斬 · 命中按閃瞬影取消"
        : f.action === "attack" && f.style === "launcher"
          ? "浮空挑飛 · 連按斬擊空中追斬！"
          : f.action === "attack" && f.style === "spinSlash"
            ? "360° 旋風迴斬"
            : f.action === "attack" && f.style === "finisher"
              ? "終結斬"
              : f.action === "attack" && f.style === "bash"
                ? "破勢撞擊"
                : f.action === "attack" && f.style === "dashCut"
                  ? "穿影閃斬"
                  : "";
  $("lesson").textContent = isTraining()
    ? coach || contract.hint
    : config.mode === 2
      ? contract.hint
      : config.mode === 4
        ? "連勝 " + wave + "　·　" + fields[contract.place]
        : "";
}
function play(dt) {
  if (mobile.blocked) return;
  if (paused || !$("tune").hidden) {
    if (!$("tune").hidden) posePlayers(0);
    return;
  }
  if (over > 0 && (over -= dt) <= 0) {
    if (config.mode === 4 && duel.result === 1) {
      wave++;
      carry = Math.min(maxHP, duel.p.hp + 20);
      records.best = Math.max(wave, records.best || 0);
      save("results", records);
      startRound();
      return;
    }
    if (![0, 5, 6].includes(config.mode) || wins[0] >= 2 || wins[1] >= 2) {
      finishMatch();
      sfx.gong();
    } else {
      roundNo++;
      startRound();
    }
    return;
  }
  if (isTraining() && retry > 0 && !duel.ended && (retry -= dt) <= 0) {
    startRound();
    ready = 0.4;
    return;
  }
  ready = Math.max(0, ready - dt);
  info -= dt;
  // Hitstop consumes real time, including partial frames. No pose or command ages during it.
  const usable = Math.max(0, dt - stop);
  stop = Math.max(0, stop - dt);
  if (pending && stop <= 0) {
    duel.input(...pending);
    pending = null;
  }
  if (pending2 && stop <= 0) {
    duel.input(...pending2);
    pending2 = null;
  }
  const d = ready > 0 ? 0 : usable - Math.min(usable,slow)*.38;
  slow = Math.max(0, slow - usable);
  acc += d;
  let stepped = 0;
  const [x, z] = move();
  while (acc >= 1 / 120) {
    if (isTraining() && !duel.ended) teach();
    if (isLocal()) [duel.aiX, duel.aiZ] = move2();
    duel.step(1 / 120, x, z, !isLocal() && !isTraining());
    if (
      !duel.ended &&
      ((isTraining() && challenge) || (config.mode === 2 && challenge))
    ) {
      duel.result = 1;
      duel.ended = true;
      duel.emit("end", duel.p, duel.e);
    }
    acc -= 1 / 120;
    stepped += 1 / 120;
    if (stop > 0) {
      acc = 0;
      break;
    }
  }
  if (duel.ended && duel.result) {
    const winner = duel.result > 0 ? duel.p : duel.e;
    if (winner.action === "idle") {
      const prevV = winner.victory || 0;
      winner.victory = Math.min(1, prevV + dt * 0.56);
      // Trigger Chiburi blood-flick VFX/SFX & wipe blade spotless clean!
      if (prevV < 0.48 && winner.victory >= 0.48) {
        winner.blood = 0;
        fx.notify("chiburi", winner);
        sfx.combat("chiburi", winner, null, panOf(winner));
      }
      if (
        prevV < 0.9 &&
        winner.victory >= 0.9 &&
        winner.hero !== 3 &&
        winner.hero !== 4
      ) {
        sfx.combat("koiguchi", winner, null, panOf(winner));
      }
    } else {
      winner.victory = 0;
    }
  }
  poseTime = duel.time;
  posePlayers(stepped);
  const pulse = fx.step(
    dt,
    stepped,
    duel.e,
    isLocal() ? duel.p : null,
    duel.players,
  );
  dim = pulse.dim;
  fx.syncProjectiles(duel.projectiles);
  cameraRig.update(duel, dt, aspect, pulse);
  rails(camera, duel.players, stepped);
  hud();
  if (ready <= 0 && dt > 0 && (!duel.ended || over > 1.36))
    tape.add(
      duel,
      dt,
      $("feedback").textContent,
      $("feedback").dataset.side,
      wins,
    );
}
function posePlayers(stepped, game = duel) {
  game.players.forEach((f, i) => {
    const actor = cast[f.renderIndex];
    if (playhead < 0) fx.beforePose(f, stepped);
    actor.root.visible = true;
    actor.root.position.set(f.x, f.airY || 0, f.z);
    actor.root.rotation.y = f.yaw;
    actor.pose(
      poseTime,
      f.contact && f.age === 0 ? f.contact : f,
      false,
      stepped,
    );
    if (playhead < 0) fx.ground(f, stepped);

    if (stepped)
      trails[f.renderIndex](f.contact && f.age === 0 ? f.contact : f, stepped);
  });
}

function guide() {
  const [l, k, j] = prefs.keys.map((x) => x.slice(-1));
  return `<p><b>基礎斬擊、一鍵挑飛（E / I）與 4 段花式連招（${j}）</b>　WASD／搖桿移動。連按 ${j} 打出四段斬（第 4 段 360° 旋風斬）；隨時按 <b>E / I（或「挑飛」鍵）</b> 一鍵浮空挑飛對手，目標滯空時連按 ${j} 追打空中連斬並砸落地面！</p>
 <p><b>《隻狼》忍殺處決與瞬影取消</b>　打爆對手架勢條（滿 100）或 Boss 進入斬殺線時，畫面亮起血紅<b>「忍殺」</b>印記，即按 ${j} 發動慢鏡特寫處決！命中瞬間按 ${k} 可零硬直「瞬影取消」閃現至側背續連。</p>
 <p><b>妖鬼討伐（雙 Boss 模式）</b>　連戰「幽冥劍聖」與巨型「修羅鬼王」！Boss 揮出劍氣／火浪時，抓準時機按 <b>${l} 完美見切可原路反彈劈爆 Boss</b>；見到血紅<b>「危」</b>字殺招不可普通格擋，需極限閃避！</p>
 <p><b>劍意奧義（R / U）與書法評級（D → SSS）</b>　劍意滿 100% 隨時按 <b>R / U</b>（或奧義鍵）釋放流派全屏覺醒奧義（無心發動 14 重空間裂紋「次元一閃」）。</p>
 <p><b>自訂外部 3D 模型（.glb）</b>　喺選角畫面點擊「匯入GLB」或直接將任何 Mixamo／Sketchfab／Meshy 骨骼 `.glb` 檔案拖入視窗，即可自動綁骨拎刀出戰！</p>
 <p><b>本地雙人與手掣</b>　一人 WASD＋${j}/${k}/${l}/E/R，二人方向鍵＋1/2/3/4；手掣 A 斬、X 挑飛、B 閃、LB 擋、Y 奧義。Esc 暫停，F2 調校。</p>`;
}
function pauseText() {
  return (
    "<b>" +
    contract.title +
    "　·　" +
    fields[contract.place] +
    "</b><p>" +
    contract.hint +
    '</p><button id="restart">重新開始</button><button id="pauseSettings">設定</button>'
  );
}
$("content").onclick = (e) => {
  if (e.target.id === "restart") start();
  if (e.target.id === "pauseSettings") $("options").click();
};
function intro() {
  panel("intro");
  const m = config.mode;
  $("veil").querySelector("h2").textContent = contract.title;
  $("content").innerHTML =
    `<b>${fields[contract.place]}　·　${heroes[selected]} 對 ${heroes[contract.rival]}</b><p>${contract.story}</p><p>${m === 3 ? "「" + contract.hint + "」" : contract.hint}</p>${m === 1 ? "<p>未達標會自動重試。暫停可重新開始或返回選角。</p>" : ""}`;
  $("primary").textContent = m === 1 ? "開始修煉" : "拔刀";
  $("primary").onclick = beginFight;
  posePlayers(0);
  cameraRig.update(duel, 0.1, aspect);
  rails(camera, duel.players);
  hud();
}
function beginFight() {
  closePanel();
  ready = 1.25;
}
function finishMatch() {
  const m = config.mode,
    won = wins[0] > wins[1],
    k = config.stage;
  if (won && [1, 2, 3, 7].includes(m)) {
    records[m + "." + k] = true;
    save("results", records);
  }
  done =
    won &&
    k < ([0, drills.length, trials.length, chapters.length, 0, 0, 0, bosses.length][m] || 0) - 1;
  const title =
    m === 4
      ? "連勝 " + wave + " 場　·　最佳 " + (records.best || 0) + " 場"
      : m === 1
        ? "修煉 " + attempt + " 次"
        : heroes[selected] +
          "　" +
          wins[0] +
          " ： " +
          wins[1] +
          "　" +
          heroes[contract.rival];
  // Samurai Mastery Rank Seal (劍聖極 / 劍豪甲 / 武士乙 / 浪人丙)
  const shots = record.reduce((s, r) => s + (r.shots || 0), 0) || 1;
  const accPct = Math.round((totalHits * 100) / shots);
  const maxC = record.reduce((m, r) => Math.max(m, r.combo || 0), 0);
  const breaksTotal = record.reduce((s, r) => s + (r.breaks || 0), 0);
  const score =
    (won ? 45 : 10) +
    totalParries * 16 +
    breaksTotal * 14 +
    Math.min(25, Math.round(accPct * 0.3)) +
    maxC * 4;
  const [grade, rankTitle] =
    score >= 92
      ? ["極", "劍聖"]
      : score >= 70
        ? ["甲", "劍豪"]
        : score >= 45
          ? ["乙", "武士"]
          : ["丙", "浪人"];
  summary =
    `<div class="rankBadge"><strong>${grade}</strong><span>段位評定 · ${rankTitle}</span></div><br>` +
    `<b>${title}</b><p>總命中 ${totalHits} 次（${accPct}%）　見切 ${totalParries} 次　破防 ${breaksTotal} 次　最高 ${maxC} 連擊</p>` +
    record
      .slice(-5)
      .map(
        (r, i) =>
          `<p class="record">第 ${Math.max(0, record.length - 5) + i + 1} 盤　${r.result > 0 ? "勝" : r.result < 0 ? "敗" : "和"}　命中 ${r.hits}／${r.shots}　最多 ${r.combo} 連中<br>格擋 ${r.blocks}　完美 ${r.parries}　破防 ${r.breaks}<br>${r.reason}</p>`,
      )
      .join("") +
    (m === 3 && won
      ? done
        ? "<p>下一卷 · " + chapters[k + 1][0] + "</p>"
        : "<p>軍令在晨火中化成白灰。山門打開，渡船載着最後一戶人家離岸。你將刀留在石階上。</p>"
      : "");
  panel("end");
  if (m === 1)
    $("veil").querySelector("h2").textContent = challenge
      ? "修煉完成"
      : "再試一次";
  if (m === 4) $("veil").querySelector("h2").textContent = "連戰結束";
  if (isLocal())
    $("veil").querySelector("h2").textContent = won ? "一人勝出" : "二人勝出";
}
function trainEvent(kind, f, b) {
  if (config.stage === 3 || challenge) return;
  const human = f === duel.p;
  if (
    kind === "hit" &&
    human &&
    ((config.stage === 1 &&
      f.style === "special" &&
      f.counterSource === "parry") ||
      (config.stage === 2 && b.punished && f.hp === maxHP))
  ) {
    challenge = true;
    coach = "成功　·　" + (config.stage === 1 ? "完美反擊" : "收招反打");
  } else if (kind === "parry" && human) coach = "立即按斬擊反攻！";
  else if (kind === "guard" && human)
    coach = "格擋早了 " + Math.round((f.age - f.w.perfect) * 1000) + " ms";
  else if (kind === "hit" && !human)
    coach = "受擊 · " + (b.lastHit?.phase || "") + "　留意刀柄金光";
  else if (kind === "perfectDodge" && human)
    coach =
      config.stage === 1
        ? "再試一次，用格擋接反擊"
        : "太遲閃避觸發完美閃避，下次見金光即側閃";
}
function teach() {
  const { p, e } = duel,
    k = config.stage;
  duel.clock = 90;
  if (k === 3) {
    e.hp = maxHP;
    p.hp = maxHP;
    p.ki = 100;
    return;
  }
  if (!e.attacks && duel.time > 0.65 && e.action === "idle") {
    attempt++;
    startDrillAttack(duel, k);
  }
  if (
    k === 0 &&
    e.attacks &&
    e.age > e.wind + 0.09 &&
    e.action === "attack" &&
    !e.resolved &&
    p.hp === maxHP &&
    Math.abs(p.z) > 0.32
  ) {
    challenge = true;
    coach = "成功　·　避開槍尖";
  }
  if (!retry && duel.time > 2.8) {
    retry = 0.85;
    coach = coach || "再試一次　·　" + contract.hint;
  }
}
$("review").onclick = () => {
  closePanel();
  playhead = 0;
  playing = true;
  replaySpeed = 0.5;
  $("playback").hidden = false;
  $("arena").classList.add("replaying");
  $("seek").max = tape.frames.length - 1;
  $("seek").value = 0;
  $("speed").textContent = "0.5×";
  $("freeze").textContent = "暫停";
  $("pause").hidden = $("toggleTune").hidden = true;
  fx.reset();
  trails.forEach((t) => t(null));
  cameraRig.reset();
  dim = 1;
};
function replay(dt) {
  const list = tape.frames;
  if (playing) playhead += dt * replaySpeed;
  let n = +$("seek").value;
  while (n < list.length - 1 && list[n + 1].at - list[0].at <= playhead) n++;
  if (n === list.length - 1) {
    playing = false;
    $("freeze").textContent = "重看";
  }
  $("seek").value = n;
  const frame = list[n];
  poseTime = frame.time;
  posePlayers(playing ? dt : 0, frame);
  cameraRig.update(frame, dt, aspect);
  rails(camera, frame.players);
  hud(frame);
  $("prompt").textContent = "";
  $("lesson").textContent = "回看　" + playhead.toFixed(1) + " 秒";
  $("feedback").textContent = frame.label;
  if (frame.side != null) $("feedback").dataset.side = frame.side;
  else delete $("feedback").dataset.side;
}
$("seek").oninput = () => {
  playing = false;
  $("freeze").textContent = "播放";
  playhead = tape.frames[+$("seek").value].at - tape.frames[0].at;
  trails.forEach((t) => t(null));
};
$("freeze").onclick = () => {
  if (+$("seek").value === tape.frames.length - 1) {
    playhead = 0;
    $("seek").value = 0;
  }
  playing = !playing;
  $("freeze").textContent = playing ? "暫停" : "播放";
};
$("speed").onclick = () => {
  replaySpeed = replaySpeed === 1 ? 0.25 : replaySpeed * 2;
  $("speed").textContent = replaySpeed + "×";
};
function exitReplay() {
  playhead = -1;
  $("arena").classList.remove("replaying");
  $("playback").hidden = true;
  $("pause").hidden = $("toggleTune").hidden = false;
  trails.forEach((t) => t(null));
  finishMatch();
}
$("exitReplay").onclick = exitReplay;
