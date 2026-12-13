import openingDoor from "../src/levels/cutscenes/open-door.mp4";
import { createLockArt } from "./lock-pick-art.js";
import { createLockAttempt } from "./lock-pick-attempt.js";

const toRadians = Math.PI / 180;

export function createLevelDoor(part, play, focusScene, changeInterior, beginInteraction, hooks) {
  const position = {
    x: part.x + 1687 * part.scale,
    y: part.y + 483 * part.scale,
    width: 56 * part.scale,
    height: 145 * part.scale,
  };
  const prompt = document.getElementById("level-door-prompt");
  const promptText = prompt.querySelector("span");
  const panel = document.getElementById("level-lock");
  const movie = document.getElementById("level-door-movie");
  const fadeScreen = document.getElementById("level-door-fade");
  const announcement = panel.querySelector(".lock-announcement");
  const art = createLockArt(panel.querySelector(".lock-art"));
  const motionPreference = matchMedia("(prefers-reduced-motion: reduce)");
  const strikeButton = panel.querySelector(".lock-strike");
  const cancel = panel.querySelector(".lock-cancel");
  movie.src = openingDoor;
  const stone = document.createElement("canvas");
  stone.width = 46;
  stone.height = 72;
  stone.getContext("2d").drawImage(part.image, 124, 479, stone.width, stone.height, 0, 0, stone.width, stone.height);
  const masonry = document.createElement("canvas");
  masonry.width = 181;
  masonry.height = 185;
  const masonryPaint = masonry.getContext("2d");
  masonryPaint.drawImage(part.image, 1601, 448, masonry.width, masonry.height, 0, 0, masonry.width, masonry.height);
  const fade = masonryPaint.createRadialGradient(99, 111, 46, 99, 105, 99);
  fade.addColorStop(0, "#000");
  fade.addColorStop(1, "transparent");
  masonryPaint.globalCompositeOperation = "destination-in";
  masonryPaint.fillStyle = fade;
  masonryPaint.fillRect(0, 0, masonry.width, masonry.height);
  let active = false;
  let unlocked = false;
  let inside = false;
  let inReach = false;
  let attempt;
  let pickingTime = 0;
  let paused = false;
  let enterOnUnlock = false;
  let playingMovie = false;
  let finishingMovie = false;
  let exitFade;
  let fadeAnimation;
  let stonePattern;
  let panelWidth = 0;
  let panelHeight = 0;

  function syncControls(message) {
    panel.dataset.state = attempt.phase;
    strikeButton.setAttribute("aria-disabled", String(attempt.phase !== "picking"));
    cancel.setAttribute("aria-disabled", String(enterOnUnlock));
    if (message) announcement.textContent = message;
  }

  function fadeTo(opacity, duration) {
    const current = Number(getComputedStyle(fadeScreen).opacity);
    fadeAnimation?.cancel();
    fadeScreen.style.opacity = opacity;
    fadeAnimation = fadeScreen.animate([{ opacity: current }, { opacity }], {
      duration: motionPreference.matches ? Math.min(duration, 120) : duration,
      easing: "ease-in-out",
    });
    return fadeAnimation.finished.catch(() => {});
  }

  async function enterAfterMovie() {
    if (!playingMovie || finishingMovie) return;
    finishingMovie = true;
    await (exitFade ?? fadeTo(1, 330));
    panel.hidden = true;
    movie.hidden = true;
    movie.pause();
    inside = true;
    changeInterior(true, position.x, true);
    await fadeTo(0, 420);
    fadeScreen.hidden = true;
    playingMovie = finishingMovie = enterOnUnlock = active = false;
    attempt = null;
    focusScene();
  }

  async function openMovie() {
    playingMovie = true;
    exitFade = null;
    fadeScreen.hidden = false;
    await fadeTo(1, 310);
    if (!playingMovie || finishingMovie) return;
    panel.hidden = true;
    movie.hidden = false;
    movie.currentTime = 0;
    let startTimeout;
    try {
      await Promise.race([
        movie.play().catch(() => {
          movie.muted = true;
          return movie.play();
        }),
        new Promise((_, reject) => { startTimeout = setTimeout(() => reject(new Error("Vídeo indisponível")), 7000); }),
      ]);
      if (!finishingMovie && !exitFade) fadeTo(0, 400);
    } catch {
      enterAfterMovie();
    } finally {
      clearTimeout(startTimeout);
    }
  }
  movie.addEventListener("ended", enterAfterMovie);
  movie.addEventListener("error", enterAfterMovie);
  movie.addEventListener("timeupdate", () => {
    if (!playingMovie || finishingMovie || exitFade) return;
    const remaining = movie.duration - movie.currentTime;
    if (remaining > 0 && remaining <= .57) exitFade = fadeTo(1, Math.min(400, remaining * 1000));
  });

  function close(withSound = true) {
    if (!active || playingMovie || enterOnUnlock) return;
    active = false;
    panel.hidden = true;
    attempt = null;
    if (withSound) play("back");
    focusScene();
  }

  function interact() {
    if (active || !inReach || (!unlocked && !hooks.hasPick()) || !beginInteraction(position.x)) return false;
    if (unlocked) {
      inside = !inside;
      changeInterior(inside, position.x);
      play("open");
      focusScene();
      return true;
    }
    active = true;
    paused = false;
    enterOnUnlock = false;
    art.preload();
    if (movie.preload === "none") {
      movie.preload = "auto";
      movie.load();
    }
    attempt = createLockAttempt();
    pickingTime = 0;
    panelWidth = panelHeight = 0;
    prompt.hidden = true;
    panel.hidden = false;
    syncControls("Fechadura. Acerte três pinos. Espaço para acionar a gazua, Esc para sair.");
    art.draw(attempt, 0, motionPreference.matches);
    play("open");
    focusScene();
    panel.focus({ preventScroll: true });
    return true;
  }

  function strike() {
    if (!active || paused || unlocked) return;
    const result = attempt.strike();
    if (result === "opened") {
      unlocked = enterOnUnlock = true;
      hooks.onUnlock();
      play("confirm");
      syncControls("Fechadura aberta.");
    } else if (result === "set") {
      play("select");
      syncControls(`${attempt.pins} de 3 pinos liberados.`);
    } else if (result === "broken") {
      hooks.breakPick();
      play("back");
      syncControls(hooks.hasPick() ? "Gazua quebrada. Preparando outra." : "Gazua quebrada. Acabaram as gazuas.");
    } else if (result === "jammed") {
      play("back");
      syncControls(`Gazua emperrada. ${attempt.misses} de 3 erros.`);
    }
  }

  // Outro jogador destrancou a porta: vale para todos. Quem está arrombando recebe o aviso e o painel fecha.
  function setUnlocked() {
    if (unlocked) return;
    unlocked = true;
    if (!active) return;
    attempt.open();
    syncControls("Um aliado destrancou a porta.");
  }

  function moveFocus(backwards) {
    if (panel.hidden || playingMovie) return;
    const next = document.activeElement === strikeButton ? cancel
      : document.activeElement === cancel ? strikeButton : backwards ? cancel : strikeButton;
    next.focus({ preventScroll: true });
  }

  prompt.addEventListener("click", interact);
  strikeButton.addEventListener("click", strike);
  cancel.addEventListener("click", () => close());

  function placePanel(x, y, cssScale) {
    if (panelWidth === innerWidth && panelHeight === innerHeight) return;
    panelWidth = innerWidth;
    panelHeight = innerHeight;
    const gap = Math.max(22, 34 * cssScale);
    const right = panelWidth - x - gap - 8;
    const leftRoom = x - gap - 8;
    const width = panel.offsetWidth;
    let side = (panelWidth - width) / 2;
    if (right >= width) side = x + gap;
    else if (leftRoom >= width) side = x - gap - width;
    const left = Math.min(panelWidth - width - 7, Math.max(7, side));
    const top = Math.max(7, Math.min(panelHeight - panel.offsetHeight - 7, y + 15 * cssScale));
    panel.style.transform = `translate(${left}px,${top}px)`;
  }

  function update(frame, player, cssScale, menuOpen) {
    if (!unlocked && Math.abs(player.x - position.x) < 650) art.preload();
    inReach = Math.abs(player.y - (frame.cameraY + frame.groundTop)) <= 27
      && Math.abs(player.x - position.x) <= (inside ? 78 : unlocked ? 70 : 49);
    prompt.hidden = active || !inReach;
    const available = unlocked || hooks.hasPick();
    prompt.disabled = !available;
    const label = inside ? "Sair" : unlocked ? "Entrar" : available ? "Arrombar" : "Sem gazua";
    if (promptText.textContent !== label) promptText.textContent = label;
    const x = (position.x - frame.cameraX) * cssScale;
    const y = (inside ? frame.groundTop - 168 : position.y - frame.cameraY) * cssScale;
    if (!prompt.hidden) prompt.style.transform = `translate(${x}px,${y - 22}px) translate(-50%,-100%)`;
    if (!active || playingMovie) return;
    paused = menuOpen;
    if (!paused) pickingTime += frame.delta;
    const stage = paused ? null : attempt.update(frame.delta);
    if (stage === "opened") {
      if (enterOnUnlock) openMovie();
      else close(false);
      return;
    }
    if (stage === "broken") {
      if (!hooks.hasPick()) return close(false);
      attempt = createLockAttempt();
      pickingTime = 0;
      syncControls("Gazua nova. Acerte três pinos.");
    } else if (stage === "picking") syncControls();
    art.draw(attempt, pickingTime, frame.reduceMotion);
    placePanel(x, y, cssScale);
  }

  function drawHighlight(ctx, frame, player) {
    if (inside) return;
    const { x, y, width, height } = position;
    const nearby = Math.abs(player.x - x) <= 49;
    const left = x - frame.cameraX - width / 2;
    if (left + width < 0 || left > frame.width) return;
    const top = y - frame.cameraY;
    const arch = new Path2D();
    arch.moveTo(left, top + height);
    arch.lineTo(left, top + width / 2);
    arch.arc(left + width / 2, top + width / 2, width / 2, Math.PI, 0);
    arch.lineTo(left + width, top + height);
    const shimmer = frame.reduceMotion ? .6 : .55 + .45 * Math.sin(frame.time * 3.5);
    ctx.save();
    ctx.shadowColor = "#ffac55";
    ctx.shadowBlur = nearby ? 12 : 6;
    ctx.strokeStyle = `rgba(242,181,109,${nearby ? .82 : .25 + .29 * shimmer})`;
    ctx.lineWidth = nearby ? 1.65 : 1.1;
    ctx.stroke(arch);
    ctx.restore();
    if (unlocked) {
      const opening = ctx.createLinearGradient(left, 0, left + width, 0);
      opening.addColorStop(0, "#080609ca");
      opening.addColorStop(1, "#08060905");
      ctx.fillStyle = opening;
      ctx.fill(arch);
    }
    ctx.save();
    ctx.fillStyle = nearby ? "#ffdfab" : "#d39b69";
    ctx.shadowColor = "#f9ab56";
    ctx.shadowBlur = 7;
    ctx.translate(left + width * .72, top + height * .62);
    ctx.rotate(Math.PI / 4);
    ctx.fillRect(-1.8, -1.8, 3.6, 3.6);
    if (active && !unlocked && !playingMovie) {
      const jam = attempt.phase === "jammed" || attempt.phase === "broken";
      ctx.rotate(attempt.angle * toRadians * .45 - Math.PI / 2);
      ctx.fillStyle = jam ? "#ff7350" : "#ebc99b";
      ctx.fillRect(-12, -1, attempt.phase === "broken" ? 5 : 14, 1.7);
    }
    ctx.restore();
  }

  function drawInterior(ctx, frame) {
    const { width, height, groundTop, cameraX, time } = frame;
    const doorX = position.x - cameraX;
    ctx.fillStyle = "#0d0b10";
    ctx.fillRect(0, 0, width, height);
    ctx.save();
    ctx.translate(-cameraX, groundTop);
    stonePattern ??= ctx.createPattern(stone, "repeat");
    ctx.fillStyle = stonePattern;
    ctx.globalAlpha = .59;
    ctx.fillRect(cameraX, -groundTop, width, groundTop - 3);
    ctx.globalAlpha = 1;
    const lamp = frame.reduceMotion ? .93 : .93 + .05 * Math.sin(time * 12) + .02 * Math.sin(time * 25);
    const wallShade = ctx.createRadialGradient(position.x + 85, -157, 15, position.x + 58, -100, 440);
    wallShade.addColorStop(0, `rgba(172,101,49,${.29 * lamp})`);
    wallShade.addColorStop(.46, "#19141760");
    wallShade.addColorStop(1, "#06050af0");
    ctx.fillStyle = wallShade;
    ctx.fillRect(cameraX, -groundTop, width, groundTop);
    ctx.globalAlpha = .75;
    ctx.drawImage(masonry, position.x - 94, -178, 202, 178);
    ctx.globalAlpha = 1;
    const floor = ctx.createLinearGradient(0, -3, 0, height - groundTop);
    floor.addColorStop(0, "#2e2827");
    floor.addColorStop(1, "#09080c");
    ctx.fillStyle = floor;
    ctx.fillRect(cameraX, -3, width, height - groundTop + 3);
    ctx.strokeStyle = "#110f13c4";
    for (let i = -7; i <= 7; i++) {
      ctx.beginPath();
      ctx.moveTo(position.x + i * 48, 0);
      ctx.lineTo(position.x + i * 127, height - groundTop);
      ctx.stroke();
    }
    ctx.restore();
    const doorway = new Path2D();
    doorway.moveTo(doorX - 37, groundTop);
    doorway.lineTo(doorX - 37, groundTop - 112);
    doorway.arc(doorX, groundTop - 112, 37, Math.PI, 0);
    doorway.lineTo(doorX + 37, groundTop);
    doorway.closePath();
    const glow = ctx.createLinearGradient(doorX - 37, 0, doorX + 37, 0);
    glow.addColorStop(0, "#110e16");
    glow.addColorStop(.8, "#302634");
    glow.addColorStop(1, "#615055");
    ctx.fillStyle = glow;
    ctx.fill(doorway);
    ctx.strokeStyle = "#594032";
    ctx.lineWidth = 5;
    ctx.stroke(doorway);
    const lightX = doorX + 65;
    const lightY = groundTop - 135;
    const bloom = ctx.createRadialGradient(lightX, lightY, 0, lightX, lightY, 114);
    bloom.addColorStop(0, `rgba(234,157,79,${.28 * lamp})`);
    bloom.addColorStop(.28, "#c5793a27");
    bloom.addColorStop(1, "transparent");
    ctx.fillStyle = bloom;
    ctx.fillRect(lightX - 114, lightY - 114, 228, 228);
    return [{ x: lightX, y: lightY, radius: 205, intensity: .75 * lamp, layer: "gameplay" }];
  }

  return {
    get active() { return active; },
    get pickProgress() { return active && !unlocked ? (pickingTime % 1.85) / 1.85 : null; },
    get inside() { return inside; },
    get inReach() { return inReach; },
    get x() { return position.x; },
    get unlocked() { return unlocked; },
    setUnlocked,
    close, interact, moveFocus, strike, update, drawHighlight, drawInterior,
  };
}
