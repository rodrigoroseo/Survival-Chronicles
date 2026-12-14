import { soften } from "./level-aim.js";
import { defaultMaxHealth } from "./level-survival.js";

const clamp = value => Math.max(0, Math.min(1, value));
const pulseDuration = .38;
const infectionInnerRadius = .28;
const infectionOuterRadius = .50;
const infectionGradientStops = 33;
const infectionFadeSpan = .42;

function surface(width, height) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  return canvas;
}

function makeHealthTint() {
  const canvas = surface(256, 256);
  const ctx = canvas.getContext("2d");
  const glow = ctx.createRadialGradient(128, 122, 35, 128, 122, 170);
  glow.addColorStop(0, "#72252009");
  glow.addColorStop(.41, "#7724261c");
  glow.addColorStop(.73, "#842b3459");
  glow.addColorStop(1, "#6d192aa8");
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, 256, 256);
  return canvas;
}

function makeEdgeTint([edge, nearby, clear]) {
  const canvas = surface(256, 256);
  const ctx = canvas.getContext("2d");
  for (const [x, y, dx, dy, w, h] of [
    [0, 0, 0, 54, 256, 54], [0, 256, 0, -54, 256, -54],
    [0, 0, 54, 0, 54, 256], [256, 0, -54, 0, -54, 256],
  ]) {
    const glow = ctx.createLinearGradient(x, y, x + dx, y + dy);
    glow.addColorStop(0, edge);
    glow.addColorStop(.35, nearby);
    glow.addColorStop(1, clear);
    ctx.fillStyle = glow;
    ctx.fillRect(x, y, w, h);
  }
  return canvas;
}

function makeInfectionTexture(width, height) {
  const resolution = Math.min(1, 960 / Math.max(width, height));
  const w = Math.max(1, Math.round(width * resolution));
  const h = Math.max(1, Math.round(height * resolution));
  const canvas = surface(w, h);
  const ctx = canvas.getContext("2d");
  const size = Math.min(w, h);
  const tau = Math.PI * 2;
  let seed = 2879;
  const random = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
  const edges = [
    [w, Math.PI / 2, (along, inset) => [along, inset]],
    [w, -Math.PI / 2, (along, inset) => [along, h - inset]],
    [h, 0, (along, inset) => [inset, along]],
    [h, Math.PI, (along, inset) => [w - inset, along]],
  ];
  const stains = ["#271218b5", "#683e4580", "#635e426d", "#25222ea1"];

  function blemish(x, y, radius, shade) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(random() * tau);
    ctx.scale(1, .42 + random() * .50);
    const ink = ctx.createRadialGradient(0, 0, 0, 0, 0, radius);
    ink.addColorStop(0, shade);
    ink.addColorStop(.39, shade);
    ink.addColorStop(1, "transparent");
    ctx.fillStyle = ink;
    ctx.fillRect(-radius, -radius, radius * 2, radius * 2);
    ctx.restore();
  }

  ctx.lineCap = "round";
  function branch(x, y, angle, length, thickness, depth) {
    const pieces = Math.max(4, Math.ceil(length / (size * .022)));
    let heading = angle;
    for (let i = 0; i < pieces; i++) {
      heading += (random() - .5) * .63 + (angle - heading) * .22;
      const stride = length / pieces * (.74 + random() * .44);
      const toX = x + Math.cos(heading) * stride;
      const toY = y + Math.sin(heading) * stride;
      const veinWidth = Math.max(.35, thickness * (1 - i / pieces) ** .83);
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(toX, toY);
      ctx.lineWidth = veinWidth * 2.5;
      ctx.strokeStyle = "#42233849";
      ctx.stroke();
      ctx.lineWidth = veinWidth;
      ctx.strokeStyle = "#170d19e0";
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(x - .18 * veinWidth, y - .2 * veinWidth);
      ctx.lineTo(toX - .18 * veinWidth, toY - .2 * veinWidth);
      ctx.lineWidth = Math.max(.3, veinWidth * .42);
      ctx.strokeStyle = "#b37e758f";
      ctx.stroke();
      if (depth && (i === Math.floor(pieces * .32) || i === Math.floor(pieces * .63))) {
        const side = i < pieces * .5 ? -1 : 1;
        branch(toX, toY, heading + side * (.4 + random() * .72), length * (.34 + random() * .27),
          veinWidth * .65, depth - 1);
      }
      x = toX;
      y = toY;
    }
  }

  for (const [length, normal, at] of edges) {
    const count = Math.max(4, Math.ceil(length / (size * .22)));
    for (let i = 0; i < count; i++) {
      const along = (i + random()) * length / count;
      for (let j = 0; j < 6; j++) {
        const [x, y] = at(along + (random() - .5) * size * .18, random() ** 1.7 * size * .14);
        blemish(x, y, size * (.016 + random() * .077), stains[Math.floor(random() * stains.length)]);
      }
      for (let j = 0; j < 32; j++) {
        const [x, y] = at(along + (random() - .5) * size * .19, random() ** 1.8 * size * .15);
        const radius = size * (.00045 + random() ** 2 * .0034);
        ctx.fillStyle = random() > .66 ? "#a68e6c59" : "#0e0b1780";
        ctx.beginPath();
        ctx.ellipse(x, y, radius, radius * .42, random() * tau, 0, tau);
        ctx.fill();
      }
      const [x, y] = at(along, -2);
      branch(x, y, normal + (random() - .5) * 1.46, size * (.11 + random() * .15),
        size * (.0038 + random() * .0038), 2);
    }
  }

  // A textura dissolve antes da área em que o jogador precisa ler os alvos.
  ctx.setTransform(w, 0, 0, h, 0, 0);
  const mask = ctx.createRadialGradient(.5, .5, infectionInnerRadius, .5, .5, .63);
  mask.addColorStop(0, "transparent");
  mask.addColorStop(.36, "#0006");
  mask.addColorStop(1, "#000");
  ctx.globalCompositeOperation = "destination-in";
  ctx.fillStyle = mask;
  ctx.fillRect(0, 0, 1, 1);
  return canvas;
}

function approach(current, target, delta, reduced) {
  if (reduced || Math.abs(current - target) < .001) return target;
  return soften(current, target, 9, delta);
}

export function createLevelVitalsEffects() {
  const healthTint = makeHealthTint();
  const hitTint = makeEdgeTint(["#ba3f49a6", "#942b3c44", "#942b3c00"]);
  const healTint = makeEdgeTint(["#6ba780a6", "#3d846044", "#3d846000"]);
  let infectionTexture, infectionLayer, width, height;
  let lastState, lastHealth;
  let pulseAge = pulseDuration;
  let pulseTint = hitTint;
  let danger = 0, death = 0;
  let infectionGoal = 0, infectionProgress = 1, infectionGrowing = false;
  const infectionOpacity = new Float32Array(infectionGradientStops);
  const infectionStart = new Float32Array(infectionGradientStops);

  function updateInfection(goal, delta, reducedMotion, reset) {
    if (reset) {
      infectionGoal = goal;
      infectionProgress = 1;
      infectionOpacity.fill(goal);
      return;
    }
    if (goal !== infectionGoal) {
      // Outra mudança começa da opacidade já visível em cada distância da borda.
      infectionStart.set(infectionOpacity);
      infectionGrowing = goal > infectionGoal;
      infectionGoal = goal;
      infectionProgress = 0;
    }
    if (infectionProgress === 1) return;
    const duration = infectionGrowing ? .68 : .84;
    infectionProgress = Math.min(1, infectionProgress + delta / (reducedMotion ? duration * .48 : duration));
    for (let i = 0; i < infectionGradientStops; i++) {
      const radius = i / (infectionGradientStops - 1);
      const order = infectionGrowing ? 1 - radius : radius;
      const timing = clamp((infectionProgress - order * (1 - infectionFadeSpan)) / infectionFadeSpan);
      const blend = timing ** 2 * (3 - 2 * timing);
      infectionOpacity[i] = infectionStart[i] + (infectionGoal - infectionStart[i]) * blend;
    }
  }

  function drawInfection(ctx, w, h) {
    const moving = infectionProgress < 1;
    if (!moving && !infectionGoal) return;
    if (w !== width || h !== height) {
      infectionTexture = makeInfectionTexture(w, h);
      infectionLayer = null;
      width = w;
      height = h;
    }
    if (!moving) {
      ctx.globalAlpha = infectionGoal;
      ctx.drawImage(infectionTexture, 0, 0, w, h);
      return;
    }

    const { width: tw, height: th } = infectionTexture;
    infectionLayer ??= surface(tw, th);
    const layer = infectionLayer.getContext("2d");
    layer.setTransform(1, 0, 0, 1, 0, 0);
    layer.globalCompositeOperation = "copy";
    layer.drawImage(infectionTexture, 0, 0);
    layer.setTransform(tw, 0, 0, th, 0, 0);
    // O gradiente interpola as amostras em toda a textura, sem faixas discretas.
    const mask = layer.createRadialGradient(.5, .5, infectionInnerRadius, .5, .5, infectionOuterRadius);
    for (let i = 0; i < infectionGradientStops; i++) {
      mask.addColorStop(i / (infectionGradientStops - 1), `rgba(0,0,0,${infectionOpacity[i]})`);
    }
    layer.globalCompositeOperation = "destination-in";
    layer.fillStyle = mask;
    layer.fillRect(0, 0, 1, 1);
    ctx.globalAlpha = 1;
    ctx.drawImage(infectionLayer, 0, 0, w, h);
  }

  function update(player, delta, reducedMotion) {
    const state = player.survival;
    const ratio = clamp(state.health / (state.maxHealth ?? defaultMaxHealth));
    const dangerTarget = (1 - ratio) ** 1.65;
    const deathTarget = Number(player.condition === "dying" || player.condition === "dead");
    const reset = state !== lastState;
    if (reset) {
      pulseAge = pulseDuration;
      danger = dangerTarget;
      death = deathTarget;
      lastState = state;
    } else {
      if (state.health !== lastHealth) {
        pulseTint = state.health > lastHealth ? healTint : hitTint;
        pulseAge = .018;
      } else {
        pulseAge = Math.min(pulseDuration, pulseAge + delta);
      }
      danger = approach(danger, dangerTarget, delta, reducedMotion);
      death = approach(death, deathTarget, delta, reducedMotion);
    }
    lastHealth = state.health;
    updateInfection(clamp(state.infection / 100) ** .56, delta, reducedMotion, reset);
    return pulseAge < pulseDuration || danger !== dangerTarget || death !== deathTarget || infectionProgress < 1;
  }

  function draw(ctx, frame) {
    const pulse = Math.min(1, pulseAge / .045) * clamp(1 - (pulseAge - .045) / (pulseDuration - .045)) ** 2;
    const red = (1 - death) * danger;
    const { width: w, height: h } = frame;
    if (!(red || pulse || death || infectionGoal || infectionProgress < 1)) return;
    ctx.save();
    if (red) {
      ctx.globalAlpha = .74 * red;
      ctx.drawImage(healthTint, 0, 0, w, h);
    }
    if (pulse && death < 1) {
      ctx.globalAlpha = pulse * (1 - death) * (frame.reduceMotion ? .38 : .68);
      ctx.drawImage(pulseTint, 0, 0, w, h);
    }
    drawInfection(ctx, w, h);
    if (death) {
      ctx.globalAlpha = death * .62;
      ctx.globalCompositeOperation = "saturation";
      ctx.fillStyle = "#808080";
      ctx.fillRect(0, 0, w, h);
      ctx.globalCompositeOperation = "source-over";
      ctx.globalAlpha = death * .065;
      ctx.fillStyle = "#89909f";
      ctx.fillRect(0, 0, w, h);
    }
    ctx.restore();
  }

  return { update, draw };
}
