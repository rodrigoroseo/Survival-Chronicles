import "./audio-settings.js";
import rainTrack from "../assets/audio/camp/rain.m4a";
import musicTrack from "../src/cutscene/tense-suspense-ambience.mp3";
import shotTrack from "../src/levels/pistol-shot.mp3";
import knifeTrack from "../src/levels/knife-slash.mp3";
import softTrack from "../src/levels/steps-soft.mp3";
import heavyTrack from "../src/levels/steps-heavy.mp3";
import aimTrack from "../src/levels/metal-flick.mp3";
import maleBreath from "../src/levels/male-heavy-breathing.mp3";
import femaleBreath from "../src/levels/female-heavy-breathing.mp3";
import radioBeepTrack from "../src/levels/radio-beep.mp3";
import { soften } from "./level-aim.js";
import { doorAcoustics } from "./level-acoustics.js";

const settings = window.SCAudioSettings;
const rain = { audio: document.getElementById("level-rain"), track: rainTrack, channel: "effects", gain: .06 };
const loops = [
  rain,
  { audio: document.getElementById("level-music"), track: musicTrack, channel: "music", gain: .0675 },
];
for (const { audio, track } of loops) audio.src = track;

const cues = {
  fire: { track: shotTrack, start: .066, end: 1.1, gain: .41 },
  knife: { track: knifeTrack, start: .021, end: .62, gain: .37 },
  soft: { track: softTrack, start: 4.102, end: 4.33, gain: .27 },
  heavy: { track: heavyTrack, start: .551, end: .785, gain: .38 },
  aim: { track: aimTrack, start: .801, end: .985, gain: .34 },
  reload: { track: aimTrack, start: .801, end: .985, gain: .37 },
  radioBeep: { track: radioBeepTrack, start: 0, end: Infinity, gain: .095 },
};
const fallbackBeep = new Audio(radioBeepTrack);
fallbackBeep.preload = "auto";
const AudioContextType = window.AudioContext || window.webkitAudioContext;
const OfflineContextType = window.OfflineAudioContext || window.webkitOfflineAudioContext;
const decoder = OfflineContextType && new OfflineContextType(1, 1, 44100);
for (const cue of Object.values(cues)) {
  if (!decoder) continue;
  fetch(cue.track).then(response => response.arrayBuffer())
    .then(bytes => decoder.decodeAudioData(bytes))
    .then(buffer => { cue.buffer = buffer; })
    .catch(() => {});
}

const breathing = [
  { audio: new Audio(maleBreath), gain: .15, start: .16 },
  { audio: new Audio(femaleBreath), gain: .46, start: 1.43 },
];
for (const { audio, start } of breathing) {
  audio.loop = true;
  audio.preload = "auto";
  audio.addEventListener("loadedmetadata", () => { audio.currentTime = start; }, { once: true });
}
let breathLevel = 0;
let breath = breathing[0];
let context;
let effectsBus;
let rainLowPass;
let rainMix = 1;
let rainCutoff = 18000;
let visibleFrame = !new URLSearchParams(location.search).has("preload");
let suspended = false;

function unlock() {
  if (!context && AudioContextType) {
    context = new AudioContextType();
    effectsBus = context.createGain();
    effectsBus.connect(context.destination);
    try {
      const rainSource = context.createMediaElementSource(rain.audio);
      rainLowPass = context.createBiquadFilter();
      rainLowPass.type = "lowpass";
      rainLowPass.frequency.value = rainCutoff;
      rainSource.connect(rainLowPass).connect(context.destination);
    } catch {}
  }
  if (context?.state === "suspended") context.resume().catch(() => {});
  reconcile();
}

function reconcile() {
  for (const { audio, channel, gain } of loops) {
    audio.volume = Math.min(1, gain * settings.gain(channel) * (audio === rain.audio ? rainMix : 1));
    if (suspended || !visibleFrame || document.hidden || !audio.volume) audio.pause();
    else if (audio.paused) audio.play().catch(() => {});
  }
  if (effectsBus) effectsBus.gain.value = suspended || !visibleFrame || document.hidden ? 0 : settings.gain("effects");
  reconcileBreathing();
}

export function updateLevelRain(indoors, listenerX, doorX) {
  const portal = indoors ? doorAcoustics(doorX, listenerX, doorX, 650) : null;
  const mix = portal ? .72 * portal.volume : 1;
  const cutoff = portal?.cutoff ?? 18000;
  const wasSilent = rainMix === 0;
  if (wasSilent === (mix === 0) && Math.abs(mix - rainMix) < .004 && Math.abs(cutoff - rainCutoff) < 16) return;
  rainMix = mix;
  rainCutoff = cutoff;
  rainLowPass?.frequency.setTargetAtTime(cutoff, context.currentTime, .08);
  if (wasSilent || !mix) reconcile();
  else rain.audio.volume = Math.min(1, rain.gain * settings.gain(rain.channel) * mix);
}

function reconcileBreathing() {
  breath.audio.volume = Math.min(1, breath.gain * breathLevel * settings.gain("effects"));
  if (suspended || !visibleFrame || document.hidden || breath.audio.volume < .002) breath.audio.pause();
  else if (breath.audio.paused) breath.audio.play().catch(() => {});
}

export function updateLevelBreathing(character, effort, delta) {
  const next = breathing[character === "elisa" || character === "julia" ? 1 : 0];
  if (breath !== next) {
    breath.audio.pause();
    breath = next;
    breathLevel = 0;
  }
  breathLevel = soften(breathLevel, effort, effort > breathLevel ? 3.2 : 6, delta);
  if (breathLevel < .005) breathLevel = 0;
  reconcileBreathing();
  return breathLevel > 0;
}

// `spatial` (opcional) vem dos sons de outros jogadores: { pan: -1..1, cutoff: Hz do filtro passa-baixa }.
export function playLevelSound(kind, strength = 1, rate = 1, spatial = null) {
  const { buffer, start, end, gain } = cues[kind];
  if (!settings.gain("effects") || suspended || !visibleFrame || document.hidden) return;
  if (!buffer || !context) {
    if (kind === "radioBeep") {
      fallbackBeep.volume = Math.min(1, gain * strength * settings.gain("effects"));
      fallbackBeep.currentTime = 0;
      fallbackBeep.play().catch(() => {});
    }
    return;
  }
  const source = context.createBufferSource();
  const volume = context.createGain();
  const time = context.currentTime;
  const duration = (Math.min(buffer.duration, end) - start) / rate;
  source.buffer = buffer;
  source.playbackRate.value = rate;
  const nodes = [source, volume];
  let chain = source;
  if (spatial?.cutoff) {
    const muffle = context.createBiquadFilter();
    muffle.type = "lowpass";
    muffle.frequency.value = spatial.cutoff;
    chain = chain.connect(muffle);
    nodes.push(muffle);
  }
  chain = chain.connect(volume);
  if (spatial?.pan && context.createStereoPanner) {
    const panner = context.createStereoPanner();
    panner.pan.value = spatial.pan;
    chain = chain.connect(panner);
    nodes.push(panner);
  }
  chain.connect(effectsBus);
  volume.gain.setValueAtTime(0, time);
  volume.gain.linearRampToValueAtTime(gain * strength, time + .005);
  volume.gain.setValueAtTime(gain * strength, time + duration - .025);
  volume.gain.linearRampToValueAtTime(0, time + duration);
  source.onended = () => {
    for (const node of nodes) node.disconnect();
  };
  source.start(time, start);
  source.stop(time + duration);
}

window.addEventListener("sc-audio-state", reconcile);
window.addEventListener("pointerdown", unlock, true);
window.addEventListener("keydown", unlock, true);
window.addEventListener("pageshow", () => { suspended = false; reconcile(); });
window.addEventListener("pagehide", () => {
  suspended = true;
  reconcile();
});
document.addEventListener("visibilitychange", reconcile);
window.addEventListener("sc-frame-visibility", ({ detail }) => {
  visibleFrame = detail;
  reconcile();
});
reconcile();
