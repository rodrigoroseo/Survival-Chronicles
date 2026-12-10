import { canvasDensity, lowPower } from "./render-budget.js";

(function () {
  "use strict";

  const dialog = document.getElementById("camp-details");
  const buildingTitle = document.getElementById("camp-building-title");
  const buildingDescription = document.getElementById("camp-building-description");
  const access = document.getElementById("camp-access");
  const mapWidth = 1672;
  const mapHeight = 941;
  const buildings = {
    arsenal: "Dante inspeciona e limpa o equipamento da equipe sob as lamparinas da galeria.",
    operacoes: "O mapa à parede reúne as rotas de patrulha e os caminhos de extração que partem do acampamento.",
    pesquisa: "Julia compara as leituras dos instrumentos com suas anotações sobre os achados das expedições.",
    radio: "Do alto da torre, a equipe monitora transmissões e tenta alcançar outros sobreviventes.",
    oficina: "Marcos usa a bancada ao lado do gerador para reparar o equipamento do acampamento.",
    enfermaria: "Elisa trabalha entre os frascos e os suprimentos médicos do laboratório.",
    canteiro: "A estufa protege as ervas medicinais do frio da serra.",
    alojamento: "Beliches e baús guardam o pouco que os sobreviventes trouxeram até aqui.",
    deposito: "Caixas e barris guardam as provisões sob o telhado do depósito.",
  };
  // Coordenadas das placas na própria arte do acampamento.
  const signs = {
    arsenal: [154, 322, 190, 55],
    operacoes: [607, 226, 196, 56],
    pesquisa: [1067, 327, 183, 55],
    radio: [1464, 172, 208, 53],
    oficina: [1383, 381, 187, 52],
    enfermaria: [176, 551, 215, 59],
    canteiro: [426, 716, 150, 56],
    alojamento: [704, 558, 215, 54],
    deposito: [1096, 549, 182, 53],
  };

  function openBuilding(hotspot, playDialogPreview) {
    buildingTitle.textContent = hotspot.getAttribute("aria-label");
    buildingDescription.textContent = buildings[hotspot.dataset.building];
    dialog.showModal();
    dialogPreview = playDialogPreview ? hotspot.dataset.building : null;
    refreshSelection();
  }

  let hovered = null;
  let focused = null;
  let selectedBuilding = null;
  let dialogPreview = null;

  function refreshSelection() {
    selectedBuilding = (hovered || focused)?.dataset.building ?? null;
    window.SCSession.previewCamp(dialogPreview || selectedBuilding);
    if (!document.hidden && reducedMotion.matches) paint(0);
  }
  dialog.addEventListener("close", () => {
    dialogPreview = null;
    refreshSelection();
  });

  function connectBuilding(control, hotspot) {
    control.addEventListener("click", (event) => {
      event.preventDefault();
      openBuilding(hotspot, event.detail === 0 || event.pointerType === "touch");
    });
    control.addEventListener("pointerenter", (event) => {
      if (event.pointerType === "touch") return;
      hovered = control;
      focused = null;
      refreshSelection();
    });
    control.addEventListener("pointerleave", () => {
      if (hovered !== control) return;
      hovered = null;
      refreshSelection();
    });
    control.addEventListener("focus", () => {
      if (!control.matches(":focus-visible")) return;
      focused = control;
      refreshSelection();
    });
    control.addEventListener("blur", () => {
      if (focused !== control) return;
      focused = null;
      refreshSelection();
    });
  }

  document.querySelectorAll(".camp-hotspot").forEach((hotspot) => {
    const id = hotspot.dataset.building;
    const [x, y, width, height] = signs[id];
    const shortcut = document.createElement("button");
    shortcut.type = "button";
    shortcut.dataset.building = id;
    shortcut.dataset.campShortcut = "";
    shortcut.setAttribute("aria-label", hotspot.getAttribute("aria-label"));
    shortcut.setAttribute("aria-haspopup", "dialog");
    shortcut.style.setProperty("--sign-ratio", `${width} / ${height}`);
    shortcut.style.setProperty("--sign-size", `${mapWidth / width * 100}% ${mapHeight / height * 100}%`);
    shortcut.style.setProperty("--sign-position", `${x / (mapWidth - width) * 100}% ${y / (mapHeight - height) * 100}%`);
    access.append(shortcut);
    connectBuilding(hotspot, hotspot);
    connectBuilding(shortcut, hotspot);
  });

  const map = document.querySelector(".camp-map");
  const midground = document.getElementById("camp-midground");
  const foreground = document.getElementById("camp-near");
  const mid = midground.getContext("2d");
  const near = foreground.getContext("2d");
  if (!mid || !near) return;

  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  let frameVisible = !new URLSearchParams(location.search).has("preload");
  if (lowPower) document.documentElement.classList.add("camp-lightweight");
  const random = (min, max) => min + Math.random() * (max - min);
  const weather = window.createCampWeather(mid, near, mapWidth, mapHeight, random);
  const crew = window.createCampCrew(mid, weather.weldPhase, () => {
    if (!document.hidden && reducedMotion.matches) paint(0);
  });
  const view = { x: 0, y: 0, targetX: 0, targetY: 0 };
  map.addEventListener("pointermove", (event) => {
    if (event.pointerType === "touch" || reducedMotion.matches) return;
    const bounds = map.getBoundingClientRect();
    view.targetX = (event.clientX - bounds.left) / bounds.width * 2 - 1;
    view.targetY = (event.clientY - bounds.top) / bounds.height * 2 - 1;
  });
  map.addEventListener("pointerleave", () => {
    view.targetX = 0;
    view.targetY = 0;
  });
  const lighting = {
    arsenal: { lamps: [[160, 415, 73], [67, 446, 53], [309, 430, 71]], ground: [231, 550], spread: 206 },
    operacoes: { lamps: [[575, 282, 72], [344, 310, 46], [864, 316, 66], [665, 325, 62]], ground: [605, 518], spread: 179 },
    pesquisa: { lamps: [[983, 438, 71], [1134, 447, 55], [1181, 454, 51]], ground: [1115, 529], spread: 207 },
    radio: { lamps: [[1355, 304, 62], [1447, 316, 94]], ground: [1235, 459], spread: 163 },
    oficina: { lamps: [[1348, 481, 73], [1536, 464, 101], [1495, 519, 80]], ground: [1491, 632], spread: 237 },
    enfermaria: { lamps: [[225, 650, 86], [84, 657, 53], [300, 716, 51]], ground: [285, 809], spread: 190 },
    canteiro: { lamps: [[456, 651, 62], [497, 650, 40]], ground: [482, 805], spread: 144 },
    alojamento: { lamps: [[699, 654, 78], [965, 683, 61]], ground: [768, 808], spread: 219 },
    deposito: { lamps: [[1309, 633, 64], [1115, 660, 43]], ground: [1251, 793], spread: 185 },
  };
  for (const building of Object.values(lighting)) building.level = 0;
  const groundReflections = [
    [190, 797, 138], [495, 813, 92], [778, 841, 105],
    [1064, 799, 100], [1281, 789, 104], [1493, 692, 75],
  ];
  const workLights = [[160, 415, 119], [225, 650, 105], [983, 437, 64], [1348, 481, 142], [1536, 464, 142]];
  const emberSources = [lighting.arsenal.lamps[0], lighting.pesquisa.lamps[1], lighting.oficina.lamps[1], lighting.alojamento.lamps[0]];

  function glow(stops) {
    const texture = document.createElement("canvas");
    texture.width = texture.height = 96;
    const ctx = texture.getContext("2d");
    const gradient = ctx.createRadialGradient(48, 48, 0, 48, 48, 48);
    stops.forEach(([offset, color]) => gradient.addColorStop(offset, color));
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, 96, 96);
    return texture;
  }

  const warmLight = glow([[0, "#ffd199dc"], [.24, "#ffab59a1"], [.59, "#e56c3946"], [1, "#a5381700"]]);
  const signal = glow([[0, "#ffd1ab"], [.18, "#ff6940cc"], [.41, "#e5353470"], [1, "#9c171900"]]);
  const valleyMist = glow([[0, "#a5b2c0a6"], [.44, "#8291a677"], [.78, "#78899c24"], [1, "#69758900"]]);
  const smoke = glow([[0, "#342b32e0"], [.44, "#544148a8"], [.71, "#84717073"], [1, "#a88b7300"]]);
  const ember = glow([[0, "#ffe0ab"], [.22, "#ffa75ed6"], [.53, "#e16c2c50"], [1, "#ba442500"]]);

  function groundMist(initial) {
    const lifetime = random(12, 22);
    const byFalls = Math.random() < .34;
    return {
      lifetime,
      age: initial ? random(0, lifetime) : 0,
      x: byFalls ? random(1125, 1240) : random(155, 1550),
      y: byFalls ? random(284, 338) : random(759, 852),
      width: byFalls ? random(114, 257) : random(232, 470),
      height: byFalls ? random(39, 100) : random(32, 88),
      drift: byFalls ? random(-60, 60) : random(-285, -148),
    };
  }

  function smokePuff(initial) {
    const lifetime = random(7, 15);
    const source = Math.random() < .66 ? [1528, 519] : [583, 297];
    return { lifetime, age: initial ? random(0, lifetime) : 0, x: source[0], y: source[1], spread: random(70, 147), rise: random(55, 148) };
  }

  function spark(initial) {
    const lifetime = random(3, 8);
    const [x, y] = emberSources[Math.floor(random(0, emberSources.length))];
    return { lifetime, age: initial ? random(0, lifetime) : 0, x: x + random(-15, 18), y, radius: random(2.2, 6), drift: random(-75, 14), rise: random(36, 91) };
  }

  const mist = Array.from({ length: lowPower ? 10 : 19 }, () => groundMist(true));
  const puffs = Array.from({ length: lowPower ? 8 : 15 }, () => smokePuff(true));
  const sparks = Array.from({ length: lowPower ? 31 : 73 }, () => spark(true));
  const motes = Array.from({ length: lowPower ? 20 : 45 }, () => ({
    x: random(0, mapWidth), y: random(65, mapHeight), speed: random(8, 25), size: random(.6, 1.8),
  }));
  let clock = 0;
  let lastFrame = null;
  let frame = null;
  let nextCrossing = random(5, 10);
  let crossing = null;

  function updateBuildingLights(delta) {
    const follow = reducedMotion.matches ? 1 : 1 - Math.exp(-delta * 8.5);
    for (const [id, building] of Object.entries(lighting)) {
      const amount = id === selectedBuilding ? 1 : 0;
      building.level += (amount - building.level) * follow;
    }
  }

  function paintLights() {
    mid.globalCompositeOperation = "lighter";
    for (const building of Object.values(lighting)) {
      for (const [x, y, size] of building.lamps) {
        const phase = clock * (2.3 + x % 4) + x * .014;
        mid.globalAlpha = .32 + Math.sin(phase) * .10 + Math.sin(phase * 2.41) * .06 + building.level * .48;
        const spread = size * (1.26 + building.level * .60);
        mid.drawImage(warmLight, x - spread / 2, y - spread / 2, spread, spread);
      }
    }
    for (const [index, [x, y, size]] of groundReflections.entries()) {
      const shimmer = Math.sin(clock * 2.7 + index * 1.8);
      mid.globalAlpha = .25 + shimmer * .10;
      mid.drawImage(warmLight, x - size * .5, y - 12 + shimmer * 3, size, 24);
    }
    for (const [index, [x, y, height]] of workLights.entries()) {
      const swing = Math.sin(clock * (1.29 + index * .24) + index);
      mid.save();
      mid.translate(x, y);
      mid.rotate(.115 * swing);
      mid.globalAlpha = .14 + swing * .05;
      mid.drawImage(warmLight, -height * .31, 0, height * .62, height);
      mid.restore();
    }
    mid.globalAlpha = .28 + .47 * Math.max(0, Math.sin(clock * 2.1)) ** 5 + lighting.radio.level * .24;
    mid.drawImage(signal, 1372, -3, 68, 68);
    mid.globalCompositeOperation = "source-over";
  }

  function paintSelectedBeams() {
    for (const building of Object.values(lighting)) {
      if (building.level < .008) continue;
      const [x, y] = building.lamps[0];
      const [groundX, groundY] = building.ground;
      const dx = groundX - x;
      const dy = groundY - y;
      weather.projectBeam(x, y, Math.atan2(dy, dx), Math.hypot(dx, dy) * 1.24, building.spread, building.level * .88);
      mid.save();
      mid.globalCompositeOperation = "lighter";
      mid.globalAlpha = building.level * .49;
      mid.drawImage(warmLight, groundX - building.spread / 2, groundY - 21, building.spread, 42);
      mid.restore();
    }
  }

  function paintWeather(delta) {
    for (let i = 0; i < mist.length; i++) {
      if (mist[i].age + delta >= mist[i].lifetime) mist[i] = groundMist(false);
      const wisp = mist[i];
      wisp.age += delta;
      const progress = wisp.age / wisp.lifetime;
      mid.globalAlpha = .69 * Math.sin(progress * Math.PI);
      mid.drawImage(valleyMist, wisp.x + wisp.drift * progress - wisp.width / 2, wisp.y - 18 * progress, wisp.width, wisp.height);
    }
    for (let i = 0; i < puffs.length; i++) {
      if (puffs[i].age + delta >= puffs[i].lifetime) puffs[i] = smokePuff(false);
      const puff = puffs[i];
      puff.age += delta;
      const progress = puff.age / puff.lifetime;
      const size = puff.spread * (.38 + progress);
      mid.globalAlpha = .80 * Math.sin(progress * Math.PI);
      mid.drawImage(smoke, puff.x - progress * 145 - size / 2, puff.y - progress * puff.rise, size, size * .67);
    }
    for (let i = 0; i < sparks.length; i++) {
      if (sparks[i].age + delta >= sparks[i].lifetime) sparks[i] = spark(false);
      const particle = sparks[i];
      particle.age += delta;
      const progress = particle.age / particle.lifetime;
      const x = particle.x + particle.drift * progress + Math.sin(particle.age * 3 + i) * 6;
      const y = particle.y - progress * particle.rise;
      const size = particle.radius * 2;
      mid.globalAlpha = Math.sin(progress * Math.PI) * (.66 + .30 * Math.sin(particle.age * 12 + i));
      mid.drawImage(ember, x - size / 2, y - size / 2, size, size);
    }
    mid.fillStyle = "#baaa9b";
    for (const mote of motes) {
      mote.x = (mote.x - mote.speed * delta + mapWidth) % mapWidth;
      mote.y = (mote.y - mote.speed * delta * .3 + mapHeight) % mapHeight;
      mid.globalAlpha = .19 + .12 * Math.sin(clock * 2 + mote.size * 12);
      mid.fillRect(mote.x, mote.y, mote.size, mote.size * .78);
    }
    mid.globalAlpha = 1;
  }

  function paintForeground() {
    if (!crossing && clock >= nextCrossing) {
      crossing = { start: clock, duration: random(2.1, 3.4), y: random(592, 873), radius: random(15, 27) };
    }
    if (!crossing) return;
    const progress = (clock - crossing.start) / crossing.duration;
    if (progress >= 1) {
      crossing = null;
      nextCrossing = clock + random(5, 12);
      return;
    }
    const { y, radius } = crossing;
    near.globalAlpha = .35 * Math.sin(progress * Math.PI);
    near.drawImage(valleyMist, 1380 - progress * 1720, 820 + progress * 36, 640, 143);
    for (let i = 0; i < 3; i++) {
      near.globalAlpha = .74 * Math.sin(progress * Math.PI) * (1 - i * .19);
      const spread = radius * (1 - i * .2);
      near.drawImage(ember, 1750 - progress * 1880 + i * 67, y - progress * 295 - i * 31, spread * 3.6, spread * 1.8);
    }
    near.globalAlpha = 1;
  }

  function paint(delta) {
    mid.clearRect(0, 0, mapWidth, mapHeight);
    near.clearRect(0, 0, mapWidth, mapHeight);
    updateBuildingLights(delta);
    paintLights();
    paintWeather(delta);
    paintSelectedBeams();
    crew.draw(clock, lighting);
    if (!reducedMotion.matches) {
      weather.midground(delta, clock);
      weather.foreground(delta, clock);
      paintForeground();
    }
  }

  function moveView(delta) {
    const dx = view.targetX - view.x;
    const dy = view.targetY - view.y;
    if (Math.abs(dx) + Math.abs(dy) < .001) return;
    const follow = 1 - Math.exp(-delta * 4.4);
    view.x += dx * follow;
    view.y += dy * follow;
    map.style.setProperty("--world-x", `${view.x * -6}px`);
    map.style.setProperty("--world-y", `${view.y * -3.8}px`);
    map.style.setProperty("--near-x", `${view.x * 14}px`);
    map.style.setProperty("--near-y", `${view.y * 8}px`);
  }

  function resize() {
    if (!frameVisible) return;
    const bounds = midground.getBoundingClientRect();
    if (!bounds.width || !bounds.height) return;
    const dpr = canvasDensity(bounds.width, 2240, 1.35);
    for (const [canvas, ctx] of [[midground, mid], [foreground, near]]) {
      canvas.width = Math.round(bounds.width * dpr);
      canvas.height = Math.round(bounds.height * dpr);
      ctx.setTransform(canvas.width / mapWidth, 0, 0, canvas.height / mapHeight, 0, 0);
    }
    paint(0);
  }

  function render(now) {
    frame = window.requestAnimationFrame(render);
    if (lastFrame !== null && now - lastFrame < (lowPower ? 31 : 15)) return;
    const delta = lastFrame === null ? 0 : Math.min((now - lastFrame) / 1000, .05);
    lastFrame = now;
    clock += delta;
    moveView(delta);
    paint(delta);
  }

  function syncMotion() {
    if (frameVisible && !document.hidden && !reducedMotion.matches) {
      if (frame === null) frame = window.requestAnimationFrame(render);
      return;
    }
    if (frame !== null) window.cancelAnimationFrame(frame);
    frame = null;
    lastFrame = null;
    near.clearRect(0, 0, mapWidth, mapHeight);
    if (frameVisible && !document.hidden) paint(0);
  }

  resize();
  syncMotion();
  new ResizeObserver(resize).observe(midground);
  document.addEventListener("visibilitychange", syncMotion);
  window.addEventListener("sc-frame-visibility", ({ detail }) => {
    frameVisible = detail;
    if (detail) resize();
    syncMotion();
  });
  reducedMotion.addEventListener("change", syncMotion);
  Promise.allSettled([document.querySelector(".camp-base").decode(), crew.assetsReady])
    .then(() => window.SCSession.stageReady("camp"));
})();
