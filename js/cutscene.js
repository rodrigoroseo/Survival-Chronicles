import "./cutscene-scenes.js";
import "./audio-settings.js";
import { loadScene } from "./preload.js";
import { createCinematicMap, mapOpeningDuration, mapClosingDuration } from "./cutscene-map.js";
import alarmSource from "../src/cutscene/alarm-danger.mp3";
import staticSource from "../src/cutscene/tv-static-noise.mp3";

const params = new URLSearchParams(location.search);
const character = params.get("character") ?? "dante";
const roundId = params.get("round");
const embedded = window.parent !== window && params.has("embedded");
const record = Object.hasOwn(window.SCCutscene, character) ? window.SCCutscene[character] : null;
const intro = window.SCCutsceneIntro;
const settings = window.SCAudioSettings;
const get = id => document.getElementById(id);
const voice = get("cutscene-voice");
const video = get("cutscene-video");
const music = get("cutscene-music");
const effects = get("cutscene-effects");
const perspective = get("cutscene-perspective");
const perspectiveSound = get("perspective-sound");
const overlay = get("cutscene-overlay");
const status = get("cutscene-status");
const playButton = get("cutscene-play");
const pauseButton = get("cutscene-pause");
const soundButton = get("cutscene-sound");
const map = record && createCinematicMap(character, record.name);
const timeline = [mapOpeningDuration, intro.duration, 3.7, record?.duration ?? 0, mapClosingDuration];
const sceneTracks = [[video, voice, music, effects], [video, voice, music, effects].map(element => {
  const copy = element.cloneNode(false);
  copy.removeAttribute("id");
  copy.hidden = true;
  element.after(copy);
  return copy;
})];
const alarm = new Audio(alarmSource);
const television = new Audio(staticSource);
const mapSweep = new Audio(perspectiveSound.src);
for (const audio of [alarm, television, mapSweep]) audio.preload = "auto";
const nodes = [...sceneTracks.flat(), perspectiveSound, alarm, television, mapSweep];
const trying = new WeakSet();
const blocked = new Set();
let mediaReady = false;
let state;
let startedAt = null;
let pausedAt = null;
let stage = -1;
let ticker;
let activeMedia = [];
let requestLevelSent = false;
let finished = false;
let retryPhase = false;
let preparing = false;

function showOverlay(text, action) {
  overlay.hidden = false;
  if (status.textContent !== text) status.textContent = text;
  playButton.hidden = !action;
  if (action && playButton.textContent !== action) playButton.textContent = action;
}

function preparePerspective() {
  perspective.dataset.character = character;
  get("perspective-name").textContent = record.name;
  get("perspective-role").textContent = record.role;
  get("perspective-portrait").src = `src/lobby/${character}-body.png`;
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

function hydrate(element, src) {
  return new Promise((resolve, reject) => {
    const video = element instanceof HTMLVideoElement;
    if (video) element.muted = true;
    const target = video ? "loadeddata" : "loadedmetadata";
    const timer = setTimeout(fail, 35_000);
    function done(error) {
      clearTimeout(timer);
      element.removeEventListener(target, loaded);
      element.removeEventListener("error", fail);
      if (error) reject(error);
      else resolve();
    }
    function loaded() { done(); }
    function fail() { done(new Error("Mídia indisponível.")); }
    element.addEventListener(target, loaded);
    element.addEventListener("error", fail);
    element.src = src;
    element.load();
  });
}

function waitingMessage() {
  if (startedAt !== null || !map) return;
  const team = state ? ` · ${state.loaded}/${state.total} prontos` : "";
  if (overlay.hidden || !mediaReady) {
    map.wait((mediaReady ? "Aguardando o sinal da sala" : "Carregando as cutscenes") + team);
  }
}

async function prepare() {
  if (preparing || !record) return;
  preparing = true;
  retryPhase = false;
  overlay.hidden = true;
  waitingMessage();
  try {
    const loader = embedded ? window.parent.SCSession?.sceneMedia ?? loadScene : loadScene;
    const media = await Promise.all([loader(intro), loader(record), map.ready]);
    await Promise.all(sceneTracks.flatMap((group, index) => group.map((element, track) => hydrate(element, media[index][track]))));
    mediaReady = true;
    if (roundId) window.SCSession.cinematicLoaded(roundId);
    waitingMessage();
    begin();
  } catch {
    showOverlay("Uma cutscene não pôde ser carregada.", "Tentar novamente");
  } finally {
    preparing = false;
  }
}

function begin() {
  if (!mediaReady || startedAt !== null || finished || (roundId && !Number.isFinite(state?.startsAt))) return;
  startedAt = performance.now() + (roundId ? state.startsAt - Date.now() : 0);
  overlay.hidden = true;
  ticker ||= setInterval(tick, 100);
  tick();
}

function playAt(element, at, volume) {
  if (element.error || !Number.isFinite(element.duration) || at >= element.duration) return;
  if (element instanceof HTMLVideoElement && document.hidden) {
    if (!element.paused) element.pause();
    return;
  }
  if (volume !== undefined) element.volume = Math.min(1, volume);
  if (!element.seeking && (element.paused || Math.abs(at - element.currentTime) > .42)
    && Math.abs(element.currentTime - at) > .07) element.currentTime = at;
  if (!element.paused || trying.has(element) || blocked.has(element)) return;
  trying.add(element);
  element.play().catch(error => {
    if (error.name === "NotAllowedError") {
      blocked.add(element);
      if (!(element instanceof HTMLVideoElement)) soundButton.hidden = false;
    }
  }).finally(() => trying.delete(element));
}

function mapCue(audio, time, from, to, gain, sourceOffset = 0) {
  if (time < from || time >= to) {
    if (!audio.paused) audio.pause();
    return;
  }
  const fade = Math.min(1, (time - from) / .12, (to - time) / .3);
  playAt(audio, time - from + sourceOffset, gain * fade * settings.gain("effects"));
}

function changeStage(next, time) {
  stage = next;
  for (const element of nodes) element.pause();
  activeMedia = [];
  for (const [index, [element]] of sceneTracks.entries()) element.hidden = next !== (index ? 3 : 1);
  if (next >= 2) {
    for (const element of sceneTracks[0]) {
      if (!element.hasAttribute("src")) continue;
      element.removeAttribute("src");
      element.load();
    }
  }
  if (next === 4) {
    for (const element of sceneTracks[1]) {
      element.removeAttribute("src");
      element.load();
    }
  }
  perspective.hidden = next !== 2;
  pauseButton.hidden = !!roundId || (next !== 1 && next !== 3);
  if (next === 0 || next === 4) map.start(next === 0 ? "entry" : "exit", time);
  else map.hide();
  if (next === 2) {
    for (const animation of perspective.getAnimations({ subtree: true })) animation.currentTime = time * 1000;
  }
  if (next === 1 || next === 3) activeMedia = sceneTracks[next === 1 ? 0 : 1];
}

function warmPhase() {
  if (!requestLevelSent) {
    requestLevelSent = true;
    window.SCSession.preloadLevel();
  }
}

function tick() {
  if (startedAt === null || pausedAt !== null) return;
  let time = (performance.now() - startedAt) / 1000;
  if (time < 0) return;
  if (time >= mapOpeningDuration) warmPhase();
  let next = 0;
  while (next < timeline.length && time >= timeline[next]) time -= timeline[next++];
  if (next === timeline.length) {
    nodes.forEach(element => element.pause());
    if (embedded && roundId && state?.levelReady !== true) {
      if (state?.levelReady === false) {
        retryPhase = true;
        showOverlay("A fase não pôde ser carregada.", "Tentar carregar a fase");
      } else showOverlay("Preparando a entrada na vila…");
      return;
    }
    if (!finished) {
      finished = true;
      clearInterval(ticker);
      window.SCSession.enterLevelOne(character);
    }
    return;
  }
  if (next !== stage) changeStage(next, time);
  if (stage === 0) {
    mapCue(mapSweep, time, 0, 3.25, .26);
    mapCue(alarm, time, 3.65, 7.85, .31, .18);
    mapCue(television, time, 7.96, 8.60, .28);
  } else if (stage === 2) {
    playAt(perspectiveSound, time, .5 * settings.gain("effects"));
  } else if (stage === 4) {
    if (time < 4.5) mapCue(mapSweep, time, .4, 3.5, .19);
    else mapCue(mapSweep, time, 5.1, 8.4, .29);
  } else {
    const [picture, narration, score, sound] = activeMedia;
    const musicGain = settings.gain("music");
    const effectGain = settings.gain("effects");
    const fade = Math.max(0, Math.min(1, time / .65, (timeline[stage] - time) / 2.4));
    narration.muted = musicGain === 0 && effectGain === 0;
    playAt(picture, time);
    playAt(narration, time, .95);
    playAt(score, time, .16 * musicGain * fade);
    playAt(sound, time, .50 * effectGain);
  }
}

window.addEventListener("message", event => {
  if (!embedded || event.source !== window.parent || event.data?.survivalChronicles !== "cinematic-state") return;
  const value = event.data.value;
  if (value.id !== roundId) return;
  state = value;
  waitingMessage();
  begin();
  tick();
});
for (const target of [window, document]) {
  target.addEventListener("visibilitychange", tick);
  target.addEventListener("focus", tick);
}
window.addEventListener("sc-audio-state", tick);
pauseButton.addEventListener("click", () => {
  if (roundId || startedAt === null) return;
  pausedAt = performance.now() - startedAt;
  nodes.forEach(element => element.pause());
  pauseButton.hidden = true;
  showOverlay("Cutscene pausada", "Continuar");
});
playButton.addEventListener("click", () => {
  if (retryPhase) {
    retryPhase = false;
    state.levelReady = null;
    showOverlay("Preparando a entrada na vila…");
    window.SCSession.preloadLevel(true);
    return;
  }
  if (pausedAt !== null) {
    startedAt = performance.now() - pausedAt;
    pausedAt = null;
    overlay.hidden = true;
    pauseButton.hidden = false;
    tick();
    return;
  }
  prepare();
});
soundButton.addEventListener("click", () => {
  blocked.clear();
  soundButton.hidden = true;
  tick();
});

if (record) {
  preparePerspective();
  prepare();
} else {
  showOverlay("A cutscene deste personagem ainda não está disponível.");
}
