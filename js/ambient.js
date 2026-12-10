import { canvasDensity, lowPower } from "./render-budget.js";

(function () {
  "use strict";

  const background = document.querySelector(".ambient-background");
  const foreground = document.querySelector(".ambient-foreground");
  const back = background.getContext("2d");
  const front = foreground.getContext("2d");
  if (!back || !front) return;

  const titleScreen = document.getElementById("title-screen");
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  const title = background.dataset.ambient === "title";
  const origin = title
    ? { left: .58, right: 1, bottom: .96, rise: .60, wind: -.07 }
    : { left: .57, right: .83, bottom: .75, rise: .43, wind: -.13 };
  const random = (min, max) => min + Math.random() * (max - min);

  let width = 0;
  let height = 0;
  let particleScale = 1;
  let frame = null;
  let previousTime = null;
  let elapsed = 0;
  let frameVisible = !new URLSearchParams(location.search).has("embedded")
    && !document.querySelector("#game-loader:not([hidden])");
  let nextFlyby = random(7, 12);
  let flyby = null;

  function makeGlow(stops) {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 64;
    const ctx = canvas.getContext("2d");
    const glow = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
    stops.forEach(([offset, color]) => glow.addColorStop(offset, color));
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, 64, 64);
    return canvas;
  }

  function makeSmoke() {
    const canvas = document.createElement("canvas");
    const size = canvas.width = canvas.height = 112;
    const ctx = canvas.getContext("2d");
    const pixels = ctx.createImageData(size, size);

    function sample(x, y) {
      const integerX = Math.floor(x);
      const integerY = Math.floor(y);
      const fractionX = x - integerX;
      const fractionY = y - integerY;
      const blendX = fractionX * fractionX * (3 - 2 * fractionX);
      const blendY = fractionY * fractionY * (3 - 2 * fractionY);
      const value = (ix, iy) => {
        const hash = Math.sin(ix * 127.1 + iy * 311.7 + 17) * 43758.5453;
        return hash - Math.floor(hash);
      };
      const top = value(integerX, integerY) * (1 - blendX) + value(integerX + 1, integerY) * blendX;
      const bottom = value(integerX, integerY + 1) * (1 - blendX) + value(integerX + 1, integerY + 1) * blendX;
      return top * (1 - blendY) + bottom * blendY;
    }

    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const index = (y * size + x) * 4;
        const distance = Math.hypot(x - size / 2, y - size / 2) / (size / 2);
        const edge = Math.max(0, 1 - distance);
        const clouds = .58 * sample(x / 27, y / 27)
          + .30 * sample(x / 12 + 8, y / 12)
          + .12 * sample(x / 5, y / 5 + 5);
        const density = Math.min(1, edge ** .48 * (.36 + clouds * 1.13));
        const rimLight = Math.max(0, 1 - Math.abs(clouds - .54) * 4.2) * (1 - edge * .70);
        const firelight = rimLight * (.54 + y / size * .46);
        pixels.data[index] = 35 + 154 * firelight;
        pixels.data[index + 1] = 32 + 128 * firelight;
        pixels.data[index + 2] = 32 + 112 * firelight;
        pixels.data[index + 3] = 255 * density;
      }
    }
    ctx.putImageData(pixels, 0, 0);
    return canvas;
  }

  const emberGlow = makeGlow([
    [0, "#ffcb80"], [.14, "#ff9d45d9"], [.42, "#ef661f54"], [1, "#e9491000"],
  ]);
  const closeGlow = makeGlow([
    [0, "#ffe0a3e0"], [.17, "#ffb361d9"], [.40, "#f67630ac"], [.73, "#bd3b2050"], [1, "#a6311000"],
  ]);
  const smokeTexture = makeSmoke();

  function spawnEmber(initial) {
    const lifetime = random(10, 21);
    return {
      age: initial ? random(0, lifetime) : 0,
      lifetime,
      x: random(origin.left, origin.right),
      y: origin.bottom + random(-.07, .12),
      rise: origin.rise * random(.65, 1.08),
      radius: random(3.2, 10.8),
      phase: random(0, Math.PI * 2),
    };
  }

  function spawnSmoke(initial) {
    const lifetime = random(17, 31);
    return {
      age: initial ? random(0, lifetime) : 0,
      lifetime,
      x: random(origin.left - .14, origin.right),
      y: origin.bottom - random(0, .16),
      size: random(.19, .34),
      rise: random(.20, .42),
      angle: random(-.54, .42),
    };
  }

  function spawnSoot(initial) {
    const lifetime = random(6, 15);
    return {
      lifetime,
      age: initial ? random(0, lifetime) : 0,
      x: random(origin.left - .08, origin.right),
      y: origin.bottom - random(.08, .24),
      rise: random(.17, .36),
      size: random(1.4, 3.3),
      shade: Math.random() < .64 ? "#161316" : "#8b786e",
      phase: random(0, Math.PI * 2),
    };
  }

  const embers = Array.from({ length: lowPower ? 26 : title ? 60 : 48 }, () => spawnEmber(true));
  const smoke = Array.from({ length: lowPower ? 9 : 16 }, () => spawnSmoke(true));
  const soot = Array.from({ length: lowPower ? 12 : 21 }, () => spawnSoot(true));
  const dust = Array.from({ length: lowPower ? 12 : 29 }, () => ({
    x: Math.random(),
    y: Math.random(),
    speed: random(.012, .044),
    size: random(.65, 1.75),
    opacity: random(.11, .33),
  }));

  function renderBackground(delta) {
    back.clearRect(0, 0, width, height);
    for (const [index, existing] of smoke.entries()) {
      let puff = existing;
      puff.age += delta;
      if (puff.age >= puff.lifetime) puff = smoke[index] = spawnSmoke(false);
      const progress = puff.age / puff.lifetime;
      const size = puff.size * width * (.53 + progress * .89);
      back.save();
      back.globalAlpha = .86 * Math.sin(progress * Math.PI) ** .72;
      back.translate((puff.x + origin.wind * progress * 1.6) * width, (puff.y - puff.rise * progress) * height);
      back.rotate(puff.angle + progress * .34);
      back.drawImage(smokeTexture, -size * .63, -size * .40, size * 1.26, size * .8);
      back.restore();
    }

    for (const [index, existing] of soot.entries()) {
      let flake = existing;
      flake.age += delta;
      if (flake.age >= flake.lifetime) flake = soot[index] = spawnSoot(false);
      const progress = flake.age / flake.lifetime;
      const size = flake.size * particleScale;
      const flutter = Math.sin(flake.age * 5 + flake.phase);
      const x = (flake.x + progress * origin.wind * 1.45 + flutter * .006) * width;
      const y = (flake.y - flake.rise * progress) * height;
      back.fillStyle = flake.shade;
      back.globalAlpha = .73 * Math.sin(progress * Math.PI);
      back.fillRect(x, y, size, size * (.48 + Math.abs(flutter) * .52));
    }

    back.fillStyle = "#d4c0aa";
    for (const mote of dust) {
      mote.x = (mote.x - delta * mote.speed + 1) % 1;
      mote.y = (mote.y - delta * mote.speed * .21 + 1) % 1;
      const size = mote.size * particleScale;
      back.globalAlpha = mote.opacity * (.75 + .25 * Math.sin(elapsed * 1.4 + mote.size * 8));
      back.fillRect(mote.x * width, mote.y * height, size * 1.45, size);
    }

    for (const [index, existing] of embers.entries()) {
      let ember = existing;
      ember.age += delta;
      if (ember.age >= ember.lifetime) ember = embers[index] = spawnEmber(false);
      const progress = ember.age / ember.lifetime;
      const x = (ember.x + origin.wind * progress * .55 + Math.sin(ember.age * 1.6 + ember.phase) * .009) * width;
      const y = (ember.y - ember.rise * progress) * height;
      const radius = ember.radius * particleScale;
      const flicker = .62 + .38 * Math.sin(ember.age * 8 + ember.phase);
      back.globalAlpha = flicker * Math.min(1, progress * 6, (1 - progress) * 3.4);
      back.drawImage(emberGlow, x - radius, y - radius, radius * 2, radius * 2);
    }
    back.globalAlpha = 1;
  }

  function renderForeground() {
    if (!flyby && elapsed >= nextFlyby) {
      flyby = {
        start: elapsed,
        duration: random(1.9, 2.7),
        fromRight: Math.random() < .65,
        bottom: random(.70, .95),
        top: random(.27, .49),
        radius: random(14, 24),
        count: Math.random() < .55 ? 1 : 2,
      };
    }
    if (!flyby) return;

    front.clearRect(0, 0, width, height);
    const age = elapsed - flyby.start;
    if (age > flyby.duration + .24) {
      flyby = null;
      nextFlyby = elapsed + random(13, 23);
      return;
    }

    for (let index = 0; index < flyby.count; index++) {
      const progress = (age - index * .24) / flyby.duration;
      if (progress <= 0 || progress >= 1) continue;
      const direction = flyby.fromRight ? -1 : 1;
      const x = ((flyby.fromRight ? 1.10 : -.10) + direction * progress * 1.20) * width;
      const y = (flyby.bottom + (flyby.top - flyby.bottom) * progress + Math.sin(progress * 6) * .033 - index * .09) * height;
      const radius = flyby.radius * particleScale * (1 - index * .27);
      const angle = Math.atan2((flyby.top - flyby.bottom) * height, direction * width);
      front.save();
      front.globalAlpha = .79 * Math.sin(Math.PI * progress);
      front.translate(x, y);
      front.rotate(angle);
      front.drawImage(closeGlow, -radius * 2.05, -radius * .57, radius * 2.85, radius * 1.14);
      front.restore();
    }
  }

  function resize() {
    width = window.innerWidth;
    height = window.innerHeight;
    const density = canvasDensity(Math.max(1, width), 1920, 1.2);
    particleScale = Math.max(.57, Math.min(1.55, width / 1672, height / 820));
    for (const [canvas, ctx] of [[background, back], [foreground, front]]) {
      canvas.width = Math.round(width * density);
      canvas.height = Math.round(height * density);
      ctx.setTransform(density, 0, 0, density, 0, 0);
    }
  }

  function render(time) {
    frame = window.requestAnimationFrame(render);
    if (previousTime !== null && time - previousTime < (lowPower ? 31 : 21)) return;
    const delta = previousTime === null ? 0 : Math.min((time - previousTime) / 1000, .05);
    previousTime = time;
    elapsed += delta;
    renderBackground(delta);
    renderForeground();
  }

  function syncAnimation() {
    const paused = document.hidden || titleScreen?.hidden || !frameVisible || reducedMotion.matches;
    if (!paused) {
      if (frame === null) frame = window.requestAnimationFrame(render);
      return;
    }
    if (frame !== null) window.cancelAnimationFrame(frame);
    frame = null;
    previousTime = null;
    front.clearRect(0, 0, width, height);
    back.clearRect(0, 0, width, height);
  }

  resize();
  syncAnimation();
  window.addEventListener("resize", resize);
  window.addEventListener("sc-frame-visibility", (event) => {
    frameVisible = event.detail;
    syncAnimation();
  });
  document.addEventListener("visibilitychange", syncAnimation);
  reducedMotion.addEventListener("change", syncAnimation);
  if (titleScreen) {
    new MutationObserver(syncAnimation).observe(titleScreen, { attributes: true, attributeFilter: ["hidden"] });
  }
})();
