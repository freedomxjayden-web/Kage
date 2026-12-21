import * as T from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { DRACOLoader } from "three/addons/loaders/DRACOLoader.js";
import * as SkeletonUtils from "three/addons/utils/SkeletonUtils.js";

const dracoLoader = new DRACOLoader();
dracoLoader.setDecoderPath("./draco/");
if (typeof location !== "undefined" && location.protocol !== "file:") {
  dracoLoader.preload();
}

const loader = new GLTFLoader();
loader.setDRACOLoader(dracoLoader);

const cache = new Map();

// Enhance PBR GLB materials:
// - Authored PBR (with normalMap / roughnessMap / map) gets crisp anisotropy + restrained cinematic rim
// - Flat untextured procedural GLBs get stronger Chiaroscuro rim & grazing ink edge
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
    // Keep authored PBR fidelity + subtle studio rim lift so dark armor stays crisp against night skies
    mat.onBeforeCompile = (shader) => {
      shader.fragmentShader = shader.fragmentShader.replace(
        "#include <dithering_fragment>",
        `
        vec3 gView = normalize( vViewPosition );
        float gNdotV = clamp( abs( dot( normalize( normal ), gView ) ), 0.0, 1.0 );
        float gRim = smoothstep( 0.62, 0.94, 1.0 - gNdotV );
        gl_FragColor.rgb += mix( vec3( 0.82, 0.90, 1.0 ), vec3( 1.0, 0.72, 0.44 ), 0.5 ) * gRim * 0.16;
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
      float gRim = smoothstep( 0.54, 0.88, 1.0 - gNdotV );
      float gEdge = smoothstep( 0.84, 0.96, 1.0 - gNdotV );
      gl_FragColor.rgb = mix( gl_FragColor.rgb, gl_FragColor.rgb * 0.22, gEdge * 0.55 );
      gl_FragColor.rgb += mix( vec3( 0.72, 0.88, 1.0 ), vec3( 1.0, 0.62, 0.34 ), 0.45 ) * gRim * 0.38;
      #include <dithering_fragment>
      `,
    );
  };
  mat.needsUpdate = true;
}

const BONE_PATTERNS = {
  hips: /^(mixamorig[:_]?)?(hips|pelvis)$/i,
  spine: /^(mixamorig[:_]?)?(spine|spine1|spine_01)$/i,
  chest: /^(mixamorig[:_]?)?(chest|spine2|upperchest|spine_02)$/i,
  neck: /^(mixamorig[:_]?)?(neck|neck_01)$/i,
  head: /^(mixamorig[:_]?)?(head)$/i,
  leftUpperArm:
    /(left|l[._-])?(upper_?arm|arm|shoulder_?upper)(?!.*(fore|lower|hand|clavicle|collar))|^mixamorig[:_]?leftarm$/i,
  leftLowerArm:
    /(left|l[._-])?(fore_?arm|lower_?arm)|^mixamorig[:_]?leftforearm$/i,
  leftHand: /(left|l[._-])?hand$|^mixamorig[:_]?lefthand$/i,
  rightUpperArm:
    /(right|r[._-])?(upper_?arm|arm|shoulder_?upper)(?!.*(fore|lower|hand|clavicle|collar))|^mixamorig[:_]?rightarm$/i,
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
    if (o.isBone) all.push(o);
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
  _scaleTmp = new T.Vector3();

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

// Mount an equipment mesh onto a skeleton joint with exact world-scale cancellation (offsets in meters!)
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

// Build a real Three.js AnimationMixer controller that drives the sculpted Mixamo samurai
// with frame-accurate time-warped swordplay synced to Kage's duel.js combat windows!
function buildMixerController(clone, animations, bones, wrapper) {
  const mixer = new T.AnimationMixer(clone);
  const actions = {};
  const clips = {};

  for (const clip of animations) {
    const key = clip.name.toLowerCase().replace(/[^a-z0-9]/g, "");
    clips[key] = clip;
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
  const actSlash = pickAct("slash");
  const actCrouchSlash = pickAct("crouchslash", "slash");
  const actJumpHit = pickAct("jumphit", "slash");
  const actKick = pickAct("kick", "slash");
  const actCrouch = pickAct("crouch", "idle");
  const actJump = pickAct("bigjump", "jump", "swordrun");
  const actLanding = pickAct("landing", "crouch");
  const actFloating = pickAct("floating", "jump", "idle");

  // Loop locomotion clips permanently so speed blends are seamless (zero mid-fade pop!)
  for (const a of [actIdle, actWalk, actRun, actCrouch, actFloating]) {
    if (a) {
      a.setLoop(T.LoopRepeat, Infinity);
      a.play();
    }
  }
  for (const a of [actSlash, actCrouchSlash, actJumpHit, actKick, actJump, actLanding]) {
    if (a) {
      a.setLoop(T.LoopOnce, 1);
      a.clampWhenFinished = true;
      a.play();
    }
  }
  if (actIdle) actIdle.setEffectiveWeight(1);

  // Calibrate foot ground-contact height on Idle frame 0 so boots sit dead flush at y = 0!
  mixer.update(0);
  clone.updateMatrixWorld(true);
  const bodyMesh = clone.getObjectByName("SamuraiBody");
  let baseGroundY = 0;
  if (bones.leftFoot && bones.rightFoot) {
    const lY = _pA.setFromMatrixPosition(bones.leftFoot.matrixWorld).y;
    const rY = _pB.setFromMatrixPosition(bones.rightFoot.matrixWorld).y;
    // Foot bone sits at ankle (~0.085m above sole); subtract sole thickness so boot touches deck
    const soleY = Math.min(lY, rY) - 0.085;
    baseGroundY = -soleY;
    clone.position.y += baseGroundY;
    clone.updateMatrixWorld(true);
  } else if (bodyMesh) {
    const idleBox = new T.Box3().setFromObject(bodyMesh);
    clone.position.y -= idleBox.min.y;
    clone.updateMatrixWorld(true);
  }

  const weights = new Map();
  for (const a of Object.values(actions)) weights.set(a, a === actIdle ? 1 : 0);

  let activeOneShot = null;
  let lastAttackKey = "";
  let guardPoseBlend = 0;
  let deathPitch = 0;

  // Map Kage attack styles to Mixamo mocap clips + normalized [start, hit, end] keyframes
  function resolveAttackSpec(style) {
    if (style === "sweep" || style === "spinSlash" || style === "dashCut") {
      return { act: actCrouchSlash, start: 0.12, hit: 0.62, end: 0.94 };
    }
    if (
      style === "finisher" ||
      style === "launcher" ||
      style === "airCut" ||
      style === "ultimate" ||
      style === "deathblow"
    ) {
      return { act: actJumpHit, start: 0.08, hit: 0.39, end: 0.72 };
    }
    if (style === "bash" || style === "thrust") {
      return { act: actKick, start: 0.08, hit: 0.42, end: 0.76 };
    }
    // cut, follow, special, retreat
    return {
      act: actSlash,
      start: style === "follow" ? 0.16 : 0.08,
      hit: 0.39,
      end: 0.68,
    };
  }

  // Time-warp a Mixamo attack clip directly onto duel.js's (age, wind, total) so the blade
  // crosses the opponent on the EXACT millisecond hit detection fires!
  function sampleAttackNormalized(age, wind, total, spec) {
    const w = Math.max(0.08, wind || 0.28);
    const dur = Math.max(w + 0.16, total || w + 0.35);
    const hitEnd = Math.min(dur, w + 0.11);
    if (age <= w) {
      const u = clamp(age / w, 0, 1);
      // Ease-in anticipation hold then accelerate into strike
      const eased = u * u * (3 - 2 * u);
      return lerp(spec.start, spec.hit - 0.04, eased);
    }
    if (age <= hitEnd) {
      const u = clamp((age - w) / Math.max(0.02, hitEnd - w), 0, 1);
      return lerp(spec.hit - 0.04, spec.hit + 0.1, u);
    }
    const u = clamp((age - hitEnd) / Math.max(0.04, dur - hitEnd), 0, 1);
    return lerp(spec.hit + 0.1, spec.end, 1 - (1 - u) * (1 - u));
  }

  function setTargetWeights(targetMap, dt, rate = 14) {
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
    const stepDt = clamp(dt || 0.016, 0, 0.06);
    const target = new Map();
    const action = s?.action || "idle";
    const speed = s?.speed || 0;
    const airborne = (s?.airY || 0) > 0.1;

    // Reset dynamic wrapper offsets (airY lift is handled by main.js on actor.root.position.y,
    // so keep wrapper local Y cleanly zeroed except death collapse!)
    wrapper.position.set(0, 0, 0);
    wrapper.rotation.set(0, 0, 0);

    let wantGuardOverlay = 0;

    if (action === "dead") {
      if (actLanding) {
        target.set(actLanding, 1);
        const dur = actLanding.getClip().duration;
        actLanding.time = clamp((s.age || 0) * 1.15, 0, dur * 0.82);
        actLanding.setEffectiveTimeScale(0);
      }
      deathPitch = lerp(deathPitch, -1.38, 1 - Math.exp(-7 * stepDt));
      wrapper.rotation.x = deathPitch;
      wrapper.position.y = Math.sin(Math.abs(deathPitch)) * 0.14;
      setTargetWeights(target, stepDt, 12);
    } else {
      deathPitch = 0;
      if (action === "attack") {
        const spec = resolveAttackSpec(s.style);
        const atkKey = (s.style || "cut") + ":" + Math.round((s.wind || 0) * 100);
        if (atkKey !== lastAttackKey || activeOneShot !== spec.act) {
          lastAttackKey = atkKey;
          activeOneShot = spec.act;
        }
        if (spec.act) {
          const clipDur = spec.act.getClip().duration;
          const normT = sampleAttackNormalized(s.age || 0, s.wind, s.total, spec);
          spec.act.time = clamp(normT * clipDur, 0, clipDur - 0.001);
          spec.act.setEffectiveTimeScale(0); // Driven frame-accurately by duel.js!
          target.set(spec.act, 1);
        }
        setTargetWeights(target, stepDt, 24);
      } else {
        lastAttackKey = "";
        activeOneShot = null;
        if (airborne && actFloating) {
          target.set(actFloating, 1);
          setTargetWeights(target, stepDt, 14);
        } else if (action === "dodge" && actJump) {
          const clipDur = actJump.getClip().duration;
          const u = clamp((s.age || 0) / Math.max(0.18, s.total || 0.34), 0, 1);
          actJump.time = lerp(0.18, 0.72, u) * clipDur;
          actJump.setEffectiveTimeScale(0);
          target.set(actJump, 1);
          setTargetWeights(target, stepDt, 22);
        } else if (action === "block") {
          // Firm, upright samurai chudan guard (mostly Idle + subtle grounded crouch)
          if (actIdle) target.set(actIdle, 0.72);
          if (actCrouch) target.set(actCrouch, 0.28);
          wantGuardOverlay = 1;
          setTargetWeights(target, stepDt, 20);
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
          setTargetWeights(target, stepDt, 18);
        } else {
          // Continuous phase-locked Idle -> Walk -> SwordRun locomotion!
          const toWalk = menu ? 0 : clamp(speed / 1.55, 0, 1);
          const toRun = menu ? 0 : clamp((speed - 1.55) / 2.2, 0, 1);
          const wRun = toRun;
          const wWalk = (1 - toRun) * toWalk;
          const wIdle = (1 - toRun) * (1 - toWalk);
          if (actIdle) {
            actIdle.setEffectiveTimeScale(menu ? 0.85 : 1.0);
            target.set(actIdle, wIdle);
          }
          if (actWalk) {
            const strideRate = speed > 0.08 ? clamp(speed / 1.35, 0.75, 2.2) : 1;
            actWalk.setEffectiveTimeScale(strideRate);
            target.set(actWalk, wWalk);
          }
          if (actRun) {
            const strideRate = speed > 0.08 ? clamp(speed / 2.8, 0.85, 2.3) : 1;
            actRun.setEffectiveTimeScale(strideRate);
            target.set(actRun, wRun);
            if (actWalk && wWalk > 0.01 && wRun > 0.01) {
              const wd = actWalk.getClip().duration || 1;
              const rd = actRun.getClip().duration || 1;
              actRun.time = ((actWalk.time % wd) / wd) * rd;
            }
          }
          setTargetWeights(target, stepDt, 14);
        }
      }
    }

    mixer.update(stepDt);

    // Subtle procedural upper-body sword-guard raise during block/parry so blade clearly deflects incoming hits!
    guardPoseBlend = lerp(
      guardPoseBlend,
      wantGuardOverlay,
      1 - Math.exp(-18 * stepDt),
    );
    if (guardPoseBlend > 0.01) {
      if (bones.rightUpperArm) {
        bones.rightUpperArm.rotation.x -= 0.58 * guardPoseBlend;
        bones.rightUpperArm.rotation.z -= 0.35 * guardPoseBlend;
      }
      if (bones.rightLowerArm) {
        bones.rightLowerArm.rotation.y -= 0.65 * guardPoseBlend;
      }
      if (bones.leftUpperArm) {
        bones.leftUpperArm.rotation.x -= 0.42 * guardPoseBlend;
        bones.leftUpperArm.rotation.z += 0.25 * guardPoseBlend;
      }
    }

    wrapper.updateMatrixWorld(true);
  };
}

export function attachGLBSkin(actor, sourceAsset, opts = {}) {
  detachGLBSkin(actor);
  const sourceScene = sourceAsset?.scene || sourceAsset;
  const animations = opts.animations || sourceAsset?.animations || [];
  const clone = SkeletonUtils.clone(sourceScene);
  const wrapper = new T.Group();
  wrapper.name = "GLBSkin";
  wrapper.add(clone);

  // Detach bundled equipment before measuring body height so katana tip doesn't skew stature!
  const katanaMesh = clone.getObjectByName("KageKatana");
  const scabbardMesh = clone.getObjectByName("KageScabbard");
  if (katanaMesh) katanaMesh.parent?.remove(katanaMesh);
  if (scabbardMesh) scabbardMesh.parent?.remove(scabbardMesh);

  // Measure neutral bounding box & normalize height cleanly to match samurai / boss rig
  clone.updateMatrixWorld(true);
  const box = new T.Box3().setFromObject(clone);
  const rawHeight = Math.max(0.2, box.max.y - box.min.y);
  const targetHeight = opts.height || 1.84;
  const s = targetHeight / rawHeight;
  clone.scale.setScalar(s);
  clone.position.set(
    -((box.min.x + box.max.x) * 0.5) * s,
    -box.min.y * s,
    -((box.min.z + box.max.z) * 0.5) * s,
  );
  if (opts.flipFacing) clone.rotation.y = Math.PI;

  const glbMats = [];
  const processNode = (rootObj) => {
    if (!rootObj) return;
    rootObj.traverse((o) => {
      if (o.isMesh) {
        o.castShadow = true;
        o.receiveShadow = true;
        o.frustumCulled = false;
        const ms = Array.isArray(o.material) ? o.material : [o.material];
        ms.forEach((m) => {
          if (m) {
            const hasPBR = !!(m.map || m.normalMap || m.roughnessMap);
            enhanceGLBMaterial(m, hasPBR);
            glbMats.push(m);
          }
        });
      }
    });
  };
  processNode(clone);
  processNode(katanaMesh);
  processNode(scabbardMesh);

  const bones = findHumanoidBones(clone);

  // Mount bundled sculpted Katana & Scabbard onto RightHand & Hips!
  let bladeBase = null;
  let bladeTip = null;
  const hasOwnSword = !!(katanaMesh && bones.rightHand);
  if (hasOwnSword) {
    mountOnBone(katanaMesh, bones.rightHand, {
      position: [-0.051, 0.102, 0.052],
      rotation: [-168.3, 84, -0.8],
      scale: 1.06,
    });
    bladeBase = new T.Object3D();
    bladeBase.position.set(0, 0, 0.05);
    katanaMesh.add(bladeBase);
    bladeTip = new T.Object3D();
    bladeTip.position.set(0, 0, 0.96);
    katanaMesh.add(bladeTip);
  }
  if (scabbardMesh && bones.hips) {
    mountOnBone(scabbardMesh, bones.hips, {
      position: [0.16, -0.05, 0.08],
      rotation: [26, -12, 16],
      scale: 0.96,
    });
  }

  // Hide procedural body & limbs (and procedural sword when GLB brings its own sculpted Katana!)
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

  actor.root.add(wrapper);

  let sync;
  if (animations.length > 0) {
    sync = buildMixerController(clone, animations, bones, wrapper);
  } else {
    // Fallback: Real-time IK bone-aiming retargeter for static T-pose GLBs (Bosses / custom user drops)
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
        for (const [ikArm, gripObj, upB, loB, handB] of armPairs) {
          if (!upB || !loB) continue;
          _tA.setFromMatrixPosition(ikArm.lower.matrixWorld);
          aimBoneToward(upB, loB, _tA, 0.98);
          if (handB && gripObj) {
            _tB.setFromMatrixPosition(gripObj.matrixWorld);
            aimBoneToward(loB, handB, _tB, 1.0);
          }
        }
      }
    };
  }

  actor.glbSkin = {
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
      bladeBase && bladeTip
        ? (outBase, outTip) => {
            bladeBase.getWorldPosition(outBase);
            bladeTip.getWorldPosition(outTip);
          }
        : null,
  };
  return actor.glbSkin;
}

export function detachGLBSkin(actor) {
  if (!actor?.glbSkin) return;
  const { wrapper, hiddenOriginals } = actor.glbSkin;
  actor.root.remove(wrapper);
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
