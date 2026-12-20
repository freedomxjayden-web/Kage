// Stance targets are in world space. A planted heel does not rotate around the hip.
export function plant(f, dt, scale) {
  const heavy = !f.id,
    sy = Math.sin(f.yaw),
    cy = Math.cos(f.yaw);
  const moving = Math.hypot(f.vx || 0, f.vz || 0);
  const targets = [-1, 1].map((sign) => {
    const x = sign * (heavy ? 0.205 : 0.157) * scale,
      z = sign * (heavy ? 0.278 : 0.236) * scale;
    const lead = Math.min(0.065, 0.27 / (moving + 0.001));
    return {
      x: f.x + cy * x + sy * z + (f.vx || 0) * lead,
      z: f.z + cy * z - sy * x + (f.vz || 0) * lead,
      y: 0,
      yaw: f.yaw + sign * (sign > 0 ? 0.09 : 0.78),
    };
  });
  if (!f.feet) {
    f.feet = targets;
    f.swingFoot = -1;
    f.lastFoot = 1;
    return;
  }
  const errors = targets.map((t, i) =>
    Math.hypot(t.x - f.feet[i].x, t.z - f.feet[i].z),
  );
  if (f.swingFoot < 0) {
    const i = errors[0] > errors[1] ? 0 : 1;
    if (errors[i] > (moving > 0.2 ? 0.162 : 0.113)) {
      f.swingFoot = errors[1 - f.lastFoot] > 0.165 ? 1 - f.lastFoot : i;
      f.from = { ...f.feet[f.swingFoot] };
      f.progress = 0;
    }
  }
  if (f.swingFoot >= 0) {
    const i = f.swingFoot,
      foot = f.feet[i],
      a = f.from,
      b = targets[i];
    const duration = Math.max(0.063, Math.min(0.158, 0.28 / (moving + 0.1)));
    const t = (f.progress = Math.min(1, f.progress + dt / duration)),
      u = t * t * (3 - 2 * t);
    foot.x = a.x + (b.x - a.x) * u;
    foot.z = a.z + (b.z - a.z) * u;
    foot.y =
      t === 1
        ? 0
        : Math.sin(Math.PI * t) * Math.min(0.135, 0.056 + moving * 0.012);
    foot.yaw =
      a.yaw + Math.atan2(Math.sin(b.yaw - a.yaw), Math.cos(b.yaw - a.yaw)) * u;
    if (t >= 1) {
      f.swingFoot = -1;
      f.lastFoot = i;
      f.landed = (f.landed || 0) + 1;
    }
  }
  // Break the plant only beyond leg reach, e.g. explosive lunges or knockback.
  for (let i = 0; i < 2; i++) {
    const foot = f.feet[i],
      t = targets[i],
      d = Math.hypot(foot.x - t.x, foot.z - t.z);
    if (d > 0.52) {
      foot.x += (t.x - foot.x) * (1 - 0.52 / d);
      foot.z += (t.z - foot.z) * (1 - 0.52 / d);
    }
  }
}
export function ankleLocal(f, i, scale, target) {
  const foot = f.feet[i],
    x = foot.x - f.x,
    z = foot.z - f.z,
    c = Math.cos(f.yaw),
    s = Math.sin(f.yaw);
  target.set(
    (x * c - z * s) / scale,
    0.11 + foot.y / scale,
    (x * s + z * c) / scale,
  );
  return foot.yaw - f.yaw;
}
