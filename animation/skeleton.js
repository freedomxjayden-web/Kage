import { Group } from "three";
function joint(parent, name, y = 0) {
  const g = new Group();
  parent.add(g);
  g.name = name;
  g.position.y = y;
  return g;
}
export function skeleton(root, body, head, waist) {
  const pelvis = joint(root, "Pelvis"),
    spine = joint(pelvis, "Spine", 0.095),
    chest = joint(spine, "Chest", 0.135),
    neck = joint(chest, "Neck", 0.335),
    shoulders = [joint(chest, "ClavicleL"), joint(chest, "ClavicleR")];
  chest.add(body);
  body.position.y = -0.23;
  neck.add(head);
  head.position.set(0, 0.143, 0.015);
  if (waist) pelvis.add(waist);
  function solve(p, menu, width, y, fallen) {
    const {
      lean,
      tilt,
      twist,
      stanceYaw,
      spin,
      lateral,
      shift,
      pelvisYaw,
      shoulderDrive,
      block,
      hurt,
      dead,
      stagger,
      pull,
    } = p;
    pelvis.position.set(lateral, y, shift);
    pelvis.rotation.set(lean * 0.16, pelvisYaw + spin, tilt * 0.24, "YXZ");
    spine.rotation.set(
      lean * 0.46,
      twist * 0.44 + stanceYaw * 0.45,
      tilt * 0.32,
      "YXZ",
    );
    chest.position.y = 0.135 + p.breath * 0.52;
    chest.rotation.set(
      lean * 0.38 - p.breath * 0.96,
      twist * 0.56 + stanceYaw * 0.55,
      tilt * 0.44,
      "YXZ",
    );
    const yaw = pelvisYaw + twist + stanceYaw;
    const look = -Math.min(1.1, Math.max(-1.1, yaw)) * 0.95;
    neck.rotation.set(-lean * 0.34, look * 0.54, -tilt * 0.34, "YXZ");
    // Kurosawa killer gaze: tuck chin slightly down under brow/kasa brim instead of stiff chin-up stare
    head.rotation.set(
      0.105 -
        lean * 0.18 +
        (fallen ? -0.36 * hurt : 0) +
        block * 0.038 +
        dead * 0.66,
      look * 0.46,
      -tilt * 0.24 + 0.028 * stagger,
      "YXZ",
    );
    // IK works in character space. Never include the camera or root scale.
    pelvis.updateMatrix();
    spine.updateMatrix();
    chest.updateMatrix();
    const m = pelvis.matrix
      .clone()
      .multiply(spine.matrix)
      .multiply(chest.matrix);
    return shoulders.map((bone, i) => {
      const sign = i * 2 - 1;
      bone.position.set(
        sign * (0.211 * width + 0.012 * pull - 0.015 * block),
        0.218 + 0.016 * pull + 0.014 * block + 0.012 * Math.abs(shoulderDrive),
        0.014 + block * 0.028 - sign * shoulderDrive * 0.57,
      );
      return bone.position.clone().applyMatrix4(m);
    });
  }
  return { pelvis, spine, chest, neck, shoulders, solve };
}
