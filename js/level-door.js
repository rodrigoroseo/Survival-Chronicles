const toRadians = Math.PI / 180;
const swing = 112;
const pinWindows = [17, 14, 11];
const periods = [2.5, 2.22, 1.98];

function dialPoint(angle) {
  return [80 + Math.sin(angle * toRadians) * 62, 73 - Math.cos(angle * toRadians) * 62].join(" ");
}

export function createLevelDoor(part, play, focusScene, changeInterior, beginInteraction, hooks = {}) {
  const position = {
    x: part.x + 1687 * part.scale,
    y: part.y + 483 * part.scale,
    width: 56 * part.scale,
    height: 145 * part.scale,
  };
  const prompt = document.getElementById("level-door-prompt");
  const promptText = prompt.querySelector("span");
  const panel = document.getElementById("level-lock");
  const indicator = panel.querySelector("#level-lock-pins");
  const windowArc = panel.querySelector(".lock-window");
  const message = panel.querySelector("#level-lock-status");
  const strikeButton = panel.querySelector(".lock-strike");
  const cancel = panel.querySelector(".lock-cancel");
  const pins = pinWindows.map(() => document.createElement("i"));
  indicator.append(...pins);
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
  const entryNote = "Acione quando o ponteiro cruzar a faixa iluminada.";
  let active = false;
  let unlocked = false;
  let inside = false;
  let inReach = false;
  let currentPin = 0;
  let misses = 0;
  let center = 0;
  let clock = 0;
  let readyAt = 0;
  let displayAngle = 0;
  let stonePattern;

  function selectPin(time) {
    const side = currentPin % 2 ? -1 : 1;
    center = side * (29 + Math.random() * 35);
    const width = pinWindows[currentPin];
    windowArc.setAttribute("d", `M ${dialPoint(center - width)} A 62 62 0 0 1 ${dialPoint(center + width)}`);
    readyAt = time;
  }

  function syncPins() {
    pins.forEach((pin, index) => pin.classList.toggle("is-set", index < currentPin));
    indicator.setAttribute("aria-label", `${currentPin} de ${pins.length} travas abertas`);
  }

  function close() {
    if (!active) return;
    active = false;
    panel.hidden = true;
    play("back");
    focusScene();
  }

  function interact() {
    if (active || !inReach || !beginInteraction()) return false;
    if (unlocked) {
      inside = !inside;
      changeInterior(inside, position.x);
      play("open");
      focusScene();
      return true;
    }
    active = true;
    prompt.hidden = true;
    panel.hidden = false;
    panel.classList.remove("is-missed", "is-open");
    strikeButton.disabled = false;
    message.textContent = entryNote;
    currentPin = misses = 0;
    syncPins();
    selectPin(clock);
    play("open");
    focusScene();
    return true;
  }

  function strike() {
    if (!active || clock < readyAt) return;
    if (unlocked) {
      close();
      return;
    }
    if (Math.abs(displayAngle - center) <= pinWindows[currentPin]) {
      currentPin++;
      syncPins();
      panel.classList.remove("is-missed");
      play(currentPin === pins.length ? "confirm" : "select");
      if (currentPin === pins.length) {
        unlocked = true;
        hooks.onUnlock?.();
        panel.classList.add("is-open");
        strikeButton.disabled = true;
        message.textContent = "Porta destrancada.";
        readyAt = clock + .55;
        return;
      }
      message.textContent = "Trava liberada. Acerte a próxima.";
      selectPin(clock + .27);
      return;
    }
    misses++;
    play("back");
    panel.classList.add("is-missed");
    if (misses === 3) {
      currentPin = misses = 0;
      syncPins();
      message.textContent = "A gazua escapou. Recomece.";
      selectPin(clock + .68);
    } else {
      message.textContent = `Fora da faixa. ${3 - misses} antes de reiniciar.`;
      readyAt = clock + .44;
    }
  }

  // Outro jogador destrancou a porta: vale para todos. Quem está arrombando recebe o aviso e o painel fecha.
  function setUnlocked() {
    if (unlocked) return;
    unlocked = true;
    if (!active) return;
    panel.classList.add("is-open");
    strikeButton.disabled = true;
    message.textContent = "Um aliado destrancou a porta.";
    readyAt = clock + .9;
  }

  prompt.addEventListener("click", interact);
  strikeButton.addEventListener("click", strike);
  cancel.addEventListener("click", close);

  function update(frame, player, cssScale, paused) {
    inReach = Math.abs(player.x - position.x) <= (inside ? 78 : 115);
    prompt.hidden = active || !inReach;
    const label = inside ? "Sair" : unlocked ? "Entrar" : "Arrombar";
    if (promptText.textContent !== label) promptText.textContent = label;
    const x = (position.x - frame.cameraX) * cssScale;
    const y = (inside ? frame.groundTop - 168 : position.y - frame.cameraY) * cssScale;
    if (!prompt.hidden) prompt.style.transform = `translate(${x}px,${y - 22}px) translate(-50%,-100%)`;
    if (!active) return;
    if (!paused) clock += frame.delta;
    if (unlocked && clock >= readyAt) {
      close();
      return;
    }
    if (!unlocked && clock >= readyAt) {
      displayAngle = -Math.cos((clock - readyAt) / periods[currentPin] * Math.PI * 2) * swing;
      panel.style.setProperty("--lock-angle", `${displayAngle}deg`);
      panel.classList.remove("is-missed");
    }
    const width = panel.offsetWidth;
    const height = panel.offsetHeight;
    const gap = Math.max(22, 34 * cssScale);
    const side = x + gap + width + 8 <= innerWidth ? x + gap : x - gap - width;
    const left = Math.min(innerWidth - width - 7, Math.max(7, side));
    const top = Math.max(7, Math.min(innerHeight - height - 7, y + 15 * cssScale));
    panel.style.transform = `translate(${left}px,${top}px)`;
  }

  function drawHighlight(ctx, frame, player) {
    if (inside) return;
    const { x, y, width, height } = position;
    const nearby = Math.abs(player.x - x) <= 115;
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
    get inside() { return inside; },
    get inReach() { return inReach; },
    get x() { return position.x; },
    get unlocked() { return unlocked; },
    setUnlocked,
    close, interact, strike, update, drawHighlight, drawInterior,
  };
}
