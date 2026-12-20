// Orientation lock is optional. Safari can require a physical rotation.
export function installMobile(onChange) {
  const button = document.getElementById("landscape");
  const prompt = document.getElementById("rotatePrompt");
  const hint = document.getElementById("rotateHint");
  const touch = () =>
    matchMedia("(any-pointer: coarse)").matches ||
    (navigator.maxTouchPoints > 0 && Math.min(innerWidth, innerHeight) < 1000);
  let fighting = false,
    blocked = false;
  function update() {
    const mobile = touch();
    document.body.classList.toggle("touchDevice", mobile);
    const localOpt = document.querySelector('#mode option[value="5"]');
    if (localOpt)
      localOpt.textContent = mobile ? "本地雙人（需鍵盤）" : "本地雙人";
    const next = mobile && fighting && innerHeight > innerWidth;
    prompt.hidden = !next;
    if (blocked !== next) {
      blocked = next;
      onChange();
    }
    button.setAttribute(
      "aria-label",
      document.fullscreenElement ? "退出全屏" : "橫屏全屏",
    );
    button.title = document.fullscreenElement ? "退出全屏" : "橫屏全屏";
  }
  async function enter() {
    hint.textContent = "請將手機橫向放置，戰鬥會自動繼續。";
    try {
      if (
        !document.fullscreenElement &&
        document.documentElement.requestFullscreen
      )
        await document.documentElement.requestFullscreen({
          navigationUI: "hide",
        });
    } catch {
      /* The physical-rotation route remains available. */
    }
    try {
      await screen.orientation?.lock?.("landscape");
    } catch {
      hint.textContent =
        "請關閉手機的直向鎖定，再將手機橫放。Safari 可從分享選單加入主畫面。";
    }
    update();
  }
  button.onclick = async () => {
    if (document.fullscreenElement) {
      screen.orientation?.unlock?.();
      await document.exitFullscreen?.();
    } else await enter();
    update();
  };
  document.getElementById("rotateEnter").onclick = enter;
  document.getElementById("rotateBack").onclick = () => {
    document.getElementById("back").click();
  };
  for (const event of ["resize", "orientationchange", "fullscreenchange"])
    (event === "fullscreenchange" ? document : window).addEventListener(
      event,
      update,
    );
  window.visualViewport?.addEventListener("resize", update);
  update();
  return {
    get blocked() {
      return blocked;
    },
    get touch() {
      return touch();
    },
    enter,
    battle(value) {
      fighting = value;
      update();
    },
  };
}
