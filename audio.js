/* WARGA BEBAS — Pure Web Audio API Procedural Sound Engine (Zero MP3) */
(function (global) {
  'use strict';

  let ctx = null;
  let masterGain = null;
  let muted = !!WB.loadJSON(WB.STORAGE_KEYS.MUTED, false);

  // Continuous nodes
  let engineOsc = null;
  let engineSub = null;
  let engineGain = null;
  let rainGain = null;
  let oceanGain = null;
  let sirenOsc = null;
  let sirenGain = null;
  let sirenPhase = 0;
  let carouselTimer = 0;
  let carouselNoteIdx = 0;
  const CAROUSEL_MELODY = [523.25, 659.25, 783.99, 659.25, 587.33, 698.46, 880.0, 698.46];

  function ensureContext() {
    if (ctx) {
      if (ctx.state === 'suspended') ctx.resume().catch(() => {});
      return ctx;
    }
    const AC = global.AudioContext || global.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
    masterGain = ctx.createGain();
    masterGain.gain.value = muted ? 0 : 0.42;
    masterGain.connect(ctx.destination);

    // Build shared pink/white noise buffer
    const bufLen = ctx.sampleRate * 2;
    const noiseBuf = ctx.createBuffer(1, bufLen, ctx.sampleRate);
    const data = noiseBuf.getChannelData(0);
    for (let i = 0; i < bufLen; i++) data[i] = Math.random() * 2 - 1;

    // Continuous Engine synth
    engineOsc = ctx.createOscillator();
    engineSub = ctx.createOscillator();
    const engFilter = ctx.createBiquadFilter();
    engineGain = ctx.createGain();
    engineOsc.type = 'sawtooth';
    engineSub.type = 'triangle';
    engineOsc.frequency.value = 55;
    engineSub.frequency.value = 28;
    engFilter.type = 'lowpass';
    engFilter.frequency.value = 240;
    engineGain.gain.value = 0;
    engineOsc.connect(engFilter);
    engineSub.connect(engFilter);
    engFilter.connect(engineGain);
    engineGain.connect(masterGain);
    engineOsc.start();
    engineSub.start();

    // Continuous Rain ambient
    const rainSrc = ctx.createBufferSource();
    rainSrc.buffer = noiseBuf;
    rainSrc.loop = true;
    const rainFilter = ctx.createBiquadFilter();
    rainFilter.type = 'bandpass';
    rainFilter.frequency.value = 1100;
    rainFilter.Q.value = 0.6;
    rainGain = ctx.createGain();
    rainGain.gain.value = 0;
    rainSrc.connect(rainFilter);
    rainFilter.connect(rainGain);
    rainGain.connect(masterGain);
    rainSrc.start();

    // Continuous Ocean waves ambient
    const oceanSrc = ctx.createBufferSource();
    oceanSrc.buffer = noiseBuf;
    oceanSrc.loop = true;
    const oceanFilter = ctx.createBiquadFilter();
    oceanFilter.type = 'lowpass';
    oceanFilter.frequency.value = 380;
    oceanGain = ctx.createGain();
    oceanGain.gain.value = 0;
    const lfo = ctx.createOscillator();
    const lfoGain = ctx.createGain();
    lfo.frequency.value = 0.14;
    lfoGain.gain.value = 160;
    lfo.connect(lfoGain);
    lfoGain.connect(oceanFilter.frequency);
    lfo.start();
    oceanSrc.connect(oceanFilter);
    oceanFilter.connect(oceanGain);
    oceanGain.connect(masterGain);
    oceanSrc.start();

    // Continuous Police Siren
    sirenOsc = ctx.createOscillator();
    sirenGain = ctx.createGain();
    sirenOsc.type = 'triangle';
    sirenOsc.frequency.value = 660;
    sirenGain.gain.value = 0;
    sirenOsc.connect(sirenGain);
    sirenGain.connect(masterGain);
    sirenOsc.start();

    return ctx;
  }

  function unlock() {
    ensureContext();
  }

  function isMuted() {
    return muted;
  }

  function toggleMute() {
    muted = !muted;
    WB.saveJSON(WB.STORAGE_KEYS.MUTED, muted);
    if (masterGain && ctx) {
      masterGain.gain.setTargetAtTime(muted ? 0 : 0.42, ctx.currentTime, 0.05);
    }
    return muted;
  }

  function tone(freq, dur = 0.14, type = 'sine', vol = 0.25, endFreq = null) {
    if (muted) return;
    const c = ensureContext();
    if (!c) return;
    const now = c.currentTime;
    const osc = c.createOscillator();
    const g = c.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (endFreq) osc.frequency.exponentialRampToValueAtTime(endFreq, now + dur);
    g.gain.setValueAtTime(vol, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + dur);
    osc.connect(g);
    g.connect(masterGain);
    osc.start(now);
    osc.stop(now + dur + 0.02);
  }

  function playClick() { tone(520, 0.05, 'triangle', 0.12, 680); }
  function playCash() {
    tone(1046.5, 0.12, 'sine', 0.22);
    setTimeout(() => tone(1318.5, 0.22, 'triangle', 0.2), 70);
  }
  function playHorn(isBike = false) {
    if (muted) return;
    if (isBike) {
      tone(520, 0.18, 'square', 0.14);
      tone(660, 0.18, 'square', 0.12);
    } else {
      tone(392, 0.28, 'sawtooth', 0.13);
      tone(494, 0.28, 'sawtooth', 0.12);
    }
  }
  function playETLE() {
    tone(1800, 0.06, 'square', 0.16, 900);
    setTimeout(() => tone(2400, 0.09, 'sine', 0.18, 1200), 65);
  }
  function playDrift() {
    if (muted) return;
    const c = ensureContext();
    if (!c) return;
    const len = Math.floor(c.sampleRate * 0.16);
    const buf = c.createBuffer(1, len, c.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = c.createBufferSource();
    src.buffer = buf;
    const f = c.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = 1850;
    f.Q.value = 4.0;
    const g = c.createGain();
    g.gain.value = 0.12;
    src.connect(f); f.connect(g); g.connect(masterGain);
    src.start();
  }
  function playSplash() {
    if (muted) return;
    const c = ensureContext();
    if (!c) return;
    const len = Math.floor(c.sampleRate * 0.24);
    const buf = c.createBuffer(1, len, c.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 1.5);
    const src = c.createBufferSource();
    src.buffer = buf;
    const f = c.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = 950;
    const g = c.createGain();
    g.gain.value = 0.22;
    src.connect(f); f.connect(g); g.connect(masterGain);
    src.start();
  }
  function playChatPop() { tone(620, 0.08, 'sine', 0.15, 920); }
  function playBeep(high = false) { tone(high ? 880 : 440, 0.16, 'triangle', 0.22); }
  function playSleep() {
    tone(392, 0.35, 'sine', 0.16);
    setTimeout(() => tone(523.25, 0.45, 'sine', 0.16), 240);
    setTimeout(() => tone(659.25, 0.6, 'sine', 0.14), 520);
  }

  function updateLoop(dt, state) {
    if (!ctx || muted) return;
    const now = ctx.currentTime;

    // Engine pitch & volume
    if (state.driving && state.speed !== undefined) {
      const sp = Math.min(1, Math.abs(state.speed) / 36);
      const baseFreq = state.isBike ? 82 : 52;
      engineOsc.frequency.setTargetAtTime(baseFreq + sp * (state.isBike ? 180 : 120), now, 0.06);
      engineSub.frequency.setTargetAtTime((baseFreq + sp * 90) * 0.5, now, 0.06);
      engineGain.gain.setTargetAtTime(0.06 + sp * 0.10, now, 0.08);
    } else {
      engineGain.gain.setTargetAtTime(0, now, 0.08);
    }

    // Rain ambience
    rainGain.gain.setTargetAtTime(state.isRaining ? 0.14 : 0, now, 0.4);

    // Ocean ambience based on proximity to western beach
    const oceanProx = Math.max(0, Math.min(1, 1 - Math.abs(state.playerX - (-245)) / 100));
    oceanGain.gain.setTargetAtTime(oceanProx * 0.18, now, 0.25);

    // Police siren proximity
    if (state.policeDist < 95 && state.wanted > 0) {
      sirenPhase += dt * (state.wanted >= 3 ? 6.5 : 4.2);
      const prox = Math.max(0, 1 - state.policeDist / 95);
      sirenOsc.frequency.setTargetAtTime(620 + Math.sin(sirenPhase) * 240, now, 0.04);
      sirenGain.gain.setTargetAtTime(prox * 0.14, now, 0.08);
    } else {
      sirenGain.gain.setTargetAtTime(0, now, 0.12);
    }

    // Gentle carousel music box near Taman Bermain
    if (state.carouselDist < 42) {
      carouselTimer += dt;
      if (carouselTimer >= 0.42) {
        carouselTimer = 0;
        const prox = Math.max(0, 1 - state.carouselDist / 42);
        const f = CAROUSEL_MELODY[carouselNoteIdx % CAROUSEL_MELODY.length];
        carouselNoteIdx++;
        tone(f, 0.28, 'sine', prox * 0.05);
      }
    }
  }

  global.WBAudio = {
    unlock,
    isMuted,
    toggleMute,
    playClick,
    playCash,
    playHorn,
    playETLE,
    playDrift,
    playSplash,
    playChatPop,
    playBeep,
    playSleep,
    updateLoop
  };
})(window);
