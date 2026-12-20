// Durations presented to players in milliseconds. Simulation uses seconds.
export const defaults = Object.freeze({
  light: 65,
  heavy: 95,
  clash: 100,
  guard: 75,
  perfect: 110,
  special: 120,
  buffer: 180,
  trail: 0.78,
  shake: 0.84,
  zoom: 0.028,
  size0: 1.08,
  size1: 1.0,
  head0: 0.85,
  head1: 0.83,
  shoulder0: 1.12,
  shoulder1: 0.98,
  legs0: 1.04,
  legs1: 1.055,
});
export const settings = { ...defaults };
export function freezeTime(kind, f) {
  const type =
    kind === "clash"
      ? "clash"
      : kind === "guard"
        ? "guard"
        : kind === "parry" || kind === "perfectDodge" || kind === "guardBreak"
          ? "perfect"
          : kind === "hit"
            ? f.style === "special" || f.style === "finisher"
              ? "special"
              : f.id === 0
                ? "heavy"
                : "light"
            : kind === "armorHit"
              ? "guard"
              : null;
  return type ? settings[type] * 0.001 : 0;
}
export function installPanel() {
  const panel = document.getElementById("tune");
  function toggle() {
    panel.hidden = !panel.hidden;
    if (panel.hidden) panel.querySelector(":focus")?.blur();
  }
  document.getElementById("toggleTune").onclick = toggle;
  panel.querySelector("#closeTune").onclick = toggle;
  panel.querySelector("#moveTune").onclick = () =>
    panel.classList.toggle("right");
  const list = panel.querySelector(".controls");
  const group = (label) => {
    const h = document.createElement("h3");
    h.textContent = label;
    list.append(h);
  };
  function slider(key, title, min, max, step = 1) {
    let row = document.createElement("label");
    row.innerHTML =
      "<span>" +
      title +
      '</span><input id="t-' +
      key +
      '" type="range" min="' +
      min +
      '" max="' +
      max +
      '" step="' +
      step +
      '"><output></output>';
    let input = row.querySelector("input");
    function set(value) {
      settings[key] = +value;
      input.value = value;
      row.lastChild.textContent =
        step === 1 ? value + " ms" : (+value).toFixed(step < 0.01 ? 3 : 2);
    }
    input.oninput = () => set(input.value);
    set(settings[key]);
    list.append(row);
  }
  group("命中定格");
  for (let [key, title] of Object.entries({
    light: "輕裝",
    heavy: "重裝",
    clash: "拼刀",
    guard: "普通格擋",
    perfect: "完美防守",
    special: "特殊命中",
  }))
    slider(key, title, 60, 120);
  group("操作與畫面");
  slider("buffer", "輸入緩衝", 0, 250);
  slider("trail", "刀光透明度", 0, 1, 0.01);
  slider("shake", "鏡頭震動", 0, 2, 0.05);
  slider("zoom", "拉近幅度", 0, 0.05, 0.001);
  for (let i = 0; i < 2; i++) {
    group(i ? "輕裝 · 雪月、影鴉、無心" : "重裝 · 赤鬼、白鶴、不動");
    slider("size" + i, "整體縮放", 0.88, 1.16, 0.005);
    slider("head" + i, "頭部", 0.72, 1.08, 0.01);
    slider("shoulder" + i, "肩寬", 0.8, 1.16, 0.005);
    slider("legs" + i, "腿長", 0.94, 1.12, 0.005);
  }
  panel.querySelector("#resetTune").onclick = () => {
    for (let input of panel.querySelectorAll("input")) {
      input.value = defaults[input.id.slice(2)];
      input.oninput();
    }
  };
  return toggle;
}
