// Run alongside npm run dev. Exercise the shipped skinned meshes in Chrome,
// independent of the procedural skeleton tests in npm test.
import { chromium } from "playwright";

const browser = await chromium.launch({ channel: "chrome" });
try {
  const page = await browser.newPage();
  const url = process.env.URL || "http://localhost:5173/";
  await page.goto(
    new URL(process.env.LITE ? "CREDITS.txt?lite" : "CREDITS.txt", url).href,
  );
  const results = await page.evaluate(async () => {
    const { warrior } = await import("./models.js");
    const { attachGLBSkin, loadBuiltinGLB, loadSharedAnims } =
      await import("./glb-rig.js");
    const { HERO_GLBS, bossGLB } = await import("./animation/glb-profiles.js");
    const { plant } = await import("./footwork.js");
    const { Duel, weapons } = await import("./duel.js");
    const { bosses } = await import("./session.js");
    const animations = await loadSharedAnims();
    const results = [];
    const basic = ["idle", "block", "dodge", "hurt", "dead"];
    const moves = [
      ...basic,
      "cut",
      "follow",
      "finisher",
      "sweep",
      "thrust",
      "dashCut",
      "retreat",
      "spinSlash",
      "ultimate",
      "airCut",
      "deathblow",
      "launcher",
      "bash",
      "special",
    ];
    for (let i = 0; i < 6 + bosses.length; i++) {
      const boss = bosses[i - 6],
        hero = boss?.hero ?? i,
        w = weapons[hero];
      const cfg = boss ? bossGLB(boss) : HERO_GLBS[i];
      const asset = await loadBuiltinGLB(
        cfg.file + (location.search.includes("lite") ? "_lite" : ""),
      );
      const actor = warrior(asset.scene.clone(false), !w.frame, true, hero);
      const skin = attachGLBSkin(actor, asset, {
        ...cfg,
        builtin: true,
        animations,
      });
      const { bones: b, equipment, grip } = skin;
      const root = actor.root;
      const vector = () => root.position.clone().set(0, 0, 0);
      const local = (obj) => root.worldToLocal(obj.getWorldPosition(vector()));
      const state = {
        ...new Duel(hero).p,
        yaw: 0,
        bossScale: boss?.scale || 1,
      };
      let frame = "",
        samples = 0,
        maxError = 0;
      function check(ok, msg) {
        if (!ok) throw Error(cfg.file + " " + frame + " " + msg);
      }
      check(
        skin.wrapper.getObjectByName("Portrait") &&
          skin.wrapper.getObjectByName("LeftDigit42") &&
          skin.wrapper.getObjectByName("RightDigit42"),
        "missing head",
      );
      check(
        b.leftLowerLeg !== b.leftUpperLeg &&
          b.rightLowerLeg !== b.rightUpperLeg,
        "leg mapping",
      );
      const offhand = equipment.getObjectByName("KageWeaponL");
      if (cfg.stance === "dual" || cfg.stance === "iai")
        check(offhand, "missing secondary equipment");
      const pose = (s, dt) => {
        actor.pose(s.age, s, false, dt);
        root.updateMatrixWorld(true);
      };
      for (const style of moves) {
        const action = basic.includes(style) ? style : "attack";
        const total =
          action === "attack"
            ? w.wind + w.recovery
            : action === "dodge"
              ? w.evade
              : 1;
        for (let j = 0; j <= 48; j++) {
          frame = style + "@" + j;
          const s = {
            ...state,
            style,
            action,
            total,
            age: (j * total) / 48,
            wind: w.wind,
            dx: 0,
            dz: 1,
          };
          pose(s, total / 48);
          samples++;
          const tip = local(skin.bladeTip);
          const head = local(b.head);
          for (const bone of Object.values(b)) {
            if (bone)
              check(
                bone.matrixWorld.elements.every(Number.isFinite),
                bone.name,
              );
          }
          check(tip.y > 0.02, "tip height " + tip.y);
          if (action === "dead") {
            if (j === 48) {
              check(head.y > 0.08 && head.y < 0.36, "fall height " + head.y);
              for (const name of [
                "SamuraiCape",
                "FlowingRibbons",
                "CrowHeadbandTails",
                "VoidBlindfold",
                "CranePonytail",
              ]) {
                const m = skin.wrapper.getObjectByName(name);
                if (!m) continue;
                for (let v = 0; v < m.geometry.attributes.position.count; v++) {
                  const y = m
                    .getVertexPosition(v, vector())
                    .applyMatrix4(m.matrixWorld).y;
                  check(y > -0.005, name + " below deck " + y);
                }
              }
            }
            continue;
          }
          const ankle = Math.min(local(b.leftFoot).y, local(b.rightFoot).y);
          check(ankle > 0.05 && ankle < 0.8, "ankle " + ankle);
          if (action === "idle" || action === "dodge" || action === "block")
            check(ankle < 0.23, "floating");
          check(head.y > 0.88 && head.y < 2.3, "head height " + head.y);
          for (const hand of [b.rightHand, b.leftHand]) {
            const item = hand === b.leftHand && offhand ? offhand : grip;
            const palm = item.worldToLocal(
              hand.localToWorld(vector().set(0, 9.7, 5.4)),
            );
            const error = Math.hypot(palm.x, palm.y);
            check(
              error < 0.01 && Math.abs(palm.z) < 0.38,
              hand.name + " grip " + palm.toArray(),
            );
            maxError = Math.max(maxError, error);
          }
          if (j === 24) {
            pose(s, 0);
            check(tip.distanceTo(local(skin.bladeTip)) < 1e-6, "hitstop drift");
          }
        }
      }
      for (const action of ["idle", "block"]) {
        frame = action + " at close range";
        pose({ ...state, action, age: 0.22, total: 1, gap: 1.1 }, 1 / 60);
        check(
          local(skin.bladeTip).z * root.scale.x < 0.86,
          "point exceeds guard plane",
        );
      }
      frame = "deflected";
      pose(
        {
          ...state,
          action: "attack",
          style: "cut",
          age: w.wind,
          wind: w.wind,
          total: w.wind + w.recovery,
          bound: w.wind,
          guardLimit: 0.94,
        },
        0.016,
      );
      check(local(skin.bladeTip).z * root.scale.x <= 0.95, "guard penetration");
      frame = "backpedal";
      let start,
        step = 0;
      for (let j = 0; j < 45; j++) {
        pose({ ...state, age: j / 60, speed: -1.5, moveFwd: -1.5 }, 1 / 60);
        if (j === 15) start = local(b.rightFoot);
        if (start) step = Math.max(step, start.distanceTo(local(b.rightFoot)));
      }
      check(step > 0.05, "no backward stride");
      // Play the visual clock in both directions of combat at real speed
      // and quarter speed. Check planted ankles against the world anchors.
      let drift = 0,
        ticks = 0,
        slowGrip = 0;
      for (const speed of [1, 0.25]) {
        const dt = speed / 60;
        const side = speed === 1 ? 1 : -1;
        root.rotation.y = (side * Math.PI) / 2;
        for (const style of [
          ...moves,
          "victory",
          "tsuba",
          "roar",
          "parry",
          "break",
          "strafe",
          "back",
        ]) {
          const action = basic.includes(style)
            ? style
            : style === "victory" ||
                style === "strafe" ||
                style === "back" ||
                style === "parry"
              ? "idle"
              : style === "break"
                ? "hurt"
                : style === "tsuba" || style === "roar"
                  ? style
                  : "attack";
          const total =
            style === "deathblow"
              ? 0.78
              : action === "attack"
                ? w.wind + w.recovery
                : action === "dodge"
                  ? w.evade
                  : 1;
          const s = {
            ...state,
            action,
            style,
            total,
            wind: style === "deathblow" ? 0.24 : w.wind,
            yaw: root.rotation.y,
            dz: side,
            dx: 0,
            age: 0,
            x: 0,
            z: 0,
            feet: undefined,
            hitPart: style === "break" ? "破防" : "",
            deflect: 0,
          };
          for (let n = 0; n <= Math.ceil(total / dt); n++) {
            s.age = Math.min(total, n * dt);
            if (style === "victory") s.victory = s.age;
            if (style === "parry") {
              s.deflect = Math.max(0, 0.22 - s.age);
              s.guardForce = 0.58;
              s.guardAge = s.age;
            }
            s.speed = style === "strafe" ? 1.25 : style === "back" ? -1.4 : 0;
            s.moveSide = style === "strafe" ? 1.25 : 0;
            s.moveFwd = style === "back" ? -1.4 : 0;
            s.vx = s.moveFwd * side;
            s.vz = -s.moveSide * side;
            s.x += s.vx * dt;
            s.z += s.vz * dt;
            root.position.set(s.x, 0, s.z);
            plant(s, dt, root.scale.x);
            pose(s, dt);
            ticks++;
            frame = style + " " + speed + "x @" + s.age;
            check(Number.isFinite(local(skin.bladeTip).y), "invalid blade");
            if (action !== "dead") {
              for (const hand of [b.rightHand, b.leftHand]) {
                const item = hand === b.leftHand && offhand ? offhand : grip;
                const palm = item.worldToLocal(
                  hand.localToWorld(vector().set(0, 9.7, 5.4)),
                );
                const e = Math.hypot(palm.x, palm.y);
                if (e > slowGrip) {
                  slowGrip = e;
                  var slowAt = frame;
                }
              }
            }
            if (
              [
                "idle",
                "cut",
                "follow",
                "finisher",
                "block",
                "back",
                "strafe",
              ].includes(style)
            ) {
              for (const [j, foot] of [b.rightFoot, b.leftFoot].entries()) {
                const a = s.feet[j];
                if (s.swingFoot === j || a.y > 0.001) continue;
                const v = foot.getWorldPosition(vector());
                const d = Math.hypot(v.x - a.x, v.z - a.z);
                if (d > drift) {
                  drift = d;
                  var driftAt = frame;
                }
              }
            }
          }
        }
      }
      root.position.set(0, 0, 0);
      root.rotation.y = 0;
      check(drift <= 0.02, "support drift " + drift + " at " + driftAt);
      check(
        slowGrip <= 0.01 && maxError <= 0.005,
        "grip deviation " + slowGrip + " at " + slowAt,
      );
      results.push({
        drift: +drift.toFixed(4),
        driftAt,
        slowGrip: +slowGrip.toFixed(4),
        slowAt,
        ticks,

        model: cfg.file,
        samples,
        maxGripErrorMm: +(maxError * 1000).toFixed(1),
      });
    }
    return results;
  });
  console.table(results);
} finally {
  await browser.close();
}
