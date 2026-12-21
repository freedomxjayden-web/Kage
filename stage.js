import { attackWindow } from "./animation/profiles.js";
import { vista } from "./vista.js";
import { settings } from "./tuning.js";
import * as T from "three";
function texture(size, paint) {
  const c = document.createElement("canvas");
  c.width = c.height = size;
  paint(c.getContext("2d"), size);
  const t = new T.CanvasTexture(c);
  t.colorSpace = T.SRGBColorSpace;
  return t;
}
function timber(c, w, season = 0) {
  let seed = 1337 + season * 409;
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const palettes = [
    ["#764234", "#734437", "#844836", "#613833", "#683d35"], // 0 夕陽神社
    ["#354246", "#2f3d42", "#3a484c", "#2a353b", "#333f44"], // 1 雨夜竹林 (濕潤青灰木)
    ["#7a808b", "#717782", "#848b97", "#676e79", "#767d88"], // 2 雪山古寺 (寒霜灰木)
    ["#4d4858", "#454050", "#554f60", "#3f3a4a", "#4b4656"], // 3 月下城堡 (月影深木)
    ["#7d432c", "#743e2a", "#884a31", "#653526", "#713c29"], // 4 秋楓庭園 (楓林暖木)
    ["#3a2522", "#321f1d", "#452a25", "#291a19", "#37221f"], // 5 燃燒城寨 (焦黑戰木)
  ];
  const seams = [
    "#281822",
    "#121a1e",
    "#38414e",
    "#191522",
    "#261518",
    "#120a0a",
  ];
  const hilites = [
    "#b16b49",
    "#5c757a",
    "#b8c7d8",
    "#78708a",
    "#be7448",
    "#6b392b",
  ];
  if (season === 3) {
    // 月下城堡: interlocking Sengoku castle cut-stone flagstones instead of wood planks!
    c.fillStyle = "#181524";
    c.fillRect(0, 0, w, w);
    const rows = 10,
      cols = 6,
      rh = w / rows,
      cw = w / cols;
    for (let r = 0; r < rows; r++) {
      const shift = (r % 2) * (cw * 0.5);
      for (let k = -1; k <= cols; k++) {
        const x = k * cw + shift,
          y = r * rh;
        const shade = 64 + Math.floor(rand() * 26);
        c.fillStyle = `rgb(${shade},${shade - 2},${shade + 14})`;
        c.fillRect(x + 3, y + 3, cw - 6, rh - 6);
        c.strokeStyle = "rgba(180,192,225,0.16)";
        c.lineWidth = 2;
        c.strokeRect(x + 4, y + 4, cw - 8, rh - 8);
        for (let s = 0; s < 14; s++) {
          c.fillStyle = rand() < 0.5 ? "rgba(12,10,20,0.22)" : "rgba(165,175,210,0.12)";
          c.fillRect(x + 6 + rand() * (cw - 14), y + 6 + rand() * (rh - 14), 4 + rand() * 14, 2 + rand() * 5);
        }
      }
    }
    return;
  }
  const cols = palettes[season] || palettes[0];
  c.fillStyle = seams[season] || "#281822";
  c.fillRect(0, 0, w, w);
  for (let j = 0; j < 20; j++) {
    let y = (j * w) / 20,
      h = w / 20 - 3;
    c.fillStyle = cols[j % 5];
    c.fillRect(0, y, w, h);
    c.fillStyle = hilites[season] || "#b16b49";
    c.fillRect(0, y, w, 2);
    const bend = rand() * 2;
    for (let i = 0; i < 180; i++) {
      const a = rand() * w,
        b = y + rand() * h,
        dx = rand() * 560;
      c.strokeStyle =
        season === 2
          ? rand() < 0.65
            ? "#2d354430"
            : "#eef7ff38"
          : season === 1
            ? rand() < 0.65
              ? "#0e171b48"
              : "#8ac7d626"
            : rand() < 0.68
              ? "#2a132439"
              : "#efb3702a";
      c.lineWidth = rand() * 2;
      c.beginPath();
      c.moveTo(a, b);
      c.quadraticCurveTo(
        a + dx / 2,
        b + rand() * 6 - bend,
        a + dx,
        b + rand() * 3,
      );
      c.stroke();
    }
    for (let k = 0; k < 3; k++) {
      let x = ((k + (j % 3) * 0.31) * w) / 3;
      c.fillStyle = seams[season] || "#1e1419";
      c.fillRect(x, y, 3, h);
      for (let f of [-1, 1])
        for (let v of [0.17, 0.83]) {
          c.beginPath();
          c.arc(x + f * 13, y + h * v, 3, 0, 6.29);
          c.fill();
        }
    }
  }
  // Stage-specific ground dressing (NO autumn maple leaves in snow, rain, moon, or fire!)
  if (season === 0) {
    // 夕陽神社: sparse fallen sakura / temple petals near outer border
    for (let i = 0; i < 240; i++) {
      const x = rand() * w,
        y = rand() * w;
      if (y > w * 0.25 && y < w * 0.75 && rand() > 0.2) continue;
      c.fillStyle = ["#e57c66", "#f2a47c", "#cc5246"][i % 3];
      c.beginPath();
      c.ellipse(x, y, 2 + rand() * 7, 1.5 + rand() * 3, rand() * 4, 0, 6.29);
      c.fill();
    }
  } else if (season === 1) {
    // 雨夜竹林: dark rain puddles + narrow deep-green bamboo leaves
    for (let i = 0; i < 42; i++) {
      const x = rand() * w,
        y = rand() * w,
        rx = 40 + rand() * 110,
        ry = 18 + rand() * 48;
      const g = c.createRadialGradient(x, y, 4, x, y, rx);
      g.addColorStop(0, "rgba(130, 196, 212, 0.16)");
      g.addColorStop(1, "rgba(20, 38, 45, 0)");
      c.fillStyle = g;
      c.beginPath();
      c.ellipse(x, y, rx, ry, rand() * 0.4, 0, 6.29);
      c.fill();
    }
    for (let i = 0; i < 220; i++) {
      const x = rand() * w,
        y = rand() * w;
      c.fillStyle = ["#274c35", "#346346", "#1f3d2b"][i % 3];
      c.beginPath();
      c.ellipse(x, y, 6 + rand() * 14, 1.4 + rand() * 2.2, rand() * 4, 0, 6.29);
      c.fill();
    }
  } else if (season === 2) {
    // 雪山古寺: crisp snow drifts & frost patches along plank seams
    for (let i = 0; i < 160; i++) {
      const x = rand() * w,
        y = rand() * w,
        r = 18 + rand() * 72;
      const g = c.createRadialGradient(x, y, 2, x, y, r);
      g.addColorStop(0, "rgba(238, 246, 255, 0.52)");
      g.addColorStop(0.55, "rgba(216, 232, 248, 0.22)");
      g.addColorStop(1, "rgba(216, 232, 248, 0)");
      c.fillStyle = g;
      c.beginPath();
      c.ellipse(x, y, r, r * (0.45 + rand() * 0.45), rand() * 3, 0, 6.29);
      c.fill();
    }
  } else if (season === 4) {
    // 秋楓庭園: lush autumn crimson & amber maple leaf carpet
    for (let i = 0; i < 720; i++) {
      const x = rand() * w,
        y = rand() * w;
      if (y > w * 0.32 && y < w * 0.68 && rand() > 0.22) continue;
      c.fillStyle = ["#da3d1e", "#e67c32", "#9e1f19", "#f0a944"][i % 4];
      c.beginPath();
      c.ellipse(x, y, 3 + rand() * 11, 2 + rand() * 4.5, rand() * 4, 0, 6.29);
      c.fill();
    }
  } else if (season === 5) {
    // 燃燒城寨: scorched soot patches + glowing cinders & ash
    for (let i = 0; i < 90; i++) {
      const x = rand() * w,
        y = rand() * w,
        r = 25 + rand() * 80;
      const g = c.createRadialGradient(x, y, 2, x, y, r);
      g.addColorStop(0, "rgba(12, 6, 6, 0.55)");
      g.addColorStop(1, "rgba(12, 6, 6, 0)");
      c.fillStyle = g;
      c.beginPath();
      c.arc(x, y, r, 0, 6.29);
      c.fill();
    }
    for (let i = 0; i < 260; i++) {
      const x = rand() * w,
        y = rand() * w;
      c.fillStyle = ["#ff5b1c", "#ff9d3b", "#645654", "#3c3230"][i % 4];
      c.beginPath();
      c.ellipse(
        x,
        y,
        1.5 + rand() * 4.5,
        1 + rand() * 2.5,
        rand() * 4,
        0,
        6.29,
      );
      c.fill();
    }
  }
}
function timberRoughness(c, w) {
  let rand = Math.random;
  c.fillStyle = "#efefef";
  c.fillRect(0, 0, w, w);
  for (let j = 0; j < 20; j++) {
    const y = (j * w) / 20,
      h = w / 20 - 3;
    const base = 132 + (j % 4) * 14;
    c.fillStyle = `rgb(${base},${base},${base})`;
    c.fillRect(0, y, w, h);
    c.fillStyle = "#dadada";
    c.fillRect(0, y, w, 2);
    for (let i = 0; i < 120; i++) {
      const a = rand() * w,
        b = y + rand() * h,
        dx = 80 + rand() * 320;
      const g = rand() < 0.5 ? 105 : 178;
      c.strokeStyle = `rgba(${g},${g},${g},0.35)`;
      c.lineWidth = 1 + rand() * 2;
      c.beginPath();
      c.moveTo(a, b);
      c.lineTo(a + dx, b + (rand() - 0.5) * 4);
      c.stroke();
    }
  }
}
export function stage(scene, dome) {
  const set = new T.Group();
  set.visible = false;
  scene.add(set);
  set.add(dome);
  const landscape = new T.Group();
  set.add(landscape);
  let active = -1,
    clipScenery;
  const deckTextures = [];
  function getDeckTexture(id) {
    if (!deckTextures[id]) {
      const tex = texture(1024, (c, w) => timber(c, w, id));
      tex.anisotropy = 8;
      tex.wrapS = tex.wrapT = T.RepeatWrapping;
      tex.repeat.set(1.3, 2.4);
      deckTextures[id] = tex;
    }
    return deckTextures[id];
  }
  function choose(id) {
    if (active === id) return;
    active = id;
    landscape.traverse((m) => {
      if (m.isMesh) {
        m.geometry.dispose();
        m.material.dispose();
        if (m.isInstancedMesh) m.dispose();
      }
    });
    landscape.clear();
    clipScenery = vista(landscape, id);
    const tex = getDeckTexture(id);
    boards.map = tex;
    boards.bumpMap = tex;
    boards.needsUpdate = true;
    boards.color.setHex(
      [0xc9bcb9, 0x9eb8c0, 0xdfe9f2, 0xb2aac2, 0xd4a47e, 0xa87c72][id],
    );
    boards.roughness = id === 1 ? 0.16 : id === 3 ? 0.68 : id === 2 ? 0.74 : 0.84;
    boards.metalness = id === 1 ? 0.18 : id === 3 ? 0.08 : 0.04;
    wood.color.setHex(
      [0x912d20, 0x233837, 0x514650, 0x2a1a26, 0x8c230b, 0x48211b][id],
    );
    mark.color.setHex(
      [0xdf9552, 0x62b4b0, 0xb8d4ee, 0x9aa4dc, 0xe88b3a, 0xff5a22][id],
    );
    lit.color.setRGB(
      ...([
        [4, 1.45, 0.36],
        [0.9, 3.2, 2.8],
        [2.4, 3.0, 4.2],
        [1.8, 2.2, 4.4],
        [4.2, 1.6, 0.42],
        [5.2, 1.2, 0.22],
      ][id] || [4, 1.45, 0.36]),
    );
  }
  const grain = getDeckTexture(0);
  const rough = texture(512, timberRoughness);
  rough.colorSpace = T.NoColorSpace;
  rough.anisotropy = 4;
  rough.wrapS = rough.wrapT = T.RepeatWrapping;
  rough.repeat.set(1.3, 2.4);
  const boards = new T.MeshStandardMaterial({
    map: grain,
    roughnessMap: rough,
    color: 0xb3a5a3,
    roughness: 0.88,
    metalness: 0.04,
    bumpMap: grain,
    bumpScale: 0.022,
  });
  const wood = new T.MeshStandardMaterial({ color: 0x912d20 }),
    black = new T.MeshStandardMaterial({ color: 0x291723 }),
    gilt = new T.MeshStandardMaterial({
      color: 0xf3ae54,
      roughness: 0.32,
      metalness: 0.57,
    });
  const deck = new T.Mesh(
    new T.CylinderGeometry(6.78, 6.68, 0.4, 12, 1, false, Math.PI / 12),
    boards,
  );
  deck.position.y = -0.2;
  deck.receiveShadow = true;
  deck.castShadow = true;
  set.add(deck);
  const mark = new T.MeshBasicMaterial({
    color: 0xdf9552,
    transparent: true,
    opacity: 0.45,
    depthWrite: false,
  });
  for (let r of [5.43, 5.51]) {
    const ring = new T.Mesh(new T.RingGeometry(r, r + 0.028, 128), mark);
    ring.position.y = 0.006;
    ring.rotation.x = -Math.PI / 2;
    set.add(ring);
  }
  const rails = [],
    lit = new T.MeshBasicMaterial({ color: new T.Color(4, 1.45, 0.36) });
  const cube = new T.BoxGeometry(),
    paper = new T.CylinderGeometry(0.124, 0.124, 0.35, 8);
  for (let i = 0; i < 12; i++) {
    const angle = (i * Math.PI) / 6,
      a = new T.Group();
    a.rotation.y = angle;
    a.position.set(Math.sin(angle) * 6.28, 0, Math.cos(angle) * 6.28);
    function piece(mat, x, y, w, h, d, geo = cube) {
      const b = new T.Mesh(geo, mat);
      b.position.set(x, y, 0);
      b.scale.set(w, h, d);
      b.receiveShadow = true;
      b.castShadow = true;
      a.add(b);
    }
    for (const y of [0.14, 0.46]) piece(wood, 0, y, 3.4, 0.083, 0.107);
    piece(black, 0, 0.527, 3.43, 0.054, 0.144);
    for (const x of [-1.68, 0]) {
      piece(wood, x, 0.369, 0.132, 0.76, 0.139);
      piece(black, x, 0.723, 0.188, 0.078, 0.196);
      piece(gilt, x, 0.644, 0.136, 0.046, 0.15);
    }
    if (i % 3 !== 0) {
      piece(lit, 0, 0.945, 1, 1, 1, paper);
      piece(black, 0, 1.13, 0.36, 0.063, 0.36);
      piece(gilt, 0, 1.189, 0.11, 0.075, 0.11);
      for (let f of [-1, 1])
        piece(black, f * 0.117, 0.937, 0.022, 0.356, 0.037);
    }
    set.add(a);
    rails.push(a);
  }
  // Suppress only the sections lying between the camera and the deck.
  function frame(cam, players, dt = 0) {
    clipScenery(cam, players, dt);
    for (const rail of rails)
      rail.visible = cam.position.dot(rail.position) < 37.2;
  }
  return { set, frame, choose };
}
// Store real sword positions to trace the cutting edge, even when time slows.
export function trail(scene, actor) {
  const heavy = actor.id === 0;
  // Cold forged-steel samurai blade trails (restrained silver-white edge + sumi-ink smoke, NO arcade neon!)
  const heroPalettes = [
    [0x1a0c0e, 0x7e1e1a, 0xf2ece4, 0xc97654], // 0 赤鬼: dark iron-blood & cold steel
    [0x141c26, 0x628096, 0xf6fbff, 0xc2d8e8], // 1 雪月: frost steel & pale mist
    [0x12101a, 0x3b3452, 0xe8e6f2, 0x8e86a8], // 2 影鴉: shadow ink & silver steel
    [0x1c2430, 0x768fa6, 0xf8fbff, 0xcfdce8], // 3 白鶴: cold silver & crane mist
    [0x151e1a, 0x5c5338, 0xf4eee0, 0xb8a072], // 4 不動: antique bronze-ink & steel
    [0x101318, 0x9aa8bc, 0xffffff, 0xd8e2ee], // 5 無心: pure moonlight steel flash
  ];
  // Blazing anime elemental trail tints unlocked on S-Rank+, Launchers, Spin Slashes & Ultimates!
  const elementalTints = [
    new T.Color(2.4, 0.55, 0.18), // 0 赤鬼: Crimson Hellfire
    new T.Color(0.45, 2.0, 2.7), // 1 雪月: Azure Tempest
    new T.Color(1.75, 0.65, 2.9), // 2 影鴉: Violet Lightning
    new T.Color(1.5, 2.1, 2.6), // 3 白鶴: Silver Dragon
    new T.Color(2.5, 1.75, 0.35), // 4 不動: Golden Vajra
    new T.Color(0.75, 1.95, 3.1), // 5 無心: Vergil Judgement Blue
  ];
  const elemTint = elementalTints[actor.hero] || elementalTints[0];
  const neutralTint = new T.Color(1, 1, 1);
  const gradient = (
    heroPalettes[actor.hero] || heroPalettes[heavy ? 0 : 1]
  ).map((c) => new T.Color(c).multiplyScalar(heavy ? 1.35 : 1.5));
  let lastSample = -1;
  const N = 12,
    subdivisions = 4,
    rows = (N - 1) * subdivisions + 1,
    cols = 4;
  const p = new Float32Array(rows * cols * 3),
    colors = [],
    g = new T.BufferGeometry();
  const samples = () => Array.from({ length: N }, () => new T.Vector3());
  const tips = samples(),
    bases = samples(),
    beg = new T.Vector3(),
    end = new T.Vector3();
  let indices = [];
  for (let row = 0; row < rows; row++) {
    for (let column = 0; column < cols; column++) {
      const i = row * cols + column;
      if (row < rows - 1 && column < cols - 1)
        indices.push(i, i + 1, i + cols, i + cols, i + 1, i + cols + 1);
      const fade = (1 - row / rows) ** 1.65;
      // Subtle calligraphy feibai (飛白) dry-brush break along the trailing ink body while keeping razor steel leading edge
      const feibai =
        column === 1 ? 0.72 + 0.28 * Math.sin(row * 1.15) : 1;
      const rgb = gradient[column];
      colors.push(
        rgb.r,
        rgb.g,
        rgb.b,
        fade * [0, (heavy ? 0.46 : 0.32) * feibai, 1, 0.02][column],
      );
    }
  }
  g.setIndex(indices);
  g.setAttribute("position", new T.BufferAttribute(p, 3));
  g.setAttribute("color", new T.Float32BufferAttribute(colors, 4));
  const m = new T.MeshBasicMaterial({
    vertexColors: true,
    color: 0xffffff,
    transparent: true,
    side: T.DoubleSide,
    depthWrite: false,
    blending: heavy ? T.NormalBlending : T.AdditiveBlending,
  });
  const mesh = new T.Mesh(g, m);
  scene.add(mesh);
  mesh.frustumCulled = false;
  mesh.visible = false;
  const tipLine = new T.CatmullRomCurve3(tips),
    baseLine = new T.CatmullRomCurve3(bases),
    q = new T.Vector3(),
    prevTip = new T.Vector3();
  let speedSmoothed = 0;
  return (f) => {
    const arc = f?.action === "attack" ? attackWindow(f) : null;
    if (
      !f ||
      f.action !== "attack" ||
      f.age < arc.start - 0.015 ||
      f.age > arc.end + 0.105
    ) {
      mesh.visible = false;
      speedSmoothed = 0;
      return;
    }
    const stylish =
      f.style === "ultimate" ||
      f.style === "spinSlash" ||
      f.style === "launcher" ||
      f.style === "airCut" ||
      (f.styleRank || 0) >= 5;
    const special =
      stylish || f.style === "special" || f.style === "finisher" || f.draw;
    m.color.copy(stylish ? elemTint : neutralTint);
    m.blending = stylish || !heavy ? T.AdditiveBlending : T.NormalBlending;
    const peak = f.age >= arc.start && f.age <= arc.end ? 1.32 : 0.92;
    const duration = arc.duration * 0.5 + 0.115;
    if (mesh.visible && f.age - lastSample < (heavy ? 0.011 : 0.008)) return;
    const sampleDt = Math.max(0.008, f.age - lastSample);
    lastSample = f.age;
    for (let i = N - 1; i > 0; i--) {
      tips[i].copy(tips[i - 1]);
      bases[i].copy(bases[i - 1]);
    }
    if (actor.offhand && actor.parentActor?.glbSkin?.getOffhandBladePoints) {
      actor.parentActor.glbSkin.getOffhandBladePoints(bases[0], tips[0]);
    } else if (actor.glbSkin?.getBladePoints) {
      actor.glbSkin.getBladePoints(bases[0], tips[0]);
    } else {
      actor.base.getWorldPosition(bases[0]);
      actor.tip.getWorldPosition(tips[0]);
    }
    if (!mesh.visible) {
      for (let i = 1; i < N; i++) {
        bases[i].copy(bases[0]);
        tips[i].copy(tips[0]);
      }
      prevTip.copy(tips[0]);
      speedSmoothed = 8;
    } else {
      const instSpeed = tips[0].distanceTo(prevTip) / sampleDt;
      speedSmoothed = speedSmoothed * 0.45 + Math.min(26, instSpeed) * 0.55;
      prevTip.copy(tips[0]);
    }
    // Velocity-reactive razor cold-steel visibility: dim on slow wind/recovery, blazing sharp at peak cut!
    const velGain = Math.min(1.25, Math.max(0.28, speedSmoothed / 10));
    m.opacity =
      Math.min(1, settings.trail * (special ? 1.75 : 1.36) * peak * velGain) *
      Math.min(1, (f.wind + duration - f.age) * 12);
    for (let row = 0; row < rows; row++) {
      const t = row / (rows - 1);
      tipLine.getPoint(t, end);
      baseLine.getPoint(t, beg);
      for (let i = 0; i < cols; i++) {
        const fraction = (
          heavy
            ? special
              ? [0.18, 0.68, 0.97, 1.07]
              : [0.28, 0.74, 0.98, 1.03]
            : special
              ? [0.34, 0.78, 0.985, 1.06]
              : [0.46, 0.85, 0.992, 1.02]
        )[i];
        q.lerpVectors(beg, end, fraction + 0.85 * t * (1 - fraction)).toArray(
          p,
          (row * cols + i) * 3,
        );
      }
    }
    g.attributes.position.needsUpdate = true;
    mesh.visible = true;
  };
}
