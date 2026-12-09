import "./audio-settings.js";
import rainTrack from "../assets/audio/camp/rain.m4a";
import musicTrack from "../src/cutscene/tense-suspense-ambience.mp3";
import shotTrack from "../assets/audio/level-1/shot.wav";
import knifeTrack from "../assets/audio/level-1/knife.wav";

const settings = window.SCAudioSettings;
const loops = [
  { audio: document.getElementById("level-rain"), track: rainTrack, channel: "effects", gain: .12 },
  { audio: document.getElementById("level-music"), track: musicTrack, channel: "music", gain: .075 },
];
for (const { audio, track } of loops) audio.src = track;

const effects = {
  fire: { audio: new Audio(shotTrack), gain: .23 },
  knife: { audio: new Audio(knifeTrack), gain: .13 },
};
let suspended = false;

function reconcile() {
  for (const { audio, channel, gain } of loops) {
    audio.volume = gain * settings.gain(channel);
    if (suspended || document.hidden || !audio.volume) audio.pause();
    else if (audio.paused) audio.play().catch(() => {});
  }
}

export function playLevelAttack(kind) {
  const { audio, gain } = effects[kind];
  audio.volume = gain * settings.gain("effects");
  if (suspended || document.hidden || !audio.volume) return;
  audio.currentTime = 0;
  audio.play().catch(() => {});
}

window.addEventListener("sc-audio-state", () => {
  reconcile();
  for (const { audio, gain } of Object.values(effects)) {
    audio.volume = gain * settings.gain("effects");
  }
});
window.addEventListener("pointerdown", reconcile, true);
window.addEventListener("keydown", reconcile, true);
window.addEventListener("pageshow", () => { suspended = false; reconcile(); });
window.addEventListener("pagehide", () => {
  suspended = true;
  reconcile();
  for (const { audio } of Object.values(effects)) audio.pause();
});
document.addEventListener("visibilitychange", reconcile);
reconcile();
