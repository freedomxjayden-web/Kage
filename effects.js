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

  // Ground scorch/slash decals on the wooden deck
  const decalGeo = new T.PlaneGeometry(1.35, 0.28);
  for (let i = 0; i < 12; i++) {
    const mesh = new T.Mesh(
      decalGeo,
      new T.MeshBasicMaterial({
        map: markMap,
        color: 0x1a0b09,
        transparent: true,
        depthWrite: false,
      }),
    );
    mesh.rotation.x = -Math.PI / 2;
    mesh.visible = false;
    group.add(mesh);
    decals.push({ mesh, life: 0, total: 10 });
  }
  let decalIdx = 0;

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
        if (palette === "cyan")
          m.material.color.setRGB(
            1.1 + Math.random() * 1.5,
            4.6 + Math.random() * 2,
            7.2,
          );
        else if (palette === "crimson")
          m.material.color.setRGB(7.5, 1.3 + Math.random() * 1.6, 0.32);
        else m.material.color.setRGB(7.2, 3.2 + Math.random() * 2.4, 0.65);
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
    if (palette === "cyan") a.mesh.material.color.setRGB(1.2, 4.8, 7.6);
    else if (palette === "crimson")
      a.mesh.material.color.setRGB(7.6, 1.4, 0.35);
    else a.mesh.material.color.setRGB(7.4, 4.2, 1.0);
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
    const palette =
      parry || clash || guardBreak || armorHit || special
        ? "gold"
        : f.id
          ? "cyan"
          : "crimson";

    // Massive HDR spark blast + shockwave petals + ground dust burst
    burst(
      dodge ? "leaf" : "spark",
      pos,
      dodge
        ? 16
        : parry || guardBreak || special
          ? 44
          : clash || finisher
            ? 33
            : armorHit
              ? 28
              : guard
                ? 16
                : 12,
      palette,
      parry || special || guardBreak ? 1.38 : finisher ? 1.22 : 1.0,
    );

    if (
      parry ||
      clash ||
      guardBreak ||
      special ||
      finisher ||
      (!f.id && kind === "hit")
    ) {
      burst("leaf", pos, !f.id && !finisher ? 8 : 14, palette, 1.35);
      burst(
        "dust",
        new V(pos.x, 0.06, pos.z),
        !f.id ? 16 : 10,
        palette,
        !f.id ? 1.6 : 1.35,
      );
    }

    // Dynamic 3D impact lighting
    if (!dodge) {
      const hex =
        palette === "cyan"
          ? 0x62ebff
          : palette === "crimson"
            ? 0xff5a22
            : 0xffd56e;
      triggerFlash(
        pos,
        hex,
        parry || guardBreak || special ? 28 : finisher || clash ? 22 : 13,
        parry || guardBreak || special ? 0.28 : 0.17,
      );
    }

    // Impact shockwave ring (plus secondary ground ring on heavy clashes/slams)
    const w = waves.find((w) => w.life <= 0) || waves[0];
    w.mesh.visible = true;
    w.mesh.position.copy(pos);
    w.mesh.material.color.setRGB(
      palette === "cyan" ? 1.2 : 4.2,
      palette === "cyan" ? 4.4 : palette === "crimson" ? 1.4 : 2.6,
      palette === "cyan" ? 6.8 : 0.65,
    );
    if (dodge) w.mesh.rotation.set(-Math.PI / 2, 0, 0);
    else w.mesh.quaternion.copy(camera.quaternion);
    w.life = w.total =
      special || dodge || guardBreak || parry ? 0.31 : finisher ? 0.24 : 0.17;
    w.max =
      special || guardBreak
        ? 1.25
        : parry || finisher || clash
          ? 0.92
          : dodge
            ? 0.78
            : 0.48;

    if (special || guardBreak || parry || finisher) {
      const gWave = waves.find((x) => x.life <= 0) || waves[1];
      gWave.mesh.visible = true;
      gWave.mesh.position.set(pos.x, 0.04, pos.z);
      gWave.mesh.rotation.set(-Math.PI / 2, 0, 0);
      gWave.mesh.material.color.setRGB(4.5, 2.2, 0.75);
      gWave.life = gWave.total = 0.34;
      gWave.max = special || guardBreak ? 1.85 : 1.35;
    }

    if (
      (kind === "hit" && (special || finisher || !f.id)) ||
      clash ||
      guardBreak
    ) {
      const d = decals[decalIdx++ % decals.length];
      d.mesh.visible = true;
      d.mesh.position.set(pos.x, 0.009 + (decalIdx % 6) * 0.0005, pos.z);
      d.mesh.rotation.z = (f.yaw || 0) + (Math.random() - 0.5) * 0.7;
      d.mesh.scale.setScalar(
        special || guardBreak ? 1.48 : finisher ? 1.25 : 0.98,
      );
      d.life = d.total = 10;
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
    const vertical =
      attacker.hero === 0 &&
      !["sweep", "retreat", "thrust"].includes(attacker.style);
    axisX = vertical ? 0.39 : attacker.style === "thrust" ? 0.36 : 1;
    axisY = vertical ? 1 : attacker.style === "thrust" ? 0.25 : 0.42;
    [punchDegrees, decay] = guard
      ? [-0.65, 0.13]
      : parry || clash
        ? [2.4, 0.24]
        : dodge
          ? [0.95, 0.16]
          : finisher || special || guardBreak
            ? [3.6, 0.32]
            : attacker.id
              ? [0.9, 0.14]
              : [2.2, 0.21];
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
    // 無心 Iaido stillness charge glint right at his katana hilt
    const iai = players?.find(
      (f) => f.hero === 5 && f.action === "idle" && f.still >= 0.42,
    );
    iaiCue.visible = !!iai;
    if (iai) {
      const a = actors[iai.renderIndex];
      iaiCue.position.copy(point(a.grips[1]));
      const pulse = 0.38 + 0.16 * Math.sin(t * 15);
      iaiCue.scale.setScalar(pulse);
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
      const glow = Math.max(0, 1 - age / 0.85);
      d.mesh.material.color.setRGB(
        0.09 + glow * 3.8,
        0.04 + glow * 1.15,
        0.04 + glow * 0.26,
      );
      d.mesh.material.opacity = Math.min(1, d.life / 2.2) * (0.55 + glow * 0.4);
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
    if (!dt || !f.landed || last[f.renderIndex] === f.landed) return;
    last[f.renderIndex] = f.landed;
    burst(
      "dust",
      point(actors[f.renderIndex].arms[f.lastFoot].foot),
      f.id ? 5 : 8,
    );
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
