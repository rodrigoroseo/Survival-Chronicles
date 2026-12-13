import "./cutscene-scenes.js";
import "./audio-settings.js";
import { loadScene } from "./preload.js";
import { createCinematicMap, mapOpeningDuration, mapClosingDuration } from "./cutscene-map.js";
import { perspectiveSeconds, skipMajority } from "../shared/cinematic.js";
import alarmSource from "../src/cutscene/alarm-danger.mp3";
import staticSource from "../src/cutscene/tv-static-noise.mp3";

const params = new URLSearchParams(location.search);
const character = params.get("character") ?? "dante";
const embedded = window.parent !== window && params.has("embedded");
const roundId = embedded ? params.get("round") : null;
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
const votePanel = get("cutscene-vote");
const voteCheck = get("cutscene-vote-check");
const voteCount = get("cutscene-vote-count");
const voteDetail = get("cutscene-vote-detail");
const map = record && createCinematicMap(character, record.name);
const timeline = [mapOpeningDuration, intro.duration, perspectiveSeconds, record?.duration ?? 0, mapClosingDuration];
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
let state = roundId ? null : { connected: true, total: 1, vote: { count: 0, ready: 0, mine: false, passed: false } };
let localPhase;
let startedAt = null;
let pausedAt = null;
let stage = -1;
let ticker;
let activeMedia = [];
let requestLevelSent = false;
let finished = false;
let retryPhase = false;
let preparing = false;
let skipping = false;

function showOverlay(text, action) {
  overlay.hidden = false;
  overlay.toggleAttribute("data-loading", !action && (preparing || startedAt !== null));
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
  if (volume !== undefined) {
    element.volume = Math.min(1, volume);
    element.muted = volume === 0;
  }
  if (!element.seeking && (element.paused || Math.abs(at - element.currentTime) > .42)
    && Math.abs(element.currentTime - at) > .07) element.currentTime = at;
  if (!element.paused || trying.has(element)) return;
  if (blocked.has(element)) {
    if (!skipping && volume > 0) soundButton.hidden = false;
    return;
  }
  trying.add(element);
  element.play().catch(error => {
    if (error.name === "NotAllowedError") {
      blocked.add(element);
      if (!skipping && volume > 0) soundButton.hidden = false;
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

function warmPhase(retry = false) {
  if (requestLevelSent && !retry) return;
  if (roundId) {
    requestLevelSent = true;
    window.SCSession.preloadLevel(retry);
    return;
  }
  if (!state.vote.passed) return;
  requestLevelSent = true;
  localPhase?.remove();
  const view = localPhase = document.createElement("iframe");
  view.className = "cutscene-preload";
  view.setAttribute("aria-hidden", "true");
  view.inert = true;
  view.src = `level-1.html?embedded=1&preload=1&character=${encodeURIComponent(character)}`;
  document.querySelector(".cutscene").append(view);
  setTimeout(() => {
    if (view !== localPhase || state.levelReady != null) return;
    state.levelReady = false;
    tick();
  }, 45_000);
}

function updateVote(next) {
  const vote = state?.vote;
  votePanel.hidden = Boolean(vote?.passed) || next < 1 || next > 3;
  if (votePanel.hidden) return;
  voteCheck.disabled = !vote || !state.connected || Boolean(state.votePending);
  if (!state?.votePending) voteCheck.checked = Boolean(vote?.mine);
  const count = vote ? `${vote.count}/${state.total}` : "";
  if (voteCount.textContent !== count) voteCount.textContent = count;
  const required = vote?.required ?? skipMajority(state?.total ?? 1);
  const detail = !vote ? "Votação indisponível nesta versão da sala."
    : !state.connected ? "Reconectando à sala…" : required === 1 ? "1 voto para pular" : `${required} votos para pular`;
  if (voteDetail.textContent !== detail) voteDetail.textContent = detail;
}

function finish() {
  if (finished) return;
  finished = true;
  clearInterval(ticker);
  window.SCSession.enterLevelOne(character);
}

function skipCutscenes() {
  if (!skipping) {
    skipping = true;
    votePanel.hidden = true;
    soundButton.hidden = true;
    nodes.forEach(element => element.pause());
    warmPhase();
  }
  if (state.levelReady === true && Number.isFinite(state.phaseStartsAt) && Date.now() >= state.phaseStartsAt) {
    finish();
    return;
  }
  const { ready } = state.vote;
  if (state.levelReady === false) {
    retryPhase = true;
    showOverlay("Pulando cutscenes. A fase não pôde ser carregada.", "Tentar carregar a fase");
  } else {
    showOverlay(`Pulando cutscenes… ${ready}/${state.total} prontos`);
  }
}

function tick() {
  if (finished || startedAt === null || pausedAt !== null) return;
  if (state?.vote?.passed) {
    skipCutscenes();
    return;
  }
  let time = (performance.now() - startedAt) / 1000;
  if (time < 0) return;
  warmPhase();
  let next = 0;
  while (next < timeline.length && time >= timeline[next]) time -= timeline[next++];
  updateVote(next);
  if (next === timeline.length) {
    nodes.forEach(element => element.pause());
    if (embedded && roundId && state?.levelReady !== true) {
      if (state?.levelReady === false) {
        retryPhase = true;
        showOverlay("A fase não pôde ser carregada.", "Tentar carregar a fase");
      } else showOverlay("Preparando a entrada na vila…");
      return;
    }
    finish();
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
    const gain = .85 * settings.gain("cutscene");
    const fade = Math.max(0, Math.min(1, time / .65, (timeline[stage] - time) / 2.4));
    playAt(picture, time);
    playAt(narration, time, .95 * gain);
    playAt(score, time, .16 * gain * fade);
    playAt(sound, time, .50 * gain);
  }
}

window.addEventListener("message", event => {
  if (!roundId && localPhase && event.source === localPhase.contentWindow
    && event.data?.survivalChronicles === "stage-ready" && event.data.value?.kind === "level") {
    state.levelReady = event.data.value.success === true;
    state.vote.ready = Number(state.levelReady);
    state.phaseStartsAt = state.levelReady ? Date.now() + 950 : null;
    tick();
    return;
  }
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
voteCheck.addEventListener("change", () => {
  if (!roundId) {
    if (!voteCheck.checked || stage < 1 || stage > 3) return;
    state.vote = { ...state.vote, mine: true, count: 1, passed: true };
    tick();
    return;
  }
  voteCheck.disabled = true;
  window.SCSession.voteCinematic(roundId, voteCheck.checked);
});
pauseButton.addEventListener("click", () => {
  if (roundId || startedAt === null) return;
  pausedAt = performance.now() - startedAt;
  nodes.forEach(element => element.pause());
  pauseButton.hidden = true;
  showOverlay("Cutscene pausada", "Continuar");
});
document.addEventListener("keydown", event => {
  if (roundId || event.code !== "Space" || event.repeat || event.defaultPrevented
    || event.ctrlKey || event.altKey || event.metaKey
    || event.target.closest?.("button, input, select, textarea, a, [contenteditable]")
    || document.querySelector("dialog[open]")) return;
  if (pausedAt === null && pauseButton.hidden) return;
  event.preventDefault();
  (pausedAt === null ? pauseButton : playButton).click();
});
playButton.addEventListener("click", () => {
  if (retryPhase) {
    retryPhase = false;
    state.levelReady = null;
    showOverlay("Preparando a entrada na vila…");
    warmPhase(true);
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
