import {ridge,susuki} from "./environments/landscape.js";
import * as T from "three";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { ShaderPass } from "three/addons/postprocessing/ShaderPass.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import { RGBELoader } from "three/addons/loaders/RGBELoader.js";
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
      bloodMoon: { value: 0 },
    },
    vertexShader:
      "varying vec3 ray; void main(){ray=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}",
    fragmentShader: `varying vec3 ray;uniform vec3 sun;uniform float dim, hour, clock, bloodMoon;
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
 if(hour==3.)sky=mix(vec3(.125,.14,.31),vec3(.006,.009,.05),smoothstep(.0,.45,h))*(.38+cloud)+vec3(.79,1.,1.36)*(1.-smoothstep(.092,.094,distance(d,normalize(sun+vec3(-.03,.052,0)))) );
 if(hour==4.)sky=mix(vec3(1.14,.59,.29),vec3(.04,.29,.42),smoothstep(.0,.35,h))*(.6+cloud);
 if(hour==5.)sky=mix(vec3(.94,.105,.018),vec3(.056,.019,.04),smoothstep(0.,.23,h))*(.15+1.65*cloud);
 if(bloodMoon > 0.01){
   vec3 bSky = mix(vec3(.78,.028,.032), vec3(.038,.006,.02), smoothstep(0.,.42,h)) * (.25 + 1.35 * cloud);
   float md = distance(d, normalize(sun + vec3(-.06, .08, 0.)));
   bSky += vec3(2.05, .09, .06) * (1. - smoothstep(.072, .086, md)) + vec3(.92,.04,.03) * exp(-md * 7.);
   sky = mix(sky, bSky, bloodMoon);
 }
 float paper=(hash(floor(gl_FragCoord.xy))-.5)*.016;
 float wash=exp(-h*11.)*(.6+.4*cloud);
 sky=mix(sky,vec3(dot(sky,vec3(.22,.67,.11))),.13)+wash*vec3(.11,.09,.07)+paper;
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
  scene.environmentIntensity = 0.65;

  // Load real Poly Haven HDRI asynchronously for true AAA metallic/lacquer PBR specular reflections!
  let hdriEnv = null;
  try {
    if (globalThis.__KAGE_ENV__ || typeof location === "undefined" || location.protocol !== "file:") {
      new RGBELoader().load(
        globalThis.__KAGE_ENV__ || "./hdri/samurai_env.hdr",
        (tex) => {
          tex.mapping = T.EquirectangularReflectionMapping;
          hdriEnv = pmrem.fromEquirectangular(tex).texture;
          tex.dispose();
          scene.environment = hdriEnv;
          scene.environmentIntensity = 0.88;
        },
        undefined,
        () => {},
      );
    }
  } catch {}

  const back = new T.DirectionalLight(0xffca96, 3.1);
  back.position.set(6, 8, -8);
  back.castShadow = true;
  back.shadow.mapSize.set(2048, 2048);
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
  const fog = new T.FogExp2(0xc36453, 0.025);
  // Subtle atmospheric volumetric mist veil & sun/moon god-ray depth layer behind arena
  const mistMat = new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: T.DoubleSide,
    uniforms: {
      uTime: { value: 0 },
      uColor: { value: new T.Color(0xd87a56) },
      uGlow: { value: new T.Color(0xffcfa0) },
      uOpacity: { value: 0.24 },
    },
    vertexShader:
      "varying vec2 vUv; void main(){vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}",
    fragmentShader: `varying vec2 vUv; uniform float uTime, uOpacity; uniform vec3 uColor, uGlow;
      float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
      float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);}
      void main(){
        float n = noise(vec2(vUv.x*4.5 + uTime*0.08, vUv.y*2.8))*0.6 + noise(vec2(vUv.x*9.5 - uTime*0.14, vUv.y*5.2))*0.4;
        float low = smoothstep(0.95, 0.05, vUv.y) * smoothstep(0.0, 0.16, vUv.y);
        float edge = smoothstep(0.0, 0.18, vUv.x) * smoothstep(1.0, 0.82, vUv.x);
        float ray = pow(max(0.0, 1.0 - abs(vUv.x - 0.52)*2.4), 2.5) * smoothstep(0.0, 0.7, vUv.y) * (0.45 + 0.55*noise(vec2(vUv.x*14.0, uTime*0.05)));
        vec3 col = mix(uColor, uGlow, clamp(ray*1.4, 0.0, 1.0));
        float a = (low * n * 0.72 + ray * 0.36) * edge * uOpacity;
        gl_FragColor = vec4(col, a);
      }`,
  });
  const mistVeil = new T.Mesh(new T.PlaneGeometry(36, 12), mistMat);
  mistVeil.position.set(0, 4.2, -9.5);
  mistVeil.renderOrder = -2;
  scene.add(mistVeil);
  // Dynamic environmental accent light (fire flicker / lightning flash / lantern breath)
  const envLight = new T.PointLight(0xff7426, 0, 26, 1.3);
  envLight.position.set(0, 2.2, -5.5);
  scene.add(envLight);
  let activeSeason = 0,
    envClock = 0,
    lightningTimer = 4.5,
    lightningFlash = 0;

  const cinemaShader = {
    uniforms: {
      tDiffuse: { value: null },
      uTime: { value: 0 },
      uChroma: { value: 0 },
      uKill: { value: 0 },
      uInkWorld: { value: 0 },
      uGrain: { value: 0.022 },
      uEnabled: { value: 1 },
    },
    vertexShader:
      "varying vec2 vUv; void main(){vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}",
    fragmentShader: `uniform sampler2D tDiffuse;
      uniform float uTime, uChroma, uKill, uInkWorld, uGrain, uEnabled;
      varying vec2 vUv;
      float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
      void main(){
        vec2 c = vUv - 0.5;
        float dist = length(c);
        vec2 off = c * uChroma * (0.6 + dist * 1.4) * uEnabled;
        vec3 col = vec3(
          texture2D(tDiffuse, vUv + off).r,
          texture2D(tDiffuse, vUv).g,
          texture2D(tDiffuse, vUv - off).b
        );
        if(uEnabled > 0.5){
          float luma = dot(col, vec3(0.299, 0.587, 0.114));
          vec3 graded = mix(col * vec3(0.92, 0.95, 1.06), col * vec3(1.07, 1.01, 0.94), smoothstep(0.14, 0.80, luma));
          col = mix(col, graded * (0.90 + 0.22 * smoothstep(0.06, 0.90, luma)), 0.65);
          // Subtle cinematic vignette focusing eye on the duelists
          col *= 1.0 - dist * dist * 0.38;
          float g = (hash(vUv * 540.0 + fract(uTime * 17.3)) - 0.5) * uGrain;
          col += g;
          if(uInkWorld > 0.01){
            // Ukiyo-e Sumi-e Ultimate World: high-contrast black-and-white parchment with vermilion & gold highlights preserved!
            float inkVal = smoothstep(0.14, 0.76, luma);
            vec3 sumi = mix(vec3(0.04, 0.035, 0.045), vec3(0.94, 0.90, 0.83), inkVal);
            float redPop = smoothstep(0.12, 0.36, col.r - max(col.g, col.b) * 0.72);
            float goldPop = smoothstep(0.22, 0.52, min(col.r, col.g) - col.b * 0.85);
            vec3 ukiyo = mix(sumi, col * 1.35, clamp(redPop * 0.92 + goldPop * 0.75, 0.0, 1.0));
            col = mix(col, ukiyo, uInkWorld);
          }
          if(uKill > 0.01){
            float bw = smoothstep(0.16, 0.78, dot(col, vec3(0.3, 0.59, 0.11)));
            col = mix(col, vec3(bw * 1.25), uKill);
          }
        }
        gl_FragColor = vec4(max(col, 0.0), 1.0);
      }`,
  };

  const hdr = renderer.extensions.has("EXT_color_buffer_float");
  let composer, cinemaPass;
  if (hdr) {
    const target = new T.WebGLRenderTarget(1, 1, {
      type: T.HalfFloatType,
      samples: Math.min(renderer.capabilities.maxSamples, 2),
    });
    composer = new EffectComposer(renderer, target);
    composer.addPass(new RenderPass(scene, camera));
    composer.addPass(new UnrealBloomPass(new T.Vector2(1, 1), 0.19, 0.42, 1.12));
    cinemaPass = new ShaderPass(cinemaShader);
    composer.addPass(cinemaPass);
    composer.addPass(new OutputPass());
  }
  let chromaPulse = 0,
    killPulse = 0,
    inkWorldPulse = 0,
    bloodMoonGoal = 0,
    bloodMoonCur = 0,
    onThunder = null;
  return {
    dome,
    back,
    composer,
    setThunder(fn) {
      onThunder = fn;
    },
    setBloodMoon(on) {
      bloodMoonGoal = on ? 1 : 0;
      if (!on) {
        bloodMoonCur = 0;
        dome.material.uniforms.bloodMoon.value = 0;
      }
    },
    pulse(chroma = 0, kill = 0) {
      chromaPulse = Math.max(chromaPulse, chroma);
      killPulse = Math.max(killPulse, kill);
    },
    inkWorld(dur = 0.62) {
      inkWorldPulse = Math.max(inkWorldPulse, dur);
    },
    season(id) {
      activeSeason = id;
      scene.environment = hdriEnv || reflect(id).texture;
      scene.environmentIntensity = hdriEnv
        ? [0.52, 0.48, 0.5, 0.5, 0.52, 0.54][id] ?? 0.52
        : 0.5;
      dome.material.uniforms.hour.value = id;
      back.color.setHex(
        [0xffca96, 0x84bddd, 0xc5daff, 0x839dff, 0xffdc97, 0xff8334][id],
      );
      fog.color.setHex(
        [0xc36453, 0x244451, 0xbfcee4, 0x36345a, 0xd5a276, 0x762920][id],
      );
      fog.density = [0.023, 0.051, 0.041, 0.026, 0.035, 0.045][id];
      mistMat.uniforms.uColor.value.setHex([0xcf6a4f, 0x2a4e5e, 0xc8daf0, 0x383a68, 0xd8a272, 0x862b1c][id]);
      mistMat.uniforms.uGlow.value.setHex([0xffd39c, 0x8ac4e6, 0xe8f4ff, 0xa8beff, 0xffe4a8, 0xff7828][id]);
      mistMat.uniforms.uOpacity.value = [0.24, 0.30, 0.26, 0.25, 0.24, 0.28][id];
      lightningTimer = 3.5 + Math.random() * 5;
      lightningFlash = 0;
    },
    resize() {
      if (composer) {
        composer.setPixelRatio(
          Math.min(1.5, renderer.getPixelRatio(), 1750 / innerWidth),
        );
        composer.setSize(innerWidth, innerHeight);
      }
    },
    draw(menu, dt, dim, low = false, filmOn = true, kurosawa = false) {
      envClock += dt;
      if (!menu) {
        dome.material.uniforms.clock.value += dt;
        bloodMoonCur += (bloodMoonGoal - bloodMoonCur) * Math.min(1, dt * 2.4);
        dome.material.uniforms.bloodMoon.value = bloodMoonCur;
        if (bloodMoonCur > 0.05) {
          fog.color.lerp(new T.Color(0x520a0d), dt * 2.2);
          back.color.lerp(new T.Color(0xff3822), dt * 2.2);
        }
      }
      back.visible = !menu;
      mistVeil.visible = !menu;
      mistMat.uniforms.uTime.value = envClock;
      scene.fog = menu ? null : fog;
      dome.material.uniforms.dim.value = dim;
      dome.position.copy(camera.position);
      if (menu) {
        if (hdriEnv) scene.environmentIntensity = 0.88;
        envLight.intensity = 0;
      } else if (activeSeason === 5) {
        const flick =
          0.72 +
          0.28 * sin(envClock * 11.4) * cos(envClock * 6.7) +
          0.14 * sin(envClock * 23.1);
        envLight.color.setHex(0xff5e18);
        envLight.position.set(sin(envClock * 1.9) * 2.5, 1.4, -4.8);
        envLight.intensity = 6.2 * flick;
      } else if (activeSeason === 1) {
        lightningTimer -= dt;
        if (lightningTimer <= 0) {
          lightningTimer = 7.5 + Math.random() * 8.5;
          lightningFlash = 1;
          onThunder?.();
        }
        if (lightningFlash > 0) {
          lightningFlash = Math.max(0, lightningFlash - dt * 4.2);
          const bolt =
            lightningFlash > 0.65 ||
            (lightningFlash > 0.25 && lightningFlash < 0.42)
              ? 1
              : 0.2;
          envLight.color.setHex(0xd4ecff);
          envLight.position.set(-4, 9, -8);
          envLight.intensity = 22 * lightningFlash * bolt;
        } else {
          envLight.intensity = 0;
        }
      } else if (activeSeason === 3) {
        envLight.color.setHex(0xff9a44);
        envLight.position.set(0, 1.8, -5.2);
        envLight.intensity = 2.6 + 0.65 * sin(envClock * 8.3);
      } else if (activeSeason === 0 || activeSeason === 4) {
        envLight.color.setHex(0xffa64d);
        envLight.position.set(0, 1.6, -5.0);
        envLight.intensity = 1.65 + 0.35 * sin(envClock * 3.8);
      } else {
        envLight.color.setHex(0xa8d4ff);
        envLight.position.set(0, 1.2, 4.5);
        envLight.intensity = 1.45;
      }
      chromaPulse = Math.max(0, chromaPulse - dt * 5.8);
      killPulse = Math.max(0, killPulse - dt * 9.5);
      inkWorldPulse = Math.max(0, inkWorldPulse - dt);
      if (cinemaPass) {
        cinemaPass.uniforms.uTime.value = envClock;
        cinemaPass.uniforms.uChroma.value = chromaPulse * 0.0088;
        cinemaPass.uniforms.uKill.value = killPulse;
        cinemaPass.uniforms.uInkWorld.value = Math.min(1, inkWorldPulse / 0.16);
        cinemaPass.uniforms.uGrain.value = kurosawa ? 0.058 : 0.022;
        cinemaPass.uniforms.uEnabled.value = filmOn ? 1 : 0;
      }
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
    // Razor-thin lanceolate bamboo leaf cluster geometry (replaces goofy rugby-ball spheres!)
    bambooLeaf = (() => {
      if (season !== 1) return null;
      const g = new T.BufferGeometry();
      const verts = [];
      for (let b = 0; b < 3; b++) {
        const ang = (b - 1) * 0.42,
          ca = cos(ang),
          sa = sin(ang),
          len = b === 1 ? 1.0 : 0.78;
        const pts = [
          [0, 0, 0],
          [-0.09, 0.015, 0.34 * len],
          [0.09, 0.015, 0.34 * len],
          [0, -0.04, 1.0 * len],
        ].map(([x, y, z]) => [x * ca - z * sa, y, x * sa + z * ca]);
        verts.push(
          ...pts[0],
          ...pts[1],
          ...pts[2],
          ...pts[1],
          ...pts[3],
          ...pts[2],
        );
      }
      g.setAttribute("position", new T.Float32BufferAttribute(verts, 3));
      g.computeVertexNormals();
      return g;
    })(),
    tuft = new T.IcosahedronGeometry(1, 0),
    // Layered star-fan foliage cluster (replaces balloon spheres on autumn maple & sakura trees!)
    blossom = (() => {
      const g = new T.CircleGeometry(1, 7);
      g.rotateX(-PI / 2);
      const pos = g.attributes.position;
      for (let i = 1; i < pos.count; i++) {
        const x = pos.getX(i),
          z = pos.getZ(i),
          k = i % 2 ? 1.08 : 0.68;
        pos.setXYZ(
          i,
          x * k,
          (i % 2 ? 0.14 : -0.1) + 0.08 * sin(i * 2.1),
          z * k,
        );
      }
      g.computeVertexNormals();
      return g;
    })(),
    bannerGeo = [0, 2, 5].includes(season)
      ? new T.PlaneGeometry(0.62, 2.35, 2, 12)
      : null;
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
    const count = 512,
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
          rand() * .46) *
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
    parent.add(ridge(g,layer,season));
  }
  if(season===3)susuki(parent,rand,clip);
  for (let i = 0; i < (season===3?14:season===2?39:56); i++) {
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
  if(season!==3)pagoda(-2, -21, 0.72);
  if(season!==1)pagoda(-18, 6, 0.85);
  if(season!==2)pagoda(17, 11, season===3?.72:1.13);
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
          for (let l = 0; l < 5; l++) {
            const ang = a + l * 1.26 + rand() * 0.45;
            const q = new T.Quaternion().setFromEuler(
              new T.Euler(0.24 + rand() * 0.34, ang, (rand() - 0.5) * 0.42),
            );
            add(
              bambooLeaf,
              [0x1d4731, 0x2b6343, 0x163826, 0x397a53][l % 4],
              xx + Math.cos(ang) * 0.12,
              y + 0.06,
              z + Math.sin(ang) * 0.12,
              0.75 + rand() * 0.42,
              0.75 + rand() * 0.35,
              0.82 + rand() * 0.45,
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
  if (season === 5) {
    for (let i = 0; i < 32; i++) {
      const a = (PI * i) / 16,
        r = 13,
        x = r * sin(a),
        z = r * cos(a);
      if(i%5===1){
        branch(V(x,-1,z),V(x+1,3+rand(),z-1),.26,0x261923);
        branch(V(x+2,-1,z),V(x-.9,1,z),.14,0x281921);continue;
      }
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
      add(cube, roof, x, 2.2, z, 2.76, 0.25, .77, a);
      if (i % 8 === 2) pagoda(x, z, 1.08);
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
  // Fluttering Shrine Nobori / Snow Prayer Banners / Torn War Flags flanking the arena (keep center sun/torii sightline clear!)
  if (bannerGeo) {
    const bCol = season === 0 ? 0x9c2019 : season === 2 ? 0xc8d8ea : 0x3b1210;
    for (let i = 0; i < 8; i++) {
      const a = (i * PI) / 4 + 0.18,
        r = 8.4,
        bx = sin(a) * r,
        bz = cos(a) * r;
      if (Math.abs(sin(a)) < 0.42 && cos(a) < 0) continue;
      add(trunk, 0x26181a, bx, 1.55, bz, 0.045, 3.6, 0.045, a);
      add(
        bannerGeo,
        bCol,
        bx + cos(a) * 0.34,
        2.05,
        bz - sin(a) * 0.34,
        1,
        1,
        1,
        a,
      );
    }
  }
  if (!season){
    for(let j=0;j<6;j++)gate(2.64,10.5+2.55*j);
    for(let j=0;j<13;j++){
      const a=2.64,x=(j-6)/3;
      const px=sin(a)*10.5+cos(a)*x,pz=cos(a)*10.5-sin(a)*x;
      const y=2.52+.105*x*x;
      add(cube,0x9d753e,px,y,pz,.36,.075,.075,a);
      if(j%2)add(cube,0xece1c1,px,y-.18,pz,.092,.31,.032,a);
    }
  }
  if(season===4||season===2){
    for(let i=0;i<36;i++){
      const a=i*2.4,r=7.4+rand()*3.1;
      add(tuft,season===2?0xcbd6e1:0x65595a,r*sin(a),-.4,r*cos(a),.35+rand(),.65+rand()*.6,.64,a);
    }
  }
  if(season===1){
    for(let i=0;i<8;i++){
      const a=i*.785,x=sin(a)*9,z=cos(a)*9;
      add(trunk,dark,x,.5,z,.066,2.5,.066);
      add(trunk,0xffbd6c,x,1.63,z,.19,.43,.19);
      add(cube,roof,x,1.94,z,.54,.12,.54,a);
    }
  }
  if (season===0||season===2) gate(-0.3, 13.3);
  for (const [geometry, items] of batches) {
    const isSoft =
      geometry === blossom || geometry === bambooLeaf || geometry === bannerGeo;
    const mesh = new T.InstancedMesh(
      geometry,
      new T.MeshStandardMaterial({
        roughness: isSoft ? 0.74 : 0.86,
        flatShading: !isSoft,
        side: isSoft ? T.DoubleSide : T.FrontSide,
        clippingPlanes: [clip],
      }),
      items.length,
    );
    items.forEach(([matrix, col], i) => {
      mesh.setMatrixAt(i, matrix);
      mesh.setColorAt(i, col);
    });
    if (
      geometry === blossom ||
      geometry === bambooLeaf ||
      geometry === tuft ||
      geometry === bannerGeo
    ) {
      const wind = (mesh.material.userData.wind = { value: 0 });
      const amp =
        geometry === bannerGeo
          ? 0.18
          : geometry === bambooLeaf
            ? 0.095
            : 0.048;
      mesh.material.onBeforeCompile = (shader) => {
        shader.uniforms.breeze = wind;
        shader.vertexShader =
          "uniform float breeze;\n" +
          shader.vertexShader.replace(
            "#include <begin_vertex>",
            "#include <begin_vertex>\n transformed.x+=" +
              amp +
              "*sin(breeze*" +
              (geometry === bannerGeo ? "4.2" : "2.1") +
              "+instanceMatrix[3].x*.73+position.y*1.6);",
          );
      };
    }
    parent.add(mesh);
  }
  // Stage 5 (燃燒城寨): Authentic Procedural GLSL FBM Rising Inferno Fire Wall (rich crimson-orange flames, zero whiteout bloom!)
  if (season === 5) {
    const fireMat = new T.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: T.NormalBlending,
      side: T.DoubleSide,
      clippingPlanes: [clip],
      uniforms: { uTime: { value: 0 } },
      vertexShader:
        "varying vec2 vUv; void main(){vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}",
      fragmentShader: `uniform float uTime; varying vec2 vUv;
        float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
        float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);}
        float fbm(vec2 p){float v=0.,a=.52;for(int i=0;i<4;i++){v+=a*noise(p);p=p*2.05+vec2(1.7,-2.1);a*=.5;}return v;}
        void main(){
          vec2 uv = vec2(vUv.x * 26.0, vUv.y * 3.6 - uTime * 1.45);
          float n = fbm(uv + vec2(0.0, fbm(uv * 1.5 - vec2(0.0, uTime * 1.0)) * 0.9));
          float shape = smoothstep(vUv.y * 1.25 + 0.06, vUv.y * 1.25 + 0.42, n + (1.0 - vUv.y) * 0.36);
          float baseFade = smoothstep(0.0, 0.16, vUv.y) * (1.0 - smoothstep(0.68, 1.0, vUv.y));
          float intensity = shape * baseFade;
          if(intensity < 0.02) discard;
          vec3 col = mix(vec3(0.32, 0.03, 0.01), vec3(0.96, 0.24, 0.03), smoothstep(0.08, 0.56, intensity));
          col = mix(col, vec3(1.16, 0.43, 0.061), smoothstep(0.56, 0.92, intensity));
          gl_FragColor = vec4(col, intensity * 0.71);
        }`,
    });
    fireMat.userData.wind = fireMat.uniforms.uTime;
    const fireRing = new T.Mesh(
      new T.CylinderGeometry(12.3, 12.6, 8.2, 84, 1, true),
      fireMat,
    );
    fireRing.position.y = 4.4;
    parent.add(fireRing);
  }
  // Stage 2 (雪山古寺): Rolling Ground Blizzard Mist Layer hugging the temple edge!
  if (season === 2) {
    const mistMat = new T.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: T.DoubleSide,
      uniforms: { uTime: { value: 0 } },
      vertexShader:
        "varying vec2 vUv; void main(){vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}",
      fragmentShader: `uniform float uTime; varying vec2 vUv;
        float hash(vec2 p){return fract(sin(dot(p,vec2(17.1,71.7)))*43758.5);}
        float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);}
        void main(){
          vec2 c = vUv - 0.5;
          float r = length(c) * 2.0;
          float ring = smoothstep(0.28, 0.72, r) * (1.0 - smoothstep(0.78, 1.0, r));
          float n = noise(vUv * 6.5 + vec2(uTime * 0.24, uTime * 0.08)) * 0.65 + noise(vUv * 13.0 - vec2(uTime * 0.42, 0.0)) * 0.35;
          gl_FragColor = vec4(0.86, 0.93, 1.0, ring * n * 0.23);
        }`,
    });
    mistMat.userData.wind = mistMat.uniforms.uTime;
    const mist = new T.Mesh(new T.PlaneGeometry(24, 24), mistMat);
    mist.rotation.x = -PI / 2;
    mist.position.y = 0.14;
    parent.add(mist);
  }
  // Stage 1 (雨夜竹林): Sparse Organic Raindrop Puddle Ripples across the wet deck!
  if (season === 1) {
    const ripMat = new T.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: { uTime: { value: 0 } },
      vertexShader:
        "varying vec2 vUv; void main(){vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}",
      fragmentShader: `uniform float uTime; varying vec2 vUv;
        float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5);}
        void main(){
          vec2 g = vUv * 11.0;
          vec2 id = floor(g), f = fract(g) - 0.5;
          float cycle = floor(uTime * 0.75 + hash(id) * 19.0);
          if(hash(id + cycle * 3.7) < 0.72) discard;
          float t = fract(uTime * 0.75 + hash(id) * 19.0);
          float d = length(f - (vec2(hash(id + cycle), hash(id + cycle + 7.7)) - 0.5) * 0.44);
          float ring = smoothstep(0.024, 0.0, abs(d - t * 0.36)) * (1.0 - t) * (1.0 - t);
          float mask = 1.0 - smoothstep(0.4, 0.5, length(vUv - 0.5));
          gl_FragColor = vec4(0.62, 0.84, 0.94, ring * mask * 0.22);
        }`,
    });
    ripMat.userData.wind = ripMat.uniforms.uTime;
    const rip = new T.Mesh(new T.CircleGeometry(6.4, 48), ripMat);
    rip.rotation.x = -PI / 2;
    rip.position.y = 0.011;
    parent.add(rip);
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
