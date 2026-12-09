import "./cutscene-scenes.js";
import "./audio-settings.js";

(function () {
  "use strict";

  const params = new URLSearchParams(location.search);
  const character = params.get("character") ?? "dante";
  const characterScene = Object.hasOwn(window.SCCutscene, character) ? window.SCCutscene[character] : null;
  const intro = window.SCCutsceneIntro;
  const settings = window.SCAudioSettings;
  const video = document.getElementById("cutscene-video");
  const voice = document.getElementById("cutscene-voice");
  const music = document.getElementById("cutscene-music");
  const effects = document.getElementById("cutscene-effects");
  const overlay = document.getElementById("cutscene-overlay");
  const status = document.getElementById("cutscene-status");
  const playButton = document.getElementById("cutscene-play");
  const pauseButton = document.getElementById("cutscene-pause");
  const continueButton = document.getElementById("cutscene-continue");
  const perspective = document.getElementById("cutscene-perspective");
  const perspectiveSound = document.getElementById("perspective-sound");
  const stages = [intro, { duration: 3.7 }, characterScene];
  let stage = 0;
  let media = [];
  let startedAt = null;
  let pausedAt = 0;
  let ticker;
  let generation = 0;
  let pending = false;
  let complete = false;

  function position(now = performance.now()) {
    return startedAt === null ? pausedAt : Math.max(0, (now - startedAt) / 1000);
  }

  function applyVolumes() {
    const musicGain = settings.gain("music");
    const effectsGain = settings.gain("effects");
    const time = position();
    const endFade = (stages[stage].duration - time) / 2.4;
    music.volume = .16 * musicGain * Math.max(0, Math.min(1, time / .65, endFade));
    effects.volume = .5 * effectsGain;
    perspectiveSound.volume = effects.volume;
    voice.muted = musicGain === 0 && effectsGain === 0;
  }

  function showOverlay(message, action) {
    perspective.hidden = true;
    overlay.hidden = false;
    pauseButton.hidden = true;
    status.textContent = message;
    playButton.hidden = !action;
    continueButton.hidden = !complete;
    if (action) playButton.textContent = action;
  }

  function stopPlayback() {
    generation++;
    pending = false;
    startedAt = null;
    clearInterval(ticker);
    for (const element of media) element.pause();
  }

  function pauseScene(message, action) {
    pausedAt = Math.min(position(), stages[stage].duration);
    stopPlayback();
    showOverlay(message, action);
  }

  function preparePerspective() {
    perspective.dataset.character = character;
    document.getElementById("perspective-name").textContent = characterScene.name;
    document.getElementById("perspective-role").textContent = characterScene.role;
    document.getElementById("perspective-portrait").src = `src/lobby/${character}-body.png`;
    const roster = Object.keys(window.SCCutscene).map((id, index) => {
      const card = document.createElement("li");
      card.classList.toggle("is-selected", id === character);
      card.style.setProperty("--slot", index);
      const portrait = new Image();
      portrait.src = `src/lobby/${id}-face.png`;
      portrait.alt = "";
      card.append(portrait);
      return card;
    });
    perspective.querySelector(".perspective-roster").replaceChildren(...roster);
  }

  function loadStage(index, time) {
    for (const element of media) element.pause();
    stage = index;
    const scene = stages[stage];
    const animating = stage === 1;
    perspective.hidden = !animating;
    pauseButton.hidden = animating || startedAt === null;
    if (animating) {
      media = [perspectiveSound];
      for (const animation of perspective.getAnimations({ subtree: true })) animation.currentTime = time * 1000;
      perspectiveSound.currentTime = time;
      return;
    }
    media = scene.effects ? [voice, music, effects, video] : [voice, music, video];
    video.src = scene.video;
    voice.src = scene.voice;
    music.src = scene.music ?? "src/cutscene/suspenseful-dark-background.mp3";
    if (scene.effects) {
      effects.src = scene.effects;
    } else if (effects.hasAttribute("src")) {
      effects.removeAttribute("src");
      effects.load();
    }
    for (const element of media) element.currentTime = time;
  }

  function tick() {
    if (startedAt === null) return;
    // Keep the timeline independent of video decoding and of delayed background timers.
    const now = performance.now();
    let next = stage;
    while (next < stages.length && position(now) >= stages[next].duration) {
      startedAt += stages[next++].duration * 1000;
    }
    if (next === stages.length) {
      stopPlayback();
      pausedAt = 0;
      complete = true;
      showOverlay("Fim da cutscene", "Rever cutscenes");
      return;
    }
    const time = position(now);
    if (next !== stage) loadStage(next, time);
    applyVolumes();
    for (const element of media) {
      if (element === video && document.hidden) continue;
      if (element.error || element.ended || time >= element.duration) continue;
      if (!element.seeking && time - element.currentTime > .28) element.currentTime = time;
      if (element.paused) element.play().catch(() => {});
    }
  }

  async function playScene() {
    if (pending || startedAt !== null) return;
    const id = ++generation;
    pending = true;
    const primaryAudio = media[0];
    primaryAudio.currentTime = pausedAt;
    applyVolumes();
    try {
      await primaryAudio.play();
      if (generation !== id) return;
      pending = false;
      startedAt = performance.now() - Math.max(pausedAt, primaryAudio.currentTime) * 1000;
      overlay.hidden = true;
      pauseButton.hidden = stage === 1;
      ticker = setInterval(tick, 200);
      tick();
      if (document.activeElement === playButton && !pauseButton.hidden) pauseButton.focus({ preventScroll: true });
    } catch {
      if (generation === id) pauseScene("Cutscene de abertura", "Reproduzir cutscene");
    }
  }

  if (!characterScene?.video || !characterScene.voice) {
    showOverlay("A cutscene deste personagem ainda não está disponível.");
    return;
  }

  video.muted = true;
  voice.volume = .95;
  preparePerspective();
  window.addEventListener("sc-audio-state", applyVolumes);
  document.addEventListener("visibilitychange", tick);
  window.addEventListener("focus", tick);
  window.addEventListener("pageshow", tick);
  for (const element of [video, voice, music, effects, perspectiveSound]) {
    element.addEventListener("loadedmetadata", tick);
    element.addEventListener("ended", tick);
    element.addEventListener("error", () => {
      if (media.includes(element) && (element === video || element === voice)) {
        pauseScene("Não foi possível carregar a cutscene.");
      }
    });
  }
  playButton.addEventListener("click", () => {
    if (complete) {
      complete = false;
      loadStage(0, 0);
    }
    playScene();
  });
  pauseButton.addEventListener("click", () => {
    pauseScene("Cutscene pausada", "Continuar cutscene");
    playButton.focus({ preventScroll: true });
  });
  continueButton.addEventListener("click", () => window.SCSession.enterLevelOne(character));

  loadStage(0, 0);
  playScene();
})();
