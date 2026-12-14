import openingDoor from "../src/levels/cutscenes/open-door.mp4";
import { houseDoors, houseRooms } from "../shared/level-elevation.js";
import { createLockArt } from "./lock-pick-art.js";
import { createLockAttempt } from "./lock-pick-attempt.js";
import { lockpickPoseAt } from "./level-abilities.js";
import { sampleExposure } from "./level-vision.js";

const toRadians = Math.PI / 180;

export function createLevelDoor(play, focusScene, changeInterior, beginInteraction, hooks) {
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
  const unlocked = new Set();
  let position = houseDoors[0];
  let active = false;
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
  let panelWidth = 0;
  let panelHeight = 0;
  let lockWidth = 0;
  let lockHeight = 0;
  let lockSide = 1;
  let lockPosition = "";
  let lastLighting = "";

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

  async function revealHouse(entering) {
    inside = entering ? position.id : false;
    changeInterior(position, entering ? houseRooms.get(position.id) : null);
    await fadeTo(0, 420);
    fadeScreen.hidden = true;
    active = false;
    focusScene();
  }

  async function enterAfterMovie() {
    if (!playingMovie || finishingMovie) return;
    finishingMovie = true;
    await (exitFade ?? fadeTo(1, 330));
    panel.hidden = true;
    movie.hidden = true;
    movie.pause();
    await revealHouse(true);
    playingMovie = finishingMovie = enterOnUnlock = false;
    attempt = null;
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
    if (!active || !attempt || playingMovie || enterOnUnlock) return;
    active = false;
    panel.hidden = true;
    attempt = null;
    if (withSound) play("back", position);
    focusScene();
  }

  function interact() {
    const isUnlocked = unlocked.has(position.id);
    if (active || !inReach || (!isUnlocked && !hooks.hasPick()) || !beginInteraction(position.x)) return false;
    if (isUnlocked) {
      active = true;
      prompt.hidden = true;
      fadeScreen.hidden = false;
      play("open", position);
      fadeTo(1, 235).then(() => revealHouse(!inside));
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
    play("open", position);
    focusScene();
    panel.focus({ preventScroll: true });
    return true;
  }

  function strike() {
    if (!attempt || paused || unlocked.has(position.id)) return;
    const result = attempt.strike();
    if (result === "opened") {
      unlocked.add(position.id);
      enterOnUnlock = true;
      hooks.onUnlock(position.id);
      play("confirm", position);
      syncControls("Fechadura aberta.");
    } else if (result === "set") {
      play("select", position);
      syncControls(`${attempt.pins} de 3 pinos liberados.`);
    } else if (result === "broken") {
      hooks.breakPick();
      play("back", position);
      syncControls(hooks.hasPick() ? "Gazua quebrada. Preparando outra." : "Gazua quebrada. Acabaram as gazuas.");
    } else if (result === "jammed") {
      play("back", position);
      syncControls(`Gazua emperrada. ${attempt.misses} de 3 erros.`);
    }
  }

  // Outro jogador destrancou a porta: vale para todos. Quem está arrombando recebe o aviso e o painel fecha.
  function setUnlocked(id) {
    if (unlocked.has(id)) return;
    unlocked.add(id);
    if (!attempt || position.id !== id) return;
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
    if (panelWidth !== innerWidth || panelHeight !== innerHeight) {
      panelWidth = innerWidth;
      panelHeight = innerHeight;
      lockWidth = panel.offsetWidth;
      lockHeight = panel.offsetHeight;
      lockSide = 1;
    }
    const gap = Math.max(22, 34 * cssScale);
    const right = panelWidth - x - gap - 8;
    const leftRoom = x - gap - 8;
    if (lockSide > 0 && right < lockWidth && leftRoom >= lockWidth) lockSide = -1;
    if (lockSide < 0 && leftRoom < lockWidth && right >= lockWidth) lockSide = 1;
    const side = right < lockWidth && leftRoom < lockWidth ? (panelWidth - lockWidth) / 2
      : lockSide > 0 ? x + gap : x - gap - lockWidth;
    const left = Math.round(Math.min(panelWidth - lockWidth - 7, Math.max(7, side)));
    const top = Math.round(Math.max(7, Math.min(panelHeight - lockHeight - 7, y + 15 * cssScale)));
    const transform = `translate(${left}px,${top}px)`;
    if (transform === lockPosition) return;
    panel.style.transform = lockPosition = transform;
  }

  function update(frame, player, cssScale, menuOpen, lights = [], ambient = .4) {
    if (!active) {
      if (inside) {
        const room = houseRooms.get(inside);
        inReach = player.grounded && player.surface === room.bottom.id && Math.abs(player.x - position.x) <= 78;
      } else {
        let nearest = Infinity;
        inReach = false;
        for (const door of houseDoors) {
          const distance = Math.abs(player.x - door.x);
          const isUnlocked = unlocked.has(door.id);
          if (!isUnlocked && distance < 650) art.preload();
          if (!player.grounded || player.surface !== door.surface || Math.abs(player.y - door.floorY) > 26
            || distance > (isUnlocked ? 70 : 49) || distance >= nearest) continue;
          position = door;
          nearest = distance;
          inReach = true;
        }
      }
    }
    prompt.hidden = active || !inReach;
    const isUnlocked = unlocked.has(position.id);
    const available = isUnlocked || hooks.hasPick();
    prompt.disabled = !available;
    const label = inside ? "Sair" : isUnlocked ? "Entrar" : available ? "Arrombar" : "Sem gazua";
    if (promptText.textContent !== label) promptText.textContent = label;
    const x = (position.x - frame.cameraX) * cssScale;
    const room = houseRooms.get(inside);
    const y = ((room ? room.y(room.entry[1]) : position.y) - frame.cameraY) * cssScale;
    if (!prompt.hidden) prompt.style.transform = `translate(${x}px,${y - 22}px) translate(-50%,-100%)`;
    if (!attempt || playingMovie) return;
    const screenX = position.x - frame.cameraX, screenY = position.y - frame.cameraY + position.height * .57;
    const left = sampleExposure(screenX - 36, screenY, lights, ambient);
    const right = sampleExposure(screenX + 36, screenY, lights, ambient);
    const illumination = ((left + right) / 2).toFixed(2);
    const highlight = Math.round(42 + (right - left) * 145);
    const exposure = `${illumination}/${highlight}`;
    if (exposure !== lastLighting) {
      panel.style.setProperty("--lock-exposure", illumination);
      panel.style.setProperty("--lock-reflection-x", `${highlight}%`);
      lastLighting = exposure;
    }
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

  function highlight(door, ctx, frame, player) {
    const { x, y, width, height } = door;
    const isUnlocked = unlocked.has(door.id);
    const nearby = player.surface === door.surface && Math.abs(player.x - x) <= 49;
    const left = x - frame.cameraX - width / 2;
    if (left + width < 0 || left > frame.width) return;
    const top = y - frame.cameraY;
    const arch = new Path2D();
    if (door.square) {
      arch.rect(left, top, width, height);
    } else {
      arch.moveTo(left, top + height);
      arch.lineTo(left, top + width / 2);
      arch.arc(left + width / 2, top + width / 2, width / 2, Math.PI, 0);
      arch.lineTo(left + width, top + height);
    }
    const shimmer = frame.reduceMotion ? .6 : .55 + .45 * Math.sin(frame.time * 3.5);
    ctx.save();
    ctx.shadowColor = "#ffac55";
    ctx.shadowBlur = nearby ? 12 : 6;
    ctx.strokeStyle = `rgba(242,181,109,${nearby ? .82 : .25 + .29 * shimmer})`;
    ctx.lineWidth = nearby ? 1.65 : 1.1;
    ctx.stroke(arch);
    ctx.restore();
    if (isUnlocked) {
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
    if (attempt && door === position && !isUnlocked && !playingMovie) {
      const jam = attempt.phase === "jammed" || attempt.phase === "broken";
      ctx.rotate(attempt.angle * toRadians * .45 - Math.PI / 2);
      ctx.fillStyle = jam ? "#ff7350" : "#ebc99b";
      ctx.fillRect(-12, -1, attempt.phase === "broken" ? 5 : 14, 1.7);
    }
    ctx.restore();
  }

  return {
    get active() { return active; },
    get pickProgress() { return attempt && !unlocked.has(position.id) ? lockpickPoseAt(pickingTime) : null; },
    get inside() { return inside; },
    get inReach() { return inReach; },
    get x() { return position.x; },
    get unlocked() { return unlocked.has(position.id); },
    get room() { return houseRooms.get(inside); },
    isUnlocked: id => unlocked.has(id),
    setUnlocked,
    close, interact, moveFocus, strike, update,
    drawHighlight(ctx, frame, player) {
      if (!inside) for (const door of houseDoors) highlight(door, ctx, frame, player);
    },
  };
}
