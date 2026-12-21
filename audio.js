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
  let lastStops = [0, 0];
  let currentStage = 0;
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

  // Visceral 42Hz-68Hz Cinema Sub-Bass Drop (chest-thumping AAA impact weight!)
  function subBoom(freqStart = 96, freqEnd = 38, duration = 0.48, volume = 0.52, pan = 0, delay = 0) {
    if (!enabled || !ac) return;
    const t = ac.currentTime + delay;
    const out = route(pan, 0.28);
    const osc = ac.createOscillator();
    osc.type = "sine";
    osc.frequency.setValueAtTime(freqStart, t);
    osc.frequency.exponentialRampToValueAtTime(Math.max(28, freqEnd), t + duration * 0.65);
    const g = ac.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(volume, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + duration);
    osc.connect(g);
    g.connect(out);
    osc.start(t);
    osc.stop(t + duration + 0.04);
  }

  // Brutal razor blade-through-flesh & cloth-rip transient
  function fleshCleave(heavy, pan = 0, volume = 0.46) {
    if (!enabled || !ac) return;
    noiseBurst({
      freqStart: heavy ? 4200 : 5800,
      freqEnd: 460,
      duration: heavy ? 0.19 : 0.13,
      volume,
      q: 1.35,
      pan,
      wet: 0.25,
      attack: 0.0018,
      useWhite: true,
    });
    noiseBurst({
      freqStart: 920,
      freqEnd: 165,
      duration: heavy ? 0.22 : 0.14,
      volume: volume * 0.82,
      q: 1.9,
      pan,
      wet: 0.3,
      delay: 0.012,
      attack: 0.004,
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

  // 6-Terrain Surface x Armor x Step-Mode 3D Footstep Synthesis
  // 0: Sunset Timber | 1: Rainy Wet Wood/Puddles | 2: Deep Snow Crunch | 3: Cold Stone | 4: Autumn Leaves | 5: Scorched Timber
  function footstep(heavy, pan = 0, place = currentStage, mode = "walk", hero = heavy ? 0 : 1) {
    if (!enabled || !ac) return;
    const j = 0.88 + Math.random() * 0.24;
    const boost = mode === "dodge" ? 1.45 : mode === "stop" ? 1.28 : 1;
    const quiet = hero === 5 && mode === "walk" ? 0.65 : 1;
    if (place === 2) {
      // Deep crusted snow crunch (dual granular compression pulse, zero wood boom!)
      noiseBurst({
        freqStart: 2200 * j,
        freqEnd: 4600 * j,
        duration: mode === "stop" ? 0.14 : 0.085,
        volume: (heavy ? 0.14 : 0.095) * boost * quiet,
        q: 1.5,
        pan,
        wet: 0.18,
        attack: 0.008,
        useWhite: true,
      });
      noiseBurst({
        freqStart: 1350 * j,
        freqEnd: 780,
        duration: 0.065,
        volume: (heavy ? 0.11 : 0.07) * boost * quiet,
        q: 2.0,
        pan,
        wet: 0.15,
        delay: 0.022,
        attack: 0.005,
      });
    } else if (place === 1) {
      // Rain-slicked wet timber + shallow puddle splash
      taiko((heavy ? 66 : 94) * j, (heavy ? 0.11 : 0.05) * boost * quiet, pan);
      noiseBurst({
        freqStart: 3200 * j,
        freqEnd: 6600,
        duration: mode === "dodge" || mode === "stop" ? 0.14 : 0.08,
        volume: (heavy ? 0.13 : 0.095) * boost * quiet,
        q: 1.3,
        pan,
        wet: 0.34,
        attack: 0.004,
        useWhite: true,
      });
    } else if (place === 3) {
      // Hard cold moonlit castle stone tap
      noiseBurst({
        freqStart: (heavy ? 760 : 1120) * j,
        freqEnd: 280,
        duration: 0.042,
        volume: (heavy ? 0.16 : 0.11) * boost * quiet,
        q: 2.8,
        pan,
        wet: 0.42,
        attack: 0.002,
        useWhite: true,
      });
      taiko((heavy ? 78 : 110) * j, (heavy ? 0.09 : 0.04) * boost * quiet, pan);
    } else {
      // Ancient timber deck (0 sunset, 4 autumn leaves, 5 burning castle)
      taiko((heavy ? 62 : 90) * j, (heavy ? 0.14 : 0.062) * boost * quiet, pan);
      noiseBurst({
        freqStart: (heavy ? 560 : 940) * j,
        freqEnd: 220,
        duration: mode === "stop" ? 0.12 : 0.058,
        volume: (heavy ? 0.11 : 0.072) * boost * quiet,
        q: 2.1,
        pan,
        wet: 0.26,
        attack: 0.003,
      });
      if (place === 4) {
        // Crisp crushed autumn maple leaves
        noiseBurst({
          freqStart: 3800 * j,
          freqEnd: 7400,
          duration: 0.065,
          volume: 0.075 * boost * quiet,
          q: 2.2,
          pan,
          wet: 0.22,
          delay: 0.01,
          attack: 0.004,
          useWhite: true,
        });
      }
    }
    // Suriashi sole slide / brake scrape
    if (mode === "stop" || mode === "dodge") {
      noiseBurst({
        freqStart: mode === "stop" ? 1900 : 1400,
        freqEnd: 460,
        duration: mode === "stop" ? 0.14 : 0.11,
        volume: (heavy ? 0.15 : 0.12) * boost,
        q: 1.6,
        pan,
        wet: 0.24,
        attack: 0.004,
      });
    } else if (!heavy) {
      // Subtle hakama cloth whisper & tabi slide
      noiseBurst({
        freqStart: 1650 * j,
        freqEnd: 680,
        duration: 0.065,
        volume: 0.042 * quiet,
        q: 1.8,
        pan,
        wet: 0.18,
        attack: 0.006,
      });
    }
    if (heavy) armorRattle(pan, (mode === "walk" ? 0.068 : 0.12) * quiet);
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
    if (kind === "perilous") {
      // Sekiro iconic "危" piercing dual-blade warning shimmer + ominous sub swell!
      duckAmbience(0.55);
      steelClang({
        base: 1960,
        duration: 0.68,
        volume: 0.62,
        bright: 1.85,
        pan,
        wet: 0.65,
        heavy: false,
      });
      steelClang({
        base: 1380,
        duration: 0.58,
        volume: 0.46,
        bright: 1.4,
        pan,
        wet: 0.6,
        heavy: true,
      });
      subBoom(110, 44, 0.42, 0.48, pan);
      return;
    }
    if (kind === "bossPhase2") {
      // Terrifying Demon Oni Phase 2 Blood-Moon Roar + Double O-Daiko + Sub Earthquake!
      duckAmbience(1.2);
      subBoom(92, 30, 0.95, 0.78, 0);
      taiko(42, 0.72, -0.25, 0);
      taiko(38, 0.72, 0.25, 0.16);
      // Formant demon bellow
      const t = ac ? ac.currentTime : 0;
      if (enabled && ac) {
        const osc = ac.createOscillator();
        osc.type = "sawtooth";
        osc.frequency.setValueAtTime(148, t);
        osc.frequency.exponentialRampToValueAtTime(52, t + 0.85);
        const bp = ac.createBiquadFilter();
        bp.type = "bandpass";
        bp.frequency.setValueAtTime(420, t);
        bp.frequency.exponentialRampToValueAtTime(160, t + 0.85);
        bp.Q.value = 2.4;
        const g = ac.createGain();
        g.gain.setValueAtTime(0.001, t);
        g.gain.linearRampToValueAtTime(0.42, t + 0.08);
        g.gain.exponentialRampToValueAtTime(0.0001, t + 0.92);
        osc.connect(bp);
        bp.connect(g);
        g.connect(route(0, 0.75));
        osc.start(t);
        osc.stop(t + 0.96);
      }
      noiseBurst({
        freqStart: 620,
        freqEnd: 110,
        duration: 0.88,
        volume: 0.56,
        q: 1.2,
        pan: 0,
        wet: 0.72,
        attack: 0.04,
      });
      return;
    }
    if (kind === "deathblowStart") {
      // Sekiro Deathblow heartbeat thump + razor slow-mo steel draw!
      duckAmbience(0.95);
      subBoom(82, 34, 0.36, 0.68, pan);
      steelClang({
        base: 2420,
        duration: 0.45,
        volume: 0.54,
        bright: 1.75,
        pan,
        wet: 0.62,
        heavy: false,
      });
      return;
    }
    if (kind === "deathblowHit") {
      // Colossal execution impale + crimson flesh-cleave + earthquake sub-drop + temple bell!
      duckAmbience(1.1);
      subBoom(110, 30, 0.78, 0.82, pan);
      taiko(40, 0.76, pan);
      fleshCleave(true, pan, 0.72);
      steelClang({
        base: 840,
        duration: 1.35,
        volume: 0.68,
        bright: 1.45,
        pan,
        wet: 0.74,
        heavy: true,
      });
      return;
    }
    if (kind === "projectileSpawn") {
      noiseBurst({
        freqStart: 2800,
        freqEnd: 520,
        duration: 0.34,
        volume: 0.44,
        q: 1.7,
        pan,
        wet: 0.55,
        useWhite: true,
      });
      subBoom(120, 56, 0.24, 0.34, pan);
      return;
    }
    if (kind === "projectileDeflect") {
      // Blazing Sekiro crescent-wave reflect bell + kinetic boom!
      duckAmbience(0.45);
      steelClang({
        base: 1580,
        duration: 1.25,
        volume: 0.78,
        bright: 1.85,
        pan,
        wet: 0.72,
        heavy: false,
      });
      subBoom(130, 48, 0.32, 0.52, pan);
      return;
    }
    if (kind === "trickStep") {
      // Vergil Trick high-velocity spatial warp zip!
      noiseBurst({
        freqStart: 4200,
        freqEnd: 520,
        duration: 0.16,
        volume: 0.34,
        q: 2.2,
        pan,
        wet: 0.45,
        attack: 0.003,
        useWhite: true,
      });
      steelClang({
        base: 2150,
        duration: 0.18,
        volume: 0.2,
        bright: 1.5,
        pan,
        wet: 0.4,
        heavy: false,
      });
      return;
    }
    if (kind === "launch") {
      // Ascending blade uppercut whoosh + crystalline launch chime
      noiseBurst({
        freqStart: 420,
        freqEnd: 3800,
        duration: 0.24,
        volume: 0.4,
        q: 1.8,
        pan,
        wet: 0.42,
        attack: 0.005,
        useWhite: true,
      });
      taiko(92, 0.34, pan);
      return;
    }
    if (kind === "airSlam") {
      // Meteor ground-slam impact shockwave
      taiko(44, 0.62, pan);
      noiseBurst({
        freqStart: 920,
        freqEnd: 75,
        duration: 0.34,
        volume: 0.5,
        q: 0.9,
        pan,
        wet: 0.48,
        attack: 0.003,
        useWhite: true,
      });
      return;
    }
    if (kind === "ultimateStart") {
      // Dark-stage Awakening Ultimate ignition bass drop + anime aura surge
      duckAmbience(0.85);
      taiko(46, 0.64, pan);
      noiseBurst({
        freqStart: 180,
        freqEnd: 2400,
        duration: 0.38,
        volume: 0.42,
        q: 1.6,
        pan,
        wet: 0.65,
        attack: 0.04,
      });
      kiai(heavy, pan, 0.22);
      return;
    }
    if (kind === "judgementStart") {
      // Vergil Judgement Cut: dead silence + razor metallic scabbard snap ("咔噠!") + dimensional tension hum
      duckAmbience(0.75);
      steelClang({
        base: 2920,
        duration: 0.32,
        volume: 0.56,
        bright: 1.85,
        pan,
        wet: 0.58,
        heavy: false,
      });
      noiseBurst({
        freqStart: 5400,
        freqEnd: 1800,
        duration: 0.24,
        volume: 0.28,
        q: 6.5,
        pan,
        wet: 0.72,
        delay: 0.04,
        useWhite: true,
      });
      return;
    }
    if (kind === "judgementShatter") {
      // Explosive dimensional glass + triple tamahagane blade shatter!
      taiko(52, 0.52, pan);
      steelClang({
        base: 1840 + Math.random() * 680,
        duration: 0.78,
        volume: 0.62,
        bright: 1.85,
        pan,
        wet: 0.72,
        heavy: false,
      });
      noiseBurst({
        freqStart: 7200,
        freqEnd: 950,
        duration: 0.24,
        volume: 0.48,
        q: 1.4,
        pan,
        wet: 0.58,
        attack: 0.002,
        useWhite: true,
      });
      return;
    }
    if (kind === "ultimateBurst") {
      // Hero-specific anime elemental detonation audio
      const h = f.hero ?? 0;
      taiko(40, 0.7, pan);
      if (h === 0) {
        // Hellfire magma roar
        noiseBurst({ freqStart: 880, freqEnd: 95, duration: 0.68, volume: 0.62, q: 0.85, pan, wet: 0.68, attack: 0.008 });
      } else if (h === 1) {
        // Azure tempest cyclone howl
        noiseBurst({ freqStart: 3600, freqEnd: 420, duration: 0.62, volume: 0.54, q: 2.2, pan, wet: 0.68, useWhite: true });
      } else if (h === 2) {
        // Violet lightning thunderbolt crack!
        noiseBurst({ freqStart: 8400, freqEnd: 240, duration: 0.42, volume: 0.64, q: 1.2, pan, wet: 0.72, attack: 0.002, useWhite: true });
        steelClang({ base: 2450, duration: 0.52, volume: 0.48, bright: 1.8, pan, wet: 0.65, heavy: false });
      } else if (h === 3) {
        // Silver dragon sonic boom lance!
        noiseBurst({ freqStart: 4800, freqEnd: 320, duration: 0.5, volume: 0.58, q: 2.8, pan, wet: 0.64, attack: 0.003, useWhite: true });
      } else if (h === 4) {
        // Vajra mountain-splitting quake gong!
        steelClang({ base: 310, duration: 1.4, volume: 0.62, bright: 1.25, pan, wet: 0.78, heavy: true });
      }
      return;
    }
    if (kind === "guardUp") {
      // Crisp blade-lock snap + leather grip brace when raising guard
      steelClang({
        base: heavy ? 1120 : 1540,
        duration: 0.12,
        volume: 0.18,
        bright: 1.15,
        pan,
        wet: 0.24,
        heavy: false,
      });
      noiseBurst({
        freqStart: heavy ? 980 : 1750,
        freqEnd: 420,
        duration: 0.08,
        volume: 0.14,
        q: 2.2,
        pan,
        wet: 0.2,
        attack: 0.003,
      });
      if (heavy) armorRattle(pan, 0.075);
      return;
    }
    if (kind === "dodgeStart") {
      // Explosive push-off footstep + wind-shearing cloth whip
      footstep(heavy, pan, currentStage, "dodge", f.hero);
      noiseBurst({
        freqStart: heavy ? 920 : 2100,
        freqEnd: heavy ? 280 : 480,
        duration: heavy ? 0.2 : 0.16,
        volume: heavy ? 0.22 : 0.24,
        q: 1.5,
        pan,
        wet: 0.28,
        attack: 0.008,
      });
      return;
    }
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
    if (kind === "koFall") {
      // Heavy dramatic defeated-warrior body/armor slam onto the arena floor
      taiko(heavy ? 46 : 58, heavy ? 0.44 : 0.3, pan);
      noiseBurst({
        freqStart: 420,
        freqEnd: 95,
        duration: 0.24,
        volume: heavy ? 0.32 : 0.22,
        q: 1.1,
        pan,
        wet: 0.38,
        attack: 0.005,
      });
      if (heavy) armorRattle(pan, 0.28);
      return;
    }
    if (kind === "meikyo") {
      // Ethereal crystalline ice-steel ring for 無心's 1.15s "極・明鏡止水" unblockable draw!
      duckAmbience(0.32);
      steelClang({
        base: 2640,
        duration: 0.72,
        volume: 0.38,
        bright: 1.65,
        pan,
        wet: 0.65,
        heavy: false,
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
      // 6 distinct weapon air-displacement signatures
      const h = f.hero ?? (heavy ? 0 : 1);
      if (h === 0) {
        // 赤鬼 Ōdachi: thunderous low air-rend + armor clatter + deep kiai
        noiseBurst({
          freqStart: 190,
          freqEnd: 880,
          duration: 0.34,
          volume: 0.45,
          q: 1.15,
          pan,
          wet: 0.34,
          attack: 0.078,
        });
        armorRattle(pan, 0.09);
        if (Math.random() < 0.5) kiai(true, pan, 0.1);
      } else if (h === 2) {
        // 影鴉 Twin Tantō: ultra-snappy staggered dual air zips
        for (const d of [0, 0.055])
          noiseBurst({
            freqStart: 1350,
            freqEnd: 4600,
            duration: 0.13,
            volume: d ? 0.22 : 0.28,
            q: 2.8,
            pan,
            wet: 0.24,
            delay: d,
            attack: 0.018,
            useWhite: true,
          });
      } else if (h === 3) {
        // 白鶴 Yari: piercing high-velocity spear shaft thrust whistle
        noiseBurst({
          freqStart: 540,
          freqEnd: 2900,
          duration: 0.24,
          volume: 0.34,
          q: 3.4,
          pan,
          wet: 0.32,
          attack: 0.045,
        });
        armorRattle(pan, 0.055);
      } else if (h === 4) {
        // 不動 Naginata: wide swirling heavy polearm gale
        noiseBurst({
          freqStart: 240,
          freqEnd: 1180,
          duration: 0.36,
          volume: 0.42,
          q: 1.45,
          pan,
          wet: 0.38,
          attack: 0.068,
        });
        armorRattle(pan, 0.085);
      } else if (h === 5) {
        // 無心 Iaido: razor metallic scabbard draw ring + vacuum slice
        steelClang({
          base: 2450,
          duration: 0.22,
          volume: f.draw ? 0.38 : 0.22,
          bright: 1.55,
          pan,
          wet: 0.38,
          heavy: false,
        });
        noiseBurst({
          freqStart: 1100,
          freqEnd: 4800,
          duration: 0.18,
          volume: f.draw ? 0.4 : 0.3,
          q: 2.6,
          pan,
          wet: 0.32,
          attack: 0.015,
          useWhite: true,
        });
      } else {
        // 雪月 Katana: crisp razor blade slice + high steel edge whistle
        noiseBurst({
          freqStart: 840,
          freqEnd: 3600,
          duration: 0.21,
          volume: 0.33,
          q: 2.2,
          pan,
          wet: 0.3,
          attack: 0.044,
        });
        noiseBurst({
          freqStart: 2600,
          freqEnd: 5100,
          duration: 0.11,
          volume: 0.14,
          q: 5.8,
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
      if (kind === "parry") duckAmbience(0.48);
      // Sekiro-grade luminous tamahagane long chime on perfect parry!
      steelClang({
        base: kind === "parry" ? 1220 : 880,
        duration: kind === "parry" ? 1.45 : 0.88,
        volume: kind === "parry" ? 0.74 : 0.58,
        bright: kind === "parry" ? 1.54 : 1.18,
        pan,
        wet: kind === "parry" ? 0.68 : 0.55,
        heavy: kind === "clash",
      });
      if (kind === "parry") {
        // Sparkling high overtone shimmer
        steelClang({
          base: 2680,
          duration: 0.62,
          volume: 0.26,
          bright: 1.65,
          pan,
          wet: 0.65,
          heavy: false,
        });
      }
      taiko(kind === "parry" ? 80 : 70, kind === "parry" ? 0.34 : 0.24, pan);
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
      const targetArmored = b && !b.id;
      const critical =
        part === "頭部" ||
        special ||
        f.contactZone === "刃心" ||
        f.contactZone === "背擊";
      if (f.style === "bash") {
        // Heavy blunt hilt/shoulder slam into opponent's chest/guard
        taiko(54, 0.56, pan);
        armorRattle(pan, 0.26);
        noiseBurst({
          freqStart: 1200,
          freqEnd: 85,
          duration: 0.26,
          volume: 0.45,
          q: 0.85,
          pan,
          wet: 0.34,
          attack: 0.004,
          useWhite: true,
        });
        return;
      }
      if (special || !b?.hp) duckAmbience(0.7);
      // Dual-track impact: heavy iron plate dent on armored targets vs visceral cloth-rip & flesh cut on Ronin
      subBoom(
        special ? 98 : heavy ? 86 : 112,
        special ? 32 : heavy ? 38 : 48,
        special ? 0.54 : heavy ? 0.38 : 0.22,
        special ? 0.68 : heavy ? 0.52 : 0.32,
        pan,
      );
      fleshCleave(heavy || special, pan, special ? 0.62 : heavy ? 0.5 : 0.4);
      taiko(
        special ? 46 : heavy ? 60 : 82,
        special ? 0.68 : heavy ? 0.52 : 0.38,
        pan,
      );
      noiseBurst({
        freqStart: special
          ? 5200
          : targetArmored
            ? 2400
            : heavy
              ? 3400
              : 4600,
        freqEnd: targetArmored ? 140 : 95,
        duration: special ? 0.36 : targetArmored ? 0.2 : 0.24,
        volume: special ? 0.6 : heavy ? 0.48 : 0.42,
        q: targetArmored ? 1.25 : 0.85,
        pan,
        wet: 0.38,
        attack: 0.0025,
        useWhite: true,
      });
      if (targetArmored) {
        // Metallic plate impact + lamellar armor scatter
        steelClang({
          base: 490,
          duration: 0.3,
          volume: 0.34,
          bright: 0.82,
          pan,
          wet: 0.32,
          heavy: true,
        });
        armorRattle(pan, 0.22);
      }
      if (critical) {
        steelClang({
          base: part === "頭部" ? 1380 : special ? 920 : 1580,
          duration: special ? 0.64 : 0.38,
          volume: part === "頭部" || special ? 0.44 : 0.24,
          bright: 1.32,
          pan,
          wet: 0.52,
          heavy: special,
        });
      }
      if (!b?.hp) {
        // Dramatic finisher breath & distant temple bell tail
        taiko(44, 0.58, pan, 0.07);
        shakuhachi(scale[1], 3.2, 0.065, -pan * 0.4);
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
    place = 0,
  ) {
    currentStage = place;
    if (!ac || !windL || !windR) return;
    const target =
      !enabled || paused ? 0.0001 : inDuel ? (slow > 0 ? 0.018 : 0.068) : 0.036;
    ambBus.gain.setTargetAtTime(prefs.wind / 100, ac.currentTime, 0.08);
    windL.gain.setTargetAtTime(target, ac.currentTime, 0.22);
    windR.gain.setTargetAtTime(target * 0.88, ac.currentTime, 0.24);
    windFilterL.frequency.setTargetAtTime(
      inDuel
        ? (place === 1 ? 680 : place === 2 ? 420 : place === 5 ? 320 : 250) +
            Math.sin(time * 0.37) * 95
        : 210,
      ac.currentTime,
      0.3,
    );
    windFilterR.frequency.setTargetAtTime(
      inDuel
        ? (place === 1 ? 1450 : place === 2 ? 620 : place === 5 ? 540 : 380) +
            Math.cos(time * 0.29) * 120
        : 300,
      ac.currentTime,
      0.3,
    );
    // Subtle stage fire crackle in Burning Castle (Stage 5)
    if (inDuel && !paused && place === 5 && slow <= 0 && Math.random() < dt * 4.5) {
      noiseBurst({
        freqStart: 2800 + Math.random() * 2600,
        freqEnd: 900,
        duration: 0.032,
        volume: 0.055,
        q: 3.4,
        pan: (Math.random() - 0.5) * 1.4,
        wet: 0.22,
        attack: 0.002,
        useWhite: true,
      });
    }

    if (inDuel && !paused && players) {
      for (const f of players) {
        if (f.landed && lastSteps[f.slot] !== f.landed) {
          lastSteps[f.slot] = f.landed;
          const pan = panOf(f);
          footstep(!f.id, pan, place, "walk", f.hero);
        }
        if (f.stopCount && lastStops[f.slot] !== f.stopCount) {
          lastStops[f.slot] = f.stopCount;
          footstep(!f.id, panOf(f), place, "stop", f.hero);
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
    lastStops = [0, 0];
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

  function thunder() {
    if (!enabled || !ac) return;
    // Rolling distant storm thunderclap (paired with Stage 1 lightning flash!)
    noiseBurst({
      freqStart: 210,
      freqEnd: 46,
      duration: 1.65,
      volume: 0.28,
      q: 0.85,
      pan: (Math.random() - 0.5) * 0.8,
      wet: 0.72,
      delay: 0.42,
      attack: 0.14,
    });
    taiko(42, 0.24, 0, 0.48);
  }

  return {
    unlock,
    toggle,
    tone,
    gong,
    thunder,
    combat,
    updateAmbient,
    resetSteps,
    get enabled() {
      return enabled;
    },
  };
}
