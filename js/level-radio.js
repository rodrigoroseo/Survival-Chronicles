import dante from "../src/lobby/dante-face.png";
import elisa from "../src/lobby/elisa-face.png";
import marcos from "../src/lobby/marcos-face.png";
import julia from "../src/lobby/julia-face.png";
import radioPortable from "../src/levels/radio-portable.png";
import { playLevelSound } from "./level-sound.js";

const portraits = { dante, elisa, marcos, julia };

export function createLevelRadio(element, voice) {
  const nameEl = element.querySelector("[data-radio-name]");
  const portraitEl = element.querySelector("[data-radio-portrait]");
  const extraEl = element.querySelector("[data-radio-extra]");
  const unitImg = element.querySelector(".hud-radio-unit img");
  if (unitImg) unitImg.src = radioPortable;

  function render(speakers) {
    if (!speakers?.length) {
      element.hidden = true;
      portraitEl.removeAttribute("src");
      portraitEl.alt = "";
      nameEl.textContent = "";
      extraEl.hidden = true;
      return;
    }
    const active = speakers[speakers.length - 1];
    nameEl.textContent = active.local ? "Transmitindo" : active.name;
    nameEl.title = active.local ? `${active.name} · Transmitindo pelo rádio` : active.name;
    const src = portraits[active.character] || portraits.dante;
    if (portraitEl.getAttribute("src") !== src) portraitEl.src = src;
    portraitEl.alt = active.name;
    if (speakers.length > 1) {
      extraEl.textContent = `+${speakers.length - 1}`;
      extraEl.hidden = false;
    } else {
      extraEl.hidden = true;
    }
    element.hidden = false;
  }

  function onBeep() {
    if (element.parentElement?.closest("[hidden]") || window.frameElement?.hidden || document.hidden) return;
    playLevelSound("radioBeep");
  }

  function onChange({ detail }) {
    render(detail);
  }

  if (voice) {
    voice.events.addEventListener("radio-beep", onBeep);
    voice.events.addEventListener("radio-change", onChange);
  }

  return {
    destroy() {
      if (voice) {
        voice.events.removeEventListener("radio-beep", onBeep);
        voice.events.removeEventListener("radio-change", onChange);
      }
      render([]);
    },
  };
}
