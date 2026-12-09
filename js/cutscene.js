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
  const perspective = document.getElementById("cutscene-perspective");
  const perspectiveScreen = perspective.querySelector(".perspective-screen");
  const perspectiveSound = document.getElementById("perspective-sound");
  const media = [video, voice, music, effects];
  let scene;
  let tracks = [];
  let request = 0;
  let playing = false;
  let pending = false;

  function applyVolumes() {
    const musicGain = settings.gain("music");
    const effectsGain = settings.gain("effects");
    const time = video.currentTime;
    const endFade = Number.isFinite(video.duration) ? (video.duration - time) / 2.4 : 1;
    music.volume = .16 * musicGain * Math.max(0, Math.min(1, time / .65, endFade));
    effects.volume = .5 * effectsGain;
    perspectiveSound.volume = effects.volume;
    voice.muted = musicGain === 0 && effectsGain === 0;
  }

  function showOverlay(message, action) {
    closePerspective();
    overlay.hidden = false;
    pauseButton.hidden = true;
    status.textContent = message;
    playButton.hidden = !action;
    if (action) playButton.textContent = action;
  }

  function stopPlayback() {
    request++;
    playing = false;
    pending = false;
    for (const element of media) element.pause();
  }

  function pauseScene(message, action) {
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

  function closePerspective() {
    if (perspective.hidden) return false;
    perspectiveSound.pause();
    perspective.hidden = true;
    return true;
  }

  async function playPerspective() {
    stopPlayback();
    const id = request;
    pauseButton.hidden = true;
    perspective.hidden = false;
    const animation = perspectiveScreen.getAnimations()[0];
    const duration = animation?.effect.getComputedTiming().endTime ?? 3700;
    const transition = new AbortController();
    let timeout;
    const elapsed = new Promise((resolve) => {
      // Audio can complete the transition even when the browser skips painting a hidden tab.
      perspectiveSound.addEventListener("ended", resolve, { once: true, signal: transition.signal });
      timeout = setTimeout(resolve, duration);
    });
    perspectiveSound.currentTime = 0;
    perspectiveSound.play().catch(() => {});
    await Promise.race([elapsed, animation?.finished ?? elapsed]).catch(() => {});
    clearTimeout(timeout);
    transition.abort();
    if (request !== id || perspective.hidden) return;
    perspectiveSound.pause();
    loadScene(characterScene);
  }

  function alignTracks(force = false) {
    const time = video.currentTime;
    applyVolumes();
    for (const track of tracks) {
      if (force || Math.abs(track.currentTime - time) > .09) {
        track.currentTime = time;
      }
    }
  }

  async function playScene() {
    if (pending || playing) return;
    const resumeAt = video.currentTime;
    const id = ++request;
    pending = true;
    alignTracks(true);
    try {
      await Promise.all([video, ...tracks].map((element) => element.play()));
      if (request !== id) return;
      pending = false;
      playing = true;
      alignTracks(true);
      if (closePerspective()) video.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 360, easing: "ease-out" });
      overlay.hidden = true;
      pauseButton.hidden = false;
      if (document.activeElement === playButton) pauseButton.focus({ preventScroll: true });
    } catch {
      if (request !== id) return;
      pauseScene("Cutscene de abertura", "Reproduzir cutscene");
      video.currentTime = resumeAt;
    }
  }

  function loadScene(nextScene) {
    stopPlayback();
    pauseButton.hidden = true;
    scene = nextScene;
    tracks = scene.effects ? [voice, music, effects] : [voice, music];
    video.src = scene.video;
    voice.src = scene.voice;
    music.src = scene.music ?? "src/cutscene/suspenseful-dark-background.mp3";
    if (scene.effects) {
      effects.src = scene.effects;
    } else if (effects.hasAttribute("src")) {
      effects.removeAttribute("src");
      effects.load();
    }
    playScene();
  }

  if (!characterScene?.video || !characterScene.voice) {
    showOverlay("A cutscene deste personagem ainda não está disponível.");
    return;
  }

  video.muted = true;
  voice.volume = .95;
  preparePerspective();
  applyVolumes();
  window.addEventListener("sc-audio-state", applyVolumes);

  video.addEventListener("timeupdate", () => {
    if (playing && video.readyState >= HTMLMediaElement.HAVE_FUTURE_DATA) alignTracks();
  });
  video.addEventListener("waiting", () => {
    if (playing) tracks.forEach((track) => track.pause());
  });
  video.addEventListener("playing", () => {
    if (!playing) return;
    const id = request;
    alignTracks(true);
    Promise.all(tracks.map((track) => track.play())).catch(() => {
      if (request === id) pauseScene("Cutscene pausada", "Continuar cutscene");
    });
  });
  video.addEventListener("ended", () => {
    if (scene === intro) playPerspective();
    else pauseScene("Fim da cutscene", "Rever cutscenes");
  });
  for (const element of media) {
    element.addEventListener("error", () => pauseScene("Não foi possível carregar a cutscene."));
  }
  playButton.addEventListener("click", () => {
    if (video.ended) loadScene(intro);
    else playScene();
  });
  pauseButton.addEventListener("click", () => {
    pauseScene("Cutscene pausada", "Continuar cutscene");
    playButton.focus({ preventScroll: true });
  });

  loadScene(intro);
})();
