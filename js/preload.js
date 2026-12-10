import titleArt from "../src/fundo tela inicial.jpg";
import lobbyArt from "../src/lobby/fundo.jpg";
import createButton from "../src/title-button-create.png";
import joinButton from "../src/title-button-join.png";
import publicButton from "../src/title-button-public.png";
import "./cutscene-scenes.js";

export function decodeImage(src) {
  const image = new Image();
  image.src = src;
  return image.decode().then(() => image);
}

async function warmPage(path) {
  const response = await fetch(path, { priority: "low" });
  if (!response.ok) return;
  const page = new DOMParser().parseFromString(await response.text(), "text/html");
  const dependencies = page.querySelectorAll('link[rel="stylesheet"], link[rel="modulepreload"], script[type="module"][src]');
  return Promise.allSettled([...dependencies].map(element => fetch(
    new URL(element.getAttribute("src") || element.getAttribute("href"), response.url), { priority: "low" },
  )));
}

export function warmLobbyEntrance() {
  const preview = ["dante", "elisa", "marcos", "julia"].map(id => `src/lobby/${id}-face.png`);
  const images = [titleArt, lobbyArt, createButton, joinButton, publicButton, "src/lobby/dante-body.png", ...preview];
  return Promise.allSettled([...images.map(decodeImage), warmPage("lobby.html"), window.SCAudio?.prime()]);
}

export const characterMusic = "src/cutscene/suspenseful-dark-background.mp3";
const clips = new Map();

export function loadClip(url, priority = "auto") {
  if (!clips.has(url)) {
    const controller = new AbortController();
    const entry = { controller };
    entry.pending = fetch(url, { priority, signal: controller.signal }).then(async response => {
      if (!response.ok) throw new Error(`Falha ao carregar ${url}.`);
      return URL.createObjectURL(await response.blob());
    }).catch(error => {
      if (clips.get(url) === entry) clips.delete(url);
      throw error;
    });
    clips.set(url, entry);
  }
  return clips.get(url).pending;
}

export function loadScene(scene, priority) {
  return Promise.all([scene.video, scene.voice, scene.music || characterMusic, scene.effects]
    .map(url => loadClip(url, priority)));
}

export function releaseScene(scene) {
  for (const url of [scene.video, scene.voice, scene.music || characterMusic, scene.effects]) {
    const entry = clips.get(url);
    if (!entry) continue;
    entry.controller.abort();
    entry.pending.then(URL.revokeObjectURL, () => {});
    clips.delete(url);
  }
}
