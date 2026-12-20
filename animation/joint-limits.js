// A stance beyond reach is resolved at the pelvis, then the foot if it is
// still too far laterally. IK never scales a limb to close an impossible gap.
export function seatHips(anchors, ankles, y, length) {
  let result = y;
  for (let i = 0; i < 2; i++) {
    const a = anchors[i],
      b = ankles[i];
    const h = Math.sqrt(
      Math.max(0.09, length ** 2 - (a.x - b.x) ** 2 - (a.z - b.z) ** 2),
    );
    result = Math.min(result, b.y + h - a.y);
  }
  result = Math.max(y - 0.095, result);
  for (let i = 0; i < 2; i++) {
    const a = anchors[i],
      b = ankles[i];
    a.y += result;
    const range = Math.sqrt(Math.max(0.001, length ** 2 - (a.y - b.y) ** 2));
    const d = Math.hypot(b.x - a.x, b.z - a.z);
    if (d > range) {
      b.x = a.x + ((b.x - a.x) * range) / d;
      b.z = a.z + ((b.z - a.z) * range) / d;
    }
  }
  return result;
}
