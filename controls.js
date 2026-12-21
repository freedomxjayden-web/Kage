import { prefs, defaults, save } from "./session.js";
import { settings } from "./tuning.js";
export function setupOptions(resize, buttons) {
  const $ = (id) => document.getElementById(id);
  const dialog = document.createElement("dialog");
  dialog.id = "settings";
  document.body.append(dialog);
  const rows = [
    ["quality", "畫質", ["省電", "標準", "高"]],
    ["flash", "強光特效"],
    ["haptics", "手機震動"],
    ["cinema", "特寫及震動"],
    ["film", "電影調色與膠片"],
    ["kurosawa", "黑澤明模式"],
    ["fps", "顯示幀率 FPS"],
    ["side", "左手斬擊"],
    ["large", "放大觸控鍵"],
    ["music", "音樂", 100],
    ["wind", "環境", 100],
    ["sound", "戰鬥", 100],
    ["cue", "出刀提示", 100],
  ];
  const keyName = (code) => code.replace(/^Key/, "");
  let quality;
  function apply() {
    document.body.classList.toggle("lefty", prefs.side);
    document.body.classList.toggle("largeKeys", prefs.large);
    document.body.classList.toggle("kurosawa", !!prefs.kurosawa);
    const fm = $("fpsMeter");
    if (fm) fm.hidden = !prefs.fps;
    settings.noFlash = !prefs.flash;
    settings.steady = !prefs.cinema;
    buttons.forEach(
      (b, i) => (b.querySelector("kbd").textContent = keyName(prefs.keys[i])),
    );
    save("options", prefs);
    if (quality !== prefs.quality) {
      quality = prefs.quality;
      resize();
    }
  }
  function render() {
    dialog.innerHTML =
      "<article><h2>設定</h2>" +
      rows
        .map(
          ([key, label, type]) =>
            '<label class="option">' +
            label +
            (Array.isArray(type)
              ? '<select id="o-' +
                key +
                '">' +
                type
                  .map((s, i) => '<option value="' + i + '">' + s + "</option>")
                  .join("") +
                "</select>"
              : '<input id="o-' +
                key +
                '" type="' +
                (type ? "range" : "checkbox") +
                '">') +
            "</label>",
        )
        .join("") +
      '<p>鍵盤 · 點選後按英文字母</p><div id="bind"></div><button id="defaultKeys">還原預設</button><button id="done">完成</button></article>';
    for (const [key, , type] of rows) {
      const el = $("o-" + key);
      const prop = type ? "value" : "checked";
      el[prop] = prefs[key];
      el.oninput = () => {
        prefs[key] = type ? +el.value : el.checked;
        apply();
      };
    }

    prefs.keys.forEach((key, i) => {
      const b = document.createElement("button");
      b.textContent = ["擋", "閃", "斬"][i] + " " + keyName(key);
      b.onclick = () => {
        render();
        const next = $("bind").children[i];
        next.textContent = "按鍵…";
        next.focus();
        dialog.onkeydown = (e) => {
          if (e.code === "Escape") return;
          e.preventDefault();
          e.stopPropagation();
          if (
            !/^Key[A-Z]$/.test(e.code) ||
            ["KeyA", "KeyD", "KeyW", "KeyS"].includes(e.code)
          ) {
            next.textContent = "請避開 WASD";
            return;
          }
          const j = prefs.keys.indexOf(e.code);
          if (j >= 0) prefs.keys[j] = prefs.keys[i];
          prefs.keys[i] = e.code;
          apply();
          render();
        };
      };
      $("bind").append(b);
    });
    dialog.onkeydown = null;
    $("defaultKeys").onclick = () => {
      Object.assign(prefs, defaults, { keys: [...defaults.keys] });
      apply();
      render();
    };
    $("done").onclick = () => dialog.close();
  }
  $("options").onclick = () => {
    render();
    dialog.showModal();
  };
  apply();
  return dialog;
}
