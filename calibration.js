// Optional adapters for GLB assets. Markers are ordinary named nodes in the GLB.
import { Group, Vector3, Matrix4 } from "three";
function required(model, name) {
  const n = model.getObjectByName(name);
  if (!n) throw new Error("Missing GLB marker " + name);
  return n;
}
function basis(origin, up, front) {
  const y = up.clone().sub(origin).normalize();
  const x = y.clone().cross(front.clone().sub(origin));
  if (x.lengthSq() < 1e-10)
    throw new Error("Alignment markers overlap or are collinear");
  x.normalize();
  return new Matrix4().makeBasis(x, y, x.clone().cross(y)).setPosition(origin);
}
const world = (node) => node.getWorldPosition(new Vector3());
// Supply a detached GLB scene in neutral pose. Crown excludes hair, horns and headgear.
export function fitBody(model, height) {
  if (model.parent || !(height > 0))
    throw new Error("Expected detached model and positive height");
  const [feet, crown, forward] = ["Soles", "Crown", "Forward"].map((k) =>
    world(required(model, k)),
  );
  const frame = basis(feet, crown, forward).invert(),
    ratio = height / feet.distanceTo(crown);
  const wrapper = new Group();
  wrapper.add(model);
  wrapper.applyMatrix4(
    new Matrix4().makeScale(ratio, ratio, ratio).multiply(frame),
  );
  return wrapper;
}
// Use after playing a skeletal clip. Both palm markers lie on the hilt centreline.
// EdgeSide on the front palm sets weapon roll. No negative/mirrored scale.
export function bindSword(actor, model) {
  const [back, front, edge] = ["PalmRear", "PalmFront", "EdgeSide"].map((k) =>
    required(model, k),
  );
  const sword = actor.sword;
  const local = basis(
    new Vector3(0, -0.126, 0),
    new Vector3(0, 0.048, 0),
    new Vector3(0, 0.048, 1),
  ).invert();
  return () => {
    const p = world(back),
      q = world(front);
    const parent = sword.parent;
    parent.updateWorldMatrix(true, false);
    const target = new Matrix4().copy(parent.matrixWorld).invert();
    const inParent = (v) => v.applyMatrix4(target);
    inParent(p);
    inParent(q);
    const frame = basis(p, q, inParent(world(edge)));
    const length = p.distanceTo(q) / 0.174;
    frame.scale(new Vector3(length, length, length)).multiply(local);
    frame.decompose(sword.position, sword.quaternion, sword.scale);
    sword.updateMatrixWorld(true);
    return length;
  };
}
