import { ease, transition } from "./profiles.js";
import { Quaternion, Vector3 } from "three";
const up = new Vector3(0, 1, 0);
export function orient(pose) {
  pose.q.setFromUnitVectors(up, pose.blade.normalize());
  pose.q.multiply(new Quaternion().setFromAxisAngle(up, pose.roll));
}
export function blend(pose, old, s) {
  const mix = 1 - ease(s.age / transition(s.contact.action, s.action));
  pose.grip.lerp(old.grip, mix);
  // A moving destination can cross the quaternion sign boundary mid-transition.
  // Transport the cutting direction and handle roll independently through guard.
  const separation = 1 - pose.blade.dot(old.blade);
  pose.blade.lerp(old.blade, mix);
  pose.blade.z += separation * mix * (1 - mix) * 1.62;
  for (const key in pose) {
    if (typeof pose[key] !== "number") continue;
    const delta = old[key] - pose[key];
    // A completed revolution is already facing forward at recover/cancel.
    pose[key] +=
      (key === "spin" ? Math.atan2(Math.sin(delta), Math.cos(delta)) : delta) *
      mix;
  }
}
