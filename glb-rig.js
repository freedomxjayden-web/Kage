import * as T from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import * as SkeletonUtils from "three/addons/utils/SkeletonUtils.js";

const loader = new GLTFLoader();
const cache = new Map();

// Inject stylized Chiaroscuro + sharp Anime Fresnel rim-light & subtle grazing ink edge onto loaded GLB materials
function enhanceGLBMaterial(mat) {
  if (!mat || !mat.isMeshStandardMaterial || mat.userData.kageStyled) return;
  mat.userData.kageStyled = true;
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
  leftUpperArm: /(left|l[._-])?(upper_?arm|arm|shoulder_?upper)(?!.*(fore|lower|hand|clavicle|collar))|^mixamorig[:_]?leftarm$/i,
  leftLowerArm: /(left|l[._-])?(fore_?arm|lower_?arm)|^mixamorig[:_]?leftforearm$/i,
  leftHand: /(left|l[._-])?hand$|^mixamorig[:_]?lefthand$/i,
  rightUpperArm: /(right|r[._-])?(upper_?arm|arm|shoulder_?upper)(?!.*(fore|lower|hand|clavicle|collar))|^mixamorig[:_]?rightarm$/i,
  rightLowerArm: /(right|r[._-])?(fore_?arm|lower_?arm)|^mixamorig[:_]?rightforearm$/i,
  rightHand: /(right|r[._-])?hand$|^mixamorig[:_]?righthand$/i,
  leftUpperLeg: /(left|l[._-])?(up_?leg|upper_?leg|thigh)|^mixamorig[:_]?leftupleg$/i,
  leftLowerLeg: /(left|l[._-])?(lower_?leg|shin|calf|leg$)|^mixamorig[:_]?leftleg$/i,
  leftFoot: /(left|l[._-])?foot$|^mixamorig[:_]?leftfoot$/i,
  rightUpperLeg: /(right|r[._-])?(up_?leg|upper_?leg|thigh)|^mixamorig[:_]?rightupleg$/i,
  rightLowerLeg: /(right|r[._-])?(lower_?leg|shin|calf|leg$)|^mixamorig[:_]?rightleg$/i,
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
  _chestQ = new T.Quaternion();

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

export function attachGLBSkin(actor, sourceScene, opts = {}) {
  detachGLBSkin(actor);
  const clone = SkeletonUtils.clone(sourceScene);
  const wrapper = new T.Group();
  wrapper.name = "GLBSkin";
  wrapper.add(clone);

  // Measure neutral bounding box & normalize height cleanly to match samurai / boss rig
  clone.updateMatrixWorld(true);
  const box = new T.Box3().setFromObject(clone);
  const rawHeight = Math.max(0.2, box.max.y - box.min.y);
  const targetHeight = opts.height || 1.82;
  const s = targetHeight / rawHeight;
  clone.scale.setScalar(s);
  clone.position.set(
    -((box.min.x + box.max.x) * 0.5) * s,
    -box.min.y * s,
    -((box.min.z + box.max.z) * 0.5) * s,
  );
  if (opts.flipFacing) clone.rotation.y = Math.PI;

  const glbMats = [];
  clone.traverse((o) => {
    if (o.isMesh) {
      o.castShadow = true;
      o.receiveShadow = true;
      o.frustumCulled = false;
      const ms = Array.isArray(o.material) ? o.material : [o.material];
      ms.forEach((m) => {
        if (m) {
          enhanceGLBMaterial(m);
          glbMats.push(m);
        }
      });
    }
  });

  const bones = findHumanoidBones(clone);
  const restQuats = new Map();
  for (const b of Object.values(bones)) {
    if (b) restQuats.set(b, b.quaternion.clone());
  }
  const restHipsPos = bones.hips ? bones.hips.position.clone() : new T.Vector3();

  // Hide procedural body & limbs while keeping our sharp sword, trails, and contact shadows active!
  const hiddenOriginals = [];
  for (const child of actor.root.children) {
    if (
      child === actor.sword ||
      child === actor.second?.sword ||
      child.userData?.isContactShadow
    )
      continue;
    if (child.visible) {
      child.visible = false;
      hiddenOriginals.push(child);
    }
  }
  const gloves = actor.sword.getObjectByName("Gloves");
  if (gloves) gloves.visible = false;

  actor.root.add(wrapper);

  // Sync GLB skinned skeleton every frame directly from our solved IK samurai rig!
  function sync() {
    actor.root.updateMatrixWorld(true);
    // Reset to rest pose first so incremental aiming is deterministic & drift-free
    for (const [b, q] of restQuats.entries()) b.quaternion.copy(q);
    if (bones.hips) bones.hips.position.copy(restHipsPos);
    wrapper.position.set(0, 0, 0);
    wrapper.updateMatrixWorld(true);

    // 1. Align Hips / Pelvis position & rotation
    if (bones.hips) {
      _tA.setFromMatrixPosition(actor.rig.pelvis.matrixWorld);
      _pA.setFromMatrixPosition(bones.hips.matrixWorld);
      // Apply pelvis delta in actor.root local space
      const localDelta = _tA.clone().sub(_pA);
      const invRoot = actor.root.matrixWorld.clone().invert();
      localDelta.transformDirection(invRoot);
      const rootScale = actor.root.scale.x || 1;
      wrapper.position.addScaledVector(
        _tA.clone().sub(_pA).applyQuaternion(actor.root.quaternion.clone().invert()),
        1 / rootScale,
      );
      _pelvisQ.copy(actor.rig.pelvis.quaternion);
      bones.hips.quaternion.multiply(_pelvisQ);
      wrapper.updateMatrixWorld(true);
    }

    // 2. Spine, Chest & Head orientation
    if (bones.spine) {
      bones.spine.quaternion.multiply(actor.rig.spine.quaternion);
    }
    if (bones.chest) {
      _chestQ.copy(actor.rig.chest.quaternion);
      bones.chest.quaternion.multiply(_chestQ);
    }
    if (bones.head) {
      bones.head.quaternion.multiply(actor.head.quaternion);
    }
    wrapper.updateMatrixWorld(true);

    // 3. Arms IK Retargeting: arms[0] = Right (-X), arms[1] = Left (+X)
    const armPairs = [
      [actor.arms[0], actor.grips[0], bones.rightUpperArm, bones.rightLowerArm, bones.rightHand],
      [actor.arms[1], actor.grips[1], bones.leftUpperArm, bones.leftLowerArm, bones.leftHand],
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

    // 4. Legs IK Retargeting: arms[0] = Right (-X), arms[1] = Left (+X)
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
    // Ground-plant correction: ensure lowest GLB foot aligns flush with lowest IK foot (zero hovering!)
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
      wrapper.position.y += (ikMinY - glbMinY + 0.04 * rootScale) / rootScale;
      wrapper.updateMatrixWorld(true);
      // Re-aim arms after ground-plant adjustment so hands stay locked flush on the sword hilt!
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
  }

  actor.glbSkin = {
    wrapper,
    bones,
    glbMats,
    hiddenOriginals,
    sync,
    label: opts.label || "GLB",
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
        (gltf) => resolve(gltf.scene),
        reject,
      );
      return;
    }
    loader.load(
      "./models/" + name + ".glb",
      (gltf) => resolve(gltf.scene),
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
        (gltf) => resolve(gltf.scene),
        (err) => reject(err),
      );
    };
    reader.onerror = () => reject(reader.error);
    reader.readAsArrayBuffer(file);
  });
}
