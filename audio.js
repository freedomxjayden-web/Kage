import { prefs } from "./session.js";
// Studio-grade procedural samurai audio engine:
// Stereo twilight mountain-shrine convolution reverb, mastering compressor,
// 3D stereo panning, impulse-excited modal tamahagane steel acoustics,
// armor/cloth/wood foley, breathy Hirajoshi shakuhachi, and O-daiko score.
export function createAudio() {
  let enabled = true;
  let ac = null;
  let master = null;
  let sfxBus = null;
  let reverbSend = null;
  let ambBus = null;
  let ambFilter = null;
  let noiseBuf = null;
  let whiteBuf = null;
  let shaperCurve = null;
  let windL = null;
  let windR = null;
  let windFilterL = null;
  let windFilterR = null;
  let lastSteps = [0, 0];
  let pulseTimer = 0;
  let pulseBeat = 0;
  let fluteTimer = 2.4;

  // Traditional Japanese In-sen / Hirajoshi scale (D4, Eb4, G4, A4, C5, D5)
  const scale = [293.66, 311.13, 392.0, 440.0, 523.25, 587.33];

  function buildSaturationCurve(amount = 18) {
    const n = 512,
      curve = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const x = (i * 2) / n - 1;
      curve[i] =
        ((3 + amount) * x * 20 * (Math.PI / 180)) /
        (Math.PI + amount * Math.abs(x));
    }
    return curve;
  }

  function buildBuffers() {
    if (!ac || noiseBuf) return;
    const sr = ac.sampleRate;
    const len = sr * 3;
    noiseBuf = ac.createBuffer(1, len, sr);
    whiteBuf = ac.createBuffer(1, sr, sr);
    const pink = noiseBuf.getChannelData(0);
    const white = whiteBuf.getChannelData(0);
    let b0 = 0,
      b1 = 0,
      b2 = 0,
      b3 = 0,
      b4 = 0,
      b5 = 0;
    for (let i = 0; i < len; i++) {
      const w = Math.random() * 2 - 1;
      if (i < sr) white[i] = w;
      b0 = 0.99886 * b0 + w * 0.0555179;
      b1 = 0.99332 * b1 + w * 0.0750759;
      b2 = 0.969 * b2 + w * 0.153852;
      b3 = 0.8665 * b3 + w * 0.3104856;
      b4 = 0.55 * b4 + w * 0.5329522;
      b5 = -0.7616 * b5 - w * 0.016898;
      pink[i] = Math.max(
        -1,
        Math.min(1, (b0 + b1 + b2 + b3 + b4 + b5 + w * 0.5362) * 0.11),
      );
    }
    shaperCurve = buildSaturationCurve(14);
  }

  function buildTempleIR() {
    // 2.1s outdoor wooden deck + mountain shrine stereo impulse response
    const sr = ac.sampleRate;
    const len = Math.floor(sr * 2.1);
    const ir = ac.createBuffer(2, len, sr);
    const earlyTaps = [
      [0.013, 0.42, 0.35],
      [0.027, 0.28, 0.34],
      [0.046, 0.24, 0.19],
      [0.073, 0.16, 0.21],
      [0.118, 0.11, 0.09],
    ];
    for (let ch = 0; ch < 2; ch++) {
      const d = ir.getChannelData(ch);
      for (const [sec, l, r] of earlyTaps) {
        const idx = Math.floor(sec * sr);
        if (idx < len)
          d[idx] += (ch === 0 ? l : r) * (Math.random() * 0.3 + 0.85);
      }
      let lp = 0;
      for (let i = Math.floor(0.03 * sr); i < len; i++) {
        const t = i / sr;
        const decay = Math.exp(-t * 2.45) * (1 - Math.exp(-t * 28));
        const raw = (Math.random() * 2 - 1) * decay;
        lp = lp * 0.62 + raw * 0.38;
        d[i] += lp * 0.22;
      }
    }
    return ir;
  }

  function startAmbience() {
    if (!ac || windL) return;
    const makeStream = (pan, freq, q) => {
      const src = ac.createBufferSource();
      src.buffer = noiseBuf;
      src.loop = true;
      src.loopStart = Math.random() * 1.2;
      const filter = ac.createBiquadFilter();
      filter.type = "bandpass";
      filter.frequency.value = freq;
      filter.Q.value = q;
      const gain = ac.createGain();
      gain.gain.value = 0.0001;
      const panner = ac.createStereoPanner();
      panner.pan.value = pan;
      src.connect(filter);
      filter.connect(gain);
      gain.connect(panner);
      panner.connect(ambBus);
      src.start();
      return { gain, filter };
    };
    const l = makeStream(-0.52, 260, 1.8);
    const r = makeStream(0.52, 390, 2.1);
    windL = l.gain;
    windFilterL = l.filter;
    windR = r.gain;
    windFilterR = r.filter;
  }

  function unlock() {
    if (!window.AudioContext || !enabled) return;
    if (!ac) {
      ac = new AudioContext();
      buildBuffers();

      const comp = ac.createDynamicsCompressor();
      comp.threshold.value = -14;
      comp.knee.value = 12;
      comp.ratio.value = 4.5;
      comp.attack.value = 0.003;
      comp.release.value = 0.14;

      const sat = ac.createWaveShaper();
      sat.curve = shaperCurve;
      sat.oversample = "2x";

      master = ac.createGain();
      master.gain.value = 0.94;
      master.connect(sat);
      sat.connect(comp);
      comp.connect(ac.destination);

      const convolver = ac.createConvolver();
      convolver.buffer = buildTempleIR();
      const wetGain = ac.createGain();
      wetGain.gain.value = 0.34;
      convolver.connect(wetGain);
      wetGain.connect(master);

      sfxBus = ac.createGain();
      sfxBus.gain.value = 1.0;
      sfxBus.connect(master);
      reverbSend = convolver;

      ambFilter = ac.createBiquadFilter();
      ambFilter.type = "lowpass";
      ambFilter.frequency.value = 14000;
      ambBus = ac.createGain();
      ambBus.gain.value = 0.9;
      ambBus.connect(ambFilter);
      ambFilter.connect(master);
      ambFilter.connect(convolver);

      startAmbience();
    }
    if (ac.state === "suspended") ac.resume();
  }

  let channel = "sound";
  function route(pan = 0, wet = 0.25) {
    const p = ac.createStereoPanner();
    p.pan.value = Math.max(-0.85, Math.min(0.85, pan));
    const level = ac.createGain();
    level.gain.value = prefs[channel] / 100;
    p.connect(level);
    level.connect(sfxBus);
    if (wet > 0) {
      const send = ac.createGain();
      send.gain.value = wet;
      level.connect(send);
      send.connect(reverbSend);
    }
    return p;
  }

  function duckAmbience(duration = 0.42) {
    if (!ac || !ambFilter || !ambBus) return;
    const t = ac.currentTime;
    ambFilter.frequency.cancelScheduledValues(t);
    ambFilter.frequency.setValueAtTime(ambFilter.frequency.value, t);
    ambFilter.frequency.exponentialRampToValueAtTime(220, t + 0.025);
    ambFilter.frequency.exponentialRampToValueAtTime(14000, t + duration);
    ambBus.gain.cancelScheduledValues(t);
    ambBus.gain.setValueAtTime(ambBus.gain.value, t);
    ambBus.gain.linearRampToValueAtTime(0.18, t + 0.025);
    ambBus.gain.linearRampToValueAtTime(0.9, t + duration);
  }

  function noiseBurst({
    freqStart,
    freqEnd,
    duration,
    volume,
    q = 1.4,
    type = "bandpass",
    pan = 0,
    wet = 0.22,
    delay = 0,
    attack = 0.005,
    useWhite = false,
  }) {
    if (!enabled || !ac) return;
    const t = ac.currentTime + delay;
    const src = ac.createBufferSource();
    src.buffer = useWhite ? whiteBuf : noiseBuf;
    src.loop = true;
    src.loopStart = Math.random() * 0.5;
    const filter = ac.createBiquadFilter();
    filter.type = type;
    filter.Q.setValueAtTime(q, t);
    filter.frequency.setValueAtTime(Math.max(40, freqStart), t);
    filter.frequency.exponentialRampToValueAtTime(
      Math.max(40, freqEnd),
      t + duration,
    );
    const g = ac.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, volume), t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + duration);
    src.connect(filter);
    filter.connect(g);
    g.connect(route(pan, wet));
    src.start(t);
    src.stop(t + duration + 0.03);
  }

  // Impulse-excited resonant tamahagane steel modal filter bank (Sekiro-style metallic resonance)
  function steelClang({
    base = 920,
    duration = 0.85,
    volume = 0.5,
    bright = 1,
    pan = 0,
    wet = 0.48,
    heavy = false,
  }) {
    if (!enabled || !ac) return;
    const t = ac.currentTime;
    const out = route(pan, wet);
    const jitter = 0.96 + Math.random() * 0.08;

    // 1. Microsecond nonlinear steel impact crack (white noise impulse into sharp high-pass)
    const crack = ac.createBufferSource();
    crack.buffer = whiteBuf;
    const crackHP = ac.createBiquadFilter();
    crackHP.type = "highpass";
    crackHP.frequency.setValueAtTime(heavy ? 1800 : 2800, t);
    const crackG = ac.createGain();
    crackG.gain.setValueAtTime(volume * 0.85, t);
    crackG.gain.exponentialRampToValueAtTime(0.0001, t + 0.022);
    crack.connect(crackHP);
    crackHP.connect(crackG);
    crackG.connect(out);
    crack.start(t);
    crack.stop(t + 0.03);

    // 2. Coupled 8-mode inharmonic steel resonator bank excited by noise impulse
    const modes = heavy
      ? [1.0, 1.54, 2.29, 3.17, 4.38, 5.71, 7.22, 9.15]
      : [1.0, 1.63, 2.48, 3.51, 4.92, 6.44, 8.31, 10.6];
    const exciter = ac.createBufferSource();
    exciter.buffer = whiteBuf;
    const excG = ac.createGain();
    excG.gain.setValueAtTime(volume * 1.4, t);
    excG.gain.exponentialRampToValueAtTime(0.0001, t + 0.014);
    exciter.connect(excG);

    modes.forEach((ratio, idx) => {
      const f = base * ratio * jitter;
      if (f > 14500) return;
      const bp = ac.createBiquadFilter();
      bp.type = "bandpass";
      bp.frequency.setValueAtTime(f, t);
      bp.frequency.exponentialRampToValueAtTime(f * 0.992, t + duration);
      // High Q creates authentic metallic ringing without pure-sine toy sound
      bp.Q.setValueAtTime((48 + idx * 14) * (0.7 + duration * 0.45), t);
      const mg = ac.createGain();
      const level = (volume * 0.48 * bright) / (1 + idx * 0.45);
      mg.gain.setValueAtTime(level, t);
      mg.gain.exponentialRampToValueAtTime(
        0.0001,
        t + duration / (1 + idx * 0.28),
      );
      excG.connect(bp);
      bp.connect(mg);
      mg.connect(out);
    });
    exciter.start(t);
    exciter.stop(t + 0.025);

    // 3. Cold steel edge scrape shimmer
    noiseBurst({
      freqStart: 6200 * bright,
      freqEnd: 2400 * bright,
      duration: Math.min(0.28, duration * 0.35),
      volume: volume * 0.28,
      q: 3.8,
      pan,
      wet: wet * 0.7,
      useWhite: true,
    });
  }

  // Deep cinema O-Daiko (大太鼓) with leather slap + low chest membrane drop
  function taiko(pitch = 68, volume = 0.42, pan = 0, delay = 0) {
    if (!enabled || !ac) return;
    const t = ac.currentTime + delay;
    const out = route(pan, 0.55);
    const osc = ac.createOscillator();
    osc.type = "sine";
    osc.frequency.setValueAtTime(pitch * 1.75, t);
    osc.frequency.exponentialRampToValueAtTime(pitch * 0.76, t + 0.09);
    osc.frequency.exponentialRampToValueAtTime(pitch * 0.58, t + 0.62);
    const g = ac.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(volume, t + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.72);
    osc.connect(g);
    g.connect(out);
    osc.start(t);
    osc.stop(t + 0.76);

    // Drumhead slap transient
    noiseBurst({
      freqStart: 380,
      freqEnd: 95,
      duration: 0.11,
      volume: volume * 0.55,
      q: 1.1,
      pan,
      wet: 0.4,
      delay,
      attack: 0.003,
    });
  }

  // Subtle gritty breath/kiai formant burst (grounded samurai exertion, never cartoonish)
  function kiai(heavy, pan = 0, volume = 0.12) {
    if (!enabled || !ac) return;
    const dur = heavy ? 0.22 : 0.13;
    const f1 = heavy ? 520 : 780;
    const f2 = heavy ? 1180 : 1750;
    noiseBurst({
      freqStart: f1,
      freqEnd: f1 * 0.78,
      duration: dur,
      volume,
      q: 5.5,
      pan,
      wet: 0.35,
      attack: 0.015,
    });
    noiseBurst({
      freqStart: f2,
      freqEnd: f2 * 0.85,
      duration: dur * 0.8,
      volume: volume * 0.55,
      q: 6.5,
      pan,
      wet: 0.3,
      attack: 0.012,
    });
  }

  // Haunting breathy bamboo Shakuhachi note into temple reverb
  function shakuhachi(freq, duration = 2.4, volume = 0.055, pan = 0) {
    if (!enabled || !ac) return;
    const t = ac.currentTime;
    const out = route(pan, 0.72);

    // Fundamental + airy 2nd harmonic with slight meri pitch bend
    const osc1 = ac.createOscillator();
    osc1.type = "triangle";
    osc1.frequency.setValueAtTime(freq * 0.96, t);
    osc1.frequency.exponentialRampToValueAtTime(freq, t + 0.28);
    osc1.frequency.exponentialRampToValueAtTime(freq * 0.985, t + duration);

    const lfo = ac.createOscillator();
    lfo.frequency.value = 4.6;
    const lfoG = ac.createGain();
    lfoG.gain.value = freq * 0.009;
    lfo.connect(lfoG);
    lfoG.connect(osc1.frequency);

    const lp = ac.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.setValueAtTime(freq * 2.4, t);

    const g = ac.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(volume, t + 0.42);
    g.gain.setValueAtTime(volume * 0.88, t + duration * 0.65);
    g.gain.exponentialRampToValueAtTime(0.0001, t + duration);

    osc1.connect(lp);
    lp.connect(g);
    g.connect(out);
    osc1.start(t);
    lfo.start(t);
    osc1.stop(t + duration + 0.05);
    lfo.stop(t + duration + 0.05);

    // Bamboo chiff breath layer
    noiseBurst({
      freqStart: freq * 2.8,
      freqEnd: freq * 2.2,
      duration: duration * 0.85,
      volume: volume * 0.48,
      q: 7.5,
      pan,
      wet: 0.72,
      attack: 0.25,
    });
  }

  // Lacquer armor plate clatter for 赤鬼
  function armorRattle(pan = 0, volume = 0.09) {
    if (!enabled || !ac) return;
    for (let i = 0; i < 3; i++) {
      noiseBurst({
        freqStart: 2200 + i * 650 + Math.random() * 400,
        freqEnd: 1100,
        duration: 0.036,
        volume: volume * (1 - i * 0.22),
        q: 4.5,
        pan,
        wet: 0.18,
        delay: i * 0.018 + Math.random() * 0.008,
        attack: 0.002,
        useWhite: true,
      });
    }
  }

  function footstep(heavy, pan = 0) {
    if (!enabled || !ac) return;
    const j = 0.9 + Math.random() * 0.2;
    // Hollow wooden deck resonance
    taiko((heavy ? 64 : 92) * j, heavy ? 0.14 : 0.065, pan);
    noiseBurst({
      freqStart: (heavy ? 540 : 880) * j,
      freqEnd: 210,
      duration: 0.055,
      volume: heavy ? 0.11 : 0.075,
      q: 2.2,
      pan,
      wet: 0.25,
      attack: 0.003,
    });
    if (heavy) armorRattle(pan, 0.065);
  }

  function tone(start, end, duration, volume, type = "sine") {
    // Subtle refined UI selection chime (soft bamboo/woodblock tap + warm steel hint)
    if (!enabled || !ac) return;
    noiseBurst({
      freqStart: start * 1.4,
      freqEnd: end,
      duration: Math.min(0.14, duration),
      volume: volume * 1.2,
      q: 4.2,
      wet: 0.32,
      attack: 0.004,
    });
  }

  function gong() {
    taiko(58, 0.48, 0, 0);
    steelClang({
      base: 215,
      duration: 2.2,
      volume: 0.34,
      bright: 0.72,
      pan: 0,
      wet: 0.75,
      heavy: true,
    });
    shakuhachi(scale[0], 2.6, 0.048, -0.25);
  }

  function combat(kind, f, b, pan = 0) {
    channel = kind === "cue" ? "cue" : "sound";
    try {
      playCombat(kind, f, b, pan);
    } finally {
      channel = "sound";
    }
  }
  function playCombat(kind, f, b, pan = 0) {
    const heavy = !f.id;
    if (kind === "tsuba") {
      // Grinding steel-on-steel scrape during Tsubazeriai blade lock
      noiseBurst({
        freqStart: 4200,
        freqEnd: 2600,
        duration: 0.12,
        volume: 0.22,
        q: 5.5,
        pan,
        wet: 0.4,
        useWhite: true,
      });
      steelClang({
        base: 1480,
        duration: 0.18,
        volume: 0.24,
        bright: 1.4,
        pan,
        wet: 0.35,
        heavy: false,
      });
      return;
    }
    if (kind === "tsubaWin") {
      steelClang({
        base: 1020,
        duration: 0.75,
        volume: 0.58,
        bright: 1.32,
        pan,
        wet: 0.55,
        heavy: true,
      });
      taiko(76, 0.36, pan);
      return;
    }
    if (kind === "chiburi") {
      // Crisp whistling whip-flick of the blade shaking blood off the steel
      noiseBurst({
        freqStart: 2800,
        freqEnd: 680,
        duration: 0.18,
        volume: 0.3,
        q: 2.2,
        pan,
        wet: 0.45,
        useWhite: true,
      });
      return;
    }
    if (kind === "koiguchi") {
      // Crisp thumb-click cracking the katana tsuba seal (鯉口を切る)
      steelClang({
        base: 2350,
        duration: 0.14,
        volume: 0.34,
        bright: 1.55,
        pan,
        wet: 0.35,
        heavy: false,
      });
      return;
    }
    if (kind === "feint") {
      // Crisp blade-check cloth & iron halt
      noiseBurst({
        freqStart: heavy ? 900 : 1650,
        freqEnd: 380,
        duration: 0.12,
        volume: 0.18,
        q: 2.4,
        pan,
        wet: 0.28,
      });
      if (heavy) armorRattle(pan, 0.08);
      return;
    }
    if (kind === "release") {
      duckAmbience(0.5);
      taiko(54, 0.44, pan);
      steelClang({
        base: heavy ? 620 : 1080,
        duration: 0.72,
        volume: 0.46,
        bright: 1.25,
        pan,
        wet: 0.62,
        heavy,
      });
      kiai(heavy, pan, 0.16);
      return;
    }
    if (kind === "cue") {
      // Razor-cold blade unsheathing glint (not a sine beep!)
      steelClang({
        base: heavy ? 1280 : 1620,
        duration: 0.22,
        volume: 0.24,
        bright: 1.35,
        pan,
        wet: 0.36,
        heavy: false,
      });
      return;
    }
    if (kind === "swing") {
      // Heavy wind-roar for 赤鬼 odachi vs razor-sharp katana slice for 雪月
      noiseBurst({
        freqStart: heavy ? 220 : 780,
        freqEnd: heavy ? 920 : 3400,
        duration: heavy ? 0.32 : 0.22,
        volume: heavy ? 0.42 : 0.32,
        q: heavy ? 1.2 : 2.1,
        pan,
        wet: 0.3,
        attack: heavy ? 0.074 : 0.052,
      });
      if (heavy) {
        armorRattle(pan, 0.075);
        if (Math.random() < 0.45) kiai(true, pan, 0.09);
      } else {
        // High-velocity steel air whistle
        noiseBurst({
          freqStart: 2400,
          freqEnd: 4600,
          duration: 0.11,
          volume: 0.12,
          q: 5.5,
          pan,
          wet: 0.25,
          attack: 0.01,
          useWhite: true,
        });
      }
      return;
    }
    if (kind === "miss") {
      // Cloth gale whip evade
      noiseBurst({
        freqStart: 2200,
        freqEnd: 340,
        duration: 0.17,
        volume: 0.2,
        q: 1.8,
        pan,
        wet: 0.25,
      });
      return;
    }
    if (kind === "perfectDodge") {
      duckAmbience(0.45);
      noiseBurst({
        freqStart: 3200,
        freqEnd: 240,
        duration: 0.36,
        volume: 0.36,
        q: 1.6,
        pan,
        wet: 0.55,
      });
      taiko(76, 0.26, pan);
      return;
    }
    if (kind === "guardBreak") {
      duckAmbience(0.55);
      taiko(50, 0.56, pan);
      steelClang({
        base: 580,
        duration: 1.15,
        volume: 0.62,
        bright: 1.3,
        pan,
        wet: 0.65,
        heavy: true,
      });
      noiseBurst({
        freqStart: 1650,
        freqEnd: 160,
        duration: 0.38,
        volume: 0.44,
        q: 0.9,
        pan,
        wet: 0.45,
        useWhite: true,
      });
      armorRattle(pan, 0.18);
      return;
    }
    if (kind === "parry" || kind === "clash") {
      if (kind === "parry") duckAmbience(0.46);
      steelClang({
        base: kind === "parry" ? 1140 : 860,
        duration: kind === "parry" ? 1.25 : 0.85,
        volume: kind === "parry" ? 0.68 : 0.56,
        bright: kind === "parry" ? 1.38 : 1.15,
        pan,
        wet: 0.62,
        heavy: kind === "clash",
      });
      taiko(kind === "parry" ? 84 : 72, kind === "parry" ? 0.28 : 0.22, pan);
      return;
    }
    if (kind === "armorHit") {
      taiko(70, 0.38, pan);
      steelClang({
        base: 540,
        duration: 0.44,
        volume: 0.48,
        bright: 0.85,
        pan,
        wet: 0.38,
        heavy: true,
      });
      armorRattle(pan, 0.2);
      return;
    }
    if (kind === "guard") {
      steelClang({
        base: heavy ? 700 : 940,
        duration: 0.42,
        volume: 0.44,
        bright: 0.95,
        pan,
        wet: 0.38,
        heavy,
      });
      taiko(b?.id ? 92 : 71, b?.id ? 0.16 : 0.24, pan);
      armorRattle(pan,.07);
      return;
    }
    if (kind === "hit") {
      const part = b?.hitPart || "";
      const special = f.style === "special";
      if (f.style === "bash") {
        // Heavy blunt hilt/shoulder slam into opponent's chest/guard
        taiko(56, 0.52, pan);
        armorRattle(pan, 0.24);
        noiseBurst({
          freqStart: 1200,
          freqEnd: 90,
          duration: 0.24,
          volume: 0.42,
          q: 0.85,
          pan,
          wet: 0.32,
          attack: 0.004,
          useWhite: true,
        });
        return;
      }
      if (special || !b?.hp) duckAmbience(0.65);
      // Heavy sub-impact + armor/flesh tear + crisp edge bite
      taiko(
        special ? 52 : heavy ? 66 : 88,
        special ? 0.58 : heavy ? 0.46 : 0.34,
        pan,
      );
      noiseBurst({
        freqStart: special ? 4800 : heavy ? 2900 : 4100,
        freqEnd: 110,
        duration: special ? 0.34 : 0.22,
        volume: special ? 0.58 : heavy ? 0.46 : 0.38,
        q: 0.95,
        pan,
        wet: 0.36,
        attack: 0.003,
        useWhite: true,
      });
      if (!b?.id) armorRattle(pan, 0.14); // hitting armored 赤鬼 rattles his plates
      if (part === "頭部" || special) {
        steelClang({
          base: part === "頭部" ? 1320 : 880,
          duration: 0.58,
          volume: 0.42,
          bright: 1.25,
          pan,
          wet: 0.52,
          heavy: special,
        });
      }
      if (!b?.hp) {
        // Dramatic finisher breath & distant temple bell tail
        taiko(46, 0.52, pan, 0.08);
        shakuhachi(scale[1], 3.0, 0.06, -pan * 0.4);
      }
    }
  }

  function updateAmbient(
    inDuel,
    paused,
    slow,
    time,
    players,
    dt = 0.016,
    panOf = () => 0,
  ) {
    if (!ac || !windL || !windR) return;
    const target =
      !enabled || paused ? 0.0001 : inDuel ? (slow > 0 ? 0.018 : 0.068) : 0.036;
    ambBus.gain.setTargetAtTime(prefs.wind / 100, ac.currentTime, 0.08);
    windL.gain.setTargetAtTime(target, ac.currentTime, 0.22);
    windR.gain.setTargetAtTime(target * 0.88, ac.currentTime, 0.24);
    windFilterL.frequency.setTargetAtTime(
      inDuel ? 250 + Math.sin(time * 0.37) * 95 : 210,
      ac.currentTime,
      0.3,
    );
    windFilterR.frequency.setTargetAtTime(
      inDuel ? 380 + Math.cos(time * 0.29) * 120 : 300,
      ac.currentTime,
      0.3,
    );

    if (inDuel && !paused && players) {
      for (const f of players) {
        if (f.landed && lastSteps[f.slot] !== f.landed) {
          lastSteps[f.slot] = f.landed;
          const pan = panOf(f);
          footstep(!f.id, pan);
        }
      }
      // Subtle atmospheric shakuhachi phrases during duel
      channel = "music";
      fluteTimer -= dt;
      if (fluteTimer <= 0 && slow <= 0) {
        fluteTimer = 6.5 + Math.random() * 5.5;
        const note = scale[Math.floor(Math.random() * scale.length)];
        shakuhachi(
          note,
          2.2 + Math.random() * 1.4,
          0.044,
          (Math.random() - 0.5) * 0.7,
        );
      }
      // Dynamic low-HP / high-posture O-daiko tension pulse
      const tense = players.some((f) => f.hp <= 55 || f.posture >= 64);
      if (tense && slow <= 0) {
        pulseTimer -= dt;
        if (pulseTimer <= 0) {
          const critical = players.some((f) => f.hp <= 30 || f.posture >= 82);
          pulseTimer = pulseBeat % 2 === 0 ? 0.27 : critical ? 0.48 : 0.72;
          taiko(
            pulseBeat % 2 === 0 ? 64 : 52,
            pulseBeat % 2 === 0 ? 0.17 : 0.26,
            pulseBeat % 2 === 0 ? -0.15 : 0.15,
          );
          pulseBeat++;
        }
      } else {
        pulseTimer = Math.min(pulseTimer, 0.25);
      }
      channel = "sound";
    }
  }

  function resetSteps() {
    lastSteps = [0, 0];
    pulseTimer = 0;
    pulseBeat = 0;
    fluteTimer = 3.2;
  }

  function toggle() {
    enabled = !enabled;
    if (enabled) {
      unlock();
      tone(580, 420, 0.14, 0.08);
    } else {
      ac?.suspend();
    }
    return enabled;
  }

  return {
    unlock,
    toggle,
    tone,
    gong,
    combat,
    updateAmbient,
    resetSteps,
    get enabled() {
      return enabled;
    },
  };
}
