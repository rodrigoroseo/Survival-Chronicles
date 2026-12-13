import "./audio-settings.js";

/* ==========================================================
   SURVIVAL CHRONICLES — Áudio da tela de título
   - Efeitos de interface sintetizados (Web Audio, sem arquivos)
   - Duas faixas alternadas, com a primeira escolhida ao acaso
   - Tecla M liga/desliga o som
   ========================================================== */

(function () {
  "use strict";

  if (window.parent !== window && new URLSearchParams(location.search).has("embedded")) return;

  const MUSIC_FILES = ["src/ost/Titulo-1.mp3", "src/ost/Titulo-2.mp3"];
  const MUSIC_VOL = 0.035;
  const SFX_VOL = 0.36;

  const settings = window.SCAudioSettings;
  let ctx = null, sfx = null, noiseBuf = null;
  let trackIndex = Math.floor(Math.random() * MUSIC_FILES.length);
  const music = new Audio(MUSIC_FILES[trackIndex]);
  music.preload = "metadata";
  let stopped = false;
  let musicPaused = false;

  /* ---------- Contexto de áudio ---------- */
  function ensureCtx() {
    if (ctx) return ctx;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();

    sfx = ctx.createGain();
    sfx.gain.value = SFX_VOL * settings.gain("effects");
    sfx.connect(ctx.destination);

    // Buffer de ruído branco reutilizável
    noiseBuf = ctx.createBuffer(1, Math.floor(ctx.sampleRate * .35), ctx.sampleRate);
    const n = noiseBuf.getChannelData(0);
    for (let i = 0; i < n.length; i++) n[i] = Math.random() * 2 - 1;

    return ctx;
  }

  function unlock() {
    const c = ensureCtx();
    if (c?.state === "suspended") return c.resume().catch(() => {});
  }

  /* ---------- Blocos de síntese ---------- */
  function envelope(g, t, peak, decay) {
    const attack = 0.0015;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
  }

  function ring(frequency, duration, peak) {
    const t = ctx.currentTime + .006;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = "sine";
    o.frequency.setValueAtTime(frequency, t);
    o.frequency.exponentialRampToValueAtTime(frequency * .83, t + duration);
    envelope(g, t, peak, duration);
    o.connect(g);
    g.connect(sfx);
    o.start(t);
    o.stop(t + duration + .016);
  }

  function sweep(duration, peak, start, end, focus, delay = 0) {
    const t = ctx.currentTime + delay;
    const src = ctx.createBufferSource();
    src.buffer = noiseBuf;
    src.loop = true;
    const f = ctx.createBiquadFilter();
    f.type = "bandpass";
    f.frequency.setValueAtTime(start, t);
    f.frequency.exponentialRampToValueAtTime(end, t + duration);
    f.Q.value = focus;
    const g = ctx.createGain();
    envelope(g, t, peak, duration);
    src.connect(f);
    f.connect(g);
    g.connect(sfx);
    src.start(t, Math.random() * noiseBuf.duration);
    src.stop(t + duration + .016);
  }

  /* ---------- Efeitos de interface ---------- */
  const SOUNDS = {
    hover: { start: 3700, end: 2500, duration: .020, level: .074 },
    select: { start: 2350, end: 3900, duration: .026, level: .103, ring: 1210 },
    click: { start: 4120, end: 2030, duration: .028, level: .125, ring: 1020 },
    open: { start: 4470, end: 1600, duration: .043, level: .134, accent: 2600 },
    confirm: { start: 3380, end: 1460, duration: .036, level: .143, ring: 880, accent: 3190 },
    back: { start: 2800, end: 1110, duration: .041, level: .112 },
    inventoryHover: { start: 3060, end: 2100, duration: .016, level: .063 },
    inventoryClick: { start: 3250, end: 1840, duration: .023, level: .109, ring: 810 },
    inventorySelect: { start: 5100, end: 2150, duration: .028, level: .10, ring: 1240, accent: 3920 },
  };
  const VARIANTS = [
    { pitch: .85, length: .94, focus: 2.2, level: .93 },
    { pitch: .95, length: 1.12, focus: 1.4, level: .95 },
    { pitch: 1, length: .83, focus: 3.3, level: .86 },
    { pitch: 1.10, length: 1.04, focus: 2.7, level: 1 },
    { pitch: 1.19, length: .91, focus: 1.8, level: .84 },
  ];
  const lastVariant = new Map();

  let lastHoverAt = -Infinity;
  function play(name) {
    if (!ctx || settings.gain("effects") === 0 || stopped || ctx.state !== "running") return;
    if (name === "hover" || name === "inventoryHover") {
      const now = performance.now();
      if (now - lastHoverAt < 105) return;
      lastHoverAt = now;
    }
    const previous = lastVariant.get(name);
    const count = VARIANTS.length;
    const index = previous === undefined
      ? Math.floor(Math.random() * count)
      : (previous + 1 + Math.floor(Math.random() * (count - 1))) % count;
    lastVariant.set(name, index);
    const variant = VARIANTS[index];
    const effect = SOUNDS[name];
    const duration = effect.duration * variant.length;
    const level = effect.level * variant.level;
    sweep(duration, level, effect.start * variant.pitch, effect.end * variant.pitch, variant.focus);
    if (effect.ring) ring(effect.ring * variant.pitch, duration * .72, level * .24);
    if (effect.accent) {
      const frequency = effect.accent * variant.pitch;
      sweep(duration * .43, level * .37, frequency, frequency * .72, 2.8, duration * .45);
    }
  }

  function playWithActivation(name) {
    if (settings.gain("effects") === 0 || stopped) return;
    const resumed = unlock();
    if (resumed) resumed.then(() => play(name));
    else play(name);
  }

  /* ---------- Música da tela de título ---------- */
  function applyVolumes() {
    music.volume = MUSIC_VOL * settings.gain("music");
    if (sfx) sfx.gain.setTargetAtTime(SFX_VOL * settings.gain("effects"), ctx.currentTime, .025);
  }

  applyVolumes();
  window.addEventListener("sc-audio-state", applyVolumes);

  function startMusic() {
    if (!stopped && !musicPaused && !document.hidden && music.paused) {
      // A primeira interação tenta novamente se o navegador bloquear o autoplay.
      music.play().catch(function () {});
    }
  }

  music.addEventListener("ended", function () {
    trackIndex = (trackIndex + 1) % MUSIC_FILES.length;
    music.src = MUSIC_FILES[trackIndex];
    startMusic();
  });

  function firstGesture() {
    ["click", "keydown"].forEach(function (e) {
      window.removeEventListener(e, firstGesture, true);
    });
    unlock();
    startMusic();
  }
  ["click", "keydown"].forEach(function (e) {
    window.addEventListener(e, firstGesture, true);
  });

  document.addEventListener("visibilitychange", function () {
    if (document.hidden) {
      if (ctx && ctx.state === "running") ctx.suspend();
      music.pause();
    } else {
      if (ctx) ctx.resume();
      startMusic();
    }
  });

  startMusic();
  window.SCAudio = {
    prime() {
      music.preload = "auto";
      return new Promise(resolve => {
        if (music.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA) resolve();
        else {
          music.addEventListener("loadeddata", resolve, { once: true });
          music.addEventListener("error", resolve, { once: true });
        }
      });
    },
    playUI(action) {
      if (!Object.hasOwn(SOUNDS, action) || action.startsWith("inventory")) return;
      if (action === "hover") play("hover");
      else playWithActivation(action);
    },
    playInventory(action) {
      if (action === "hover") play("inventoryHover");
      else if (action === "click") playWithActivation("inventoryClick");
      else if (action === "select") playWithActivation("inventorySelect");
    },
    startMusic,
    pauseMenuMusic(paused) {
      if (musicPaused === paused) return;
      musicPaused = paused;
      if (paused) music.pause();
      else startMusic();
    },
    stop() {
      stopped = true;
      music.pause();
      if (ctx?.state === "running") ctx.suspend();
    },
  };
})();
