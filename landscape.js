// Seeded ink landscape. Draw once for each viewport and keep animation separate.
export function landscape(canvas) {
  let w = (canvas.width = Math.round(
      innerWidth * Math.min(devicePixelRatio, 1.6),
    )),
    h = (canvas.height = Math.round(
      innerHeight * Math.min(devicePixelRatio, 1.6),
    ));
  const c = canvas.getContext("2d"),
    s = h / 900,
    W = w / s,
    portrait = W < 860;
  c.scale(s, s);
  let seed = 7493;
  function rand() {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  }
  function poly(color, ...pts) {
    c.fillStyle = color;
    c.beginPath();
    for (let [x, y] of pts) c.lineTo(x, y);
    c.closePath();
    c.fill();
  }
  function disk(color, x, y, r, b = r, a = 0) {
    c.fillStyle = color;
    c.beginPath();
    c.ellipse(x, y, r, b, a, 0, Math.PI * 2);
    c.fill();
  }
  function grad(a, b, stops) {
    let g = c.createLinearGradient(0, a, 0, b);
    stops.forEach(([p, f]) => g.addColorStop(p, f));
    return g;
  }
  c.fillStyle = grad(0, 900, [
    [0, "#52101b"],
    [0.24, "#b1291d"],
    [0.5, "#ed5832"],
    [0.7, "#ffac61"],
    [1, "#661d1a"],
  ]);
  c.fillRect(0, 0, W, 900);
  const sx = W * (portrait ? 0.68 : 0.697),
    sy = portrait ? 222 : 350,
    r = Math.min(W * 0.295, 288);
  disk(
    grad(sy - r, sy + r, [
      [0, "#fff0c1"],
      [0.62, "#ffcf83"],
      [1, "#ff9a58"],
    ]),
    sx,
    sy,
    r,
  );
  function cloud(x, y, len, m, color) {
    for (let j = 0; j < 52; j++) {
      let f = rand() - 0.5;
      disk(
        color,
        x + f * len,
        y + (rand() - 0.5) * m * (1 - 3 * f * f),
        len * (0.05 + 0.22 * rand()),
        rand() * m * 0.121 + 0.45,
        -0.032,
      );
    }
  }
  for (let i = 0; i < 46; i++)
    cloud(
      rand() * W,
      rand() * 540,
      100 + rand() * 430,
      rand() * 68,
      rand() > 0.48 ? "#ffb3640c" : "#7f12140b",
    );
  for (let j = 0; j < 3; j++)
    cloud(
      sx + r * (j === 1 ? 0.86 : -1.05),
      sy + r * (0.06 + j * 0.33),
      r * 1.76,
      16,
      "#d644221a",
    );
  function pine(x, y, m, col) {
    poly(col, [x - m * 0.02, y], [x, y - m], [x + m * 0.026, y]);
    for (let i = 0; i < 11; i++) {
      let a = i / 11,
        b = y - m + m * a * 0.84,
        k = m * (0.055 + 0.157 * a);
      poly(
        col,
        [x, b],
        [x - k * (0.53 + rand()), b + m * 0.24],
        [x, b + m * 0.192],
        [x + k * (0.58 + rand()), b + m * 0.25],
      );
    }
  }
  function ridge(y, amp, col, trees = 0) {
    let p = [],
      b = 0;
    for (let x = -5; x < W + 6; x += 3) {
      b = b * 0.967 + rand() * 7 - 3.5;
      let Y =
        y +
        amp *
          (0.33 * Math.sin(x * 0.014 + y) +
            0.23 * Math.cos(x * 0.029 + y) +
            0.39 * Math.sin(x * 0.006) +
            0.11 * Math.sin(x * 0.064)) +
        b;
      p.push([x, Y]);
      if (trees && rand() > 0.48) pine(x, Y + 6, (0.14 + rand()) * trees, col);
    }
    poly(col, ...p, [W, 920], [0, 920]);
  }
  ridge(467, 101, "#b33228a1");
  ridge(525, 81, "#872127d7", 30);
  function pagoda(x, y, k, col) {
    c.save();
    c.translate(x, y);
    c.scale(k, k);
    poly(col, [-6, -162], [0, -301], [6, -162]);
    for (let i = 0; i < 8; i++) disk(col, 0, -256 + i * 6, 6, 2);
    for (let i = 0; i < 5; i++) {
      let a = -161 + 34 * i,
        b = 53 + i * 6;
      c.fillStyle = col;
      c.fillRect(-b * 0.46, a - 12, b * 0.92, 43);
      for (let f of [-1, 1]) {
        poly(
          col,
          [0, a - (i ? 29 : 52)],
          [b * 0.25 * f, a - 15],
          [b * 0.61 * f, a - 6],
          [b * 0.87 * f, a - 4],
          [b * 1.08 * f, a - 12],
          [b * 0.93 * f, a - 1],
          [0, a + 12],
        );
        for (let j = 0; j < 7; j++)
          c.fillRect(f * (b * 0.51 + j * 3), a + 3 - j, j % 2 ? 1 : 2, 6);
        for (let j = 0; j < 2; j++) {
          c.fillStyle = "#e56836";
          c.fillRect(f * (6 + j * 9), a + 13, 3, 7);
        }
        c.fillStyle = col;
      }
      c.fillRect(-b * 0.65, a + 23, b * 1.3, 3);
    }
    c.restore();
  }
  pagoda(W * 0.908, 510, 0.85, "#611c24");
  ridge(587, 66, "#531922", 53);
  ridge(635, 52, "#28121b", 73);
  // gnarled ink pine silhouette with clustered needles
  function branch(x, y, len, angle, thick, depth) {
    let X = x + len * Math.cos(angle),
      Y = y + len * Math.sin(angle),
      d = thick * Math.sin(angle),
      e = thick * Math.cos(angle),
      col = "#160f17";
    poly(
      col,
      [x - d, y + e],
      [x + d, y - e],
      [X + 0.64 * d, Y - 0.64 * e],
      [X - 0.72 * d, Y + 0.72 * e],
    );
    if (depth > 0) {
      branch(
        X,
        Y,
        len * (0.68 + rand() * 0.2),
        angle + (rand() - 0.55) * 0.93,
        thick * 0.68,
        depth - 1,
      );
      branch(
        X,
        Y,
        len * (0.46 + rand() * 0.33),
        angle + (rand() < 0.5 ? 1 : -1) * (0.34 + rand() * 0.87),
        thick * 0.54,
        depth - 1,
      );
    } else {
      for (let i = 0; i < 36; i++) {
        let a = rand() * 6.28,
          q = rand() * 34;
        disk(
          "#140e16ed",
          X + q * Math.cos(a),
          Y + q * Math.sin(a) * 0.43,
          rand() * 10 + 0.5,
          1 + rand() * 2,
          a,
        );
      }
    }
  }
  branch(W + 21, -9, Math.min(112, W * 0.085), 2.98, 17, 5);

  for (let i = 0; i < 12; i++) {
    const x = sx + (rand() - 0.5) * r * 1.6 - r * 0.78,
      y = sy - r * 0.38 + rand() * 117,
      a = 3 + rand() * 9;
    for (let f of [-1, 1])
      poly(
        "#341418",
        [x, y],
        [x + f * a * 0.39, y - a * 0.52],
        [x + f * a, y - a * (0.22 + rand() * 0.7)],
        [x + f * a * 0.41, y - a * 0.29],
        [x, y + a * 0.22],
      );
  }
  for (let i = 0; i < W * 0.52; i++) {
    let x = rand() * W,
      y = 722 + rand() * 76,
      m = 147 * rand() + 23;
    poly(
      "#130e14",
      [x - 2, y],
      [x - 4, y - m * 0.45],
      [x - m * 0.42, y - m],
      [x, y - m * 0.54],
      [x + 3, y],
    );
    if (rand() < 0.32) disk("#21111a", x - m * 0.39, y - m, 2, 17, -0.52);
  }
  {
    c.fillStyle = grad(594, 883, [
      [0, "#0e0b1200"],
      [0.62, "#0b0a0ffe"],
      [1, "#09080d"],
    ]);
    c.fillRect(0, 590, W, 320);
    let a = c.createLinearGradient(0, 0, W * (portrait ? 0.88 : 0.644), 0);
    a.addColorStop(0, "#0b090ffd");
    a.addColorStop(0.41, "#130d13ea");
    a.addColorStop(0.73, "#1c0d14b6");
    a.addColorStop(1, "#24111800");
    c.fillStyle = a;
    c.fillRect(0, 0, W, 900);
  }
  const img = c.getImageData(0, 0, w, h),
    d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    const n = (rand() - 0.5) * 15;
    for (let j = 0; j < 3; j++) d[i + j] += n;
  }
  c.putImageData(img, 0, 0);
}
