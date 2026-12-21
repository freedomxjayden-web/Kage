import * as T from "three";

// Brush-washed ridges: fade into paper at the foot, retain broken dry edges.
export function ridge(g, layer, season) {
  const pigments = [
    [0x382338, 0xa45249, 0xe39569],
    [0x12202a, 0x39555a, 0x648481],
    [0x53677a, 0x9cabb3, 0xd6dce0],
    [0x15203c, 0x344969, 0x627999],
    [0x422637, 0x965043, 0xe6ae74],
    [0x251421, 0x64252a, 0xb74629],
  ][season];
  const a = g.attributes.position,
    colors = [];
  const ink = new T.Color(pigments[layer]),
    mist = new T.Color(pigments[Math.min(layer + 1, 2)]);
  for (let i = 0; i < a.count; i++) {
    const t = i % 3;
    const shade = ink.clone().lerp(mist, [0.94, 0.64, 0.08][t]);
    shade.multiplyScalar(0.96 + 0.04 * Math.sin(i * 12.3));
    colors.push(shade.r, shade.g, shade.b);
  }
  g.setAttribute("color", new T.Float32BufferAttribute(colors, 3));
  return new T.Mesh(
    g,
    new T.MeshBasicMaterial({ vertexColors: true, side: T.DoubleSide }),
  );
}

// A single indexed mesh, with translucent silvery spikelets shaped by vertex
// colour. Wind is continuous in world space, the base of every stem is pinned.
export function susuki(parent, rand, clip) {
  const xyz = [],
    colors = [],
    index = [],
    wind = [];
  const stem = new T.Color(0x4d576e),
    tip = new T.Color(0xb4bbc6);
  for (let i = 0; i < 4400; i++) {
    const r = 6.75 + rand() ** 1.4 * 9,
      phi = i * 2.39996;
    const x = Math.sin(phi) * r,
      z = Math.cos(phi) * r,
      h = 0.58 + rand() * 0.96 + 0.19 * Math.sin(x + z);
    const a = rand() * 6.28,
      dx = Math.cos(a),
      dz = Math.sin(a);
    const origin = xyz.length / 3;
    for (const [j, t] of [0, 0.48, 0.75, 0.81, 0.91, 1].entries()) {
      const width = [0.014, 0.012, 0.006, 0.021, 0.015, 0.001][j];
      const c = stem
        .clone()
        .lerp(tip, j > 2 ? 0.93 : t * 0.65)
        .multiplyScalar(0.63 + 0.4 * rand());
      for (const side of [-1, 1]) {
        xyz.push(
          x + 0.28 * t * t + side * width * dx,
          h * t - 0.25,
          z + 0.16 * t * dz + side * width * dz,
        );
        colors.push(c.r, c.g, c.b);
        wind.push(t * t);
      }
      if (j) {
        const k = origin + j * 2;
        index.push(k - 2, k - 1, k, k, k - 1, k + 1);
      }
    }
  }
  const g = new T.BufferGeometry();
  for (const [name, data, n] of [
    ["position", xyz, 3],
    ["color", colors, 3],
    ["bend", wind, 1],
  ])
    g.setAttribute(name, new T.Float32BufferAttribute(data, n));
  g.setIndex(index);
  const mat = new T.MeshBasicMaterial({
    vertexColors: true,
    side: T.DoubleSide,
    clippingPlanes: [clip],
  });
  mat.userData.wind = { value: 0 };
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.gust = mat.userData.wind;
    shader.vertexShader =
      "uniform float gust; attribute float bend;\n" +
      shader.vertexShader.replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
    transformed.x+=bend*(.24*sin(position.x*.9+position.z*.73-gust*1.85)+.105*sin(position.z*2.2-gust*3.7));`,
      );
  };
  parent.add(new T.Mesh(g, mat));
}
