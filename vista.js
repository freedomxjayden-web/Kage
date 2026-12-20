import * as T from "three";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
const { PI, sin, cos } = Math,
  V = (...p) => new T.Vector3(...p);
const sunDir = V(0.392, 0.059, -0.918).normalize();
function sky() {
  const material = new T.ShaderMaterial({
    side: T.BackSide,
    depthWrite: false,
    uniforms: {
      sun: { value: sunDir },
      dim: { value: 1 },
      hour: { value: 0 },
      clock: { value: 0 },
    },
    vertexShader:
      "varying vec3 ray; void main(){ray=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}",
    fragmentShader: `varying vec3 ray;uniform vec3 sun;uniform float dim, hour, clock;
 float hash(vec2 p){return fract(sin(dot(p,vec2(17.13,71.47)))*4391.169);}
 float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);}
 void main(){
 vec3 d=normalize(ray);
 float h=max(d.y,0.),dist=distance(d,sun);
 vec3 sky=mix(vec3(1.23,.241,.06),vec3(.32,.032,.037),smoothstep(.0,.29,h));
 sky=mix(sky,vec3(.031,.024,.087),smoothstep(.24,.74,h));
 sky*=.48+.52*pow(max(0.,dot(d,sun)),2.);
 vec2 uv=d.xz/(h+.075)*2.5+vec2(clock*.014,0.);
 float cloud=noise(uv)*.5+noise(uv*2.3)*.26+noise(uv*5.2)*.16+noise(uv*13.)*.08;
 sky=mix(sky,vec3(.29,.044,.057),smoothstep(.48,.79,cloud)*.68);
 sky+=vec3(.45,.127,.051)*smoothstep(.5,.58,cloud)*(1.-smoothstep(.58,.63,cloud));
 sky+=vec3(.96,.235,.05)*exp(-dist*6.);
 sky+=vec3(2.15,1.24,.54)*(1.-smoothstep(.056,.059,dist));
 if(hour==1.)sky=mix(vec3(.095,.21,.24),vec3(.008,.023,.064),smoothstep(0.,.35,h))*(.35+cloud);
 if(hour==2.)sky=mix(vec3(.84,1.02,1.25),vec3(.15,.29,.57),smoothstep(0.,.53,h))*(.62+cloud*.55);
 if(hour==3.)sky=mix(vec3(.125,.14,.31),vec3(.006,.009,.05),smoothstep(.0,.45,h))*(.38+cloud)+vec3(.79,1.,1.36)*(1.-smoothstep(.06,.061,distance(d,normalize(sun+vec3(-.095,.014,0)))) );
 if(hour==4.)sky=mix(vec3(1.14,.59,.29),vec3(.04,.29,.42),smoothstep(.0,.35,h))*(.6+cloud);
 if(hour==5.)sky=mix(vec3(.94,.105,.018),vec3(.056,.019,.04),smoothstep(0.,.23,h))*(.15+1.65*cloud);
 gl_FragColor=vec4(sky*dim,1.);
 #include <tonemapping_fragment>
 #include <colorspace_fragment>
 }`,
  });
  const mesh = new T.Mesh(new T.SphereGeometry(112, 48, 28), material);
  mesh.renderOrder = -100;
  return mesh;
}
export function pipeline(renderer, scene, camera) {
  renderer.localClippingEnabled = true;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = T.PCFShadowMap;
  renderer.toneMapping = T.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.02;
  const dome = sky(),
    envScene = new T.Scene();
  envScene.add(dome);
  // The same luminous horizon used in the arena is prefiltered once for rough metals.
  const pmrem = new T.PMREMGenerator(renderer);
  const environments = [];
  function reflect(id) {
    if (!environments[id]) {
      const parent = dome.parent;
      dome.position.set(0, 0, 0);
      envScene.add(dome);
      dome.material.uniforms.hour.value = id;
      dome.material.uniforms.dim.value = 1;
      environments[id] = pmrem.fromScene(envScene, 0.015, 0.1, 160, {
        size: 128,
      });
      parent.add(dome);
    }
    return environments[id];
  }
  const env = reflect(0);
  scene.environment = env.texture;
  scene.environmentIntensity = 0.47;

  const back = new T.DirectionalLight(0xffca96, 2.75);
  back.position.set(6, 8, -8);
  back.castShadow = true;
  back.shadow.mapSize.set(1536, 1536);
  Object.assign(back.shadow.camera, {
    left: -8,
    right: 8,
    top: 8,
    bottom: -8,
    near: 0.1,
    far: 29,
  });
  back.shadow.camera.updateProjectionMatrix();
  back.shadow.bias = -0.00028;
  back.shadow.normalBias = 0.012;
  back.shadow.radius = 2;
  scene.add(back);
  const fog = new T.FogExp2(0xc36453, 0.023);
  const hdr = renderer.extensions.has("EXT_color_buffer_float");
  let composer;
  if (hdr) {
    const target = new T.WebGLRenderTarget(1, 1, {
      type: T.HalfFloatType,
      samples: Math.min(renderer.capabilities.maxSamples, 2),
    });
    composer = new EffectComposer(renderer, target);
    composer.addPass(new RenderPass(scene, camera));
    composer.addPass(new UnrealBloomPass(new T.Vector2(1, 1), 0.2, 0.38, 1.2));
    composer.addPass(new OutputPass());
  }
  return {
    dome,
    back,
    composer,
    season(id) {
      scene.environment = reflect(id).texture;
      dome.material.uniforms.hour.value = id;
      back.color.setHex(
        [0xffca96, 0x84bddd, 0xc5daff, 0x839dff, 0xffdc97, 0xff8334][id],
      );
      fog.color.setHex(
        [0xc36453, 0x244451, 0xbfcee4, 0x36345a, 0xd5a276, 0x762920][id],
      );
      fog.density = [0.023, 0.051, 0.041, 0.026, 0.035, 0.045][id];
    },
    resize() {
      if (composer) {
        composer.setPixelRatio(
          Math.min(1.5, renderer.getPixelRatio(), 1750 / innerWidth),
        );
        composer.setSize(innerWidth, innerHeight);
      }
    },
    draw(menu, dt, dim, low = false) {
      if (!menu) dome.material.uniforms.clock.value += dt;
      back.visible = !menu;
      scene.fog = menu ? null : fog;
      dome.material.uniforms.dim.value = dim;
      dome.position.copy(camera.position);
      if (menu || !composer || low) renderer.render(scene, camera);
      else composer.render(dt);
    },
  };
}
// Batch static scenery by material and shape.
export function vista(parent, season = 0) {
  let seed = 93476 + season * 97;
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const clip = new T.Plane();
  const batches = new Map();
  const cube = new T.BoxGeometry(),
    trunk = new T.CylinderGeometry(0.65, 1, 1, 7),
    flame = season === 5 ? new T.ConeGeometry(1, 2.2, 12, 8) : null,
    bambooLeaf = season === 1 ? new T.SphereGeometry(1, 6, 4) : null,
    tuft = new T.IcosahedronGeometry(1, 0),
    blossom = new T.SphereGeometry(1, 7, 5);
  const tmp = new T.Object3D();
  function add(geo, color, x, y, z, w, h, d, rot = 0) {
    tmp.position.set(x, y, z);
    tmp.scale.set(w, h, d);
    if (typeof rot === "number") tmp.rotation.set(0, rot, 0);
    else tmp.quaternion.copy(rot);
    tmp.updateMatrix();
    if (!batches.has(geo)) batches.set(geo, []);
    batches.get(geo).push([tmp.matrix.clone(), new T.Color(color)]);
  }
  const up = V(0, 1, 0);
  function branch(a, b, r, c) {
    const dir = b.clone().sub(a),
      mid = a.clone().lerp(b, 0.5);
    add(
      trunk,
      c,
      mid.x,
      mid.y,
      mid.z,
      r,
      dir.length(),
      r,
      new T.Quaternion().setFromUnitVectors(up, dir.normalize()),
    );
  }
  const dark = 0x251526,
    wood = 0x641c1a,
    roof = 0x211829;
  function pine(x, y, z, h) {
    const lean = (rand() - 0.5) * h * 0.33;
    branch(V(x, y, z), V(x + lean, y + h, z), h * 0.034, dark);
    for (let i = 0; i < 8; i++) {
      const k = i / 8,
        rad = h * (0.34 - k * 0.25),
        a = i * 2.42;
      let origin = V(x + lean * (0.4 + k * 0.57), y + h * (0.4 + k * 0.57), z),
        outer = origin.clone().add(V(rad * cos(a), h * 0.083, rad * sin(a)));
      branch(origin, outer, h * 0.015, dark);
      for (let j = 0; j < 13; j++)
        add(
          tuft,
          season === 2
            ? j % 2
              ? 0xe0eafa
              : 0x445a75
            : j % 2
              ? 0x1d1e2d
              : 0x291b29,
          outer.x + (rand() - 0.5) * rad,
          outer.y + rand() * 0.08 * h,
          outer.z + (rand() - 0.5) * rad,
          rad * 0.58,
          rad * (0.12 + rand() * 0.25),
          rad * 0.56,
          a + j,
        );
    }
  }
  function sakura(x, z) {
    const base = V(x, -2, z),
      fork = V(x * 0.96, 1.3, z);
    branch(base, fork, 0.38, dark);
    function limb(o, l, a, n) {
      const end = o
        .clone()
        .add(V(l * cos(a), l * (0.45 + rand() * 0.56), l * sin(a)));
      branch(o, end, l * 0.098, dark);
      if (n) {
        for (let i = 0; i < 3; i++)
          limb(end, l * 0.62, a + rand() * 2.7 - 1.35, n - 1);
      } else
        for (let i = 0; i < 11; i++)
          add(
            blossom,
            (season === 4
              ? [0xa70d05, 0xe63a06, 0xee8714, 0xd55208]
              : season === 2
                ? [0xeffaff, 0xefefff, 0xc4d6ea, 0xbbccee]
                : [0xbe4147, 0xed8270, 0xea5756, 0xffad91])[i % 4],
            end.x + (rand() - 0.5) * 1.64,
            end.y + rand() * 0.81,
            end.z + (rand() - 0.5) * 1.76,
            0.34 + rand() * 0.55,
            0.19 + rand() * 0.29,
            0.6,
            rand() * PI,
          );
    }
    for (let k = 0; k < 6; k++) limb(fork, 1.75, (k * PI) / 3, 2);
  }
  // A continuous ring of folded ridges and islands, including behind the spawn view.
  for (let layer = 0; layer < 3; layer++) {
    const verts = [],
      indices = [];
    const count = 208,
      r = 26 + layer * 15;
    for (let i = 0; i < count; i++) {
      const a = (i / count) * PI * 2,
        x = sin(a),
        z = cos(a),
        dip = Math.pow(Math.max(0, x * sunDir.x + z * sunDir.z), 31);
      const height =
        (2 +
          layer * 2 +
          sin(5 * a + layer) * 1.68 +
          sin(11 * a) * 1.08 +
          rand() * 1.1) *
        (1 - dip * 0.89);
      for (let j = 0; j < 3; j++) {
        const R = r - (j === 0 ? 7 : j === 1 ? 4 : 0) - rand() * 1.46;
        verts.push(
          x * R,
          j === 0 ? -4 : j === 1 ? height * 0.46 : height,
          z * R,
        );
        if (j !== 2) {
          const q = i * 3 + j,
            t = ((i + 1) % count) * 3 + j;
          indices.push(q, t, q + 1, q + 1, t, t + 1);
        }
      }
    }
    const g = new T.BufferGeometry();
    g.setAttribute("position", new T.Float32BufferAttribute(verts, 3));
    g.setIndex(indices);
    g.computeVertexNormals();
    parent.add(
      new T.Mesh(
        g,
        new T.MeshStandardMaterial({
          color: [0x26162b, 0x38213a, 0x492834][layer],
          flatShading: true,
          side: T.DoubleSide,
        }),
      ),
    );
  }
  for (let i = 0; i < 74; i++) {
    const a = i * 2.39996,
      x = sin(a),
      z = cos(a),
      r = 14 + rand() * 11;
    const h =
      (3 + rand() * 5) *
      (1 - 0.77 * Math.pow(Math.max(0, x * sunDir.x + z * sunDir.z), 12));
    add(tuft, 0x251527, x * r, -2.7, z * r, 4, 2 + rand(), 4, a);
    pine(x * r, -1.6, z * r, h);
  }
  for (let [x, z] of [
    [-7, -6],
    [9, -3],
    [-8, 4],
    [4, 9],
  ])
    if ([0, 2, 4].includes(season)) sakura(x, z);
  // Five storeys with flared roof corners and layered eaves.
  function pagoda(x, z, k) {
    add(cube, dark, x, -1, z, 5 * k, 4 * k, 5 * k);
    for (let j = 0; j < 5; j++) {
      const y = j * 1.47 * k,
        w = (2.84 - j * 0.25) * k;
      add(cube, wood, x, y + 0.58 * k, z, w * 1.1, 1.55 * k, w * 1.1);
      for (let side of [-1, 1]) {
        for (let i = -2; i <= 2; i++) {
          add(
            cube,
            0xffab50,
            x + i * w * 0.17,
            y + 0.64 * k,
            z + side * w * 0.56,
            0.135 * k,
            0.46 * k,
            0.05,
          );
          add(
            cube,
            0xffab50,
            x + side * w * 0.56,
            y + 0.64 * k,
            z + i * w * 0.17,
            0.05,
            0.46 * k,
            0.135 * k,
          );
        }
      }
      const geo = new T.CylinderGeometry(0.26, 1, 1, 4, 1, false, PI / 4);
      const attr = geo.attributes.position;
      for (let i = 0; i < attr.count; i++) {
        const u = attr.getX(i),
          v = attr.getZ(i);
        attr.setY(i, attr.getY(i) + 0.46 * Math.abs(u * v));
      }
      add(geo, roof, x, y + 1.53 * k, z, w * 1.4, 1.19 * k, w * 1.4);
      for (let side of [-1, 1])
        for (let f of [-1, 1])
          branch(
            V(x + side * w * 0.53, y + 1.18 * k, z + f * w * 0.55),
            V(x + side * w * 1.07, y + 1.59 * k, z + f * w * 1.07),
            0.086 * k,
            dark,
          );
    }
    add(trunk, dark, x, 8.62 * k, z, 0.094 * k, 2.54 * k, 0.094 * k);
    for (let k2 = 0; k2 < 6; k2++)
      add(
        trunk,
        roof,
        x,
        (8.12 + k2 * 0.21) * k,
        z,
        0.3 * k,
        0.083 * k,
        0.3 * k,
      );
  }
  pagoda(-2, -21, 0.72);
  pagoda(-18, 6, 0.85);
  pagoda(17, 11, 1.13);
  function gate(a, r) {
    function post(x, y, w, h, d, c) {
      add(
        cube,
        c,
        sin(a) * r + cos(a) * x,
        y,
        cos(a) * r - sin(a) * x,
        w,
        h,
        d,
        a,
      );
    }
    for (let f of [-1, 1]) {
      post(f * 2, 1.05, 0.313, 6.1, 0.313, 0xa62919);
      post(f * 2, -0.38, 0.42, 2.12, 0.42, dark);
      post(f * 2, 3.16, 0.44, 0.13, 0.48, roof);
      for (let j = 0; j < 7; j++)
        post(
          f * (2.3 + j * 0.16),
          4.37 + 0.008 * j * j,
          0.18,
          0.24,
          0.58,
          roof,
        );
    }
    post(0, 3.04, 5.74, 0.195, 0.255, 0x89251b);
    post(0, 4.09, 6.23, 0.33, 0.336, 0xb12c1b);
    post(0, 4.37, 4.66, 0.24, 0.56, roof);
    post(0, 3.58, 0.48, 0.94, 0.23, 0x3b1c23);
  }
  if (season === 1) {
    for (let i = 0; i < 136; i++) {
      const a = i * 2.4,
        r = 8 + rand() * 6,
        x = sin(a) * r,
        z = cos(a) * r,
        h = 5 + rand() * 5,
        lean = rand() - 0.5;
      for (let j = 0; j < 10; j++) {
        const y = -2 + (j * h) / 10,
          xx = x + lean * j * 0.11;
        branch(
          V(xx, y, z),
          V(xx + lean * 0.11, y + h * 0.1, z),
          0.09,
          0x244736,
        );
        add(trunk, 0x769975, xx, y, 0.0 + z, 0.099, 0.048, 0.099);
        if (j > 3)
          for (let l = 0; l < 4; l++) {
            const ang = a + l * 1.55 + rand() * 0.5;
            const q = new T.Quaternion().setFromEuler(
              new T.Euler(0.32 + rand() * 0.28, ang, (rand() - 0.5) * 0.35),
            );
            add(
              bambooLeaf,
              [0x24523a, 0x316b4a, 0x1d4230, 0x3c7d56][l % 4],
              xx + Math.cos(ang) * 0.26,
              y + 0.08 - rand() * 0.06,
              z + Math.sin(ang) * 0.26,
              0.52 + rand() * 0.22,
              0.085 + rand() * 0.05,
              0.18 + rand() * 0.08,
              q,
            );
          }
      }
    }
  }
  if (season === 2) {
    pagoda(3, -14, 1.09);
    gate(3.1, 11);
  }
  if (season === 3 || season === 5) {
    for (let i = 0; i < 32; i++) {
      const a = (PI * i) / 16,
        r = 13,
        x = r * sin(a),
        z = r * cos(a);
      add(cube, 0x302431, x, -1.55, z, 2.68, 4, 1, a);
      add(
        cube,
        season === 5 ? 0x5c211b : 0xb1a59b,
        x,
        1.25,
        z,
        2.68,
        1.76,
        0.74,
        a,
      );
      add(cube, roof, x, 2.2, z, 2.76, 0.25, 1.55, a);
      if (i % 8 === 2) pagoda(x, z, 1.08);
      if (season === 5)
        for (let j = 0; j < 9; j++) {
          const inner = j % 3 === 0;
          add(
            flame,
            inner ? 0xffd268 : j % 2 ? 0xff4511 : 0xff8d24,
            x + (j - 4) * 0.28 * cos(a) + (inner ? 0.06 : 0.18) * sin(a),
            inner ? 2.85 : 3.22,
            z - (j - 4) * 0.28 * sin(a) + (inner ? 0.06 : 0.18) * cos(a),
            inner ? 0.26 : 0.44 + rand() * 0.18,
            inner ? 0.72 + rand() * 0.45 : 1.05 + rand() * 0.85,
            inner ? 0.26 : 0.44 + rand() * 0.18,
            a + rand() * 1.4,
          );
        }
      for (let j = -1; j <= 1; j++)
        add(
          cube,
          0x341e23,
          x + 0.55 * j * cos(a) - 0.41 * sin(a),
          1.28,
          z - 0.55 * j * sin(a) - 0.41 * cos(a),
          0.1,
          0.53,
          0.065,
          a,
        );
    }
  }
  if (season === 4) {
    // 秋楓庭園: lush maple ring + carved stone lanterns instead of shrine torii
    for (let i = 0; i < 9; i++) sakura(11 * sin(i * 0.69), 11 * cos(i * 0.69));
    for (let i = 0; i < 8; i++) {
      const a = (i * PI) / 4 + 0.2,
        r = 9.2,
        lx = sin(a) * r,
        lz = cos(a) * r;
      add(cube, 0x625a5c, lx, -0.35, lz, 0.44, 1.3, 0.44, a);
      add(cube, 0x766e70, lx, 0.55, lz, 0.72, 0.18, 0.72, a);
      add(cube, 0xffbf58, lx, 0.88, lz, 0.4, 0.46, 0.4, a);
      add(cube, 0x564e52, lx, 1.24, lz, 0.88, 0.2, 0.88, a);
    }
  }
  if (!season) gate(2.75, 15.8);
  if (season !== 4) gate(-0.3, 13.3);
  for (const [geometry, items] of batches) {
    const isSoft =
      geometry === blossom || geometry === bambooLeaf || geometry === flame;
    const mesh = new T.InstancedMesh(
      geometry,
      new T.MeshStandardMaterial({
        roughness: isSoft ? 0.72 : 0.86,
        flatShading: !isSoft,
        clippingPlanes: [clip],
      }),
      items.length,
    );
    items.forEach(([matrix, col], i) => {
      mesh.setMatrixAt(i, matrix);
      mesh.setColorAt(i, col);
    });
    if (geometry === flame) {
      const m = mesh.material,
        pulse = (m.userData.wind = { value: 0 });
      m.emissive.setHex(0xfe3806);
      m.emissiveIntensity = 1.65;
      m.onBeforeCompile = (shader) => {
        shader.uniforms.uFire = pulse;
        shader.vertexShader =
          "uniform float uFire;\n" +
          shader.vertexShader.replace(
            "#include <begin_vertex>",
            `#include <begin_vertex>
         float k=(position.y+1.)*.5;
         float phase=instanceMatrix[3].x*7.+instanceMatrix[3].z*3.+uFire*8.;
         transformed.x+=k*(.65*sin(phase-3.*k)+.4*sin(1.6*phase-6.*k));
         transformed.y+=k*(.36*sin(phase)+.21*cos(phase*1.7));`,
          );
        shader.fragmentShader = shader.fragmentShader.replace(
          "#include <emissivemap_fragment>",
          "#include <emissivemap_fragment>\n totalEmissiveRadiance*=vColor.rgb*vec3(1.,5.,1.);",
        );
      };
    }
    if (geometry === blossom || geometry === bambooLeaf || geometry === tuft) {
      const wind = (mesh.material.userData.wind = { value: 0 });
      mesh.material.onBeforeCompile = (shader) => {
        shader.uniforms.breeze = wind;
        shader.vertexShader =
          "uniform float breeze;\n" +
          shader.vertexShader.replace(
            "#include <begin_vertex>",
            "#include <begin_vertex>\n transformed.x+=.045*sin(breeze*1.8+instanceMatrix[3].x*.73+position.y);",
          );
      };
    }
    parent.add(mesh);
  }
  const lake = new T.Mesh(
    new T.CircleGeometry(55, 96),
    new T.MeshStandardMaterial({
      color: 0x56374b,
      metalness: 0.52,
      roughness: 0.19,
    }),
  );
  lake.rotation.x = -PI / 2;
  lake.position.y = -1.81;
  parent.add(lake);
  let clock = 0;
  return (cam, players, dt) => {
    clock += dt;
    lake.material.roughness = 0.19 + 0.036 * sin(clock * 2);
    for (const child of parent.children)
      if (child.material?.userData.wind)
        child.material.userData.wind.value = clock;
    cam.getWorldDirection(clip.normal);
    clip.normal.y = 0;
    clip.normal.normalize();
    clip.constant =
      2.35 -
      Math.min(
        ...players.map((f) => f.x * clip.normal.x + f.z * clip.normal.z),
      );
  };
}
