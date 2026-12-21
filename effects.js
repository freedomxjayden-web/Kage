import * as T from "three";
import { settings } from "./tuning.js";
const V = T.Vector3;
const reduced = matchMedia("(prefers-reduced-motion: reduce)");
const sat = (x) => Math.max(0, Math.min(1, x));
const point = (obj) => obj.getWorldPosition(new V());

// Multi-echo ghost trail pool for agile dodges & finishers
function echoPool(scene, actor, count = 3) {
  const slots = [];
  for (let i = 0; i < count; i++) {
    const group = new T.Group(),
      pairs = [];
    const mat = new T.MeshBasicMaterial({
      color: actor.id ? 0x6cecff : 0xff7b38,
      transparent: true,
      depthWrite: false,
      blending: T.AdditiveBlending,
    });
    actor.root.traverse((src) => {
      if (!src.isMesh || !src.frustumCulled) return;
      const mesh = new T.Mesh(src.geometry, mat);
      mesh.matrixAutoUpdate = false;
      group.add(mesh);
      pairs.push([src, mesh]);
    });
    group.visible = false;
    scene.add(group);
    slots.push({ group, pairs, mat, remaining: 0, total: 0.34 });
  }
  let idx = 0;
  return {
    capture() {
      const s = slots[idx % slots.length];
      for (const [src, mesh] of s.pairs) mesh.matrix.copy(src.matrixWorld);
    },
    show(dur = 0.34) {
      const s = slots[idx++ % slots.length];
      for (const [src, mesh] of s.pairs) mesh.matrix.copy(src.matrixWorld);
      s.remaining = s.total = dur;
    },
    tick(dt) {
      for (const s of slots) {
        s.remaining = Math.max(0, s.remaining - dt);
        s.group.visible = s.remaining > 0;
        s.mat.opacity = 0.14 * (s.remaining / s.total) ** 1.35;
      }
    },
    reset() {
      for (const s of slots) {
        s.remaining = 0;
        s.group.visible = false;
      }
    },
  };
}

function halo() {
  const c = document.createElement("canvas");
  c.width = c.height = 64;
  const g = c.getContext("2d"),
    r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  r.addColorStop(0, "#ffffff");
  r.addColorStop(0.24, "#ffffffc4");
  r.addColorStop(1, "#ffffff00");
  g.fillStyle = r;
  g.fillRect(0, 0, 64, 64);
  return new T.CanvasTexture(c);
}

function slashMark() {
  const c = document.createElement("canvas");
  c.width = 128;
  c.height = 32;
  const g = c.getContext("2d");
  const grad = g.createLinearGradient(0, 16, 128, 16);
  grad.addColorStop(0, "rgba(255,255,255,0)");
  grad.addColorStop(0.18, "rgba(255,255,255,0.95)");
  grad.addColorStop(0.82, "rgba(255,255,255,0.95)");
  grad.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = grad;
  g.beginPath();
  g.ellipse(64, 16, 60, 6, 0, 0, Math.PI * 2);
  g.fill();
  return new T.CanvasTexture(c);
}

function brushArcTex() {
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const g = c.getContext("2d");
  // Radial calligraphy feibai (飛白) dry-brush crescent texture: razor outer steel edge + wispy ink streaks
  const rad = g.createRadialGradient(64, 64, 34, 64, 64, 64);
  rad.addColorStop(0, "rgba(255,255,255,0)");
  rad.addColorStop(0.28, "rgba(255,255,255,0.22)");
  rad.addColorStop(0.72, "rgba(255,255,255,0.88)");
  rad.addColorStop(0.92, "rgba(255,255,255,1)");
  rad.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = rad;
  g.fillRect(0, 0, 128, 128);
  // Carve dry-brush feibai streaks along concentric blade paths
  g.globalCompositeOperation = "destination-out";
  for (let i = 0; i < 18; i++) {
    const r = 39 + (i % 9) * 2.4;
    const a0 = -1.6 + (i * 0.47) % 2.8;
    g.strokeStyle = `rgba(0,0,0,${0.25 + (i % 3) * 0.22})`;
    g.lineWidth = 0.8 + (i % 3) * 0.7;
    g.beginPath();
    g.arc(64, 64, r, a0, a0 + 0.55 + (i % 4) * 0.22);
    g.stroke();
  }
  return new T.CanvasTexture(c);
}

function bloodPoolTex() {
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const g = c.getContext("2d");
  const r = g.createRadialGradient(64, 64, 6, 64, 64, 52);
  r.addColorStop(0, "rgba(118, 12, 14, 0.92)");
  r.addColorStop(0.55, "rgba(62, 6, 10, 0.72)");
  r.addColorStop(1, "rgba(24, 4, 6, 0)");
  g.fillStyle = r;
  g.beginPath();
  g.ellipse(64, 64, 44, 34, 0.2, 0, Math.PI * 2);
  g.fill();
  for (let i = 0; i < 14; i++) {
    const a = i * 2.399,
      d = 26 + (i % 5) * 7.5;
    g.fillStyle = "rgba(88, 10, 14, 0.78)";
    g.beginPath();
    g.ellipse(
      64 + Math.cos(a) * d,
      64 + Math.sin(a) * d * 0.78,
      3 + (i % 4) * 2.2,
      2 + (i % 3) * 1.4,
      a,
      0,
      Math.PI * 2,
    );
    g.fill();
  }
  return new T.CanvasTexture(c);
}

export function effects(scene, actors, camera, rim) {
  const ghost = actors.map((a) => echoPool(scene, a, 3)),
    was = actors.map(() => false),
    last = actors.map(() => 0),
    pool = [],
    waves = [],
    arcs = [],
    decals = [];
  const group = new T.Group();
  scene.add(group);
  group.visible = false;
  const shade = document.getElementById("inkShade"),
    map = halo(),
    markMap = slashMark(),
    bloodMap = bloodPoolTex(),
    arcBrush = brushArcTex();

  // Dynamic 3D combat impact PointLight — illuminates armor, helmets & deck on clashes/hits!
  const flashLight = new T.PointLight(0xffcf77, 0, 7.5, 1.5);
  group.add(flashLight);
  let weather = 0;
  let flashLife = 0,
    flashTotal = 0.22,
    flashPeak = 18;

  const cue = new T.Sprite(
    new T.SpriteMaterial({
      map,
      color: new T.Color(8, 3.6, 0.52),
      depthWrite: false,
      blending: T.AdditiveBlending,
    }),
  );
  cue.scale.setScalar(0.42);
  group.add(cue);
  const outline = new T.Mesh(
    new T.RingGeometry(0.077, 0.098, 4),
    new T.MeshBasicMaterial({
      color: 0x431607,
      side: T.DoubleSide,
      depthWrite: false,
    }),
  );
  const otherCue = cue.clone(),
    otherOutline = outline.clone();
  // Silver-white Iaido stillness-charge glint (無心 居合就緒寒光)
  const iaiCue = new T.Sprite(
    new T.SpriteMaterial({
      map,
      color: new T.Color(5.2, 7.4, 9.5),
      depthWrite: false,
      blending: T.AdditiveBlending,
    }),
  );
  // Crimson-gold apex anticipation glint during "定勢" (重擊／終結蓄滿殺氣一閃)
  const poiseCue = new T.Sprite(
    new T.SpriteMaterial({
      map,
      color: new T.Color(9.5, 4.4, 1.1),
      depthWrite: false,
      blending: T.AdditiveBlending,
    }),
  );
  iaiCue.visible = poiseCue.visible = false;
  group.add(outline, otherCue, otherOutline, iaiCue, poiseCue);

  const streak = new T.OctahedronGeometry(1),
    leaf = new T.IcosahedronGeometry(1, 0);
  function bank(kind, count) {
    for (let i = 0; i < count; i++) {
      const dust = kind === "dust",
        metal = kind === "spark";
      const mat = dust
        ? new T.SpriteMaterial({ map, color: 0xf4bd84, depthWrite: false })
        : new T.MeshBasicMaterial({
            transparent: true,
            depthWrite: false,
            blending: metal ? T.AdditiveBlending : T.NormalBlending,
          });
      const mesh = dust
        ? new T.Sprite(mat)
        : new T.Mesh(metal ? streak : leaf, mat);
      mesh.visible = false;
      group.add(mesh);
      pool.push({ kind, mesh, v: new V(), life: 0 });
    }
  }
  bank("spark", 140);
  bank("dust", 42);
  bank("leaf", 32);

  const leaves = new T.InstancedMesh(
    leaf,
    new T.MeshStandardMaterial({ roughness: 0.62, side: T.DoubleSide }),
    110,
  );
  const tmp = new T.Object3D();
  const seeds = Array.from({ length: 110 }, (_, i) => {
    leaves.setColorAt(i, new T.Color([0xffb3aa, 0xff5a2c, 0xffdabc][i % 3]));
    return [Math.random() * 18 - 9, Math.random() * 7, Math.random() * 18 - 9];
  });
  leaves.frustumCulled = false;
  group.add(leaves);

  // Expanding 3D impact shockwave rings
  for (let i = 0; i < 8; i++) {
    const mesh = new T.Mesh(
      new T.RingGeometry(0.86, 1, 64),
      new T.MeshBasicMaterial({
        color: new T.Color(3.2, 1.5, 0.55),
        transparent: true,
        depthWrite: false,
        side: T.DoubleSide,
        blending: T.AdditiveBlending,
      }),
    );
    mesh.visible = false;
    group.add(mesh);
    waves.push({ mesh, life: 0 });
  }

  // 3D Sword-Qi crescent blade arcs (劍氣斬擊波)
  const arcGeo = new T.RingGeometry(
    0.62,
    1.0,
    42,
    1,
    -Math.PI * 0.42,
    Math.PI * 0.84,
  );
  for (let i = 0; i < 8; i++) {
    const mesh = new T.Mesh(
      arcGeo,
      new T.MeshBasicMaterial({
        map: arcBrush,
        color: new T.Color(4.5, 1.8, 0.45),
        transparent: true,
        depthWrite: false,
        side: T.DoubleSide,
        blending: T.AdditiveBlending,
      }),
    );
    mesh.visible = false;
    group.add(mesh);
    arcs.push({ mesh, v: new V(), life: 0, total: 0.28, max: 1.4 });
  }
  let arcIdx = 0;

  // 24 Persistent Battle Scars on the arena deck (blade gouges + crimson sumi-ink blood splatters!)
  const decalGeo = new T.PlaneGeometry(1.35, 0.34);
  const bloodGeo = new T.PlaneGeometry(1.15, 1.15);
  for (let i = 0; i < 24; i++) {
    const isBlood = i >= 12;
    const mesh = new T.Mesh(
      isBlood ? bloodGeo : decalGeo,
      new T.MeshBasicMaterial({
        map: isBlood ? bloodMap : markMap,
        color: isBlood ? 0xffffff : 0x1a0b09,
        transparent: true,
        depthWrite: false,
      }),
    );
    mesh.rotation.x = -Math.PI / 2;
    mesh.visible = false;
    group.add(mesh);
    decals.push({ mesh, isBlood, life: 0, total: 95 });
  }
  let slashDecalIdx = 0,
    bloodDecalIdx = 12;

  let punchDegrees = 0,
    decay = 0.18,
    axisX = 1,
    axisY = 0.48,
    elapsed = 1,
    weight = 0,
    sign = 1,
    ink = 0,
    dark = 0,
    t = 0,
    echoTimer = 0;

  function reset() {
    group.visible = false;
    ghost.forEach((g) => g.reset());
    was.fill(false);
    last.fill(0);
    punchDegrees = 0;
    ink = dark = weight = flashLife = echoTimer = 0;
    flashLight.intensity = 0;
    shade.style.opacity = 0;
    rim.intensity = 0.95;
    otherCue.visible =
      otherOutline.visible =
      cue.visible =
      outline.visible =
      iaiCue.visible =
      poiseCue.visible =
        false;
    for (const p of [...pool, ...waves, ...arcs, ...decals]) {
      p.mesh.visible = false;
      p.life = 0;
    }
  }

  function burst(kind, pos, count, palette = "gold", speedBoost = 1) {
    const dust = kind === "dust",
      metal = kind === "spark";
    for (const p of pool) {
      if (p.kind !== kind || p.life > 0) continue;
      const m = p.mesh;
      m.visible = true;
      m.position.copy(pos);
      const a = count * 2.399 + Math.random() * 0.6,
        v =
          (metal
            ? 2.4 + Math.random() * 4.4
            : dust
              ? 0.65 + Math.random() * 0.8
              : 1.7 + Math.random() * 1.4) * speedBoost;
      p.v.set(
        Math.cos(a) * v,
        (Math.random() - 0.18) * v + (dust ? 0.25 : 0.7),
        Math.sin(a) * v,
      );
      p.life = p.total =
        (metal ? 0.28 : dust ? 0.45 : 0.65) * (0.7 + Math.random() * 0.65);
      if (metal) {
        if (palette === "blood") {
          // Deep Sanjuro crimson blood droplets & dark sumi-ink flecks (non-glowing visceral spray)
          const dark = Math.random() < 0.35;
          m.material.color.setRGB(
            dark ? 0.45 : 1.55 + Math.random() * 0.7,
            dark ? 0.04 : 0.09 + Math.random() * 0.08,
            dark ? 0.06 : 0.1 + Math.random() * 0.08,
          );
        } else if (palette === "steel") {
          // Razor cold white-silver steel glint sparks
          m.material.color.setRGB(
            4.8 + Math.random() * 1.4,
            5.0 + Math.random() * 1.4,
            5.6 + Math.random() * 1.2,
          );
        } else {
          // Authentic forged-steel white-gold sparks on blade-to-blade clash/parry
          m.material.color.setRGB(6.2, 4.4 + Math.random() * 1.8, 1.8 + Math.random() * 0.9);
        }
      } else if (!dust) {
        // Stage-reactive environmental debris (sakura / rain mist / snow / moonlight / maple / embers)
        const stageDebris = [
          [0xffb8b0, 0xffdfd2],
          [0x98dff2, 0xc8f4ff],
          [0xffffff, 0xd8f0ff],
          [0xffdb88, 0xfff0be],
          [0xe63814, 0xffaa22],
          [0xff5c14, 0xffc038],
        ][weather] || [0xff9a6e, 0xa3ecff];
        m.material.color.set(
          palette === "cyan" ? stageDebris[1] : stageDebris[count & 1],
        );
      }
      if (--count === 0) break;
    }
  }

  function spawnArc(
    pos,
    yaw,
    pitch,
    roll,
    palette,
    scaleMax = 1.45,
    speed = 2.4,
  ) {
    const a = arcs[arcIdx++ % arcs.length];
    a.mesh.visible = true;
    a.mesh.position.copy(pos);
    a.mesh.rotation.set(pitch, yaw, roll);
    if (palette === "steel" || palette === "cyan")
      a.mesh.material.color.setRGB(3.2, 3.6, 4.2);
    else if (palette === "blood" || palette === "crimson")
      a.mesh.material.color.setRGB(2.6, 0.32, 0.28);
    else a.mesh.material.color.setRGB(3.6, 2.8, 1.6);
    a.v.set(Math.sin(yaw) * speed, 0, Math.cos(yaw) * speed);
    a.life = a.total = 0.27;
    a.max = scaleMax;
  }

  function triggerFlash(pos, colorHex, peak = 20, dur = 0.22) {
    if (settings.noFlash || reduced.matches) return;
    flashLight.position.copy(pos);
    flashLight.color.setHex(colorHex);
    flashPeak = peak;
    flashLife = flashTotal = dur;
  }

  function notify(kind, f, b) {
    if (kind === "dodgeStart") {
      // Explosive surface dust/snow/water kick-off burst on dodge launch!
      const pos = new V(f.x, 0.06, f.z);
      burst("dust", pos, f.id ? 9 : 13, "steel", f.id ? 1.35 : 1.5);
      burst("leaf", pos, 6, "steel", 1.25);
      if (f.id) ghost[f.renderIndex].show(0.24);
      return;
    }
    if (kind === "guardUp") {
      // Crisp metallic lock glint on blade hilt when snapping into guard
      const hPos = point(actors[f.renderIndex].grips[1]);
      triggerFlash(hPos, 0xeef6ff, 6, 0.08);
      return;
    }
    if (kind === "koFall") {
      // Dramatic heavy ground-slam dust burst when defeated warrior collapses to the deck!
      const p = new V(f.x, 0.08, f.z);
      burst("dust", p, 16, "steel", 1.55);
      burst("leaf", p, 10, "blood", 1.3);
      return;
    }
    if (kind === "chiburi") {
      // Authentic samurai Chiburi (血振): flick a crisp spray of crimson blood droplets off the sword tip!
      const tipPos = point(actors[f.renderIndex].tip);
      burst("spark", tipPos, 18, "blood", 0.95);
      return;
    }
    if (kind === "tsuba") {
      // Tsubazeriai (鍔迫合) grinding steel sparks between locked guards!
      const mid = new V((f.x + b.x) * 0.5, 1.12, (f.z + b.z) * 0.5);
      burst("spark", mid, 8, "gold", 0.72);
      triggerFlash(mid, 0xffe8b8, 10, 0.1);
      return;
    }
    if (kind === "feint") {
      // Wuxia phantom-cancel afterimage (虛招殘影)
      ghost[f.renderIndex].show(0.32);
      const pos = new V(f.x, 0.14, f.z);
      burst("dust", pos, 10, f.id ? "cyan" : "gold", 1.35);
      const w = waves.find((x) => x.life <= 0) || waves[0];
      w.mesh.visible = true;
      w.mesh.position.set(f.x, 0.05, f.z);
      w.mesh.rotation.set(-Math.PI / 2, 0, 0);
      w.mesh.material.color.setRGB(2.2, 2.4, 3.2);
      w.life = w.total = 0.22;
      w.max = 0.95;
      return;
    }
    if (kind === "release") {
      dark = 0.56;
      const pos = new V(f.x, 1.15, f.z);
      triggerFlash(pos, f.id ? 0x66e8ff : 0xff8a30, 24, 0.34);
      spawnArc(
        pos,
        f.yaw,
        Math.PI * 0.5,
        0,
        f.id ? "cyan" : "gold",
        1.95,
        0.65,
      );
      burst("leaf", pos, 16, f.id ? "cyan" : "crimson", 1.35);
      ghost[f.renderIndex].show(0.42);
      return;
    }
    if (kind === "swing") {
      const finisher = f.style === "finisher" || f.style === "special";
      const pos = new V(f.x, 1.05, f.z);
      if (f.id && (finisher || f.style === "follow" || f.draw))
        ghost[f.renderIndex].show(finisher || f.draw ? 0.36 : 0.22);
      // Per-school & mixup wuxia Sword-Qi & wind bursts
      if (f.style === "bash") {
        // 破勢撞擊: heavy golden guard-crushing shock-cone + ground dust
        spawnArc(pos, f.yaw, Math.PI * 0.5, 0, "gold", 1.5, 2.2);
        burst("dust", new V(f.x, 0.08, f.z), 12, "gold", 1.5);
        triggerFlash(pos, 0xffc654, 15, 0.16);
      } else if (f.style === "dashCut") {
        // 穿影閃斬: razor diagonal ambush flash + shadow ghost
        ghost[f.renderIndex].show(0.32);
        spawnArc(pos, f.yaw, Math.PI * 0.42, 0.35, "cyan", 1.65, 3.4);
      } else if (f.draw) {
        // 無心 拔刀一閃: blinding horizontal moonlight slash arc + flash
        spawnArc(pos, f.yaw, Math.PI * 0.5, 0, "cyan", 2.05, 3.6);
        triggerFlash(pos, 0x9ceeff, 18, 0.2);
        burst("leaf", pos, 10, "cyan", 1.5);
      } else if (f.hero === 0 && (finisher || f.style === "sweep")) {
        // 赤鬼 破月／霸王裂空: colossal crimson-gold crescent + ground dust
        spawnArc(
          pos,
          f.yaw,
          f.style === "sweep" ? Math.PI * 0.5 : 0.3,
          0,
          "crimson",
          finisher ? 1.85 : 1.45,
          2.6,
        );
        burst("dust", new V(f.x, 0.08, f.z), 12, "crimson", 1.55);
      } else if (f.hero === 1 && (finisher || f.style === "thrust")) {
        // 雪月 疾風三連／牙突: razor ice-cyan wind crescent
        spawnArc(pos, f.yaw, Math.PI * 0.44, 0.25, "cyan", 1.6, 3.2);
      } else if (f.hero === 2 && finisher) {
        // 影鴉 飛羽亂舞／雙星: twin crossed X-scissor blade arcs
        spawnArc(pos, f.yaw, Math.PI * 0.36, 0.55, "cyan", 1.55, 2.8);
        spawnArc(pos, f.yaw, Math.PI * 0.64, -0.55, "gold", 1.55, 2.8);
      } else if (f.hero === 3 && (f.style === "thrust" || finisher)) {
        // 白鶴 穿雲／槍尖突刺: piercing wind shock-ring
        spawnArc(pos, f.yaw, Math.PI * 0.5, 0, "cyan", 1.45, 3.8);
        burst("dust", new V(f.x, 0.08, f.z), 8, "cyan", 1.3);
      } else if (f.hero === 4 && (finisher || f.style === "sweep")) {
        // 不動 八方風／山嵐橫掃: sweeping 360° golden-jade vortex
        spawnArc(
          pos,
          f.yaw,
          Math.PI * 0.5,
          0,
          "gold",
          finisher ? 2.1 : 1.65,
          1.4,
        );
        burst("leaf", pos, 14, "gold", 1.5);
      }
      return;
    }
    if (kind === "miss") return;

    const dodge = kind === "perfectDodge",
      clash = kind === "clash",
      parry = kind === "parry",
      guardBreak = kind === "guardBreak",
      armorHit = kind === "armorHit",
      guard = kind === "guard",
      finisher = kind === "hit" && f.style === "finisher",
      special = kind === "hit" && f.style === "special";

    if (parry || guardBreak || special || finisher)
      ink = Math.max(ink, parry || guardBreak || special ? 0.28 : 0.18);
    if (dodge) ghost[f.renderIndex].show(0.4);
    const pos = dodge ? new V(f.origin.x, 0.1, f.origin.z) : f.impact.at;
    const isSteelContact = parry || clash || guardBreak || armorHit || guard;
    const palette = isSteelContact
      ? "gold"
      : kind === "hit"
        ? "blood"
        : "steel";

    // Steel-on-steel throws white-hot sparks; blade-into-flesh sprays dark crimson blood mist!
    burst(
      dodge ? "leaf" : "spark",
      pos,
      dodge
        ? 12
        : parry || guardBreak || special
          ? 38
          : clash || finisher
            ? 28
            : armorHit
              ? 24
              : guard
                ? 18
                : 20,
      palette,
      parry || special || guardBreak ? 1.32 : kind === "hit" ? 1.08 : 0.96,
    );
    if (kind === "hit") {
      // Dual-track visual feedback: armored hits throw sparks + crimson mist; Ronin cuts spray rich blood-ink!
      const targetArmored = b && !b.id;
      const critical =
        special ||
        finisher ||
        b?.hitPart === "頭部" ||
        f.contactZone === "刃心" ||
        f.contactZone === "背擊";
      if (targetArmored) {
        burst("spark", pos, critical ? 22 : 12, "gold", 1.15);
      }
      burst(
        "spark",
        pos,
        critical ? 30 : targetArmored ? 10 : 18,
        "blood",
        critical ? 0.92 : 0.76,
      );
      if (critical) ink = Math.max(ink, 0.16);
    }
    if (guard) {
      // Defender heel-plow dust burst when absorbing a heavy blow
      burst("dust", new V(f.x, 0.05, f.z), !b?.id ? 14 : 7, "gold", 1.35);
    }

    if (
      parry ||
      clash ||
      guardBreak ||
      special ||
      finisher ||
      (!f.id && kind === "hit")
    ) {
      burst("leaf", pos, !f.id && !finisher ? 7 : 12, palette, 1.3);
      burst(
        "dust",
        new V(pos.x, 0.06, pos.z),
        !f.id ? 14 : 9,
        palette,
        !f.id ? 1.45 : 1.2,
      );
    }

    // Restrained realistic steel/impact lighting (NO neon rave flash!)
    if (!dodge) {
      const hex = isSteelContact ? 0xffe2a8 : 0xd4422a;
      triggerFlash(
        pos,
        hex,
        parry || guardBreak || special ? 18 : clash || finisher ? 14 : 8,
        parry || guardBreak || special ? 0.22 : 0.14,
      );
    }

    // Restrained monochrome shock-ripple ONLY on high-climax moments (zero arcade neon rings on regular hits!)
    if (parry || clash || guardBreak || special || dodge) {
      const w = waves.find((w) => w.life <= 0) || waves[0];
      w.mesh.visible = true;
      w.mesh.position.copy(pos);
      w.mesh.material.color.setRGB(
        isSteelContact ? 2.8 : 2.1,
        isSteelContact ? 2.4 : 2.2,
        isSteelContact ? 1.6 : 2.5,
      );
      if (dodge) w.mesh.rotation.set(-Math.PI / 2, 0, 0);
      else w.mesh.quaternion.copy(camera.quaternion);
      w.life = w.total = special || guardBreak || parry ? 0.24 : 0.18;
      w.max =
        special || guardBreak
          ? 1.05
          : parry || clash
            ? 0.78
            : 0.62;
    }

    if (special || guardBreak || parry) {
      const gWave = waves.find((x) => x.life <= 0) || waves[1];
      gWave.mesh.visible = true;
      gWave.mesh.position.set(pos.x, 0.04, pos.z);
      gWave.mesh.rotation.set(-Math.PI / 2, 0, 0);
      gWave.mesh.material.color.setRGB(2.4, 2.0, 1.4);
      gWave.life = gWave.total = 0.26;
      gWave.max = special || guardBreak ? 1.45 : 1.1;
    }

    if (
      (kind === "hit" && (special || finisher || !f.id)) ||
      clash ||
      guardBreak
    ) {
      const d = decals[slashDecalIdx++ % 12];
      d.mesh.visible = true;
      d.mesh.position.set(pos.x, 0.008 + (slashDecalIdx % 6) * 0.0005, pos.z);
      d.mesh.rotation.z = (f.yaw || 0) + (Math.random() - 0.5) * 0.7;
      d.mesh.scale.setScalar(
        special || guardBreak ? 1.5 : finisher ? 1.25 : 0.98,
      );
      d.life = d.total = 95;
    }
    if (kind === "hit" && b) {
      // Persistent dark crimson blood-ink splatter on the deck beneath the struck warrior!
      const bd = decals[12 + (bloodDecalIdx++ % 12)];
      bd.mesh.visible = true;
      bd.mesh.position.set(
        b.x + (Math.random() - 0.5) * 0.35,
        0.0095 + (bloodDecalIdx % 6) * 0.0004,
        b.z + (Math.random() - 0.5) * 0.35,
      );
      bd.mesh.rotation.z = Math.random() * Math.PI * 2;
      bd.mesh.scale.setScalar(
        special || !b.hp ? 1.35 : finisher ? 1.05 : 0.72 + Math.random() * 0.28,
      );
      bd.life = bd.total = 95;
    }

    // Dramatic Heavy vs Light feel contrast: heavy impacts slam the camera & ground,
    // while light katana hits feel crisp, nimble, and never bog down combo flow!
    weight =
      parry || special || guardBreak
        ? !f.id
          ? 1.38
          : 1.12
        : clash || finisher
          ? !f.id
            ? 1.24
            : 0.88
          : armorHit
            ? 0.65
            : guard
              ? !f.id
                ? 0.42
                : 0.22
              : dodge
                ? 0.32
                : f.id
                  ? 0.36
                  : 1.08;
    const attacker = guard || parry ? b : f;
    // Directional camera punch aligned to actual blade strike vector!
    const style = attacker?.style || "";
    const isSlam =
      (attacker?.hero === 0 && !["sweep", "retreat", "thrust"].includes(style)) ||
      style === "finisher" && attacker?.hero === 4;
    const isThrust = style === "thrust" || style === "bash";
    const isRise = style === "dashCut" || style === "retreat";
    axisX = isSlam ? 0.28 : isThrust ? 0.24 : isRise ? 0.72 : 1.12;
    axisY = isSlam ? 1.15 : isThrust ? 0.22 : isRise ? -0.82 : 0.34;
    const critBoost =
      kind === "hit" &&
      (b?.hitPart === "頭部" ||
        f.contactZone === "刃心" ||
        f.contactZone === "背擊")
        ? 1.25
        : 1;
    [punchDegrees, decay] = guard
      ? [-0.78, 0.14]
      : parry || clash
        ? [2.75, 0.25]
        : dodge
          ? [1.05, 0.17]
          : finisher || special || guardBreak
            ? [3.85, 0.33]
            : attacker.id
              ? [1.05 * critBoost, 0.15]
              : [2.45 * critBoost, 0.22];
    elapsed = 0;
    sign = f.slot ? -1 : 1;
  }

  const up = new V(0, 1, 0),
    dir = new V();
  function step(dt, sim, enemy, localPlayer, players = null) {
    group.visible = true;
    elapsed += dt;
    t += sim;
    dark = Math.max(0, dark - dt);
    ink = Math.max(0, ink - dt);
    if (flashLife > 0) {
      flashLife = Math.max(0, flashLife - dt);
      const fk = flashLife / flashTotal;
      flashLight.intensity = flashPeak * fk * fk;
    } else {
      flashLight.intensity = 0;
    }

    const bloom = sat(dark / 0.25) * sat((0.54 - dark) / 0.065);
    rim.intensity = 0.95 + 3.4 * bloom;
    shade.style.opacity = settings.noFlash
      ? 0
      : (ink / 0.22) * (reduced.matches ? 0.3 : 0.92);
    ghost.forEach((g) => g.tick(dt));

    showCue(cue, outline, enemy);
    showCue(otherCue, otherOutline, localPlayer);
    // 無心 2-tier Iaido stillness charge glint right at his katana hilt:
    // 0.45s = silver-white Koiguchi lock | 1.15s = blazing ice-azure "極・明鏡止水" unblockable ready!
    const iai = players?.find(
      (f) => f.hero === 5 && f.action === "idle" && f.still >= 0.45,
    );
    iaiCue.visible = !!iai;
    if (iai) {
      const a = actors[iai.renderIndex];
      const maxStill = iai.still >= 1.15;
      iaiCue.position.copy(point(a.grips[1]));
      iaiCue.material.color.setRGB(
        maxStill ? 4.2 : 5.2,
        maxStill ? 9.5 : 7.4,
        maxStill ? 13.5 : 9.5,
      );
      const pulse =
        (maxStill ? 0.58 : 0.38) + (maxStill ? 0.24 : 0.16) * Math.sin(t * (maxStill ? 22 : 15));
      iaiCue.scale.setScalar(pulse);
    }
    // Visual combat state cues: 赤鬼 super-armor ember steam & >78% high-posture danger mist
    if (players && sim > 0) {
      for (const f of players) {
        if (f.hero === 0 && f.action === "attack" && !f.resolved && ["sweep", "finisher", "special"].includes(f.style) && f.age >= f.wind - 0.2 && Math.random() < sim * 22) {
          burst("spark", new V(f.x + (Math.random() - 0.5) * 0.4, 1.25 + Math.random() * 0.35, f.z + (Math.random() - 0.5) * 0.4), 2, "gold", 0.45);
        }
        if (f.posture >= 78 && f.hp > 0 && Math.random() < sim * 10) {
          burst("dust", new V(f.x + (Math.random() - 0.5) * 0.3, 1.35, f.z + (Math.random() - 0.5) * 0.3), 1, "blood", 0.35);
        }
      }
    }
    // Apex anticipation glint right at blade tip during heavy / finisher / special "定勢" coil hold
    const poised = players?.find(
      (f) =>
        f.action === "attack" &&
        !f.swung &&
        f.age >= f.wind - 0.19 &&
        f.age < f.wind - 0.05 &&
        (!f.id || ["finisher", "special", "bash"].includes(f.style)),
    );
    poiseCue.visible = !!poised && !settings.noFlash;
    if (poiseCue.visible) {
      const a = actors[poised.renderIndex];
      poiseCue.position.copy(point(a.tip));
      const pFrac = sat((poised.age - (poised.wind - 0.19)) / 0.14);
      poiseCue.scale.setScalar(0.24 + 0.34 * Math.sin(Math.PI * pFrac));
    }
    function showCue(cue, outline, enemy) {
      cue.visible = enemy?.action === "attack" && enemy.cued && !enemy.swung;
      outline.visible = cue.visible;
      if (cue.visible) {
        const opponent = actors[enemy.renderIndex];
        cue.position.copy(point(opponent.grips[1]));
        outline.position.copy(cue.position);
        outline.quaternion.copy(camera.quaternion);
      }
    }
    seeds.forEach(([x, y, z], i) => {
      tmp.position.set(
        ((x + 9 + t * 0.82) % 18) - 9,
        (y + 700 - t * (0.48 + (i % 4) * 0.13)) % 7,
        z + Math.sin(t * 1.5 + i) * 0.65,
      );
      tmp.rotation.set(t * 3 + i, t * 1.6 + i, t + i);
      tmp.scale.set(0.044, 0.006, 0.022);
      if (weather === 1) {
        tmp.position.y = (y + 700 - ((t * 9) % 7)) % 7;
        tmp.rotation.set(0, 0, 0.13);
        tmp.scale.set(0.003, 0.14, 0.003);
      }
      if (weather === 2) tmp.scale.setScalar(0.017);
      if (weather === 3 || weather === 5) {
        tmp.position.y = (y + t * (weather === 3 ? 0.27 : 1.2)) % 7;
        tmp.scale.setScalar(weather === 3 ? 0.015 : 0.021);
      }
      tmp.updateMatrix();
      leaves.setMatrixAt(i, tmp.matrix);
    });
    leaves.instanceMatrix.needsUpdate = true;

    for (const p of pool) {
      if (p.life <= 0) continue;
      const m = p.mesh,
        metal = p.kind === "spark",
        dust = p.kind === "dust";
      p.life -= dt;
      m.visible = p.life > 0;
      const fade = sat(p.life / p.total);
      p.v.y -= dt * (metal ? 11.5 : dust ? 0.45 : 3);
      m.position.addScaledVector(p.v, dt);
      if (
        m.position.y < 0.016 &&
        Math.hypot(m.position.x, m.position.z) < 6.45
      ) {
        m.position.y = 0.016;
        p.v.y = Math.abs(p.v.y) * 0.44;
        p.v.x *= 0.74;
        p.v.z *= 0.74;
      }
      m.material.opacity = fade * (dust ? 0.3 : 0.96);
      if (metal) {
        m.quaternion.setFromUnitVectors(up, dir.copy(p.v).normalize());
        m.scale.set(0.009, 0.024 + p.v.length() * 0.024, 0.009);
      } else if (dust) m.scale.setScalar(0.16 + 0.46 * (1 - fade));
      else {
        m.rotation.x += dt * 7;
        m.rotation.z += dt * 5;
        m.scale.set(0.045, 0.009, 0.028);
      }
    }

    for (const w of waves) {
      if (w.life <= 0) continue;
      w.life -= dt;
      w.mesh.visible = w.life > 0;
      const k = sat(w.life / w.total);
      w.mesh.material.opacity = k * k * 0.76;
      w.mesh.scale.setScalar(0.05 + Math.sqrt(1 - k) * w.max);
    }

    for (const a of arcs) {
      if (a.life <= 0) continue;
      a.life -= dt;
      a.mesh.visible = a.life > 0;
      const k = sat(a.life / a.total);
      a.mesh.position.addScaledVector(a.v, dt * k);
      a.mesh.material.opacity = k * k * 0.88;
      a.mesh.scale.setScalar(0.35 + Math.sqrt(1 - k) * a.max);
    }

    for (const d of decals) {
      if (d.life <= 0) continue;
      d.life -= dt;
      d.mesh.visible = d.life > 0;
      const age = d.total - d.life;
      if (d.isBlood) {
        d.mesh.material.opacity = Math.min(1, d.life / 4) * 0.82;
      } else {
        const glow = Math.max(0, 1 - age / 0.85);
        d.mesh.material.color.setRGB(
          0.09 + glow * 3.8,
          0.04 + glow * 1.15,
          0.04 + glow * 0.26,
        );
        d.mesh.material.opacity =
          Math.min(1, d.life / 4) * (0.55 + glow * 0.4);
      }
    }

    const u = Math.min(1, elapsed / decay);
    const reducedMotion = reduced.matches || settings.steady;
    const shake = reducedMotion
      ? 0
      : weight * (1 - u) ** 2 * 0.034 * settings.shake;
    return {
      x: sign * axisX * shake * Math.cos(86 * elapsed),
      y: axisY * shake * Math.sin(105 * elapsed),
      dim: 1 - 0.56 * bloom,
      punch: reducedMotion
        ? 0
        : punchDegrees *
          (settings.zoom / 0.028) *
          Math.sin(Math.PI * Math.sqrt(u)) ** 2,
    };
  }

  function beforePose(f, dt) {
    if (!dt) return;
    if (f.action === "dodge") {
      if (!was[f.renderIndex]) {
        ghost[f.renderIndex].capture();
        if (f.id) ghost[f.renderIndex].show(0.24);
      }
      echoTimer += dt;
      if (f.id && echoTimer > 0.085) {
        echoTimer = 0;
        ghost[f.renderIndex].show(0.22);
      }
    }
    was[f.renderIndex] = f.action === "dodge";
  }

  function ground(f, dt) {
    if (!dt) return;
    if (f.justStopped) {
      // Heel-plant brake dust puff when halting locomotion
      burst(
        "dust",
        point(actors[f.renderIndex].arms[1].foot),
        f.id ? 6 : 9,
        "steel",
        1.2,
      );
    }
    if (f.guardSlide > 0 && Math.random() < dt * 28) {
      // Twin heel-plow dust smoke while sliding backwards under a heavy guarded blow
      burst(
        "dust",
        point(actors[f.renderIndex].arms[Math.random() < 0.5 ? 0 : 1].foot),
        3,
        "gold",
        0.95,
      );
    }
    if (!f.landed || last[f.renderIndex] === f.landed) return;
    last[f.renderIndex] = f.landed;
    const footPos = point(actors[f.renderIndex].arms[f.lastFoot].foot);
    burst("dust", footPos, f.id ? 4 : 8, "steel", f.action === "attack" ? 1.25 : 0.92);
    if (weather === 1 || weather === 2 || weather === 4) {
      // Rain puddle droplets / snow spray / scattered autumn leaves kicked up by footsteps!
      burst("leaf", footPos, f.id ? 2 : 4, "cyan", 0.72);
    }
  }
  function season(id) {
    weather = id;
    const colors = [
      [0xffddc5, 0xf59583],
      [0xa7d4e2, 0x81a6d6],
      [0xffffff, 0xe4f4ff],
      [0xffcf68, 0xfeeb99],
      [0xe62b08, 0xffab19],
      [0xff5a08, 0xffb00a],
    ][id];
    seeds.forEach((_, i) =>
      leaves.setColorAt(
        i,
        new T.Color(colors[i % 2]).multiplyScalar(id === 5 ? 2.8 : 1),
      ),
    );
    leaves.instanceColor.needsUpdate = true;
  }
  return {
    register: (a) => ghost.push(echoPool(scene, a, 3)),
    reset,
    notify,
    step,
    beforePose,
    ground,
    season,
  };
}
