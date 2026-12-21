import { chapters, drills, fields, roster } from "./roster.js";
export const modes = [
  "自由決鬥",
  "修煉道場",
  "武士試煉",
  "劇情對決",
  "生存模式",
  "本地雙人",
  "真劍勝負",
  "妖鬼討伐",
];
export const bosses = [
  {
    id: 0,
    name: "幽冥劍聖・怨靈",
    phase2Name: "幽冥劍聖・雷鬼覺醒",
    hero: 5,
    glb: "boss_kensei",
    stance: "chudan",
    scale: 1.16,
    maxHP: 220,
    place: 3,
    story:
      "月下古城鬼霧瀰漫。亡命劍聖執念化為幽冥怨靈，揮出撕裂夜空的青藍劍氣封鎖城門。",
    hint: "完美格擋可將劍氣原路反彈重創 Boss 架勢！見紅光「危」字必殺切記極限閃避，破防後按斬擊觸發《隻狼》忍殺處決！",
  },
  {
    id: 1,
    name: "修羅鬼王・酒吞",
    phase2Name: "血月修羅・滅世鬼王",
    hero: 0,
    glb: "boss_shuten",
    stance: "shoulder",
    scale: 1.32,
    maxHP: 300,
    place: 5,
    story:
      "城寨血火沖天，近二丈高的巨大修羅鬼王踏碎木台降臨。半血將引發血月狂暴、召喚三連業火彈幕！",
    hint: "彈反熔岩火浪彈幕、極限閃避紅光「危」字絕殺、打爆架勢條即刻發動血紅忍殺處決！",
  },
];
export const trials = [
  ["一刀決勝", "雙方只剩 1 點體力，先命中者勝。", 5, 3],
  ["背水一戰", "以 45 點體力擊敗赤鬼。", 0, 5],
  ["疾風破陣", "30 秒內擊倒影鴉，超時即敗。", 2, 4],
  ["鐵壁", "完美防守後用特殊技命中一次。", 4, 2],
];
export const config = { mode: 0, opponent: -1, field: 0, level: 1, stage: 0 };
export const defaults = {
  quality: 1,
  flash: true,
  haptics: true,
  cinema: true,
  film: true,
  fps: false,
  kurosawa: false,
  side: false,
  large: false,
  music: 70,
  sound: 85,
  wind: 75,
  cue: 95,
  keys: ["KeyL", "KeyK", "KeyJ"],
};
export function load(key, init) {
  try {
    return JSON.parse(localStorage.getItem("kage7." + key)) ?? init;
  } catch {
    return init;
  }
}
export function save(key, value) {
  try {
    localStorage.setItem("kage7." + key, JSON.stringify(value));
  } catch {}
}
export const prefs = {
  ...defaults,
  keys: [...defaults.keys],
  ...load("options", {}),
};
export const records = load("results", {});
export function plan(hero, wave = 0) {
  const { mode: m, opponent: o, stage: k, level, field } = config;
  let rival = o < 0 ? (hero === 0 ? 1 : 0) : o,
    place = field,
    title = modes[m],
    hint = "",
    story = "",
    boss = null;
  if (m === 1) [title, hint, rival] = drills[k];
  if (m === 2) [title, hint, rival, place] = trials[k];
  if (m === 3) [title, story, hint, rival, place] = chapters[k];
  if (m === 4) {
    rival = (hero + 1 + (wave % 5)) % 6;
    place = (field + wave) % 6;
    title = "第 " + (wave + 1) + " 戰";
    hint = "每勝回復 20 點體力，直至落敗。";
  }
  if (m === 5) hint = "二人共用鍵盤 · 方向鍵移動，1 斬、2 閃、3 擋、4 奧義";
  if (m === 6)
    hint = "真劍致命對決 · 兩刀定生死，要害／破綻／居合一閃一擊必殺！";
  if (m === 7) {
    boss = bosses[k] || bosses[0];
    rival = boss.hero;
    place = boss.place;
    title = boss.name;
    story = boss.story;
    hint = boss.hint;
  }

  return {
    rival,
    place,
    title,
    hint,
    story,
    boss,
    level: m === 4 ? Math.min(2, level + Math.floor(wave / 4)) : level,
  };
}
export function menuControls(refresh) {
  const $ = (k) => document.getElementById(k);
  function fill(id, items, selected, callback) {
    const el = $(id);
    el.replaceChildren(
      ...items.map(
        ([label, value]) => new Option(label, value, false, value === selected),
      ),
    );
    el.onchange = () => {
      callback(+el.value);
      refresh();
    };
  }
  fill(
    "mode",
    modes.map((x, i) => [x, i]),
    0,
    (v) => {
      config.mode = v;
      config.stage = 0;
    },
  );
  fill(
    "level",
    ["入門", "武士", "劍聖"].map((x, i) => [x, i]),
    1,
    (v) => (config.level = v),
  );
  fill(
    "field",
    fields.map((x, i) => [x, i]),
    0,
    (v) => (config.field = v),
  );
  return (hero) => {
    const m = config.mode;
    const missions = [
      null,
      drills,
      trials,
      chapters,
      null,
      null,
      null,
      bosses.map((b) => [b.name]),
    ][m];

    const p = plan(hero);
    $("opponent").parentElement.firstChild.nodeValue =
      m === 7 ? "妖鬼" : missions ? "章節" : "對手";
    if (missions)
      fill(
        "opponent",
        missions.map(([x], i) => [x, i]),
        config.stage,
        (v) => (config.stage = v),
      );
    else
      fill(
        "opponent",
        [["自動", -1], ...roster.map((r) => [r.name, r.hero])],
        m === 4 ? -1 : config.opponent,
        (v) => (config.opponent = v),
      );
    $("opponent").disabled = m === 4;
    $("field").disabled = m === 2 || m === 3 || m === 7;
    $("field").value = p.place;
    $("level").disabled = m === 1 || m === 5;
    const mark = records[m + "." + config.stage];
    $("brief").textContent =
      m === 4
        ? "連戰 · 最佳 " + (records.best || 0) + " 勝"
        : m === 0
          ? "三盤兩勝　·　對戰 " +
            roster[p.rival].name +
            "　·　" +
            fields[p.place]
          : (mark && missions ? "已完成 · " : "") +
            (m === 3
              ? "卷 " +
                (config.stage + 1) +
                "　" +
                p.title +
                "　對戰 " +
                roster[p.rival].name
              : p.hint);
    $("fight").querySelector("span").textContent = [
      "開始決鬥",
      "進入道場",
      "接受試煉",
      "開卷",
      "開始連戰",
      "雙人決鬥",
      "真劍決鬥",
      "討伐妖鬼",
    ][m];
  };
}
function copy(f) {
  // Never retain the sampled collision hierarchy or references to future foot positions.
  const {
    current,
    previous,
    originRig,
    contact,
    impact,
    from,
    queued,
    ...body
  } = f;
  return {
    ...body,
    feet: f.feet?.map((v) => ({ ...v })),
    contact: contact ? copy(contact) : null,
  };
}
export class Tape {
  frames = [];
  length = 0;
  add(g, dt, label, side, wins = []) {
    this.length += dt;
    const [p, e] = g.players.map(copy);
    this.frames.push({
      p,
      e,
      players: [p, e],
      side,
      wins: [...wins],
      clock: g.clock,
      time: g.time,
      at: this.length,
      label,
    });
    while (this.frames.length > 1 && this.frames[1].at < this.length - 5)
      this.frames.shift();
  }
}

// Training isolates one skill. Telegraph the thrust early and hold the missed sweep.
export function startDrillAttack(g, k) {
  const e = g.e;
  g.input("attack", +(k === 0), +(k === 2), e);
  if (k === 0) e.cueLead = e.wind;
  if (k === 2) {
    e.total += 0.68;
    e.cueLead = 0.191;
  }
}
