import "./audio-settings.js";

(function () {
  "use strict";

  const takesByLocation = {
    enfermaria: 2,
    arsenal: 2,
    oficina: 2,
    pesquisa: 1,
    radio: 2,
    alojamento: 2,
    canteiro: 1,
    operacoes: 2,
    deposito: 1,
  };
  const locations = Object.keys(takesByLocation);
  const settings = window.SCAudioSettings;
  const clips = new Map();
  const lastTake = new Map();
  const fading = new Map();
  const isEmbedded = window.parent !== window && new URLSearchParams(location.search).has("embedded");
  const idleGain = .092;
  const previewGain = .31;
  const rainGain = .12;
  let effectGain = settings.gain("effects");
  let rain = null;
  let active = false;
  let target = null;
  let current = null;
  let lastIdle = null;
  let timer = null;
  let blocked = false;

  function loadClip(path, preload = "none") {
    const audio = new Audio();
    audio.preload = preload;
    audio.src = path;
    return audio;
  }

  function preload() {
    if (clips.size) return;
    rain = loadClip("assets/audio/camp/rain.m4a", "auto");
    rain.loop = true;
    for (const id of locations) {
      clips.set(id, Array.from({ length: takesByLocation[id] }, (_, index) => ({
        preview: loadClip(`assets/audio/camp/${id}-${index + 1}.wav`),
        idle: loadClip(`assets/audio/camp/ambient/${id}-${index + 1}.wav`),
      })));
    }
  }

  function available() {
    return active && !document.hidden && effectGain > 0;
  }

  function syncRain() {
    if (!rain) return;
    rain.volume = Math.min(1, rainGain * effectGain);
    if (!available()) rain.pause();
    else if (rain.paused) rain.play().catch(() => {});
  }

  function clearTimer() {
    if (timer !== null) clearTimeout(timer);
    timer = null;
  }

  function cancelFade(audio) {
    const frame = fading.get(audio);
    if (frame !== undefined) window.cancelAnimationFrame(frame);
    fading.delete(audio);
  }

  function silence(audio) {
    cancelFade(audio);
    audio.pause();
    audio.currentTime = 0;
  }

  function fadeOut(audio, preview) {
    cancelFade(audio);
    const start = performance.now();
    function fade(time) {
      const remainder = 1 - (time - start) / 115;
      if (remainder <= 0 || audio.paused) {
        silence(audio);
        return;
      }
      audio.volume = Math.min(1, (preview ? previewGain : idleGain) * effectGain * Math.min(1, remainder));
      fading.set(audio, window.requestAnimationFrame(fade));
    }
    fading.set(audio, window.requestAnimationFrame(fade));
  }

  function stopCurrent(soft) {
    if (!current) return;
    const { audio, preview } = current;
    current = null;
    audio.onended = null;
    if (soft && !audio.paused) fadeOut(audio, preview);
    else silence(audio);
  }

  function scheduleIdle(first = false) {
    clearTimer();
    if (!available() || target !== null || current || blocked) return;
    const delay = first ? 1800 + Math.random() * 2600 : 4200 + Math.random() * 5900;
    timer = setTimeout(() => {
      timer = null;
      if (!available() || target !== null || current) return;
      const candidates = locations.filter((id) => id !== lastIdle);
      const id = candidates[Math.floor(Math.random() * candidates.length)];
      lastIdle = id;
      play(id, false);
    }, delay);
  }

  function play(id, preview) {
    if (!available()) return;
    if (current?.id === id && current.preview === preview) return;
    stopCurrent(current?.preview === false);
    const takes = clips.get(id);
    const previous = lastTake.get(id);
    const take = previous === undefined ? Math.floor(Math.random() * takes.length) : (previous + 1) % takes.length;
    const audio = preview ? takes[take].preview : takes[take].idle;
    cancelFade(audio);
    lastTake.set(id, take);
    audio.currentTime = 0;
    audio.volume = Math.min(1, (preview ? previewGain : idleGain) * effectGain);
    const playback = { id, audio, preview };
    current = playback;
    audio.onended = () => {
      if (current !== playback) return;
      current = null;
      audio.onended = null;
      scheduleIdle();
    };
    audio.play().then(() => {
      if (current === playback) blocked = false;
    }).catch((error) => {
      if (current !== playback) return;
      stopCurrent(false);
      blocked = error.name === "NotAllowedError";
      if (!blocked) scheduleIdle();
    });
  }

  function preview(id) {
    const next = locations.includes(id) ? id : null;
    if (target === next) return;
    target = next;
    clearTimer();
    if (target) {
      play(target, true);
    } else {
      if (current?.preview) stopCurrent(false);
      scheduleIdle();
    }
  }

  function reconcile() {
    syncRain();
    clearTimer();
    stopCurrent(false);
    for (const audio of fading.keys()) silence(audio);
    if (!available()) return;
    if (target && clips.has(target)) play(target, true);
    else scheduleIdle(true);
  }

  function setActive(value) {
    if (active === value) return;
    active = value;
    if (active) preload();
    else {
      target = null;
      blocked = false;
      if (rain) rain.currentTime = 0;
    }
    reconcile();
  }

  function unlock() {
    syncRain();
    if (!blocked || !available()) return;
    blocked = false;
    if (target && clips.has(target)) play(target, true);
    else scheduleIdle(true);
  }

  window.SCCampSound = { setActive, preview, unlock, preload };
  document.addEventListener("visibilitychange", reconcile);
  window.addEventListener("sc-audio-state", () => {
    const next = settings.gain("effects");
    if (next === effectGain) return;
    const wasAudible = effectGain > 0;
    effectGain = next;
    if (wasAudible && next > 0) {
      syncRain();
      if (current) current.audio.volume = Math.min(1, (current.preview ? previewGain : idleGain) * effectGain);
    } else {
      if (next > 0) blocked = false;
      reconcile();
    }
  });
  window.addEventListener("click", unlock, true);
  window.addEventListener("keydown", unlock, true);
  if (!isEmbedded && document.getElementById("camp-details")) setActive(true);
})();
