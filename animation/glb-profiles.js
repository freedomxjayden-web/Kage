export const HERO_GLBS = {
  0: {
    file: "hero_oni",
    height: 1.94,
    stance: "shoulder",
    label: "赤鬼・修羅重甲",
    bladeRangeR: [0.06, 1.24],
  },
  1: {
    file: "hero_wind",
    height: 1.78,
    stance: "chudan",
    label: "雪月・白衣斗笠",
    bladeRangeR: [0.05, 0.9],
  },
  2: {
    file: "hero_crow",
    height: 1.76,
    stance: "dual",
    label: "影鴉・暗影雙刀",
    bladeRangeR: [0.04, 0.56],
    bladeRangeL: [0.04, 0.54],
  },
  3: {
    file: "hero_crane",
    height: 1.86,
    stance: "pole",
    preferThrust: true,
    label: "白鶴・銀甲長槍",
    bladeRangeR: [1.14, 1.65],
  },
  4: {
    file: "hero_mountain",
    height: 1.9,
    stance: "pole",
    label: "不動・僧兵薙刀",
    bladeRangeR: [0.94, 1.56],
  },
  5: {
    file: "sengoku_void",
    height: 1.82,
    stance: "iai",
    label: "無心・蒙眼居合",
    bladeRangeR: [0.05, 0.98],
  },
};

export function bossGLB(boss) {
  return {
    file: boss.glb,
    height: boss.id === 1 ? 1.94 : 1.88,
    stance: boss.stance,
    bladeRangeR: [0.06, boss.id === 1 ? 1.38 : 1.32],
    boss: true,
  };
}
