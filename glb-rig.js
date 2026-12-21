import {createFitter} from "./animation/glb-fit.js";
import * as T from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { DRACOLoader } from "three/addons/loaders/DRACOLoader.js";
import * as SkeletonUtils from "three/addons/utils/SkeletonUtils.js";

const dracoLoader = new DRACOLoader();
dracoLoader.setDecoderPath(globalThis.__KAGE_DRACO__ || "./draco/");
if (typeof location !== "undefined" && location.protocol !== "file:") {
  dracoLoader.preload();
}

const loader = new GLTFLoader();
loader.setDRACOLoader(dracoLoader);

const cache = new Map();
let sharedAnimsPromise = null;

// Enhance PBR GLB materials cleanly without washing out authored normal/metallic maps
function enhanceGLBMaterial(mat, hasPBRTextures = false) {
  if (!mat || !mat.isMeshStandardMaterial || mat.userData.kageStyled) return;
  mat.userData.kageStyled = true;
  if (hasPBRTextures) {
    for (const tex of [
      mat.map,
      mat.normalMap,
      mat.roughnessMap,
      mat.metalnessMap,
      mat.emissiveMap,
    ]) {
      if (tex) tex.anisotropy = 4;
    }
    mat.onBeforeCompile = (shader) => {
      shader.fragmentShader = shader.fragmentShader.replace(
        "#include <dithering_fragment>",
        `
        vec3 gView = normalize( vViewPosition );
        float gNdotV = clamp( abs( dot( normalize( normal ), gView ) ), 0.0, 1.0 );
        float gRim = smoothstep( 0.64, 0.95, 1.0 - gNdotV );
        gl_FragColor.rgb += mix( vec3( 0.84, 0.91, 1.0 ), vec3( 1.0, 0.72, 0.44 ), 0.48 ) * gRim * 0.14;
        #include <dithering_fragment>
        `,
      );
    };
    mat.needsUpdate = true;
    return;
  }
  mat.side = T.DoubleSide;
  mat.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      "#include <dithering_fragment>",
      `
      vec3 gView = normalize( vViewPosition );
      float gNdotV = clamp( abs( dot( normalize( normal ), gView ) ), 0.0, 1.0 );
      float gRim = smoothstep( 0.58, 0.90, 1.0 - gNdotV );
      gl_FragColor.rgb += mix( vec3( 0.80, 0.90, 1.0 ), vec3( 1.0, 0.68, 0.38 ), 0.48 ) * gRim * 0.22;
      #include <dithering_fragment>
      `,
    );
  };
  mat.needsUpdate = true;
}

const BONE_PATTERNS = {
  hips: /^(mixamorig[:_]?)?(hips|pelvis)$/i,
  spine: /^(mixamorig[:_]?)?(spine|spine_01)$/i,
  spine1: /^(mixamorig[:_]?)?(spine1|spine_02)$/i,
  chest: /^(mixamorig[:_]?)?(chest|spine2|upperchest|spine_03)$/i,
  neck: /^(mixamorig[:_]?)?(neck|neck_01)$/i,
  head: /^(mixamorig[:_]?)?(head)$/i,
  leftShoulder: /(left|l[._-])?(shoulder|clavicle)|^mixamorig[:_]?leftshoulder$/i,
  rightShoulder: /(right|r[._-])?(shoulder|clavicle)|^mixamorig[:_]?rightshoulder$/i,
  leftUpperArm:
    /(left|l[._-])?(upper_?arm|arm|shoulder_?upper)(?!.*(fore|lower|hand|clavicle|collar|shoulder))|^mixamorig[:_]?leftarm$/i,
  leftLowerArm:
    /(left|l[._-])?(fore_?arm|lower_?arm)|^mixamorig[:_]?leftforearm$/i,
  leftHand: /(left|l[._-])?hand$|^mixamorig[:_]?lefthand$/i,
  rightUpperArm:
    /(right|r[._-])?(upper_?arm|arm|shoulder_?upper)(?!.*(fore|lower|hand|clavicle|collar|shoulder))|^mixamorig[:_]?rightarm$/i,
  rightLowerArm:
    /(right|r[._-])?(fore_?arm|lower_?arm)|^mixamorig[:_]?rightforearm$/i,
  rightHand: /(right|r[._-])?hand$|^mixamorig[:_]?righthand$/i,
  leftUpperLeg:
    /(left|l[._-])?(up_?leg|upper_?leg|thigh)|^mixamorig[:_]?leftupleg$/i,
  leftLowerLeg:
    /(left|l[._-])?(lower_?leg|shin|calf|leg$)|^mixamorig[:_]?leftleg$/i,
  leftFoot: /(left|l[._-])?foot$|^mixamorig[:_]?leftfoot$/i,
  rightUpperLeg:
    /(right|r[._-])?(up_?leg|upper_?leg|thigh)|^mixamorig[:_]?rightupleg$/i,
  rightLowerLeg:
    /(right|r[._-])?(lower_?leg|shin|calf|leg$)|^mixamorig[:_]?rightleg$/i,
  rightFoot: /(right|r[._-])?foot$|^mixamorig[:_]?rightfoot$/i,
};

function findHumanoidBones(root) {
  const all = [];
  root.traverse((o) => {
    if (o.isBone && !/Twist$|Heel$/.test(o.name)) all.push(o);
  });
  const map = {};
  const isLeft = (n) => /left|(^|[._-])l([._-]|$)/i.test(n);
  const isRight = (n) => /right|(^|[._-])r([._-]|$)/i.test(n);

  for (const [key, rx] of Object.entries(BONE_PATTERNS)) {
    const wantL = key.startsWith("left");
    const wantR = key.startsWith("right");
    map[key] =
      all.find((b) => {
        const n = b.name.replace(/^.*:/, "");
        if (wantL && !isLeft(n)) return false;
        if (wantR && !isRight(n)) return false;
        if (key.endsWith("LowerLeg") && /up_?leg|thigh/i.test(n)) return false;
        if (key.endsWith("UpperArm") && /fore_?arm|lower_?arm/i.test(n)) return false;
        return rx.test(b.name) || rx.test(n);
      }) || null;
  }
  return map;
}

const _pA = new T.Vector3(),
  _pB = new T.Vector3(),
  _tA = new T.Vector3(),
  _tB = new T.Vector3(),
  _curDir = new T.Vector3(),
  _desDir = new T.Vector3(),
  _deltaQ = new T.Quaternion(),
  _worldQ = new T.Quaternion(),
  _parentQ = new T.Quaternion(),
  _invParentQ = new T.Quaternion(),
  _pelvisQ = new T.Quaternion(),
  _chestQ = new T.Quaternion(),
  _scaleTmp = new T.Vector3(),
  _eulerTmp = new T.Euler(),
  _quatTmp = new T.Quaternion();

function qDeg(x, y, z) {
  return new T.Quaternion().setFromEuler(
    new T.Euler(
      T.MathUtils.degToRad(x),
      T.MathUtils.degToRad(y),
      T.MathUtils.degToRad(z),
      "XYZ",
    ),
  );
}

// 5 Signature Hero Upper-Body Weapon-Carry Stances (prevents unarmed Walk.fbx arm-flailing
// and gives EVERY school its unmistakable idle + walking martial silhouette!)
const STANCE_POSES = {
  // 赤鬼 & Boss 酒吞: Giant Odachi rested heroically across armored OUTER RIGHT SHOULDER (zero neck clip!)
  shoulder: {
    rightUpperArm: qDeg(20, -14, -44),
    rightLowerArm: qDeg(-18, 30, -104),
    rightHand: qDeg(18, 12, -32),
    leftUpperArm: qDeg(74, -10, -8),
    leftLowerArm: qDeg(8, -6, 26),
    leftHand: qDeg(0, 0, 0),
  },
  // 雪月 & Boss 怨靈: Classical graceful Chudan (two-handed center guard)
  chudan: {
    rightUpperArm: qDeg(56, 36, 22),
    rightLowerArm: qDeg(-12, 16, -84),
    rightHand: qDeg(6, 4, -8),
    leftUpperArm: qDeg(60, -34, -18),
    leftLowerArm: qDeg(12, -16, 78),
    leftHand: qDeg(0, 0, 0),
  },
  // 影鴉: Twin Shinobi Kodachi low agile ready (both arms poised wide!)
  dual: {
    rightUpperArm: qDeg(54, 14, -22),
    rightLowerArm: qDeg(12, 16, -78),
    rightHand: qDeg(4, 10, -10),
    leftUpperArm: qDeg(54, -14, 22),
    leftLowerArm: qDeg(12, -16, 78),
    leftHand: qDeg(4, -10, 10),
  },
  // 白鶴 (長槍) & 不動 (大薙刀): Two-handed diagonal polearm ready!
  pole: {
    rightUpperArm: qDeg(68, 14, -24),
    rightLowerArm: qDeg(6, 14, -74),
    rightHand: qDeg(12, -8, -16),
    leftUpperArm: qDeg(54, -42, 34),
    leftLowerArm: qDeg(10, -16, 62),
    leftHand: qDeg(0, 0, 0),
  },
  // 無心: Vergil / Zatoichi Sheathed Iaijutsu — left hand holds scabbard at waist, right hand poised on hilt!
  iai: {
    rightUpperArm: qDeg(68, 46, 30),
    rightLowerArm: qDeg(14, 20, -88),
    rightHand: qDeg(10, -12, 16),
    leftUpperArm: qDeg(72, -10, 12),
    leftLowerArm: qDeg(12, -16, 78),
    leftHand: qDeg(-8, 12, -10),
  },
};

function aimBoneToward(bone, childBone, targetWorldPos, weight = 1) {
  if (!bone || !childBone) return;
  bone.updateWorldMatrix(true, false);
  childBone.updateWorldMatrix(true, false);
  _pA.setFromMatrixPosition(bone.matrixWorld);
  _pB.setFromMatrixPosition(childBone.matrixWorld);
  _curDir.subVectors(_pB, _pA);
  _desDir.subVectors(targetWorldPos, _pA);
  if (_curDir.lengthSq() < 1e-8 || _desDir.lengthSq() < 1e-8) return;
  _curDir.normalize();
  _desDir.normalize();
  _deltaQ.setFromUnitVectors(_curDir, _desDir);
  if (weight < 1) _deltaQ.slerp(new T.Quaternion(), 1 - weight);
  bone.getWorldQuaternion(_worldQ);
  _worldQ.premultiply(_deltaQ);
  if (bone.parent) {
    bone.parent.getWorldQuaternion(_parentQ);
    _invParentQ.copy(_parentQ).invert();
    bone.quaternion.copy(_invParentQ).multiply(_worldQ);
  } else {
    bone.quaternion.copy(_worldQ);
  }
  bone.updateMatrixWorld(true);
}

// Mount weapon/equipment mesh onto a Mixamo bone with exact world-scale cancellation (meters!)
function mountOnBone(mesh, bone, placement) {
  if (!mesh || !bone) return null;
  mesh.parent?.remove(mesh);
  const mount = new T.Group();
  mount.name = "Mount:" + mesh.name;
  bone.add(mount);
  bone.updateWorldMatrix(true, false);
  bone.getWorldScale(_scaleTmp);
  const inv = Math.abs(_scaleTmp.x) > 1e-6 ? 1 / _scaleTmp.x : 1;
  mount.scale.setScalar(inv);
  mesh.position.set(...placement.position);
  mesh.rotation.set(
    T.MathUtils.degToRad(placement.rotation[0]),
    T.MathUtils.degToRad(placement.rotation[1]),
    T.MathUtils.degToRad(placement.rotation[2]),
  );
  mesh.scale.setScalar(placement.scale ?? 1);
  mount.add(mesh);
  return mount;
}

function clamp(v, a, b) {
  return Math.max(a, Math.min(b, v));
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

// Build a real Three.js AnimationMixer controller with:
// - 8-way directional footwork (forward walk/run, reverse-phase backpedal, hip-angled strafe)
// - Upper-body weapon-stance layering (shoulder Odachi, Chudan, Dual, Polearm, Iai!)
// - 14+ distinct frame-synced swordplay attacks mapped cleanly to duel.js combat windows!
function buildMixerController(clone, animations, bones, wrapper, opts = {}) {
  const mixer = new T.AnimationMixer(clone);
  const actions = {};

  for (const clip of animations) {
    const key = clip.name.toLowerCase().replace(/[^a-z0-9]/g, "");
    const act = mixer.clipAction(clip);
    act.enabled = true;
    act.setEffectiveWeight(0);
    actions[key] = act;
  }

  const pickAct = (...keys) => {
    for (const k of keys) if (actions[k]) return actions[k];
    return null;
  };

  const actIdle = pickAct("idle");
  const actWalk = pickAct("walk");
  const actRun = pickAct("swordrun", "run");
  const actCrouch = pickAct("crouch", "idle");
  const actFloating = pickAct("floating", "idle");

  // All 10 distinct combat & evasion clips!
  const actSlashDiagR = pickAct("slashdiagr", "slash");
  const actSlashBackhandL = pickAct("slashbackhandl", "slashdiagr", "slash");
  const actSlashOverhead = pickAct("slashoverhead", "jumphit", "slashdiagr");
  const actSlashLauncher = pickAct("slashlauncher", "slashoverhead", "slashdiagr");
  const actSlashSpin360 = pickAct("slashspin360", "slashlowsweep", "crouchslash");
  const actSlashLowSweep = pickAct("slashlowsweep", "crouchslash", "slashdiagr");
  const actSlashAirCleave = pickAct("slashaircleave", "slashoverhead", "slashdiagr");
  const actThrustLunge = pickAct("thrustlunge", "slashdiagr");
  const actBashKick = pickAct("bashkick", "kick", "slashdiagr");
  const actDodgeDash = opts.builtin ? actWalk : pickAct("dodgedash", "bigjump", "swordrun");
  const actLanding = pickAct("landing", "crouch");
  const actUltimate = pickAct("ultimateburst", "slashoverhead", "slashdiagr");
  const actDeathblow = pickAct("deathblowexec", "thrustlunge", "slashdiagr");

  const loopSet = new Set([actIdle, actWalk, actRun, actCrouch, actFloating]);
  for (const a of Object.values(actions)) {
    if (loopSet.has(a)) {
      a.setLoop(T.LoopRepeat, Infinity);
    } else {
      a.setLoop(T.LoopOnce, 1);
      a.clampWhenFinished = true;
    }
    a.play();
  }
  if (actIdle) actIdle.setEffectiveWeight(1);

  // Calibrate boots flush on floor y = 0 at Idle frame 0!
  mixer.update(0);
  clone.updateMatrixWorld(true);
  if (!opts.builtin && bones.leftFoot && bones.rightFoot) {
    const lY = _pA.setFromMatrixPosition(bones.leftFoot.matrixWorld).y;
    const rY = _pB.setFromMatrixPosition(bones.rightFoot.matrixWorld).y;
    const soleY = Math.min(lY, rY) - 0.085;
    clone.position.y -= soleY;
    clone.updateMatrixWorld(true);
  }

  const weights = new Map();
  for (const a of Object.values(actions)) weights.set(a, a === actIdle ? 1 : 0);

  const stanceName = opts.stance || "chudan";
  const stancePose = STANCE_POSES[stanceName] || STANCE_POSES.chudan;
  const isPole = stanceName === "pole";
  const isIai = stanceName === "iai";

  let stanceBlend = 1;
  let guardBlend = 0;
  let strafeYaw = 0;
  let deathPitch = 0;
  // The mixer skips identical key values. Restore its last unmodified pose
  // before layering constraints so they cannot accumulate during hitstop.
  const tracked = Object.values(bones).filter(Boolean).map(b=>[b,b.quaternion.clone()]);
  for(const foot of [bones.leftFoot,bones.rightFoot]){
    const toe=foot?.children.find(c=>c.isBone);
    if(toe)tracked.push([toe,toe.quaternion.clone()]);
  }
  let initialized=false,prior,priorAge,priorTime;

  // Map EVERY Kage combat move to its own distinct animation clip & hit-frame timing!
  function resolveAttackSpec(style) {
    switch (style) {
      case "follow":
        return { act: actSlashBackhandL, start: 0.04, hit: 0.48, end: 0.96 };
      case "finisher":
        return { act: actSlashOverhead, start: 0.04, hit: 0.50, end: 0.96 };
      case "launcher":
        return { act: actSlashLauncher, start: 0.04, hit: 0.50, end: 0.96 };
      case "spinSlash":
        return { act: actSlashSpin360, start: 0.02, hit: 0.54, end: 0.98 };
      case "airCut":
        return { act: actSlashAirCleave, start: 0.04, hit: 0.45, end: 0.95 };
      case "sweep":
      case "dashCut":
      case "retreat":
        return { act: actSlashLowSweep, start: 0.12, hit: 0.62, end: 0.95 };
      case "thrust":
        return { act: actThrustLunge, start: 0.04, hit: 0.52, end: 0.96 };
      case "bash":
        return { act: actBashKick, start: 0.08, hit: 0.42, end: 0.78 };
      case "special":
        return isPole || isIai
          ? { act: actThrustLunge, start: 0.04, hit: 0.52, end: 0.96 }
          : { act: actSlashBackhandL, start: 0.04, hit: 0.48, end: 0.96 };
      case "ultimate":
        return { act: actUltimate, start: 0.03, hit: 0.50, end: 0.97 };
      case "deathblow":
        return { act: actDeathblow, start: 0.02, hit: 0.34, end: 0.96 };
      case "cut":
      default:
        // Polearms favor piercing lunge on basic strike or diagonal slash; swords use Mixamo Slash_DiagR!
        if (isPole && opts.preferThrust) {
          return { act: actThrustLunge, start: 0.04, hit: 0.52, end: 0.96 };
        }
        return { act: actSlashDiagR, start: 0.08, hit: 0.39, end: 0.68 };
    }
  }

  function sampleAttackNormalized(age, wind, total, spec) {
    const w = Math.max(0.08, wind || 0.28);
    const dur = Math.max(w + 0.16, total || w + 0.35);
    const hitEnd = Math.min(dur, w + 0.12);
    if (age <= w) {
      const u = clamp(age / w, 0, 1);
      const eased = u * u * (3 - 2 * u);
      return lerp(spec.start, spec.hit - 0.04, eased);
    }
    if (age <= hitEnd) {
      const u = clamp((age - w) / Math.max(0.02, hitEnd - w), 0, 1);
      return lerp(spec.hit - 0.04, spec.hit + 0.11, u);
    }
    const u = clamp((age - hitEnd) / Math.max(0.04, dur - hitEnd), 0, 1);
    return lerp(spec.hit + 0.11, spec.end, 1 - (1 - u) * (1 - u));
  }

  function setTargetWeights(targetMap, dt, rate = 15) {
    const alpha = 1 - Math.exp(-rate * Math.max(0.001, dt || 0.016));
    for (const a of Object.values(actions)) {
      const goal = targetMap.get(a) || 0;
      const cur = weights.get(a) || 0;
      const next = dt > 0 ? lerp(cur, goal, alpha) : goal;
      weights.set(a, next);
      a.setEffectiveWeight(next);
    }
  }

  return function syncMixer(s = {}, dt = 0.016, t = 0, menu = false) {
    const stepDt = clamp(dt, 0, 0.055);
    if(initialized && !stepDt && s===prior && s.age===priorAge && t===priorTime)return false;
    prior=s;priorAge=s.age;priorTime=t;
    for(const [b,q] of tracked)b.quaternion.copy(q);
    initialized=true;
    const target = new Map();
    const action = s?.action || "idle";
    const moveFwd = s?.moveFwd ?? s.speed ?? 0;
    const moveSide = s?.moveSide ?? 0;
    const rawSpeed = Math.abs(s?.speed ?? Math.hypot(moveFwd, moveSide));
    const airborne = (s?.airY || 0) > 0.1;

    wrapper.position.set(0, 0, 0);
    wrapper.rotation.set(0, 0, 0);

    let wantStance = 0;
    let wantGuard = 0;
    let wantStrafeYaw = 0;

    if (action === "dead") {
      if (actLanding) {
        target.set(actLanding, 1);
        const dur = actLanding.getClip().duration;
        actLanding.time = clamp((s.age || 0) * 1.15, 0, dur * 0.82);
        actLanding.setEffectiveTimeScale(0);
      }
      if (!opts.builtin) deathPitch = lerp(deathPitch, -1.38, 1 - Math.exp(-7 * stepDt));
      wrapper.rotation.x = deathPitch;
      wrapper.position.y = Math.sin(Math.abs(deathPitch)) * 0.14;
      setTargetWeights(target, stepDt, 14);
    } else {
      deathPitch = 0;
      if (action === "attack") {
        const spec = resolveAttackSpec(s.style);

        if (spec.act) {
          const clipDur = spec.act.getClip().duration;
          const normT = sampleAttackNormalized(s.age || 0, s.wind, s.total, spec);
          spec.act.time = clamp(normT * clipDur, 0, clipDur - 0.001);
          spec.act.setEffectiveTimeScale(0);
          target.set(spec.act, 1);
        }
        setTargetWeights(target, stepDt, 26);
      } else if (airborne && actFloating) {
        target.set(actFloating, 1);
        setTargetWeights(target, stepDt, 16);
      } else if (action === "dodge" && opts.builtin) {
        // The supplied Dodge_Dash is a full airborne somersault. Keep the
        // game dash grounded and let its directional motion drive the torso.
        const u=clamp(s.age/s.total,0,1);
        const drive=Math.sin(Math.PI*u);
        target.set(actCrouch,.32*drive);
        target.set(actWalk,.68*drive);
        target.set(actIdle,1-drive);
        actWalk.setEffectiveTimeScale(s.dx<0?-1.9:1.9);
        wantStrafeYaw=-(s.dz||0)*drive*.62;
        setTargetWeights(target,stepDt,28);
      } else if (action === "dodge" && actDodgeDash) {
        const clipDur = actDodgeDash.getClip().duration;
        const u = clamp((s.age || 0) / Math.max(0.18, s.total || 0.34), 0, 1);
        actDodgeDash.time = lerp(0.16, 0.72, u) * clipDur;
        actDodgeDash.setEffectiveTimeScale(0);
        target.set(actDodgeDash, 1);
        setTargetWeights(target, stepDt, 24);
      } else if (action === "block") {
        if (actIdle) target.set(actIdle, 0.72);
        if (actCrouch) target.set(actCrouch, 0.28);
        wantGuard = 1;
        setTargetWeights(target, stepDt, 22);
      } else if (action === "hurt" || action === "broken") {
        if (actLanding) {
          const clipDur = actLanding.getClip().duration;
          const u = clamp((s.age || 0) / Math.max(0.24, s.total || 0.42), 0, 1);
          actLanding.time = lerp(0.15, 0.65, u) * clipDur;
          actLanding.setEffectiveTimeScale(0);
          target.set(actLanding, 1);
        } else if (actCrouch) {
          target.set(actCrouch, 1);
        }
        setTargetWeights(target, stepDt, 20);
      } else {
        // --- 8-WAY DIRECTIONAL LOCK-ON LOCOMOTION (ZERO MOONWALKING, ZERO ARM FLAILING!) ---
        wantStance = 1;
        const spd = menu ? 0 : rawSpeed;
        const moving = spd > 0.14;
        const backpedaling = moving && moveFwd < -0.18 && Math.abs(moveFwd) >= Math.abs(moveSide) * 0.55;

        if (!moving) {
          if (actIdle) {
            actIdle.setEffectiveTimeScale(menu ? 0.8 : 0.95);
            target.set(actIdle, 1);
          }
          setTargetWeights(target, stepDt, 12);
        } else {
          // Strafe hip turn: legs step toward travel vector while upper body counter-rotates to face enemy!
          wantStrafeYaw = clamp(
            Math.atan2(-moveSide, Math.abs(moveFwd) + 0.75) * (backpedaling ? -0.52 : 0.55),
            -0.44,
            0.44,
          );
          const toWalk = clamp(spd / 1.4, 0, 1);
          // Only blend into fast run when moving forward briskly (> 2.3 m/s); backpedaling & heavy warriors use grounded Walk!
          const toRun = backpedaling ? 0 : clamp((spd - 2.35) / 1.75, 0, 1);
          const wRun = toRun;
          const wWalk = (1 - toRun) * toWalk;
          const wIdle = (1 - toRun) * (1 - toWalk);

          if (actIdle) target.set(actIdle, wIdle);
          if (actWalk) {
            const strideRate = clamp(spd / 1.38, 0.72, 1.95) * (backpedaling ? -1 : 1);
            actWalk.setEffectiveTimeScale(strideRate);
            target.set(actWalk, wWalk);
          }
          if (actRun) {
            const strideRate = clamp(spd / 2.85, 0.85, 2.05);
            actRun.setEffectiveTimeScale(strideRate);
            target.set(actRun, wRun);
            if (actWalk && wWalk > 0.01 && wRun > 0.01 && !backpedaling) {
              const wd = actWalk.getClip().duration || 1;
              const rd = actRun.getClip().duration || 1;
              actRun.time = (((actWalk.time % wd) + wd) % wd / wd) * rd;
            }
          }
          setTargetWeights(target, stepDt, 14);
        }
      }
    }

    mixer.update(stepDt);
    for(const [b,q] of tracked)q.copy(b.quaternion);

    // Smooth 8-way hip strafe angle + upper-spine counter-rotation so warrior eyes stay locked on target!
    strafeYaw = lerp(strafeYaw, wantStrafeYaw, 1 - Math.exp(-12 * stepDt));
    if (Math.abs(strafeYaw) > 0.002) {
      wrapper.rotation.y += strafeYaw;
      if (bones.spine) {
        _quatTmp.setFromAxisAngle(new T.Vector3(0, 1, 0), -strafeYaw * 0.42);
        bones.spine.quaternion.multiply(_quatTmp);
      }
      if (bones.chest) {
        _quatTmp.setFromAxisAngle(new T.Vector3(0, 1, 0), -strafeYaw * 0.40);
        bones.chest.quaternion.multiply(_quatTmp);
      }
    }

    if(opts.builtin)return;
    // Smooth Upper-Body Weapon-Carry Stance Layer (locks Giant Odachi onto right shoulder in Idle & Walk!)
    stanceBlend = lerp(stanceBlend, wantStance, 1 - Math.exp(-15 * stepDt));
    if (stanceBlend > 0.01) {
      // Gentle living breath / stride shoulder sway on top of stance!
      const breath = Math.sin(t * 2.1) * 0.028 + (rawSpeed > 0.2 ? Math.sin(t * 9.5) * 0.032 : 0);
      const w = stanceBlend * 0.94;
      for (const [bKey, qTarget] of Object.entries(stancePose)) {
        const bone = bones[bKey];
        if (!bone) continue;
        bone.quaternion.slerp(qTarget, w);
        if (bKey === "rightUpperArm") {
          _eulerTmp.set(breath, 0, breath * 0.5);
          _quatTmp.setFromEuler(_eulerTmp);
          bone.quaternion.multiply(_quatTmp);
        }
      }
    }

    // Crisp procedural upper-body sword-guard raise during block/parry!
    guardBlend = lerp(guardBlend, wantGuard, 1 - Math.exp(-20 * stepDt));
    if (guardBlend > 0.01) {
      const gRightArm = qDeg(42, 46, 36);
      const gRightFore = qDeg(-18, 22, -88);
      const gLeftArm = qDeg(48, -42, -26);
      const gLeftFore = qDeg(14, -18, 82);
      if (bones.rightUpperArm) bones.rightUpperArm.quaternion.slerp(gRightArm, guardBlend * 0.88);
      if (bones.rightLowerArm) bones.rightLowerArm.quaternion.slerp(gRightFore, guardBlend * 0.88);
      if (bones.leftUpperArm) bones.leftUpperArm.quaternion.slerp(gLeftArm, guardBlend * 0.85);
      if (bones.leftLowerArm) bones.leftLowerArm.quaternion.slerp(gLeftFore, guardBlend * 0.85);
    }

    wrapper.updateMatrixWorld(true);
  };
}

const fabricMaps = new Map();
export function attachGLBSkin(actor, sourceAsset, opts = {}) {
  if(opts.builtin && !opts.animations?.length)throw new Error("Missing samurai clips");
  detachGLBSkin(actor);
  const sourceScene = sourceAsset?.scene || sourceAsset;
  const animations = opts.animations || sourceAsset?.animations || [];
  const clone = SkeletonUtils.clone(sourceScene);
  const wrapper = new T.Group();
  wrapper.name = "GLBSkin";
  wrapper.add(clone);

  // Detach bundled equipment before measuring body height so long spears/odachis don't shrink stature!
  const weaponR =
    clone.getObjectByName("KageWeaponR") || clone.getObjectByName("KageKatana");
  const weaponL = clone.getObjectByName("KageWeaponL");
  const scabbardMesh = clone.getObjectByName("KageScabbard");
  if (weaponR) weaponR.parent?.remove(weaponR);
  if (weaponL) weaponL.parent?.remove(weaponL);
  if (scabbardMesh) scabbardMesh.parent?.remove(scabbardMesh);

  // Normalize body height cleanly to match hero/boss stature
  clone.updateMatrixWorld(true);
  const bones = findHumanoidBones(clone);
  const box = new T.Box3().setFromObject(clone);
  const rawHeight = Math.max(0.2, box.max.y - box.min.y);
  const targetHeight = opts.height || 1.84;
  // Ribbons, horns and capes must not offset the root or shrink the body.
  const s = opts.builtin ? targetHeight / 1.90 : targetHeight / rawHeight;
  clone.scale.setScalar(s);
  clone.position.set(
    -((box.min.x + box.max.x) * 0.5) * s,
    -box.min.y * s,
    -((box.min.z + box.max.z) * 0.5) * s,
  );
  if(opts.builtin){
    clone.position.set(0,0,0);

    clone.updateMatrixWorld(true);
  }
  if (opts.flipFacing) clone.rotation.y = Math.PI;

  // The glTF exporter splits geometry by material. All pieces with the same
  // joint ordering and inverse binds can reference a single GPU bone texture.
  const palettes=new Map();
  const glbMats = [];
  const processNode = (rootObj) => {
    if (!rootObj) return;
    rootObj.traverse((o) => {
      if (o.isMesh) {
        if(opts.builtin && o.isSkinnedMesh){
          const key=o.skeleton.boneInverses;
          if(!palettes.has(key))palettes.set(key,o.skeleton);
          const common=palettes.get(key);
          if(common.bones.length===o.skeleton.bones.length && common.bones.every((bone,i)=>bone===o.skeleton.bones[i]))o.skeleton=common;
        }
        o.castShadow = true;
        o.receiveShadow = true;
        o.frustumCulled = false;
        const ms = Array.isArray(o.material) ? o.material : [o.material];
        ms.forEach((m) => {
          if (m) {
            const hasPBR = !!(m.map || m.normalMap || m.roughnessMap);
            if(opts.builtin && o.geometry.attributes.color){
              m.side=T.DoubleSide;
              if(m.name==="Silk")for(const prop of ["map","normalMap","roughnessMap","aoMap"]){
                if(!m[prop])continue;
                if(!fabricMaps.has(prop))fabricMaps.set(prop,m[prop]);
                m[prop]=fabricMaps.get(prop);
              }
              if(!m.userData.kageInkRim){
                m.userData.kageInkRim=true;
                const isSkin=m.name==="Skin";
                const rimPow=isSkin?"4.2":"2.8";
                const rimAmt=isSkin?"0.16":"0.46";
                const rimTint=opts.boss?(opts.file==="boss_kensei"?"vec3(0.42,0.88,1.15)":"vec3(1.18,0.34,0.12)"):"vec3(1.06,0.92,0.78)";
                m.onBeforeCompile=(shader)=>{
                  shader.fragmentShader=shader.fragmentShader.replace(
                    "#include <dithering_fragment>",
                    `{
                      vec3 kN = normalize(normal);
                      vec3 kV = normalize(vViewPosition);
                      float kRim = pow(1.0 - max(dot(kN, kV), 0.0), ${rimPow});
                      float kInk = smoothstep(0.0, 0.35, dot(kN, kV));
                      gl_FragColor.rgb *= mix(0.84, 1.0, kInk);
                      gl_FragColor.rgb += ${rimTint} * kRim * ${rimAmt};
                    }
                    #include <dithering_fragment>`
                  );
                };
                m.needsUpdate=true;
              }
              m.userData.kageStyled=true;
            } else enhanceGLBMaterial(m, hasPBR);
            glbMats.push(m);
          }
        });
      }
    });
  };
  processNode(clone);
  processNode(weaponR);
  processNode(weaponL);
  processNode(scabbardMesh);

  const equipment=new T.Group();
  if(opts.builtin){
    equipment.name="Equipment";
    for(const part of [weaponR,weaponL,scabbardMesh])if(part)equipment.add(part);
  }
  // Mount primary right-hand weapon (Odachi / Katana / Kodachi / Yari / Naginata / Iai)
  let bladeBaseR = null,
    bladeTipR = null;
  const hasOwnSword = !!(weaponR && bones.rightHand);
  if (hasOwnSword) {
    const wp = opts.weaponR || {
      position: [-0.051, 0.102, 0.052],
      rotation: [-168.3, 84, -0.8],
      scale: 1.0,
    };
    if(!opts.builtin)mountOnBone(weaponR, bones.rightHand, wp);
    const [b0, b1] = opts.bladeRangeR || [0.06, 0.96];
    bladeBaseR = new T.Object3D();
    bladeBaseR.position.set(0, 0, b0);
    weaponR.add(bladeBaseR);
    bladeTipR = new T.Object3D();
    bladeTipR.position.set(0, 0, b1);
    weaponR.add(bladeTipR);
  }

  // Mount secondary left-hand weapon (影鴉 reverse kodachi OR 無心 held black scabbard!)
  let bladeBaseL = null,
    bladeTipL = null;
  if (weaponL && bones.leftHand) {
    const wpL = opts.weaponL || {
      position: [0.048, 0.095, 0.048],
      rotation: [12, -84, 178],
      scale: 1.0,
    };
    if(!opts.builtin)mountOnBone(weaponL, bones.leftHand, wpL);
    if (opts.bladeRangeL) {
      const [b0, b1] = opts.bladeRangeL;
      bladeBaseL = new T.Object3D();
      bladeBaseL.position.set(0, 0, b0);
      weaponL.add(bladeBaseL);
      bladeTipL = new T.Object3D();
      bladeTipL.position.set(0, 0, b1);
      weaponL.add(bladeTipL);
    }
  }

  // Mount waist / back scabbard
  if (scabbardMesh && !opts.builtin) {
    const scBone =
      opts.scabbardBone === "chest" ? bones.chest || bones.spine : bones.hips;
    if (scBone) {
      mountOnBone(
        scabbardMesh,
        scBone,
        opts.scabbard || {
          position: [0.16, -0.05, 0.08],
          rotation: [26, -12, 16],
          scale: 0.96,
        },
      );
    }
  }

  // Hide procedural body & limbs (and procedural swords when GLB brings its own sculpted weapons!)
  const hiddenOriginals = [];
  for (const child of actor.root.children) {
    if (child.userData?.isContactShadow) continue;
    if (!hasOwnSword && (child === actor.sword || child === actor.second?.sword))
      continue;
    if (child.visible) {
      child.visible = false;
      hiddenOriginals.push(child);
    }
  }
  const gloves = actor.sword?.getObjectByName("Gloves");
  if (gloves) gloves.visible = false;



  let sync;
  if (animations.length > 0) {
    const fit=opts.builtin && createFitter(actor,clone,bones,wrapper,opts,weaponR,weaponL,scabbardMesh);
    const mixer = buildMixerController(clone, animations, bones, wrapper, opts);
    sync = fit ? (s,dt,t,menu,p)=>{
      if(mixer(s,dt,t,menu)===false)return;
      fit(s,p,menu,t,Math.min(dt ?? .016,.055));
    } : mixer;
    if(fit)sync.dispose=fit.dispose;
  } else {
    // Fallback: Real-time IK bone-aiming retargeter for static T-pose user-dropped GLBs
    const restQuats = new Map();
    for (const b of Object.values(bones)) {
      if (b) restQuats.set(b, b.quaternion.clone());
    }
    const restHipsPos = bones.hips
      ? bones.hips.position.clone()
      : new T.Vector3();

    sync = function syncIK() {
      actor.root.updateMatrixWorld(true);
      for (const [b, q] of restQuats.entries()) b.quaternion.copy(q);
      if (bones.hips) bones.hips.position.copy(restHipsPos);
      wrapper.position.set(0, 0, 0);
      wrapper.updateMatrixWorld(true);

      if (bones.hips) {
        _tA.setFromMatrixPosition(actor.rig.pelvis.matrixWorld);
        _pA.setFromMatrixPosition(bones.hips.matrixWorld);
        const rootScale = actor.root.scale.x || 1;
        wrapper.position.addScaledVector(
          _tA
            .clone()
            .sub(_pA)
            .applyQuaternion(actor.root.quaternion.clone().invert()),
          1 / rootScale,
        );
        _pelvisQ.copy(actor.rig.pelvis.quaternion);
        bones.hips.quaternion.multiply(_pelvisQ);
        wrapper.updateMatrixWorld(true);
      }

      if (bones.spine) bones.spine.quaternion.multiply(actor.rig.spine.quaternion);
      if (bones.chest) {
        _chestQ.copy(actor.rig.chest.quaternion);
        bones.chest.quaternion.multiply(_chestQ);
      }
      if (bones.head) bones.head.quaternion.multiply(actor.head.quaternion);
      wrapper.updateMatrixWorld(true);

      const armPairs = [
        [
          actor.arms[0],
          actor.grips[0],
          bones.rightUpperArm,
          bones.rightLowerArm,
          bones.rightHand,
        ],
        [
          actor.arms[1],
          actor.grips[1],
          bones.leftUpperArm,
          bones.leftLowerArm,
          bones.leftHand,
        ],
      ];
      for (const [ikArm, gripObj, upB, loB, handB] of armPairs) {
        if (!upB || !loB) continue;
        _tA.setFromMatrixPosition(ikArm.lower.matrixWorld);
        aimBoneToward(upB, loB, _tA, 0.96);
        if (handB && gripObj) {
          _tB.setFromMatrixPosition(gripObj.matrixWorld);
          aimBoneToward(loB, handB, _tB, 0.98);
        }
      }

      const legPairs = [
        [actor.arms[0], bones.rightUpperLeg, bones.rightLowerLeg, bones.rightFoot],
        [actor.arms[1], bones.leftUpperLeg, bones.leftLowerLeg, bones.leftFoot],
      ];
      for (const [ikLeg, upL, loL, footL] of legPairs) {
        if (!upL || !loL) continue;
        _tA.setFromMatrixPosition(ikLeg.shin.matrixWorld);
        aimBoneToward(upL, loL, _tA, 0.96);
        if (footL) {
          _tB.setFromMatrixPosition(ikLeg.foot.matrixWorld);
          _tB.y += 0.04;
          aimBoneToward(loL, footL, _tB, 0.96);
        }
      }

      if (bones.leftFoot && bones.rightFoot) {
        bones.leftFoot.updateWorldMatrix(true, false);
        bones.rightFoot.updateWorldMatrix(true, false);
        const glbMinY = Math.min(
          _pA.setFromMatrixPosition(bones.leftFoot.matrixWorld).y,
          _pB.setFromMatrixPosition(bones.rightFoot.matrixWorld).y,
        );
        const ikMinY = Math.min(
          _tA.setFromMatrixPosition(actor.arms[0].foot.matrixWorld).y,
          _tB.setFromMatrixPosition(actor.arms[1].foot.matrixWorld).y,
        );
        const rootScale = actor.root.scale.x || 1;
        wrapper.position.y +=
          (ikMinY - glbMinY + 0.04 * rootScale) / rootScale;
        wrapper.updateMatrixWorld(true);
      }
    };
  }

  actor.root.add(wrapper);
  if(opts.builtin)actor.root.add(equipment);
  actor.glbSkin = {
    equipment,
    grip:weaponR,
    bladeTip:bladeTipR,
    wrapper,
    bones,
    glbMats,
    hiddenOriginals,
    sync,
    hasOwnSword,
    builtin: !!opts.builtin,
    animated: animations.length > 0,
    label: opts.label || "GLB",
    getBladePoints:
      bladeBaseR && bladeTipR
        ? (outBase, outTip) => {
            bladeBaseR.getWorldPosition(outBase);
            bladeTipR.getWorldPosition(outTip);
          }
        : null,
    getOffhandBladePoints:
      bladeBaseL && bladeTipL
        ? (outBase, outTip) => {
            bladeBaseL.getWorldPosition(outBase);
            bladeTipL.getWorldPosition(outTip);
          }
        : null,
  };
  return actor.glbSkin;
}

export function detachGLBSkin(actor) {
  if (!actor?.glbSkin) return;
  const { wrapper, hiddenOriginals } = actor.glbSkin;
  if(actor.glbSkin.builtin){
    const palettes=new Set();
    wrapper.traverse(o=>{if(o.isSkinnedMesh)palettes.add(o.skeleton)});
    for(const skeleton of palettes)skeleton.dispose();
    actor.glbSkin.sync.dispose?.();
  }
  actor.root.remove(wrapper, actor.glbSkin.equipment);
  for (const child of hiddenOriginals) child.visible = true;
  const gloves = actor.sword?.getObjectByName("Gloves");
  if (gloves) gloves.visible = true;
  actor.glbSkin = null;
}

export function hasGLBSkin(actor) {
  return !!actor?.glbSkin;
}

function base64ToArrayBuffer(b64) {
  const bin = atob(b64);
  const len = bin.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) bytes[i] = bin.charCodeAt(i);
  return bytes.buffer;
}

export async function loadSharedAnims() {
  if (sharedAnimsPromise) return sharedAnimsPromise;
  sharedAnimsPromise = loadBuiltinGLB("samurai_anims")
    .then((res) => res.animations || [])
    .catch(err => {sharedAnimsPromise=null;throw err});
  return sharedAnimsPromise;
}

export async function loadBuiltinGLB(name) {
  if (cache.has(name)) return cache.get(name);
  const embedded = globalThis.__KAGE_GLBS__?.[name];
  const promise = new Promise((resolve, reject) => {
    if (embedded) {
      loader.parse(
        base64ToArrayBuffer(embedded),
        "",
        (gltf) => resolve({ scene: gltf.scene, animations: gltf.animations || [] }),
        reject,
      );
      return;
    }
    if (typeof location !== "undefined" && location.protocol === "file:") {
      reject(new Error("Skipped external GLB fetch on file://"));
      return;
    }
    loader.load(
      "./models/" + name + ".glb",
      (gltf) => resolve({ scene: gltf.scene, animations: gltf.animations || [] }),
      undefined,
      reject,
    );
  });
  promise.catch(()=>cache.delete(name));
  cache.set(name, promise);
  return promise;
}

export function loadCustomGLBFile(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      loader.parse(
        reader.result,
        "",
        (gltf) => resolve({ scene: gltf.scene, animations: gltf.animations || [] }),
        (err) => reject(err),
      );
    };
    reader.onerror = () => reject(reader.error);
    reader.readAsArrayBuffer(file);
  });
}
