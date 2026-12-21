import { skeleton } from "./animation/skeleton.js";
import { seatHips } from "./animation/joint-limits.js";
import { profiles } from "./animation/profiles.js";
// All profiles and ornaments in metres, +Z forward. Bake static details per joint.
import { ankleLocal } from "./footwork.js";
import { motion } from "./motion.js";
import { settings } from "./tuning.js";
import * as T from "three";
const { sin, cos, PI, sqrt, abs, pow } = Math,
  tau = 2 * PI,
  V = (...a) => new T.Vector3(...a);
const ink = 0x14121c,
  iron = 0x30303b,
  gold = 0xe4a348,
  brass = 0x995528,
  silk = 0xfbe8c7,
  red = 0xbe201b,
  scarlet = 0xf5431d,
  ox = 0x570f16,
  navy = 0x172039,
  blue = 0x19608b,
  cyan = 0x65b8ba,
  skin = 0xd4a180;
const group = (parent, x = 0, y = 0, z = 0) => {
  const g = new T.Group();
  g.position.set(x, y, z);
  parent.add(g);
  return g;
};
// Procedural PBR surface maps (woven silk twill, hammered lacquer wear, forged Damascus/Hamon steel)
function pbrTex(kind) {
  if (typeof document === "undefined") return null;
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const g = c.getContext("2d");
  if (!g) return null;
  let seed = kind === "cloth" ? 131 : kind === "armor" ? 419 : 733;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  if (kind === "cloth") {
    g.fillStyle = "#b8b8b8";
    g.fillRect(0, 0, 128, 128);
    // Fine diagonal kimono/linen twill weave
    for (let y = 0; y < 128; y += 2)
      for (let x = 0; x < 128; x += 2) {
        const twill = ((x + y) >> 1) & 3;
        const v = 165 + (twill === 0 ? 32 : twill === 2 ? -24 : 0) + (rnd() - 0.5) * 18;
        g.fillStyle = `rgb(${v | 0},${v | 0},${v | 0})`;
        g.fillRect(x, y, 2, 2);
      }
  } else if (kind === "armor") {
    g.fillStyle = "#888888";
    g.fillRect(0, 0, 128, 128);
    // Hammered urushi lacquer micro-dimples + fine battle scuff lines
    for (let i = 0; i < 260; i++) {
      const v = 110 + rnd() * 55;
      g.fillStyle = `rgba(${v | 0},${v | 0},${v | 0},0.35)`;
      g.beginPath();
      g.arc(rnd() * 128, rnd() * 128, 2 + rnd() * 4.5, 0, tau);
      g.fill();
    }
    g.strokeStyle = "rgba(220,220,220,0.34)";
    for (let i = 0; i < 34; i++) {
      g.lineWidth = 0.6 + rnd() * 0.9;
      g.beginPath();
      const x = rnd() * 128,
        y = rnd() * 128,
        a = rnd() * PI;
      g.moveTo(x, y);
      g.lineTo(x + cos(a) * (10 + rnd() * 22), y + sin(a) * (10 + rnd() * 22));
      g.stroke();
    }
  } else {
    // Forged katana steel grain + subtle undulating Hamon temper wave
    g.fillStyle = "#5c5c5c";
    g.fillRect(0, 0, 128, 128);
    for (let x = 0; x < 128; x += 2) {
      const v = 78 + rnd() * 34;
      g.fillStyle = `rgba(${v | 0},${v | 0},${v | 0},0.45)`;
      g.fillRect(x, 0, 2, 128);
    }
    g.fillStyle = "rgba(235,235,235,0.45)";
    g.beginPath();
    g.moveTo(0, 128);
    for (let x = 0; x <= 128; x += 4)
      g.lineTo(x, 78 + sin(x * 0.24) * 14 + cos(x * 0.53) * 6);
    g.lineTo(128, 128);
    g.closePath();
    g.fill();
  }
  const tex = new T.CanvasTexture(c);
  tex.wrapS = tex.wrapT = T.RepeatWrapping;
  tex.repeat.set(kind === "cloth" ? 4 : 2, kind === "steel" ? 3 : 2);
  return tex;
}
function contactShadowTex() {
  if (typeof document === "undefined") return null;
  const c = document.createElement("canvas");
  c.width = c.height = 64;
  const g = c.getContext("2d");
  if (!g) return null;
  const r = g.createRadialGradient(32, 32, 2, 32, 32, 30);
  r.addColorStop(0, "rgba(6,4,10,0.68)");
  r.addColorStop(0.52, "rgba(8,6,14,0.34)");
  r.addColorStop(1, "rgba(8,6,14,0)");
  g.fillStyle = r;
  g.fillRect(0, 0, 64, 64);
  return new T.CanvasTexture(c);
}
const texCloth = pbrTex("cloth"),
  texArmor = pbrTex("armor"),
  texSteel = pbrTex("steel"),
  texContact = contactShadowTex();
const contactGeo = new T.PlaneGeometry(0.36, 0.44);
// Cloth, urushi lacquer, skin, forged steel, blade bevel, gilt hardware, and stylized eye glint.
// Inject Stylized Dark-Samurai Chiaroscuro + Sharp Anime Fresnel Rim Light & Grazing Ink Edge
function stylizeMaterial(mat, rimStrength, contrastBoost, inkEdge = 0) {
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uRimStrength = { value: rimStrength };
    shader.uniforms.uContrast = { value: contrastBoost };
    shader.uniforms.uInkEdge = { value: inkEdge };
    shader.fragmentShader =
      "uniform float uRimStrength;\nuniform float uContrast;\nuniform float uInkEdge;\n" +
      shader.fragmentShader;
    shader.fragmentShader = shader.fragmentShader.replace(
      "#include <dithering_fragment>",
      `
      vec3 kViewDir = normalize( vViewPosition );
      float kNdotV = clamp( abs( dot( normalize( normal ), kViewDir ) ), 0.0, 1.0 );
      float kRim = smoothstep( 0.56, 0.86, 1.0 - kNdotV );
      float kLuma = dot( gl_FragColor.rgb, vec3( 0.299, 0.587, 0.114 ) );
      float kBand = mix( 0.82, 1.14, smoothstep( 0.16, 0.58, kLuma ) );
      gl_FragColor.rgb = mix( gl_FragColor.rgb, gl_FragColor.rgb * kBand, uContrast );
      if ( uInkEdge > 0.0 ) {
        float kEdge = smoothstep( 0.82, 0.96, 1.0 - kNdotV );
        gl_FragColor.rgb = mix( gl_FragColor.rgb, gl_FragColor.rgb * 0.24, kEdge * uInkEdge );
      }
      vec3 kRimTint = mix( vec3( 0.72, 0.88, 1.0 ), vec3( 1.0, 0.82, 0.58 ), 0.36 );
      gl_FragColor.rgb += kRimTint * kRim * uRimStrength;
      #include <dithering_fragment>
      `,
    );
  };
  return mat;
}
const materials = [
  ...[
    [0, 0.86, texCloth, 0.011, 0.26, 0.34, 0.68],
    [0.38, 0.3, texArmor, 0.009, 0.44, 0.38, 0],
    [0, 0.54, null, 0, 0.2, 0.26, 0.45],
    [0.82, 0.2, texSteel, 0.007, 0.56, 0.28, 0],
    [0.58, 0.14, texSteel, 0.005, 0.68, 0.24, 0],
    [0.68, 0.24, texArmor, 0.007, 0.52, 0.32, 0],
  ].map(([metalness, roughness, map, bumpScale, rimStrength, contrast, inkEdge]) =>
    stylizeMaterial(
      new T.MeshStandardMaterial({
        vertexColors: true,
        metalness,
        roughness,
        ...(map ? { bumpMap: map, bumpScale, roughnessMap: map } : {}),
        side: T.DoubleSide,
      }),
      rimStrength,
      contrast,
      inkEdge,
    ),
  ),
  new T.MeshBasicMaterial({ vertexColors: true, side: T.DoubleSide }),
];
// Inverted-hull Fine Sumi-Ink Outline shader for solid armor, helmets, and weapons (zero wavy-cloth bleed)
function makeOutlineMat(width) {
  return new T.ShaderMaterial({
    uniforms: {
      uWidth: { value: width },
      uColor: { value: new T.Color(0x0b0811) },
    },
    vertexShader: `
      uniform float uWidth;
      void main() {
        vec3 p = position + normalize(normal) * uWidth;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
      }
    `,
    fragmentShader: `
      uniform vec3 uColor;
      void main() {
        gl_FragColor = vec4(uColor, 1.0);
      }
    `,
    side: T.BackSide,
    depthWrite: true,
    polygonOffset: true,
    polygonOffsetFactor: 2,
    polygonOffsetUnits: 2,
  });
}
const outlineMats = [
  null, // 0 cloth uses clean screen-space Fresnel ink edge (zero fold bleed-through)
  makeOutlineMat(0.0024), // 1 armor
  null, // 2 skin uses clean screen-space Fresnel ink edge
  makeOutlineMat(0.0016), // 3 steel
  makeOutlineMat(0.0014), // 4 blade bevel
  makeOutlineMat(0.0019), // 5 gilt
];

// Per-clan dyes are baked into vertex colours, leaving metal and skin independent.
let dyes;
const clan = [
  [],
  [],
  [0x292337, 0x40275b, 0xac7bcc, 0xcfc3ff, 0x191527],
  [0xeae3cb, 0x29445c, 0x477684, 0xb2e8e6, 0xbcbfb5],
  [0x224344, 0x133332, 0x25796b, 0xd6ae5e, 0x16443c],
  [0x772431, 0x311727, 0x993429, 0xf6cf87, 0x271422],
];
function costume(hero) {
  const [cloth, dark, mid, light, plate] = clan[hero];
  dyes =
    hero < 2
      ? null
      : new Map([
          [silk, cloth],
          [navy, dark],
          [blue, mid],
          [cyan, light],
          [ox, plate],
          [red, mid],
          [scarlet, light],
        ]);
}
const palette = new Map();
function color(c) {
  c = dyes?.get(c) ?? c;
  if (!palette.has(c)) palette.set(c, new T.Color(c));
  return palette.get(c);
}
class Carve {
  parts = materials.map(() => []);
  constructor(parent, ...p) {
    this.joint = group(parent, ...p);
  }
  // Indexed surface, one colour per vertex. Winding can be reversed for inside faces.
  grid(n, m, c, fn, metal = 0, flip = false) {
    let b =
        this.parts[
          c === skin ? 2 : (c === gold || c === brass) && metal ? 5 : metal
        ],
      pos = [],
      colors = [],
      uvs = [],
      ids = [];
    for (let j = 0; j <= m; j++)
      for (let i = 0; i <= n; i++) {
        let [x, y, z, f = 1, paint = c] = fn(i / n, j / m, i, j),
          a = color(paint);
        pos.push(x, y, z);
        colors.push(a.r * f, a.g * f, a.b * f);
        uvs.push(i / n, j / m);
        let k = j * (n + 1) + i,
          l = k + n + 1;
        if (i < n && j < m) ids.push(k, k + 1, l, k + 1, l + 1, l);
      }
    b.push({ pos, colors, uvs, ids: flip ? ids.reverse() : ids });
  }
  // Section [height, width radius, depth radius, depth shift, lateral shift, shade]
  shell(c, sections, n = 24, metal = 0, warp = null, from = -PI, to = PI) {
    this.grid(
      n,
      sections.length - 1,
      c,
      (u, v, i, j) => {
        const [y, w, d = w, z = 0, x = 0, a = 1] = sections[j],
          t = from + u * (to - from);
        let p = [x + sin(t) * w, y, z + cos(t) * d, a];
        return warp ? warp(p, t, j, v) : p;
      },
      metal,
    );
  }
  stroke(c, points, r, n = 7, metal = 0) {
    let a = points.map((p) => V(...p)),
      side,
      rows = a.map((p, i) => {
        const t = a[Math.min(i + 1, a.length - 1)]
          .clone()
          .sub(a[Math.max(0, i - 1)])
          .normalize();
        if (!side) side = abs(t.y) > 0.92 ? V(1, 0, 0) : V(0, 1, 0);
        const norm = V().crossVectors(t, side).normalize();
        side = V().crossVectors(norm, t);
        return [p, side, norm];
      });
    this.grid(
      n,
      a.length - 1,
      c,
      (u, v, i, j) => {
        let [p, s, b] = rows[j],
          size = Array.isArray(r) ? r[j] : r;
        return p
          .clone()
          .addScaledVector(s, cos(u * tau) * size)
          .addScaledVector(b, sin(u * tau) * size)
          .toArray();
      },
      metal,
    );
  }
  stud(c, x, y, z, w, h = w, d = w, metal = 1, n = 8) {
    this.shell(
      c,
      Array.from({ length: 7 }, (_, i) => {
        let a = PI * (i / 6 - 0.5);
        return [y + h * sin(a), w * cos(a), d * cos(a), z, x, 0.62 + 0.08 * i];
      }),
      n,
      metal,
    );
  }
  trim(c, y, w, d, r, z = 0, x = 0, from = -PI, to = PI, metal = 1) {
    this.stroke(
      c,
      Array.from({ length: 29 }, (_, i) => {
        let t = from + (i / 28) * (to - from);
        return [x + w * sin(t), y, z + d * cos(t)];
      }),
      r,
      6,
      metal,
    );
  }
  finish() {
    this.parts.forEach((p, i) => {
      if (!p.length) return;
      const pos = [],
        col = [],
        uv = [],
        ids = [];
      for (const g of p) {
        let offset = pos.length / 3;
        for (let j of g.ids) ids.push(offset + j);
        pos.push(...g.pos);
        col.push(...g.colors);
        uv.push(...g.uvs);
      }
      let geo = new T.BufferGeometry();
      geo.setAttribute("position", new T.Float32BufferAttribute(pos, 3));
      geo.setAttribute("color", new T.Float32BufferAttribute(col, 3));
      geo.setAttribute("uv", new T.Float32BufferAttribute(uv, 2));
      geo.setIndex(ids);
      geo.computeVertexNormals();
      this.joint.add(new T.Mesh(geo, materials[i]));
      if (outlineMats[i] && pos.length >= 180) {
        const inkMesh = new T.Mesh(geo, outlineMats[i]);
        inkMesh.userData.isOutline = true;
        inkMesh.castShadow = false;
        inkMesh.receiveShadow = false;
        this.joint.add(inkMesh);
      }
    });
    this.parts = null;
    return this.joint;
  }
}
function cloth([x, y, z, a], t, j, v) {
  let f =
    sin(13 * t + 0.9 * v) +
    0.35 * cos(t * 21 - v * 4) +
    0.3 * sin(t * 5 + v * 4);
  return [
    x * (1 + 0.052 * f),
    y + 0.011 * sin(t * 4 + 2 * v),
    z * (1 + 0.052 * f),
    a * (0.92 + f * 0.16),
  ];
}
// A flared, overlapping set of lacquered lames with punched braid holes.
function lames(b, y, w, d, count, drop, spread, from, to, holes, shade = ox) {
  for (let k = 0; k < count; k++) {
    let Y = y - k * drop,
      W = w + spread * k,
      D = d + 0.72 * spread * k;
    b.shell(
      k % 2 ? shade : 0x79131b,
      [
        [Y - drop - 0.006, W + 0.005, D + 0.005, 0, 0, 0.3],
        [Y - drop, W + 0.006, D + 0.006],
        [Y - drop + 0.006, W + 0.009, D + 0.009],
        [Y, W - 0.01, D - 0.01, 0, 0, 0.48],
        [Y + 0.004, W - 0.024, D - 0.024, 0, 0, 0.22],
      ],
      24,
      1,
      null,
      from,
      to,
    );
    b.trim(
      k === count - 1 ? gold : ink,
      Y - drop + 0.002,
      W + 0.009,
      D + 0.009,
      k === count - 1 ? 0.004 : 0.003,
      0,
      0,
      from,
      to,
    );
    for (let i = 0; i < holes; i++) {
      let t = from + ((i + 0.5) / holes) * (to - from),
        s = sin(t),
        a = cos(t);
      if (i % 3 === 2) {
        b.stud(gold, (W + 0.005) * s, Y - drop * 0.52, (D + 0.005) * a, 0.005);
        continue;
      }
      for (const sign of [-1, 1]) {
        let q = sign * 0.004;
        b.stroke(
          i % 3 ? red : scarlet,
          [
            [s * (W - 0.009) + q * a, Y + 0.002, a * (D - 0.009) - q * s],
            [s * (W + 0.003) + q * a, Y - drop * 0.32, a * (D + 0.003) - q * s],
            [s * (W + 0.009) + q * a, Y - drop * 0.66, a * (D + 0.009) - q * s],
            [s * W, Y - drop * 0.77, a * D],
          ],
          0.0027,
          5,
        );
      }
    }
  }
}
function face(parent, H, hero) {
  const b = new Carve(parent);
  const eyes = new Carve(b.joint);
  eyes.joint.name = "Eyes";
  // Stylized zero-uncanny-valley samurai heads (Sifu / Ghost of Tsushima / Sekiro aesthetic):
  // - Helmeted/masked heroes (0 赤鬼, 1 雪月, 2 影鴉, 3 白鶴, 4 不動) use deep obsidian visor shadows + sharp gleaming eye-slits
  // - 白鶴 (3) pairs his obsidian visor & icy-azure eyes with a sculpted silver-ivory crane war-menpo
  // - 無心 (5) is a stoic blindfolded Iaido master (crimson silk blindfold + dark ronin collar)
  const headBase = hero === 5 ? skin : 0x0b090f;
  const headMat = hero === 5 ? 2 : 0;
  b.shell(
    headBase,
    [
      [-0.132, 0.026, 0.044, 0.036],
      [-0.108, 0.052, 0.072, 0.024],
      [-0.064, 0.076, 0.095, 0.013],
      [-0.014, 0.09, 0.105, 0.002],
      [0.038, 0.094, 0.103],
      [0.096, 0.076, 0.082],
      [0.124, 0],
    ],
    32,
    headMat,
  );
  b.shell(
    ink,
    [
      [-0.132, 0.028, 0.046, -0.028],
      [-0.038, 0.106, 0.118, -0.012],
      [0.07, 0.112, 0.122, -0.008],
      [0.132, 0.076, 0.084],
      [0.15, 0],
    ],
    28,
    0,
    null,
    0.96,
    tau - 0.96,
  );

  if (hero === 5) {
    // 無心 (寂光流): Sculpted nose bridge + iconic crimson silk blindfold + dark ronin half-collar
    for (let f of [-1, 1])
      b.stud(skin, 0.09 * f, -0.024, -0.008, 0.012, 0.028, 0.018, 2);
    b.shell(
      skin,
      [
        [0.022, 0.007, 0.007, 0.099],
        [-0.008, 0.009, 0.011, 0.11],
        [-0.032, 0.012, 0.01, 0.115],
      ],
      18,
      2,
    );
    // Iconic narrow blood-crimson silk blindfold (目隠し) wrapped taut over the eyes
    b.shell(
      0x7c1111,
      [
        [-0.011, 0.104, 0.112, 0.005],
        [0.004, 0.106, 0.115, 0.005],
        [0.019, 0.106, 0.115, 0.004],
        [0.029, 0.103, 0.111, 0.002],
      ],
      40,
      0,
      ([x, y, z, a], t) => [x, y + 0.004 * cos(t * 2), z, a],
    );
    b.trim(gold, -0.009, 0.104, 0.113, 0.0022, 0.005);
    b.trim(gold, 0.027, 0.105, 0.113, 0.0022, 0.003);
    // High charcoal-indigo ronin scarf/collar (襟卷) shielding lower jaw & mouth
    b.shell(
      0x1c1e2a,
      [
        [-0.168, 0.079, 0.094],
        [-0.125, 0.088, 0.113, 0.012],
        [-0.078, 0.101, 0.12, 0.014],
        [-0.038, 0.106, 0.121, 0.011],
      ],
      36,
      0,
      ([x, y, z, a], t, j) => [
        x,
        y + 0.006 * cos(3 * t + j) + 0.01 * cos(t),
        z,
        a * (0.68 + j * 0.11),
      ],
    );
    for (let n = 0; n < 3; n++)
      b.stroke(
        n === 0 ? 0x3b4054 : 0x262938,
        Array.from({ length: 29 }, (_, i) => {
          const t = (i / 28 - 0.5) * 2.96;
          return [
            0.108 * sin(t),
            -0.044 - n * 0.024 + 0.014 * cos(t * 2 + n * 0.5),
            0.012 + 0.123 * cos(t),
          ];
        }),
        n ? 0.003 : 0.0042,
        6,
      );
  } else {
    // 赤鬼 (0), 雪月 (1), 影鴉 (2), 白鶴 (3), 不動 (4):
    // Piercing stylized warrior eye-slits gleaming out of deep obsidian visor shadow!
    const slitCol =
      hero === 0
        ? 0xff9b38 // 赤鬼: burning ember-gold glare
        : hero === 1
          ? 0x8ef0ff // 雪月: icy silver-cyan glint under kasa
          : hero === 2
            ? 0xe2c4ff // 影鴉: sharp phantom-violet shinobi glare
            : hero === 3
              ? 0x80ecff // 白鶴: imperial icy-azure crane glare
              : 0xffc648; // 不動: fierce temple-gold guardian glare
    const zOff = hero === 2 ? 0.005 : 0;
    for (let f of [-1, 1]) {
      const p = (a) => a.map(([x, y, z]) => [f * x, y, z + zOff]);
      eyes.stroke(
        slitCol,
        p([
          [0.018, -0.002, 0.11],
          [0.039, 0.003, 0.109],
          [0.062, 0.012, 0.096],
        ]),
        [0.0012, 0.0045, 0.0015],
        10,
        6,
      );
      // Bright white-hot pinpoint center highlight
      eyes.stud(
        0xffffff,
        0.039 * f,
        0.0035,
        0.114 + zOff,
        0.006,
        0.002,
        0.0014,
        6,
      );
    }
    if (hero === 2) {
      // 影鴉: sleek angular obsidian brow visor positioned cleanly ABOVE the glowing violet eye slits
      b.shell(
        0x171424,
        [
          [0.017, 0.104, 0.116, 0.008],
          [0.036, 0.107, 0.118, 0.006],
          [0.056, 0.104, 0.114, 0.003],
        ],
        28,
        1,
        ([x, y, z, a], t) => [x, y - 0.009 * cos(t * 2), z, a],
        -1.35,
        1.35,
      );
    }
  }
  eyes.finish();
  if (H) {
    // Sculpted iron menpo for 赤鬼 (0) & 不動 (4); 白鶴 (3) keeps his clean porcelain full faceplate!
    if (hero !== 3) {
      b.shell(
        hero === 4 ? 0x1e2b24 : 0x231b25,
        [
          [-0.15, 0.045, 0.059, 0.04],
          [-0.132, 0.079, 0.108, 0.019],
          [-0.103, 0.092, 0.119, 0.012],
          [-0.075, 0.097, 0.12, 0.01],
          [-0.038, 0.106, 0.113, 0.005],
          [-0.017, 0.109, 0.106, 0.002],
        ],
        30,
        1,
      );
      b.shell(
        hero === 4 ? 0x3b4a42 : iron,
        [
          [-0.061, 0.016, 0.015, 0.115],
          [-0.047, 0.036, 0.02, 0.124],
          [-0.033, 0.025, 0.018, 0.134],
          [0.011, 0.012, 0.009, 0.109],
        ],
        12,
        1,
      );
      for (let f of [-1, 1]) {
        let p = (a) => a.map(([x, y, z]) => [f * x, y, z]);
        b.stroke(
          brass,
          p([
            [0.001, -0.046, 0.147],
            [0.024, -0.047, 0.145],
            [0.036, -0.041, 0.128],
          ]),
          [0.002, 0.004, 0.001],
          5,
          1,
        );
        for (let i = 0; i < 3; i++)
          b.stroke(
            i ? iron : 0x57404a,
            p([
              [0.024, -0.057 - i * 0.013, 0.123],
              [0.055, -0.037 - i * 0.017, 0.116],
              [0.079, -0.019 - i * 0.019, 0.093],
              [0.111, -0.005 - i * 0.017, 0.03],
            ]),
            [0.004, 0.011, 0.013, 0.003],
            6,
            1,
          );
        b.stroke(
          ink,
          p([
            [0, -0.085, 0.135],
            [0.027, -0.089, 0.132],
            [0.057, -0.083, 0.119],
            [0.08, -0.069, 0.092],
          ]),
          [0.015, 0.016, 0.014, 0.001],
        );
        b.stroke(
          gold,
          p([
            [0.056, -0.107, 0.108],
            [0.063, -0.095, 0.122],
            [0.067, -0.073, 0.13],
            [0.065, -0.055, 0.13],
          ]),
          [0.008, 0.01, 0.006, 0],
          8,
          1,
        );
        for (let i = 0; i < 4; i++)
          b.stud(
            brass,
            f * (0.006 + i * 0.012),
            -0.079 - 0.003 * sin(i),
            0.15 - i * i * 0.0014,
            0.005,
            0.006,
            0.003,
          );
        b.stroke(
          iron,
          p([
            [0, -0.129, 0.129],
            [0.038, -0.117, 0.132],
            [0.072, -0.106, 0.099],
          ]),
          [0.006, 0.011, 0.001],
          7,
          1,
        );
        b.stud(gold, 0.108 * f, -0.042, 0.056, 0.008);
        b.stroke(
          hero === 4 ? 0xd48b24 : red,
          p([
            [0.129, 0.039, 0.009],
            [0.113, -0.059, 0.046],
            [0.083, -0.128, 0.079],
            [0, -0.16, 0.09],
          ]),
          0.01,
        );
      }
    } else {
      // 白鶴 (3): Ghost-of-Tsushima style angular Silver-Ivory Half-Menpo (白銀半面具) under deep obsidian visor shadow
      b.shell(
        0xd8dfe8,
        [
          [-0.146, 0.044, 0.056, 0.038],
          [-0.124, 0.074, 0.104, 0.018],
          [-0.092, 0.088, 0.115, 0.012],
          [-0.06, 0.094, 0.116, 0.009],
          [-0.034, 0.099, 0.109, 0.005],
        ],
        30,
        1,
        ([x, y, z, a], t) => [x * (1 + 0.04 * abs(sin(t))), y, z, a],
      );
      // Angular sculpted nose-bridge guard
      b.shell(
        0xeaf0f6,
        [
          [-0.062, 0.012, 0.012, 0.116],
          [-0.044, 0.022, 0.017, 0.125],
          [-0.026, 0.016, 0.015, 0.129],
        ],
        12,
        1,
      );
      for (let f of [-1, 1]) {
        const p = (a) => a.map(([x, y, z]) => [f * x, y, z]);
        // Sharp dark-steel cheek bevel lines & subtle gold filigree (zero goofy cartoon mouth!)
        b.stroke(
          0x202938,
          p([
            [0.014, -0.068, 0.124],
            [0.048, -0.052, 0.118],
            [0.084, -0.034, 0.088],
          ]),
          [0.0022, 0.0036, 0.0018],
          6,
          1,
        );
        b.stroke(
          gold,
          p([
            [0.016, -0.036, 0.123],
            [0.054, -0.032, 0.112],
            [0.092, -0.022, 0.076],
          ]),
          [0.0018, 0.003, 0.0015],
          6,
          1,
        );
        // Sculpted metallic jaw plate edge & kabuto tie
        b.stroke(
          0x3c5875,
          p([
            [0, -0.126, 0.124],
            [0.038, -0.114, 0.126],
            [0.076, -0.098, 0.094],
          ]),
          [0.0035, 0.005, 0.001],
          6,
          1,
        );
        b.stroke(
          0x324b66,
          p([
            [0.124, 0.032, 0.008],
            [0.106, -0.058, 0.045],
            [0.076, -0.124, 0.075],
            [0, -0.152, 0.084],
          ]),
          0.008,
        );
      }
    }
    // Kabuto with wide sweeping Sengoku Shikoro (大弧外張錣)
    lames(b, 0.039, 0.168, 0.178, 5, 0.036, 0.02, 0.88, tau - 0.88, 28, ink);
    b.shell(
      ink,
      [
        [0.021, 0.159, 0.173],
        [0.045, 0.155, 0.17],
        [0.093, 0.146, 0.157],
        [0.149, 0.102, 0.11],
        [0.176, 0.054, 0.059],
        [0.185, 0],
      ],
      36,
      1,
    );
    for (let i = 0; i < 18; i++) {
      let t = (i * PI) / 9;
      b.stroke(
        i % 3 ? iron : brass,
        [
          [0.161, 0.032],
          [0.149, 0.095],
          [0.104, 0.15],
          [0.054, 0.179],
          [0, 0.186],
        ].map(([r, y]) => [r * sin(t), y, r * 1.08 * cos(t)]),
        0.004,
        5,
        1,
      );
      b.stud(gold, 0.158 * sin(t), 0.055, 0.172 * cos(t), 0.005);
    }
    b.trim(gold, 0.182, 0.039, 0.039, 0.007);
    b.shell(
      iron,
      [
        [0.027, 0.191, 0.227],
        [0.035, 0.194, 0.23],
        [0.048, 0.158, 0.171],
      ],
      32,
      1,
      ([x, y, z], t) => [x, y + 0.037 * (1 - cos(t)), z],
      -1.57,
      1.57,
    );
    b.stroke(
      gold,
      Array.from({ length: 41 }, (_, i) => {
        let t = PI * (i / 40 - 0.5);
        return [0.193 * sin(t), 0.031 + 0.037 * (1 - cos(t)), 0.23 * cos(t)];
      }),
      0.004,
      6,
      1,
    );
    for (let f of [-1, 1]) {
      b.shell(
        ink,
        [
          [-0.02, 0.048, 0.027, 0.1, 0.168 * f],
          [0.083, 0.054, 0.019, 0.099, 0.166 * f],
          [0.105, 0.042, 0.016, 0.099, 0.161 * f],
        ],
        10,
        1,
      );
      b.stud(gold, 0.171 * f, 0.05, 0.122, 0.019, 0.019, 0.006);
      if (hero === 3 || hero === 4) {
        // Crane feather crest or the broad crescent of the mountain guard.
        for (let i = 0; i < (hero === 3 ? 6 : 1); i++) {
          const h = hero === 3 ? 0.43 - i * 0.052 : 0.24;
          const x = hero === 3 ? 0.11 + i * 0.032 : 0.32;
          b.stroke(
            hero === 3 ? 0xf6e9ca : gold,
            [
              [0, 0.1, 0.21],
              [x * 0.48 * f, 0.118, 0.205],
              [x * 0.86 * f, h * 0.8, 0.169],
              [x * f, h, 0.098],
            ],
            [0.013, 0.027, 0.019, 0],
            8,
            1,
          );
        }
        continue;
      }
      // Rising kuwagata
      b.shell(
        gold,
        [
          [0.054, 0.012, 0.009, 0.18, 0.02 * f],
          [0.093, 0.047, 0.017, 0.186, 0.067 * f],
          [0.132, 0.05, 0.015, 0.166, 0.132 * f],
          [0.17, 0.035, 0.013, 0.148, 0.188 * f],
          [0.224, 0.02, 0.01, 0.119, 0.238 * f],
          [0.27, 0.01, 0.006, 0.087, 0.261 * f],
          [0.324, 0, 0, 0.05, 0.28 * f],
        ],
        7,
        1,
      );
      b.stroke(
        brass,
        [
          [0.02 * f, 0.072, 0.19],
          [0.074 * f, 0.096, 0.205],
          [0.14 * f, 0.132, 0.182],
          [0.193 * f, 0.169, 0.161],
          [0.247 * f, 0.227, 0.127],
          [0.28 * f, 0.324, 0.05],
        ],
        [0.007, 0.006, 0.005, 0.004, 0.002, 0],
        5,
        1,
      );
    }
    b.stud(brass, 0, 0.102, 0.204, 0.05, 0.054, 0.014, 1, 16);
    for (let i = 0; i < 8; i++)
      b.stud(
        gold,
        0.026 * sin((i * PI) / 4),
        0.102 + 0.026 * cos((i * PI) / 4),
        0.221,
        0.01,
        0.01,
        0.007,
      );
    b.stud(red, 0, 0.102, 0.227, 0.015);
  } else {
    if (hero !== 5)
      b.shell(
        navy,
        [
          [-0.165, 0.075, 0.09],
          [-0.127, 0.084, 0.112, 0.013],
          [-0.086, 0.099, 0.12, 0.015],
          [-0.03, 0.107, 0.122, 0.012],
        ],
        32,
        0,
        ([x, y, z, a], t, j) => [
          x,
          y + 0.008 * cos(4 * t + j) + 0.012 * cos(t),
          z,
          a * (0.6 + j * 0.14),
        ],
      );
    for (let f of [-1, 1]) {
      for (let i = 0; i < 7; i++) {
        let x = f * (hero === 5 ? 0.062 + 0.004 * i : 0.071 + 0.006 * i);
        b.stroke(
          ink,
          [
            [x, hero === 5 ? 0.082 : 0.1, 0.067],
            [x * 0.9, 0.032, 0.093 - i * 0.005],
            [x, -0.041, 0.079 - i * 0.01],
            [x * 1.17, -0.11 - (i % 3) * 0.028, 0.11 - i * 0.014],
          ],
          [hero === 5 ? 0.008 : 0.012, 0.008, 0.005, 0],
        );
      }
      if (hero === 1)
        b.stroke(
          0xcc9654,
          [
            [f * 0.17, 0.069, 0],
            [f * 0.111, -0.052, 0.029],
            [f * 0.06, -0.165, 0.078],
          ],
          0.004,
        );
    }
    // Folded indigo binding following the ridge of the nose.
    if (hero !== 5)
      for (let n = 0; n < 3; n++)
        b.stroke(
          n === 0 ? 0x36526b : 0x202c47,
          Array.from({ length: 29 }, (_, i) => {
            const t = (i / 28 - 0.5) * 2.96;
            return [
              0.109 * sin(t),
              -0.041 - n * 0.024 + 0.018 * cos(t * 2 + n * 0.53),
              0.013 + 0.124 * cos(t),
            ];
          }),
          n ? 0.003 : 0.004,
          5,
        );
    if (hero !== 1) {
      if (hero === 2) {
        // 影鴉: Lethal Ghost-of-Tsushima / Sekiro Shinobi Assassin cowl + iron half-mask (no goofy bird beak!)
        b.shell(
          0x12101a,
          [
            [0.024, 0.106, 0.112],
            [0.082, 0.108, 0.114],
            [0.13, 0.074, 0.08],
            [0.148, 0],
          ],
          32,
          0,
          cloth,
        );
        // Sculpted angular dark-iron shinobi half-menpo (面頰鐵甲)
        b.shell(
          0x1e1d28,
          [
            [-0.138, 0.05, 0.068, 0.03],
            [-0.098, 0.086, 0.115, 0.014],
            [-0.052, 0.098, 0.122, 0.01],
            [-0.022, 0.102, 0.116, 0.006],
          ],
          24,
          1,
        );
        // Sleek brushed dark-steel forehead plate (hitai-ate) & crimson-gold crest stud
        b.shell(
          0x2c2b3a,
          [
            [0.026, 0.107, 0.116, 0.005],
            [0.058, 0.109, 0.118, 0.004],
          ],
          20,
          1,
          null,
          -0.95,
          0.95,
        );
        b.trim(0x6e688a, 0.027, 0.108, 0.117, 0.0025, 0.005, 0, -0.95, 0.95, 1);
        b.trim(0x6e688a, 0.057, 0.109, 0.119, 0.0025, 0.004, 0, -0.95, 0.95, 1);
        // Swept-back dark silk shinobi headband tails fluttering in the wind
        for (let f of [-1, 1])
          b.stroke(
            0x2a2442,
            [
              [0, 0.038, -0.114],
              [0.085 * f, 0.012, -0.185],
              [0.17 * f, -0.095, -0.295],
            ],
            [0.015, 0.02, 0.004],
          );
      } else {
        // 無心 (5): Wild windswept Vagabond/Sekiro Ronin long hair + high samurai topknot + narrow crimson tails
        b.shell(
          0x0e0f16,
          [
            [0.028, 0.104, 0.108],
            [0.086, 0.105, 0.11],
            [0.132, 0.07, 0.078],
            [0.147, 0],
          ],
          36,
        );
        // Long layered jet-black ronin hair locks sweeping over nape & shoulders
        for (let j = 0; j < 26; j++) {
          const a = (tau * j) / 26;
          const back = cos(a) < 0.25;
          b.stroke(
            j % 5 ? 0x0e0f16 : 0x222533,
            back
              ? [
                  [0.104 * sin(a), 0.052, 0.106 * cos(a)],
                  [0.118 * sin(a), -0.045, 0.118 * cos(a) - 0.028],
                  [0.136 * sin(a) * (1 + (j % 3) * 0.08), -0.185 - (j % 4) * 0.025, 0.112 * cos(a) - 0.078],
                ]
              : [
                  [0.104 * sin(a), 0.036, 0.106 * cos(a)],
                  [0.096 * sin(a), 0.11, 0.098 * cos(a) - 0.014],
                  [0.022 * sin(a), 0.148, -0.044],
                ],
            back ? [0.009, 0.011, 0.002] : [0.006, 0.006, 0.003],
          );
        }
        // High swept samurai topknot + dark gold hair tie
        b.stroke(
          0x0e0f16,
          [
            [0, 0.142, -0.038],
            [0, 0.194, -0.078],
            [0, 0.145, -0.165],
          ],
          [0.028, 0.034, 0.008],
          12,
        );
        b.trim(gold, 0.148, 0.033, 0.036, 0.005, -0.04);
        // Long dramatic flowing crimson blindfold silk ribbons
        b.stud(0x7c1111, 0, 0.01, -0.114, 0.018, 0.016, 0.014);
        for (let f of [-1, 1])
          b.stroke(
            0x7c1111,
            [
              [0, 0.01, -0.114],
              [0.105 * f, -0.015, -0.185],
              [0.21 * f, -0.135, -0.31],
            ],
            [0.013, 0.018, 0.004],
          );
      }
      return b.finish();
    }
    const hatBegin = b.parts.map((p) => p.length);
    // Iconic Massive Low-Slanted Wandering Ronin Kasa (巨幅低扣竹編浪人笠 — casting deep shadow across eyes!)
    b.shell(
      0x432415,
      [
        [-0.02, 0.468],
        [-0.01, 0.47],
        [0.175, 0.068],
        [0.19, 0],
      ],
      84,
      0,
      ([x, y, z, a], t, j) => [x, y - 0.15 * z, z, j < 2 ? 0.44 : 1],
    );
    b.grid(240, 35, 0xbd8240, (u, v, i, j) => {
      let r = 0.47 - 0.39 * v,
        t = tau * u;
      return [
        sin(t) * r,
        -0.008 + 0.185 * v - 0.15 * cos(t) * r + 0.0025 * sin(i * 7 + j * 3),
        r * cos(t),
        0.48 + 0.24 * sin(77 * i) + 0.15 * cos(i * 8 + j * 17) + 0.15 * (j % 2),
      ];
    });
    for (let i = 0; i < 48; i++) {
      let t = (tau * i) / 48;
      b.stroke(
        i % 4 ? 0x73471e : 0x472817,
        [0.472, 0.265, 0.072].map((r) => [
          sin(t) * r,
          -0.004 + (0.472 - r) * 0.47 - 0.15 * cos(t) * r,
          r * cos(t),
        ]),
        i % 4 ? 0.0016 : 0.0034,
      );
    }
    for (let r of [0.471, 0.448, 0.44, 0.255, 0.118, 0.108])
      b.stroke(
        0x4c2915,
        Array.from({ length: 81 }, (_, i) => [
          r * sin((i * PI) / 40),
          -0.004 + (0.471 - r) * 0.47 - 0.15 * cos((i * PI) / 40) * r,
          r * cos((i * PI) / 40),
        ]),
        r > 0.46 ? 0.007 : 0.0028,
      );
    b.shell(
      navy,
      [
        [0.172, 0.09],
        [0.19, 0.072],
        [0.202, 0.042],
        [0.202, 0],
      ],
      40,
    );
    b.trim(gold, 0.192, 0.064, 0.064, 0.003);
    b.parts.forEach((pieces, k) => {
      for (let part of pieces.slice(hatBegin[k]))
        for (let j = 1; j < part.pos.length; j += 3) part.pos[j] += 0.008;
    });
  }
  return b.finish();
}
function torso(root, H, hero) {
  // Distinct color palettes per hero so no two warriors look like head-swaps:
  // 0 赤鬼: crimson/oxblood warlord | 1 雪月: snow-white/indigo | 2 影鴉: midnight obsidian/violet
  // 3 白鶴: ivory/silver crane armor | 4 不動: forest-jade/bronze monk | 5 無心: charcoal-ash master
  const b = new Carve(root);
  const baseColor =
    hero === 3
      ? 0xeae4d6
      : hero === 4
        ? 0x202e25
        : hero === 2
          ? 0x181624
          : hero === 5
            ? 0x262933
            : H
              ? ink
              : silk;
  const plateColor = hero === 3 ? 0xe5dfd0 : hero === 4 ? 0x243b2e : ox;
  const trimAccent =
    hero === 3
      ? 0x7898b8
      : hero === 4
        ? 0xd48b24
        : hero === 2
          ? 0x6c7aff
          : hero === 5
            ? 0x8e95a3
            : H
              ? red
              : blue;
  const trimBright =
    hero === 3
      ? gold
      : hero === 4
        ? 0xf0b23a
        : hero === 2
          ? 0x9ca6ff
          : hero === 5
            ? 0xc49c5a
            : H
              ? scarlet
              : cyan;
  b.shell(
    baseColor,
    [
      [-0.06, 0.17, 0.12],
      [0.06, 0.163, 0.124],
      [0.114, 0.155, 0.12],
      [0.225, 0.184, 0.135],
      [0.36, 0.237, 0.145],
      [0.464, 0.253, 0.132],
      [0.522, 0.19, 0.117],
      [0.565, 0.106, 0.09],
      [0.65, 0.077, 0.076],
    ],
    48,
    0,
    H ? null : cloth,
  );
  if (H) {
    lames(
      b,
      0.345,
      0.187,
      0.144,
      5,
      0.041,
      -0.004,
      -PI,
      PI,
      32,
      hero === 3 ? 0xcbd2dc : hero === 4 ? 0x1d2922 : ink,
    );
    b.shell(
      plateColor,
      [
        [0.295, 0.201, 0.149],
        [0.341, 0.224, 0.158],
        [0.408, 0.232, 0.161],
        [0.457, 0.214, 0.148],
        [0.467, 0.2, 0.131],
      ],
      32,
      1,
    );
    if (hero === 3) {
      // Dark indigo-slate armored throat guard (nodowa) so 白鶴's white armor contrasts sharply under the crane menpo
      b.shell(
        0x1b2636,
        [
          [0.495, 0.165, 0.128],
          [0.545, 0.122, 0.104],
          [0.595, 0.09, 0.088],
          [0.655, 0.081, 0.081],
        ],
        32,
        1,
      );
      b.trim(gold, 0.548, 0.124, 0.106, 0.004);
      b.trim(0x48769c, 0.596, 0.092, 0.09, 0.004);
    }
    for (let y of [0.32, 0.425, 0.453])
      b.trim(
        y === 0.425 ? ink : hero === 3 ? 0x8ea8c2 : gold,
        y,
        y < 0.4 ? 0.217 : 0.224,
        y < 0.4 ? 0.155 : 0.158,
        0.004,
      );
    if (hero === 4) {
      // 不動 (山嵐流 僧兵): signature golden Buddhist prayer beads (juzu) draped across the chest
      for (let i = 0; i < 15; i++) {
        const t = -1.25 + (i / 14) * 2.5;
        b.stud(
          i % 3 === 0 ? gold : 0xb56b22,
          0.165 * sin(t),
          0.49 - 0.17 * cos(t * 0.72),
          0.166 * cos(t * 0.55),
          0.02,
          0.02,
          0.02,
          1,
        );
      }
    }
    for (let f of [-1, 1]) {
      b.stroke(
        hero === 3 ? 0x9aaec2 : hero === 4 ? 0x8c6239 : iron,
        [
          [f * 0.142, 0.415, 0.124],
          [f * 0.156, 0.518, 0.071],
          [f * 0.16, 0.53, -0.061],
          [f * 0.125, 0.41, -0.123],
        ],
        0.032,
        8,
        1,
      );
      for (let i = 0; i < 5; i++)
        b.stud(
          gold,
          f * (0.07 + 0.028 * i),
          0.442,
          0.153 * sqrt(1 - pow((0.07 + 0.028 * i) / 0.223, 2)),
          0.006,
        );
      b.stud(brass, f * 0.138, 0.397, 0.134, 0.025, 0.027, 0.013);
      b.stud(gold, f * 0.138, 0.397, 0.145, 0.012);
    }
    if (hero === 0 || hero === 3) {
      // Sengoku warlord sleeveless Jimbaori (陣羽織) draped open-front brocade lapels
      const jimCol = hero === 3 ? 0xe8e2d5 : 0x5c1015;
      const jimTrim = hero === 3 ? 0x527ea3 : gold;
      for (let f of [-1, 1]) {
        b.stroke(
          jimCol,
          [
            [f * 0.135, 0.515, 0.02],
            [f * 0.155, 0.455, 0.128],
            [f * 0.145, 0.305, 0.168],
            [f * 0.155, 0.165, 0.158],
          ],
          [0.024, 0.038, 0.042, 0.036],
          8,
          0,
        );
        b.stroke(
          jimTrim,
          [
            [f * 0.118, 0.505, 0.05],
            [f * 0.122, 0.435, 0.152],
            [f * 0.112, 0.295, 0.184],
            [f * 0.122, 0.168, 0.176],
          ],
          0.006,
          6,
          1,
        );
      }
    }
    for (let j = 0; j < 2; j++)
      b.stroke(
        hero === 3 ? 0x6f93b8 : gold,
        Array.from({ length: 41 }, (_, i) => [
          (0.068 + j * 0.008) * cos((i * PI) / 20),
          0.359 + (0.068 + j * 0.008) * sin((i * PI) / 20),
          0.17,
        ]),
        0.0028,
        6,
        1,
      );
    for (let i = 0; i < 6; i++) {
      let t = (PI * i) / 3;
      b.stroke(
        hero === 3 ? 0x6f93b8 : gold,
        [
          [0, 0.359, 0.174],
          [0.033 * sin(t), 0.359 + 0.033 * cos(t), 0.174],
          [0.058 * sin(t), 0.359 + 0.058 * cos(t), 0.174],
        ],
        [0.001, 0.016, 0.001],
        6,
        1,
      );
    }
  } else {
    // Crossed lapels & hero-specific textile pattern
    const lapelSet =
      hero === 2
        ? [0x0f0e18, 0x2c2448, 0x7d8dff, 0x0f0e18]
        : hero === 5
          ? [0x1a1c24, 0x4b5362, 0xb5894a, 0x1a1c24]
          : [navy, blue, cyan, navy];
    for (let f of [-1, 1]) {
      let offset = f * 0.012;
      for (let k = 0; k < 4; k++)
        b.stroke(
          lapelSet[k],
          [
            [0.116 * f, 0.56, 0.05],
            [0.093 * f, 0.474, 0.114 + offset],
            [-0.016 * f, 0.335, 0.153 + offset],
            [-0.143 * f, 0.175, 0.087 + offset],
          ].map(([x, y, z]) => [x + 0.012 * k * f, y, z]),
          k ? 0.008 : 0.027,
          7,
        );
    }
    if (hero === 1) {
      for (let i = 0; i < 10; i++)
        b.stroke(
          blue,
          Array.from({ length: 20 }, (_, j) => {
            let t = -1.48 + j * 0.156;
            return [
              0.211 * sin(t),
              0.23 + i * 0.006 + 0.023 * sin(t * 5 + i * 0.2),
              0.152 * cos(t),
            ];
          }),
          0.002,
          4,
        );
    }
  }
  // The obi, ties and flexible apron move with the pelvis.
  const belt = new Carve(root);
  belt.shell(
    baseColor,
    [
      [-0.095, 0.182, 0.133],
      [0.02, 0.185, 0.14],
      [0.153, 0.168, 0.125],
      [0.211, 0.153, 0.116],
    ],
    32,
    0,
    cloth,
  );
  for (const side of [-1, 1]) {
    const mid = side * 1.77;
    const hem = (p, t, j, v) => {
      p[1] += 0.045 * (1 - v) * Math.cos((t - mid) * 3.1);
      p[3] *= 0.82 + 0.12 * Math.cos(t * 19);
      return p;
    };
    belt.shell(
      H ? plateColor : baseColor,
      [
        [-0.211, 0.266, 0.201],
        [-0.176, 0.261, 0.195],
        [-0.095, 0.239, 0.177],
        [0.025, 0.19, 0.148],
      ],
      32,
      H ? 1 : 0,
      hem,
      mid - 0.74,
      mid + 0.74,
    );
    belt.shell(
      trimAccent,
      [
        [-0.211, 0.267, 0.202],
        [-0.196, 0.266, 0.201],
      ],
      32,
      0,
      (p, t) => hem(p, t, 0, 0),
      mid - 0.74,
      mid + 0.74,
    );
    for (let n = -1; n <= 1; n++) {
      const t = mid + n * 0.44;
      belt.stroke(
        trimBright,
        [
          [0.2 * sin(t), 0.004, 0.154 * cos(t)],
          [0.24 * sin(t), -0.107, 0.181 * cos(t)],
          [
            0.267 * sin(t),
            -0.193 + 0.045 * cos((t - mid) * 3.1),
            0.203 * cos(t),
          ],
        ],
        0.003,
      );
    }
  }
  // sash and front knot
  belt.shell(
    hero === 3
      ? 0x2e435a
      : hero === 4
        ? 0x7c3e14
        : hero === 5
          ? 0x3b332b
          : H
            ? ink
            : navy,
    [
      [0.022, 0.188, 0.152],
      [0.041, 0.194, 0.153],
      [0.146, 0.185, 0.146],
      [0.156, 0.18, 0.139],
    ],
    32,
  );
  for (let i = 0; i < 5; i++)
    belt.trim(
      i === 1 ? trimBright : trimAccent,
      0.061 + i * 0.014,
      0.192,
      0.154,
      0.007,
      0,
      0,
      -PI,
      PI,
      0,
    );
  for (let f of [-1, 1]) {
    belt.stroke(
      trimAccent,
      [
        [0, 0.084, 0.169],
        [0.05 * f, 0.106, 0.17],
        [0.085 * f, 0.085, 0.164],
        [0.056 * f, 0.061, 0.179],
        [0, 0.08, 0.18],
        [0.039 * f, -0.014, 0.21],
        [0.071 * f, -0.139, 0.234],
      ],
      0.011,
    );
    belt.stud(gold, 0.071 * f, -0.136, 0.234, 0.014, 0.02, 0.014);
  }
  belt.stud(trimBright, 0, 0.089, 0.187, 0.027, 0.033, 0.02, 0);
  // Historical Left-Hip (+X) Daishō Scabbards (大小雙刀: Katana Saya + companion Wakizashi)
  if (hero === 5 || hero === 1 || hero === 0) {
    const sayaColor = hero === 5 ? 0x15121a : hero === 1 ? 0x142238 : 0x260d12;
    // Main katana saya angled naturally forward-up across the LEFT obi hip (+X)
    const sayaPts =
      hero === 5
        ? [
            [0.2, 0.088, 0.27],
            [0.218, 0.036, 0.04],
            [0.232, -0.024, -0.22],
            [0.244, -0.082, -0.49],
            [0.256, -0.142, -0.76],
          ]
        : [
            [0.185, 0.078, 0.225],
            [0.215, 0.025, 0.02],
            [0.238, -0.055, -0.24],
            [0.256, -0.145, -0.49],
            [0.27, -0.24, -0.71],
          ];
    belt.stroke(
      sayaColor,
      sayaPts,
      hero === 5
        ? [0.025, 0.024, 0.023, 0.021, 0.019]
        : [0.022, 0.021, 0.02, 0.018, 0.016],
      10,
      1,
    );
    // Gold koiguchi (mouth collar) & kojiri end-cap
    const k0 = sayaPts[0],
      k1 = sayaPts[sayaPts.length - 1];
    belt.stud(gold, k0[0], k0[1] + 0.003, k0[2] + 0.008, 0.026, 0.028, 0.015);
    belt.stud(gold, k1[0], k1[1] - 0.002, k1[2] - 0.005, 0.018, 0.018, 0.018);
    // Sageo woven silk cord tying the kurigata cleat into the obi sash
    belt.stroke(
      hero === 5 ? 0x8b1616 : hero === 0 ? gold : trimAccent,
      [
        [0.178, 0.068, 0.135],
        [0.212, 0.052, 0.04],
        [0.195, -0.018, -0.06],
        [0.175, -0.095, -0.02],
      ],
      0.0075,
      6,
      0,
    );
    // Companion Wakizashi (脇差) tucked inside on 雪月 & 赤鬼 (true samurai Daishō)
    if (hero === 1 || hero === 0) {
      belt.stroke(
        sayaColor,
        [
          [0.145, 0.115, 0.22],
          [0.185, 0.065, 0.04],
          [0.215, 0.0, -0.18],
          [0.235, -0.07, -0.35],
        ],
        [0.016, 0.016, 0.015, 0.013],
        8,
        1,
      );
      // Wrapped wakizashi hilt (tsuka) + mini tsuba protruding from left obi
      belt.stud(gold, 0.14, 0.122, 0.235, 0.022, 0.024, 0.008);
      belt.stroke(
        hero === 0 ? 0x5c1116 : navy,
        [
          [0.14, 0.122, 0.238],
          [0.115, 0.155, 0.35],
        ],
        0.014,
        8,
        0,
      );
    }
  }
  // Sleek slender neck silhouette (liberated neckline — zero bloated turtle-neck collar!)
  if (H) {
    b.shell(
      hero === 3 ? 0xd9d4c7 : hero === 4 ? 0x26382b : iron,
      [
        [0.495, 0.088, 0.086, 0, 0, 0.78],
        [0.54, 0.092, 0.088, 0, 0, 0.92],
        [0.585, 0.072, 0.072, 0, 0, 0.82],
      ],
      32,
      1,
    );
    b.trim(trimAccent, 0.54, 0.094, 0.09, 0.0035);
  } else {
    b.shell(
      hero === 2 ? 0x161422 : hero === 5 ? 0x222530 : navy,
      [
        [0.5, 0.076, 0.076, 0, 0, 0.68],
        [0.545, 0.086, 0.082, 0, 0, 0.85],
        [0.59, 0.068, 0.07, 0, 0, 0.72],
      ],
      36,
      0,
      ([x, y, z, a], t) => [x, y + 0.008 * sin(t * 3) - 0.01 * cos(t), z, a],
    );
  }
  // Crisp tailored standing lapel trim (removed thick pillow throat collar!)
  for (let f of [-1, 1]) {
    b.stroke(
      trimBright,
      [
        [f * 0.088, 0.52, 0],
        [f * 0.072, 0.51, 0.085],
        [f * 0.012, 0.415, 0.138],
        [-f * 0.028, 0.386, 0.142],
      ],
      [0.005, 0.0065, 0.0055, 0.002],
      7,
      1,
    );
  }
  const body = b.finish(),
    head = face(body, H, hero);
  // Multi-layer windswept flowing samurai fabrics (long billowing Haori mantle + twin fluttering silk scarf/obi ribbons!)
  const tails = [];
  {
    const capeBase =
      hero === 3
        ? 0xe8e2d5
        : hero === 4
          ? 0x203025
          : hero === 2
            ? 0x161322
            : hero === 5
              ? 0x1b1d26
              : H
                ? 0x6b1117
                : 0x1a263e;
    // 1. Long wide billowing Haori / War-Mantle cascading gracefully down the back
    const mantle = new Carve(body, 0, H ? 0.515 : 0.535, -0.115);
    mantle.grid(10, 26, capeBase, (u, v, i) => [
      u - 0.5,
      0,
      -v,
      0.84 + 0.16 * sin(u * 7),
      i === 1 || i === 9
        ? trimBright
        : i === 0 || i === 10
          ? trimAccent
          : undefined,
    ]);
    const mObj = mantle.finish(),
      mGeo = mObj.children[0].geometry;
    mObj.children[0].frustumCulled = false;
    tails.push({
      obj: mObj,
      geo: mGeo,
      cloak: true,
      width: 0.34,
      len: 1.32,
      phase: 0,
      side: 0,
    });
    // 2. Twin long windswept silk ribbons / scarf tails fluttering independently in the mountain breeze!
    const ribbonCol =
      hero === 5
        ? 0x8f1414
        : hero === 1
          ? 0xdfe9f5
          : hero === 2
            ? 0x6244a8
            : hero === 3
              ? 0xf4f0e4
              : hero === 4
                ? 0xd6a038
                : 0x9c1b18;
    for (const sgn of [-1, 1]) {
      const rCarve = new Carve(
        body,
        sgn * (H ? 0.11 : 0.085),
        H ? 0.525 : 0.555,
        -0.125,
      );
      rCarve.grid(10, 26, ribbonCol, (u, v, i) => [
        u - 0.5,
        0,
        -v,
        0.92 + 0.08 * sin(u * 6),
        i === 0 || i === 10 ? trimBright : undefined,
      ]);
      const rObj = rCarve.finish(),
        rGeo = rObj.children[0].geometry;
      rObj.children[0].frustumCulled = false;
      tails.push({
        obj: rObj,
        geo: rGeo,
        cloak: false,
        width: 0.075,
        len: sgn > 0 ? 1.44 : 1.18,
        phase: sgn > 0 ? 0.8 : 2.35,
        side: sgn,
      });
    }
  }
  // Refined 8.8-head tall, slender, aristocratic V-taper swordmaster proportions (zero boxy/stocky silhouette!)
  const torsoBuild = [
    [0.98, 1.07, 0.92], // 0 赤鬼: tall commanding warlord
    [0.84, 1.08, 0.80], // 1 雪月: razor-slender ethereal wandering ronin
    [0.82, 1.06, 0.78], // 2 影鴉: lithe shadowy shinobi blade
    [0.85, 1.09, 0.80], // 3 白鶴: tall aristocratic imperial lancer
    [1.0, 1.05, 0.94], // 4 不動: stately upright temple guardian
    [0.84, 1.09, 0.80], // 5 無心: tall Vergil-like poised swordmaster
  ][hero] || [0.9, 1.07, 0.85];
  for (let part of body.children)
    if (part.isMesh) part.scale.set(...torsoBuild);
  const waist = belt.finish();
  waist.scale.set(torsoBuild[0], 1, torsoBuild[2]);
  return { body, head, tails, waist };
}
function limb(root, H, f, hero = H ? 0 : 1) {
  let b = new Carve(root);
  const clothMain =
    hero === 2 ? 0x181624 : hero === 5 ? 0x262933 : H ? ink : silk;
  const clothAccent = hero === 2 ? 0x2c2448 : hero === 5 ? 0x4b5362 : blue;
  const clothTrim = hero === 2 ? 0x7d8dff : hero === 5 ? 0xb5894a : cyan;
  const armorPlate = hero === 3 ? 0xe5dfd0 : hero === 4 ? 0x243b2e : ox;
  const armorTrim =
    hero === 3 ? 0x7898b8 : hero === 4 ? 0xd48b24 : H ? red : blue;
  b.shell(
    H ? (hero === 3 ? 0x2e435a : iron) : hero === 5 ? 0x1a1c24 : navy,
    [
      [-0.5, 0.088, 0.09],
      [-0.409, 0.13, 0.142],
      [-0.296, 0.145, 0.153],
      [-0.157, 0.147, 0.154],
      [0.018, 0.11, 0.115],
      [0.075, 0.05, 0.055],
    ],
    36,
    0,
    H
      ? cloth
      : ([x, y, z, a], t, j, v) => cloth([x * 0.795, y, z * 0.794, a], t, j, v),
  );
  if (H)
    // Wide flared Sengoku Kusazuri (寬幅草摺甲裙) cascading outward over armored thighs
    lames(
      b,
      -0.018,
      0.158,
      0.186,
      5,
      0.058,
      0.013,
      -2.25,
      2.25,
      16,
      hero === 3 ? 0xcbd2dc : hero === 4 ? 0x1d2922 : ink,
    );
  else {
    // Authentic wide pleated samurai Hakama (寬摺武士袴) flaring downward with crisp box-pleats!
    const hakamaCol = hero === 1 ? 0x18253d : hero === 5 ? 0x1b1d26 : 0x151320;
    const flare = hero === 2 ? 0.88 : 1.0;
    b.shell(
      hakamaCol,
      [
        [-0.445, 0.196 * flare, 0.212 * flare],
        [-0.36, 0.184 * flare, 0.198 * flare],
        [-0.2, 0.164 * flare, 0.178 * flare],
        [-0.06, 0.144 * flare, 0.156 * flare],
        [0.028, 0.122, 0.132],
      ],
      60,
      0,
      ([x, y, z, a], t, j, v) => {
        // Sharp pleated origami folds (hakama hida) deeper near bottom hem
        const depth = 1 - v;
        const pleat = Math.abs(sin(t * 5.5)) * 2 - 1;
        const fold = pleat * (0.042 + 0.05 * depth) + 0.015 * sin(t * 11);
        return [
          x * (1 + fold),
          y + 0.006 * cos(5 * t),
          z * (1 + fold * 0.92),
          a * (0.86 + 0.14 * pleat),
        ];
      },
      -PI,
      PI,
    );
    // Draped Haori / Kosode coat tails overhanging the upper hakama on 雪月 & 無心
    if (hero === 1 || hero === 5) {
      b.shell(
        clothMain,
        [
          [-0.34, 0.175, 0.188],
          [-0.22, 0.162, 0.174],
          [-0.08, 0.144, 0.154],
          [0.032, 0.124, 0.134],
        ],
        48,
        0,
        ([x, y, z, a], t, j, v) => {
          const folds = sin(t * 9 + 0.2 * v) + 0.3 * sin(t * 18);
          return [
            x * (1 + 0.024 * folds),
            y + 0.007 * cos(6 * t),
            z * (1 + 0.02 * folds),
            a * (0.9 + 0.08 * folds),
          ];
        },
        -0.46 * f + (f < 0 ? -3.4 : 0),
        -0.46 * f + (f < 0 ? 0 : 3.4),
      );
    }
    for (let i = 0; i < 2; i++)
      b.trim(
        i === 0 ? clothAccent : hero === 5 ? 0x3b332b : navy,
        -0.432 + i * 0.012,
        0.194 * flare,
        0.21 * flare,
        0.0045,
        0,
        0,
        -PI,
        PI,
        0,
      );
  }
  let thigh = b.finish();
  b = new Carve(root);
  b.shell(
    ink,
    [
      [-0.415, 0.057, 0.061],
      [-0.289, 0.058, 0.068],
      [-0.134, 0.083, 0.092],
      [0.004, 0.089, 0.082],
      [0.062, 0.063, 0.063],
    ],
    18,
  );
  b.shell(
    H ? armorPlate : iron,
    [
      [-0.374, 0.065, 0.072],
      [-0.166, 0.084, 0.102],
      [-0.036, 0.093, 0.094],
      [0.03, 0.095, 0.091],
    ],
    14,
    1,
    null,
    -1.42,
    1.42,
  );
  for (let i = 0; i < 6; i++)
    b.trim(
      i % 2 ? armorTrim : brass,
      -0.086 - i * 0.047,
      0.092 - 0.005 * i,
      0.103 - 0.005 * i,
      0.005,
    );
  for (let j = -1; j <= 1; j++)
    b.stroke(
      H ? gold : ink,
      [
        [0.035 * j, -0.041, 0.098 - j * j * 0.007],
        [0.032 * j, -0.17, 0.106 - j * j * 0.007],
        [0.025 * j, -0.358, 0.082 - j * j * 0.007],
      ],
      0.004,
    );
  // Streamlined adult knee cap gusset (removed bulbous primitive sphere look)
  b.stud(clothMain, 0, 0, 0, 0.072, 0.078, 0.072, 0, 18);
  b.shell(
    H ? armorPlate : iron,
    [
      [-0.087, 0.042, 0.036, 0.062],
      [-0.042, 0.087, 0.062, 0.058],
      [0.012, 0.096, 0.066, 0.056],
      [0.051, 0.071, 0.044, 0.063],
      [0.069, 0.035, 0.028, 0.065],
    ],
    18,
    1,
    null,
    -1.31,
    1.31,
  );
  b.stroke(
    H ? gold : clothTrim,
    [
      [-0.071, 0.022, 0.088],
      [0, 0.038, 0.119],
      [0.071, 0.022, 0.088],
    ],
    0.004,
  );
  b.stud(brass, 0, 0.011, 0.123, 0.011, 0.016, 0.005);
  const shin = b.finish();
  b = new Carve(root);
  // Authentic Tabi (分趾足袋) + woven straw Waraji (草鞋) sandals
  b.shell(
    hero === 1 ? 0xebe4d4 : ink,
    [
      [0, 0.056, 0.132, 0.056],
      [0.015, 0.058, 0.134, 0.056],
      [0.038, 0.056, 0.124, 0.05],
      [0.064, 0.052, 0.098, 0.034],
      [0.104, 0.048, 0.064, 0.006],
      [0.148, 0.046, 0.052],
    ],
    24,
  );
  // Woven hemp waraji sole rim & crossed straw cords
  b.trim(H ? brass : 0x9b794a, 0.014, 0.06, 0.136, 0.005, 0.056, 0, -PI, PI, 0);
  for (let j of [-1, 1])
    b.stroke(
      H ? red : 0xa68352,
      [
        [j * 0.057, 0.026, 0.006],
        [j * 0.038, 0.068, 0.062],
        [0, 0.058, 0.142],
        [0, 0.035, 0.156],
      ],
      0.006,
      6,
      0,
    );
  const foot = b.finish();
  b = new Carve(root);
  b.shell(
    clothMain,
    H
      ? [
          [-0.366, 0.072, 0.076],
          [-0.298, 0.092, 0.092],
          [-0.142, 0.098, 0.104],
          [-0.025, 0.095, 0.098],
          [0.066, 0.074, 0.078],
          [0.086, 0],
        ]
      : hero === 2
        ? [
            // 影鴉 fitted agile shinobi sleeves
            [-0.366, 0.048, 0.052],
            [-0.298, 0.062, 0.064],
            [-0.142, 0.072, 0.074],
            [-0.025, 0.07, 0.072],
            [0.066, 0.056, 0.058],
            [0.086, 0],
          ]
        : [
            // Sharp tapered samurai Kosode sleeve cinched cleanly into forearm kote (zero puffy balloon arms!)
            [-0.366, 0.052, 0.056],
            [-0.295, 0.072, 0.078],
            [-0.145, 0.08, 0.084],
            [-0.025, 0.076, 0.08],
            [0.066, 0.062, 0.066],
            [0.086, 0],
          ],
    36,
    0,
    cloth,
  );
  if (!H && hero !== 2) {
    b.shell(
      clothAccent,
      [
        [-0.371, 0.058, 0.063],
        [-0.318, 0.074, 0.08],
        [-0.275, 0.081, 0.086],
      ],
      36,
      0,
      cloth,
    );
    if (hero === 1)
      for (let i = 0; i < 4; i++)
        b.stroke(
          i % 2 ? silk : clothTrim,
          Array.from({ length: 61 }, (_, j) => {
            let t = (j * PI) / 30;
            return [
              0.082 * sin(t),
              -0.285 - 0.011 * i + 0.006 * cos(t * 9),
              0.087 * cos(t),
            ];
          }),
          0.0022,
          5,
        );
  }
  b.stud(
    clothMain,
    -0.016 * f,
    0,
    0,
    H ? 0.088 : 0.068,
    0.068,
    H ? 0.084 : 0.065,
    0,
    20,
  );
  if (hero === 2) {
    b.shell(
      clothAccent,
      [
        [-0.145, 0.085, 0.092],
        [-0.078, 0.092, 0.095],
        [0.014, 0.089, 0.092],
        [0.054, 0.073, 0.074],
        [0.078, 0.037, 0.038],
      ],
      20,
      0,
      cloth,
      f * 1.57 - 1.39,
      f * 1.57 + 1.39,
    );
    for (const y of [-0.126, -0.114])
      b.trim(
        clothTrim,
        y,
        0.088,
        0.095,
        0.003,
        0,
        0,
        f * 1.57 - 1.39,
        f * 1.57 + 1.39,
      );
  }
  const upper = b.finish();
  b = new Carve(root);
  if (H) {
    // Distinct shoulder armor per heavy hero: 白鶴 slimmer crane wings, 不動 wide temple sode
    const sw = hero === 3 ? 0.84 : hero === 4 ? 1.06 : 1;
    lames(
      b,
      0.032,
      0.118 * sw,
      0.136 * sw,
      hero === 3 ? 4 : 5,
      0.048,
      0.006,
      f * 1.57 - 1.25,
      f * 1.57 + 1.25,
      15,
      hero === 3 ? 0xd9d3c4 : hero === 4 ? 0x22362a : ink,
    );
    b.shell(
      hero === 3 ? 0xe5dfd0 : hero === 4 ? 0x203227 : ink,
      [
        [0.014, 0.128 * sw, 0.148 * sw],
        [0.054, 0.118 * sw, 0.13 * sw],
        [0.074, 0.078 * sw, 0.09 * sw],
        [0.078, 0],
      ],
      22,
      1,
    );
    b.trim(hero === 3 ? 0x7898b8 : gold, 0.038, 0.126 * sw, 0.142 * sw, 0.0045);
    for (let i = 0; i < 8; i++)
      b.stud(
        gold,
        0.122 * sw * sin((i * PI) / 4),
        0.03,
        0.142 * sw * cos((i * PI) / 4),
        0.0065,
      );
  }
  const pad = b.finish();
  b = new Carve(root);
  // Tapered adult forearms & sleek kote gauntlets (removed toy-like thick wrist rings)
  b.shell(
    H ? ink : 0x3b2f2d,
    H
      ? [
          [-0.316, 0.042, 0.046],
          [-0.229, 0.055, 0.059],
          [-0.081, 0.068, 0.072],
          [0.02, 0.064, 0.066],
          [0.052, 0.019, 0.024],
        ]
      : [
          [-0.316, 0.036, 0.04],
          [-0.229, 0.046, 0.05],
          [-0.081, 0.058, 0.062],
          [0.02, 0.055, 0.058],
          [0.052, 0.018, 0.022],
        ],
    18,
    1,
  );
  if (H) lames(b, -0.019, 0.07, 0.074, 5, 0.044, -0.004, -PI, PI, 14, iron);
  for (let i = 0; i < 5; i++)
    b.trim(
      H ? (i === 4 ? brass : red) : i === 4 ? cyan : navy,
      -0.048 - i * 0.052,
      (H ? 0.07 : 0.06) - i * 0.0048,
      (H ? 0.074 : 0.064) - i * 0.0048,
      0.0036,
    );
  b.stud(
    clothMain,
    0,
    0,
    0,
    H ? 0.06 : 0.05,
    0.062,
    H ? 0.06 : 0.05,
    0,
    16,
  );
  b.stud(
    H ? armorPlate : clothAccent,
    0.041 * f,
    -0.014,
    -0.031,
    0.045,
    0.069,
    0.048,
    1,
    12,
  );
  b.stud(brass, 0.083 * f, -0.014, -0.038, 0.006);
  b.shell(
    ink,
    [
      [-0.333, 0.031, 0.032],
      [-0.303, 0.048, 0.049],
      [-0.268, 0.049, 0.051],
    ],
    16,
  );
  b.trim(H ? gold : clothTrim, -0.282, 0.049, 0.051, 0.003);
  const lower = b.finish();
  return { thigh, shin, foot, upper, pad, lower };
}
// The visible mesh, contact capsules and trail share these local blade dimensions.
// Heroically elongated dark-samurai weapons (imposing Ōdachi, sleek Katana, twin Ninjatō, imperial Yari, Yamato Iaido blade)
export const bladeProfiles = [
  { length: 1.50, width: 0.056, curve: 0.118 },
  { length: 1.13, width: 0.03, curve: 0.112 },
  { length: 0.78, width: 0.026, curve: 0.046 },
  { length: 1.86, width: 0.046, curve: 0, start: 0.68 },
  { length: 1.66, width: 0.054, curve: 0.145, start: 0.45 },
  { length: 1.27, width: 0.026, curve: 0.078 },
];
function handleY(hero, f) {
  if (hero === 2) return 0;
  if (hero === 3 || hero === 4) return f === 1 ? 0.22 : -0.106;
  return f === 1 ? 0.048 : -0.126;
}
function forge(root, H, hero, off = false) {
  let b = new Carve(root),
    { length: L, width: W, curve: bendDepth, start = 0 } = bladeProfiles[hero];
  b.shell(
    ink,
    [
      [-0.247, 0.02],
      [-0.229, 0.023],
      [0.119, 0.022],
      [0.147, 0.025],
    ],
    16,
  );
  for (let i = -7; i < 5; i++) {
    for (let f of [-1, 1]) {
      b.stroke(
        H ? red : blue,
        Array.from({ length: 13 }, (_, k) => [
          sin((k * PI) / 6) * 0.023,
          0.029 * i + f * 0.01 * cos((k * PI) / 6),
          cos((k * PI) / 6) * 0.023,
        ]),
        0.005,
      );
    }
  }
  for (let y of [-0.239, 0.122, 0.165]) b.trim(gold, y, 0.024, 0.024, 0.005);
  const gloves = new Carve(b.joint);
  gloves.joint.name = "Gloves";
  for (let f of [-1, 1]) {
    if (hero === 2 && f !== (off ? -1 : 1)) continue;
    const y = handleY(hero, f);
    gloves.stud(H ? ox : navy, 0.052 * f, y, -0.012, 0.025, 0.053, 0.042, 1);
    gloves.stud(gold, 0.076 * f, y, -0.009, 0.004, 0.011, 0.008, 1);
    gloves.stud(ink, 0.019 * f, y, 0, 0.052, 0.068, 0.051, 0);
    for (let i = 0; i < 4; i++) {
      let h = y - 0.044 + 0.026 * i;
      gloves.stroke(
        iron,
        [
          [0.055 * f, h, 0.023],
          [0.026 * f, h, 0.046],
          [-0.018 * f, h, 0.041],
          [-0.036 * f, h, 0.009],
          [-0.029 * f, h, -0.008],
        ],
        0.013,
      );
    }
    gloves.stroke(
      ink,
      [
        [0.06 * f, y + 0.004, -0.012],
        [0.046 * f, y + 0.056, 0.013],
        [0.007 * f, y + 0.046, 0.043],
      ],
      0.021,
    );
    gloves.trim(brass, y - 0.051, 0.053, 0.049, 0.004, 0, 0.016 * f);
  }
  gloves.finish();
  b.shell(
    iron,
    [
      [0.123, 0.024, 0.026],
      [0.13, 0.074, 0.093],
      [0.144, 0.074, 0.093],
      [0.146, 0.023, 0.025],
    ],
    28,
    1,
  );
  b.trim(gold, 0.139, 0.074, 0.094, 0.005);
  b.shell(
    gold,
    [
      [0.146, 0.014, W],
      [0.194, 0.012, W],
    ],
    10,
    1,
  );
  if (start) {
    const base = 0.19 + L * start;
    b.shell(
      hero === 3 ? navy : ox,
      [
        [0.16, 0.023],
        [base - 0.12, 0.021],
        [base, 0.024],
      ],
      20,
      1,
    );
    for (let k = 0; k < 8; k++)
      b.trim(k % 2 ? brass : gold, base - k * 0.024, 0.025, 0.025, 0.004);
    for (let f of [-1, 1])
      b.stroke(
        red,
        [
          [0, base - 0.1, 0],
          [0.046 * f, base - 0.18, 0.016],
          [0.058 * f, base - 0.31, 0.035],
        ],
        [0.012, 0.022, 0],
      );
  }
  const bladeCarve = new Carve(b.joint);
  bladeCarve.joint.name = "BladeMesh";
  const curve = (v) => -bendDepth * v * v;
  for (let f of [-1, 1])
    for (let j = 0; j < 4; j++) {
      let widths = [-1, -0.8, 0.39, 0.52, 1],
        depth = [0.004, 0.01, 0.006, 0.005, 0];
      bladeCarve.grid(
        1,
        64,
        [0xe1e8e7, 0x58667a, 0xb4c8d0, 0xffffff][j],
        (u, v, i) => {
          const frac = v;
          v = start + v * (1 - start);
          let taper =
              hero === 3
                ? (1 - pow(frac, 2)) * (0.56 + 0.54 * sin(frac * PI))
                : 1 - pow(frac, 32),
            q = i + j;
          return [
            depth[q] * taper * f,
            0.19 + L * v,
            curve(v) +
              W *
                (widths[q] * taper -
                  (hero === 3 ? taper : 1) +
                  taper +
                  (q === 3 ? 0.06 * sin(v * 106) : 0)),
            q === 4 ? 1.9 : 1,
          ];
        },
        j === 3 ? 4 : 3,
        f === 1,
      );
    }
  bladeCarve.finish();
  return sockets(b.finish(), hero);
}
function sockets(sword, hero) {
  const { length, width, curve, start = 0 } = bladeProfiles[hero];
  const tip = group(sword, 0, 0.19 + length, -curve - (hero === 3 ? 0 : width)),
    base = group(
      sword,
      0,
      start ? 0.19 + length * start : 0.2,
      -curve * start * start,
    );
  const grips = [
    group(sword, -0.043, handleY(hero, -1), -0.011),
    group(sword, 0.043, handleY(hero, 1), -0.011),
  ];
  [sword, tip, base, ...grips].forEach(
    (g, i) =>
      (g.name = ["Tsuka", "Tip", "EdgeBase", "GripRear", "GripFront"][i]),
  );
  return { sword, tip, base, grips };
}
const down = V(0, -1, 0),
  _ikDiff = new T.Vector3(),
  _ikAxis = new T.Vector3(),
  _ikPole = new T.Vector3(),
  _ikJoint = new T.Vector3(),
  _ikDir = new T.Vector3();
function bend(a, b, p, end, pole, l, r) {
  _ikDiff.copy(end).sub(p);
  const d = Math.max(0.0001, _ikDiff.length());
  _ikAxis.copy(_ikDiff).divideScalar(d);
  const along = (d * d + l * l - r * r) / (2 * d),
    h = sqrt(Math.max(0, l * l - along * along));
  _ikPole
    .copy(pole)
    .addScaledVector(_ikAxis, -pole.dot(_ikAxis))
    .normalize();
  _ikJoint
    .copy(p)
    .addScaledVector(_ikAxis, along)
    .addScaledVector(_ikPole, h);
  _ikDir.copy(_ikJoint).sub(p);
  a.position.copy(p);
  a.scale.y = _ikDir.length() / l;
  a.quaternion.setFromUnitVectors(down, _ikDir.normalize());
  _ikDir.copy(end).sub(_ikJoint);
  b.position.copy(_ikJoint);
  b.scale.y = _ikDir.length() / r;
  b.quaternion.setFromUnitVectors(down, _ikDir.normalize());
}
// Physics samples the same pose solver without constructing render meshes.
export function warrior(
  scene,
  H,
  bare = false,
  hero = H ? 0 : 1,
  mirror = false,
) {
  costume(hero);
  if (mirror)
    dyes = new Map([
      [silk, 0x322339],
      [navy, 0xf4d797],
      [blue, 0xaa5125],
      [cyan, 0xffda89],
      [ox, 0x19334d],
      [red, 0x2687ad],
      [scarlet, 0x8de9ef],
    ]);
  const root = group(scene),
    id = H ? 0 : 1,
    bodyRig = bare ? { body: group(root), tails: [] } : torso(root, H, hero),
    { body, tails } = bodyRig,
    head = bare ? group(body) : bodyRig.head;
  const rig = skeleton(root, body, head, bodyRig.waist);
  const dummy = () =>
    Object.fromEntries(
      ["thigh", "shin", "foot", "upper", "lower", "pad"].map((k) => [
        k,
        group(root),
      ]),
    );
  const arms = bare
      ? [dummy(), dummy()]
      : [limb(root, H, -1, hero), limb(root, H, 1, hero)],
    { sword, tip, base, grips } = bare
      ? sockets(group(root), hero)
      : forge(root, H, hero);
  const second =
    hero === 2
      ? bare
        ? sockets(group(root), hero)
        : forge(root, H, hero, true)
      : null;
  if (second) {
    grips[0] = second.grips[0];
    grips.forEach((g) => (g.position.y = 0));
  }
  dyes = null;
  // Local keyframes drive each sword independently and feed the same IK targets into collision.

  const contactShadows =
    !bare && texContact
      ? [0, 1].map(() => {
          const m = new T.Mesh(
            contactGeo,
            new T.MeshBasicMaterial({
              map: texContact,
              transparent: true,
              depthWrite: false,
              opacity: 0.72,
            }),
          );
          m.rotation.x = -PI / 2;
          m.renderOrder = 1;
          m.userData.isContactShadow = true;
          root.add(m);
          return m;
        })
      : null;
  const eyeRig = head.getObjectByName("Eyes");
  const bladeMesh = sword.getObjectByName("BladeMesh");
  const bladeMats = [];
  if (bladeMesh) {
    bladeMesh.traverse((o) => {
      if (o.isMesh && o.material && !o.userData.isOutline) {
        o.material = o.material.clone();
        bladeMats.push(o.material);
      }
    });
  }
  const secondBladeMats = [];
  if (second) {
    const sb = second.sword.getObjectByName("BladeMesh");
    if (sb)
      sb.traverse((o) => {
        if (o.isMesh && o.material && !o.userData.isOutline) {
          o.material = o.material.clone();
          secondBladeMats.push(o.material);
        }
      });
  }
  let lastBlood = -1,
    clothFrame = 0;
  let stride = 0;
  function pose(t, s = {}, menu = false, dt = 0) {
    const speed = s.speed || 0;
    stride = s.stride ?? stride + dt * speed * 6;
    const poseData = motion(t, s, H, menu, stride, hero);
    const {
      hip,
      lift = 0,
      spin = 0,
      shift,
      breath,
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
    } = poseData;
    // True Battojutsu sheathing: hide 無心's bare steel blade inside the lacquered scabbard until draw/parry/chiburi!
    if (bladeMesh && hero === 5) {
      const stowed =
        up < 0.035 &&
        !block &&
        !hurt &&
        s.action !== "tsuba" &&
        (!s.victory || s.victory > 0.72);
      bladeMesh.visible = !stowed;
    }
    // Real-time Blood-Stained Blade (血染刀身): deepens on flesh cuts, wipes pure cold-steel clean on Chiburi!
    const blood = Math.max(0, Math.min(1, s.blood || 0));
    if (Math.abs(blood - lastBlood) > 0.01) {
      lastBlood = blood;
      for (const bm of [...bladeMats, ...secondBladeMats]) {
        bm.color.setRGB(1, 1 - blood * 0.62, 1 - blood * 0.68);
        if (bm.emissive)
          bm.emissive.setRGB(blood * 0.24, blood * 0.01, blood * 0.015);
      }
    }
    // Heroic 8.8-head graceful anime swordmaster proportions (slender, elongated legs, noble smaller head)
    const heroScale = [
      [1.03, 0.85, 1.02, 1.04], // 0 赤鬼: tall commanding warlord
      [1.01, 0.84, 0.94, 1.06], // 1 雪月: razor-slender ethereal wandering ronin
      [0.99, 0.84, 0.96, 1.05], // 2 影鴉: lithe agile assassin
      [1.04, 0.83, 0.92, 1.07], // 3 白鶴: tall aristocratic silver lancer
      [1.03, 0.86, 1.03, 1.03], // 4 不動: stately upright temple guardian
      [1.02, 0.84, 0.96, 1.07], // 5 無心: tall Vergil-like iai master
    ][hero] || [1, 1, 1, 1];
    const width = settings["shoulder" + id] * heroScale[2],
      leg = settings["legs" + id] * heroScale[3],
      headSize = settings["head" + id] * heroScale[1];
    const bossMult = s.bossScale || 1;
    root.scale.setScalar(settings["size" + id] * profiles[hero].size * bossMult);
    let rise = (leg - 1) * 0.853 * (1 - dead);
    const spinQ = spin
      ? new T.Quaternion().setFromAxisAngle(V(0, 1, 0), spin)
      : null;
    const anchors = [],
      ankles = [],
      footYaw = [];
    const stance = profiles[hero];
    const turn = poseData.pelvisYaw + spin;
    for (let i = 0; i < 2; i++) {
      const f = i * 2 - 1;
      anchors.push(
        V(
          0.099 * f * cos(turn) + poseData.lateral,
          0,
          shift - 0.099 * f * sin(turn),
        ),
      );
      const ankle = V(
        f * stance.width,
        0.11 + walk * 0.096 * Math.max(0, sin(stride) * f),
        f * stance.stagger + drive * 0.055 - dead * 0.35,
      );
      footYaw.push(
        s.feet && !dead
          ? ankleLocal(s, i, root.scale.x, ankle)
          : f * (f === 1 ? 0.09 : 0.78),
      );
      ankle.y += lift * 0.88;
      ankles.push(ankle);
    }
    const seat = seatHips(anchors, ankles, hip + rise + lift, 0.85 * leg);
    rise = seat - hip - lift;
    const shoulders = rig.solve(
      poseData,
      menu,
      width,
      seat,
      s.hitPart === "頭部",
    );
    head.scale.setScalar(headSize);
    if (eyeRig) {
      const cycle = (t + hero * 0.71) % 4.7;
      const blink = cycle < 0.15 ? Math.sin((Math.PI * cycle) / 0.15) : 0;
      eyeRig.scale.y = (1 - 0.94 * blink) * (1 - 0.1 * pull);
    }
    const sy = sin(s.yaw || 0),
      cy = cos(s.yaw || 0);
    const localFwd = (s.vx || 0) * sy + (s.vz || 0) * cy;
    const localSide = (s.vx || 0) * cy - (s.vz || 0) * sy;
    const whip =
      Math.max(-1.6, Math.min(1.6, -localSide * 0.36)) +
      (drive - pull) * 0.72 +
      (spin ? Math.sin(spin) * 0.75 + 0.45 : 0) +
      dodge * 0.56;
    const drag = Math.max(
      -0.38,
      Math.min(
        0.85,
        localFwd * 0.18 +
          dodge * 0.52 +
          lift * 0.9 +
          (s.stopPlant > 0 ? 0.28 : 0),
      ),
    );
    clothFrame++;
    const recomputeNormals = (clothFrame & 1) === 0 || menu;
    tails.forEach(({ obj, geo, cloak, width = 0.28, len = 1.24, phase = 0, side = 0 }) => {
      const breeze = 0.24 + 0.14 * sin(t * 1.35 + phase);
      obj.rotation.y =
        (menu ? (cloak ? -0.28 : -0.58 + side * 0.24) : side * 0.18) +
        up * 0.44 +
        whip * (cloak ? 0.36 : 0.52);
      let pos = geo.attributes.position;
      for (let j = 0; j <= 26; j++) {
        let v = j / 26,
          taper = cloak ? 1 + 0.62 * v : 1 - 0.55 * v,
          angle =
            (cloak ? 0.06 : 0.55) +
            (cloak ? 0.28 : 0.42) * sin(v * 6.2 - 3.0 * t + phase) +
            whip * 0.35 * v;
        const inertia = v * v;
        const clothWave = sin(v * 7.8 - 3.8 * t + phase) * (cloak ? 0.085 : 0.12) * v;
        const liftFlow = (breeze + Math.max(0, drag) * 0.45) * inertia;
        for (let i = 0; i <= 10; i++) {
          const u = i / 10 - 0.5,
            b = u * width * taper;
          const drapeFold = cloak ? Math.cos(u * PI * 4.0) * 0.038 * v : 0;
          let l =
            v * len * (1 + drag * (cloak ? 0.18 : 0.28)) -
            Math.pow(v, 9) * 0.08 * Math.abs(u + 0.1);
          pos.setXYZ(
            j * 11 + i,
            b * cos(angle) +
              side * 0.12 * v +
              l * (cloak ? 0.14 : 0.22) * Math.sin(2.5 * t - v * 4.2 + phase) +
              whip * (cloak ? 0.34 : 0.46) * inertia,
            b * sin(angle) +
              0.012 * sin(u * 9 + v * 5) -
              l * (cloak ? 0.82 : 0.44) * (1 - liftFlow * (cloak ? 0.58 : 0.72)) +
              l * (cloak ? 0.14 : 0.18) * sin(t * 3.8 - v * 4.8 + phase) +
              clothWave +
              (hurt * 0.22 +
                dodge * (cloak ? 0.18 : 0.28) +
                drive * (cloak ? 0.16 : 0.22)) *
                inertia,
            -l * (cloak ? 0.42 + liftFlow * 0.62 : 0.84 + liftFlow * 0.38) + drapeFold,
          );
        }
      }
      pos.needsUpdate = true;
      if (recomputeNormals) geo.computeVertexNormals();
    });
    grip.y += rise + lift;
    if (second) {
      const left = s.style === "follow" || s.style === "retreat";
      const twin = ["finisher", "special", "sweep", "thrust"].includes(s.style);
      const slash = left ? up : twin ? 0.82 * up : 0;
      const guard = V(-0.42, 0.95 + breath + rise, 0.24).lerp(
        V(-0.18, 1.06 + rise, 0.46),
        block,
      );
      const backup = V(-0.88, -0.34, 0.16).lerp(V(0.58, 0.66, 0.48), block);
      const offAim = V(0, 1, 0).applyQuaternion(q);
      backup.lerp(offAim, slash);
      backup.z += 2 * slash * (1 - slash);
      second.sword.position.copy(guard.lerp(grip, slash));
      second.sword.quaternion.setFromUnitVectors(
        V(0, 1, 0),
        backup.normalize(),
      );
      if (left) {
        grip.lerp(V(0.39, 1.12 + rise, 0.42), up);
        const dir = offAim.lerp(V(0.79, 0.19, 0.57), up);
        dir.z += 2 * up * (1 - up);
        q.setFromUnitVectors(V(0, 1, 0), dir.normalize());
      } else if (twin) {
        second.sword.position.x -= 0.32 * up;
        second.sword.position.y += 0.105 * up;
        second.sword.position.z += 0.06 * drive;
      }
      if (dead) second.sword.position.lerp(V(-0.28, 0.28, 0.43), dead);
      if (spinQ) {
        second.sword.position.applyQuaternion(spinQ);
        second.sword.quaternion.premultiply(spinQ);
      }
      // Draw the free arm behind the turning rib cage, outside the belt.
      const outsideGuard = shoulders[0].clone().add(V(-0.25, -0.2, 0.287));
      second.sword.position.lerp(outsideGuard, up * (1 - slash));
      const v = second.sword.position
        .clone()
        .sub(shoulders[0])
        .clampLength(0, 0.59);
      second.sword.position.copy(shoulders[0]).add(v);
    }
    if (spinQ) {
      grip.applyQuaternion(spinQ);
      q.premultiply(spinQ);
    }
    const ribCentre = shoulders[0].clone().lerp(shoulders[1], 0.5);
    // The arms bend outwards in the chest frame even when the chest turns past the target.
    const chestQ = rig.pelvis.quaternion
      .clone()
      .multiply(rig.spine.quaternion)
      .multiply(rig.chest.quaternion);
    const outside = V(1, 0, 0).applyQuaternion(chestQ);
    const forward = V(0, 0, 1).applyQuaternion(chestQ);
    const offsets = grips.map((g) => g.position.clone().applyQuaternion(q));
    // Project the shared rigid hilt into both arms' reach before solving either elbow.
    // Let both clavicles reach around the ribcage before limiting the hilt.
    for (let i = 0; i < 2; i++) {
      const hand =
        second && i === 0
          ? second.sword.position
          : grip.clone().add(offsets[i]);
      const diff = hand.clone().sub(shoulders[i]);
      const protract = Math.min(
        0.076,
        Math.max(0, diff.length() - 0.54) * 0.53,
      );
      shoulders[i].addScaledVector(diff.normalize(), protract);
    }
    for (let n = 0; n < 12; n++) {
      let adjusted = false;
      for (let i = 0; i < 2; i++) {
        if (second && i === 0) continue;
        const wrist = grip.clone().add(offsets[i]);
        const torso = rig.pelvis.position
          .clone()
          .lerp(ribCentre, Math.max(0, Math.min(1, (wrist.y - seat) / 0.448)));
        const sep = wrist.clone().sub(torso);
        const forwardGap = sep.dot(forward);
        const safe =
          (H ? 0.279 : 0.244) -
          0.78 * Math.abs(sep.dot(outside)) -
          0.56 * Math.max(0, sep.y - 0.1);
        if (forwardGap < safe - 1e-6) {
          grip.addScaledVector(forward, safe - forwardGap);
          adjusted = true;
        }
        const v = grip.clone().add(offsets[i]).sub(shoulders[i]),
          d = v.length();
        if (d > 0.640001) {
          grip.addScaledVector(v, 0.64 / d - 1);
          adjusted = true;
        }
      }
      if (!adjusted) break;
    }
    sword.position.copy(grip);
    sword.quaternion.copy(q);
    sword.updateMatrix();
    for (let i = 0; i < 2; i++) {
      let f = i * 2 - 1,
        { thigh, shin, foot, upper, lower, pad } = arms[i];
      const ankle = ankles[i],
        yaw = footYaw[i];
      foot.position.copy(ankle);
      foot.position.y -= 0.11;
      foot.rotation.y = yaw;
      foot.rotation.x = Math.min(0.22, Math.max(0, foot.position.y) * 1.45);
      if (contactShadows) {
        const cs = contactShadows[i];
        const liftH = Math.max(0, foot.position.y);
        cs.position.set(foot.position.x, 0.006, foot.position.z);
        cs.rotation.z = -yaw;
        cs.scale.setScalar(1 + liftH * 1.4);
        cs.material.opacity = Math.max(0, 0.72 * (1 - liftH * 3.8)) * (1 - dead * 0.65);
      }
      bend(
        thigh,
        shin,
        anchors[i],
        ankle,
        V(sin(yaw) * 0.64 + f * 0.18, 0, 1),
        0.436 * leg,
        0.417 * leg,
      );
      thigh.scale.y *= leg;
      shin.scale.y *= leg;
      thigh.scale.x = shin.scale.x = H ? 0.97 : 0.84;
      thigh.scale.z = shin.scale.z = H ? 0.95 : 0.85;
      const shoulder = shoulders[i],
        hand =
          second && i === 0
            ? grips[0].position
                .clone()
                .applyQuaternion(second.sword.quaternion)
                .add(second.sword.position)
            : offsets[i].add(grip);
      // Dynamic athletic elbow pole: drops tightly on guard/idle, opens naturally during slashes
      bend(
        upper,
        lower,
        shoulder,
        hand,
        outside
          .clone()
          .multiplyScalar(f * (second ? 0.47 : 0.94))
          .add(V(0, -0.87 + 0.18 * pull, -0.21))
          .addScaledVector(forward, 0.11 - 0.15 * block),
        0.329,
        0.321,
      );
      pad.position.copy(shoulder);
      const open = Math.max(0, (lower.position.y - shoulder.y + 0.25) / 0.58);
      pad.position.x += (0.014 + 0.034 * open) * f;
      pad.position.y += 0.046 * open;
      pad.scale.set(1.035, 1.028, 1.01);
      pad.quaternion
        .copy(rig.pelvis.quaternion)
        .multiply(rig.spine.quaternion)
        .multiply(rig.chest.quaternion)
        .slerp(upper.quaternion, 0.44 + 0.19 * open);
    }
    if (actorRef.glbSkin) actorRef.glbSkin.sync(s, dt, t, menu, poseData);
  }
  const actorRef = {
    root,
    id,
    hero,
    body,
    head,
    rig,
    arms,
    sword,
    tip,
    base,
    grips,
    second,
    pose,
    glbSkin: null,
  };
  if (!bare)
    root.traverse((o) => {
      if (
        o.isMesh &&
        !o.userData.isOutline &&
        (!contactShadows || !contactShadows.includes(o))
      ) {
        o.castShadow = true;
        o.receiveShadow = true;
      }
    });
  pose(0);
  return actorRef;
}
