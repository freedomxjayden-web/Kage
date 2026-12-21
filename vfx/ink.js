import * as T from "three";
import atlas from "../art/ink/brush.png?inline";

// Same brush across all eight schools, fundamentally different pen movements.
// Offset, inclination, stroke width, aspect, pigment and delay in seconds.
const strokes = [
  [
    [-0.18, -0.86, 3.6, 0.62, 0x200e0d, 0],
    [0.1, -0.84, 3.1, 0.21, 0x932317, 0.052],
  ],
  [
    [0, 0.4, 3.2, 0.48, 0x1c2d40, 0],
    [0.17, 0.55, 2.8, 0.14, 0xdce9f5, 0.063],
  ],
  [
    [0.1, 0.91, 2.8, 0.35, 0x14111a, 0],
    [-0.16, -0.87, 2.9, 0.37, 0x17131d, 0.047],
    [0.2, 0.24, 3, 0.24, 0x312936, 0.095],
  ],
  [
    [0, 0.05, 4.25, 0.25, 0x293546, 0],
    [0.09, 0.02, 4.4, 0.12, 0xffffff, 0.036],
  ],
  [
    [-0.32, -0.13, 4.1, 0.89, 0x231e16, 0],
    [-0.21, 0.17, 3.9, 0.28, 0xc4984a, 0.08],
  ],
  [
    [0, 0.095, 4.7, 0.075, 0xfafaff, 0],
    [-0.06, 0.095, 4.3, 0.33, 0x090b13, 0.126],
  ],
  [
    [0.06, -0.66, 3.7, 0.5, 0x141320, 0],
    [-0.07, 0.76, 3.3, 0.51, 0x182331, 0.087],
  ],
  [
    [0, 1.32, 3.8, 0.93, 0x230e13, 0],
    [-0.26, -0.41, 4.7, 0.65, 0x8a1610, 0.065],
  ],
];
function hankoTex() {
  const c = document.createElement("canvas");
  c.width = c.height = 256;
  const g = c.getContext("2d");
  // Traditional Ukiyo-e carved vermilion Hanko seal stamp (刃影・一刀)
  g.strokeStyle = "#d9241c";
  g.lineWidth = 14;
  g.strokeRect(22, 22, 212, 212);
  g.fillStyle = "rgba(217, 36, 28, 0.92)";
  g.fillRect(36, 36, 184, 184);
  g.globalCompositeOperation = "destination-out";
  g.font = "900 84px serif";
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.fillText("斬", 128, 128);
  // Woodblock carved ink wear grain
  for (let i = 0; i < 60; i++) {
    g.fillRect(
      20 + ((i * 47) % 216),
      20 + ((i * 83) % 216),
      3 + (i % 5),
      2 + (i % 4),
    );
  }
  return new T.CanvasTexture(c);
}

export function calligraphy(group, camera) {
  const map = new T.TextureLoader().load(atlas);
  const sealMesh = new T.Mesh(
    new T.PlaneGeometry(0.72, 0.72),
    new T.MeshBasicMaterial({
      map: hankoTex(),
      transparent: true,
      depthWrite: false,
      toneMapped: false,
      opacity: 0,
    }),
  );
  sealMesh.visible = false;
  sealMesh.renderOrder = 4;
  group.add(sealMesh);
  let sealAge = 0,
    sealDur = 0;
  const pool = Array.from({ length: 12 }, () => {
    const g = new T.PlaneGeometry(1, 1);
    const m = new T.MeshBasicMaterial({
      map,
      transparent: true,
      depthWrite: false,
      toneMapped: false,
    });
    const mesh = new T.Mesh(g, m);
    mesh.visible = false;
    mesh.renderOrder = 3;
    group.add(mesh);
    return { mesh, age: 0, time: 0 };
  });
  let serial = 0;
  const splat = (at, dy, angle, w, h, color, delay = 0, blood = false) => {
    const cell = (blood ? 12 : 0) + (serial % (blood ? 4 : 12)),
      entry = pool[serial++ % pool.length];
    const { mesh } = entry,
      uv = mesh.geometry.attributes.uv;
    for (let i = 0; i < 4; i++)
      uv.setXY(
        i,
        ((cell % 4) + (i % 2)) * 0.25,
        (4 - (cell >> 2) - (i >> 1)) * 0.25,
      );
    uv.needsUpdate = true;
    mesh.material.color.setHex(color);
    mesh.position.copy(at);
    mesh.position.lerp(camera.position, blood ? 0.028 : 0.095);
    mesh.position.y += dy;
    mesh.quaternion.copy(camera.quaternion);
    mesh.rotateZ(angle);
    mesh.visible = false;
    Object.assign(entry, {
      w,
      h,
      time: blood ? 0.155 : w > 2.4 ? 0.46 : 0.22,
      age: -delay,
      blood,
    });
  };
  return {
    impact(at, actor, blood = false) {
      const a = new T.Vector3(),
        b = new T.Vector3();
      actor?.glbSkin?.getBladePoints?.(a, b);
      a.project(camera);
      b.project(camera);
      let angle = Math.atan2(b.y - a.y, (b.x - a.x) * camera.aspect);
      if (Math.cos(angle) < 0) angle += Math.PI;
      if (blood) splat(at, 0, angle, 1.18, 0.5, 0x7e1011, 0, true);
      else {
        splat(at, 0, angle, 1.9, 0.42, 0x120f15);
        splat(at, 0.025, angle + 0.08, 1.46, 0.105, 0xffdc94, 0.018);
      }
    },
    finish(at, id) {
      for (const row of strokes[id] || strokes[0]) splat(at, ...row);
    },
    seal(at) {
      sealMesh.position.copy(at);
      sealMesh.position.lerp(camera.position, 0.16);
      sealMesh.position.y += 0.58;
      sealMesh.quaternion.copy(camera.quaternion);
      sealMesh.rotateZ(-0.14);
      sealMesh.visible = true;
      sealAge = 0;
      sealDur = 0.62;
    },
    reset() {
      sealDur = 0;
      sealMesh.visible = false;
      for (const e of pool) {
        e.time = 0;
        e.mesh.visible = false;
      }
    },
    update(dt) {
      if (sealDur > 0) {
        sealAge += dt;
        const su = sealAge / sealDur;
        if (su >= 1) {
          sealDur = 0;
          sealMesh.visible = false;
        } else {
          const punch = su < 0.12 ? 1.55 - 0.55 * (su / 0.12) : 1.0;
          sealMesh.scale.setScalar(punch);
          sealMesh.material.opacity = (su < 0.7 ? 0.94 : 0.94 * (1 - (su - 0.7) / 0.3));
        }
      }
      for (const e of pool) {
        if (!e.time) continue;
        const u = (e.age += dt) / e.time;
        const m = e.mesh;
        m.visible = u >= 0 && u < 1;
        if (u >= 1) e.time = 0;
        if (!m.visible) continue;
        const f = 1 - (1 - u) ** 5;
        m.scale.set(e.w * (0.52 + 0.48 * f), e.h * (0.88 + 0.76 * f), 1);
        m.material.opacity = (e.blood ? 0.86 : 0.97) * (1 - u * u * u);
        if (e.blood) m.position.y -= dt * u * 0.83;
      }
    },
  };
}
