import farArt from "../src/levels/level-1/level-1-bg.png";
import nearArt from "../src/levels/level-1/level-1-near-bg.png";
import foregroundArt from "../src/levels/level-1/level-1-foreground.png";
import dividerArt from "../src/levels/level-1/level-1-div.png";
import partOneArt from "../src/levels/level-1/level-1-level-part-1.png";
import partTwoArt from "../src/levels/level-1/level-1-level-part-2.png";
import partThreeArt from "../src/levels/level-1/level-1-level-part-3.png";
import partFourArt from "../src/levels/level-1/level-1-level-part-4.png";
import { createLevelLighting } from "./level-lighting.js";
import { createLevelSky } from "./level-sky.js";
import { createLevelWeather } from "./level-weather.js";
import { createLevelWind } from "./level-wind.js";

const canvas = document.getElementById("level-scene");
const status = document.getElementById("level-status");
const context = canvas.getContext("2d", { alpha: false });
const world = { width: 0, groundY: 912 };
const playerSize = 36;
const player = { x: 0, y: world.groundY - playerSize / 2, size: playerSize, speed: 465, velocityY: 0, grounded: true };
const gravity = 1850;
const jumpSpeed = 740;
const groundScreenY = .88;
const depth = { far: .125, near: .5, gameplay: 1, foreground: 1.2 };
const groundColor = "#17171d";
const motionPreference = window.matchMedia("(prefers-reduced-motion: reduce)");
const wind = createLevelWind();
const firstPartScale = .8;
const firstPartTop = world.groundY - 698 * firstPartScale;
const secondPartScale = .88;
const secondPartX = 1889 * firstPartScale;
const secondPartTop = firstPartTop + 198 * firstPartScale - 151 * secondPartScale;
const thirdPartScale = .84;
const thirdPartSourceX = 319;
const thirdPartX = secondPartX + 2144 * secondPartScale;
const thirdPartTop = secondPartTop + 315 * secondPartScale - 350 * thirdPartScale;
const fourthPartScale = .94;
const gameplayParts = [
  { src: partOneArt, scale: firstPartScale, x: 0, y: firstPartTop },
  { src: partTwoArt, scale: secondPartScale, x: secondPartX, y: secondPartTop },
  // The shared arch is already visible in part two. Continue from its right pier.
  { src: partThreeArt, scale: thirdPartScale, sourceX: thirdPartSourceX, x: thirdPartX, y: thirdPartTop },
  { src: partFourArt, scale: fourthPartScale, x: thirdPartX + (1875 - thirdPartSourceX) * thirdPartScale,
    y: thirdPartTop + 398 * thirdPartScale - 418 * fourthPartScale },
];
const dividerPlacements = [
  { crop: [1348, 19, 285, 692], centerX: 140, seamX: 1903 * firstPartScale, scale: 1 },
  { crop: [1631, 65, 254, 648], centerX: 78, seamX: secondPartX + 2160 * secondPartScale, scale: .65 },
  { crop: [1893, 0, 279, 714], centerX: 219, seamX: thirdPartX + (1904 - thirdPartSourceX) * thirdPartScale,
    scale: .91, mirrored: true },
];
const movementKeys = new Set(["w", "a", "d"]);
const held = new Set();

// Rectangles in the supplied atlas. The outlines separate assets whose rectangles overlap.
const frames = {
  tree: [0, 0, 910, 712, [[0, 0], [910, 0], [910, 120], [767, 135], [672, 196], [471, 187], [350, 231], [330, 334], [270, 402], [270, 543], [303, 570], [450, 674], [450, 712], [0, 712]]],
  wall: [714, 0, 565, 313, [[922, 0], [1279, 0], [1279, 313], [714, 313], [714, 249], [768, 191], [809, 144], [888, 145], [923, 107]]],
  wheel: [345, 221, 346, 142],
  stones: [273, 369, 416, 184],
  graves: [689, 312, 576, 242],
  gate: [1282, 0, 438, 314],
  banner: [1720, 0, 278, 372],
  lantern: [1998, 0, 174, 372],
  wagon: [1271, 320, 583, 229, [[1271, 320], [1694, 320], [1694, 369], [1846, 401], [1854, 549], [1271, 549]]],
  barrel: [1854, 376, 318, 190],
  shrub: [447, 557, 369, 153],
  rockyGrass: [824, 552, 776, 158],
  weeds: [1602, 551, 570, 159, [[1602, 551], [1853, 551], [1853, 572], [2172, 572], [2172, 710], [1602, 710]]],
};

const foreground = [
  ["stones", 235, .72], ["lantern", 430, .75],
  ["weeds", 760, .78], ["gate", 1078, .73], ["shrub", 1404, .82],
  ["banner", 1760, .83], ["wagon", 1960, .76], ["wheel", 2350, .63],
  ["rockyGrass", 2540, .86], ["wall", 3020, .79], ["weeds", 3420, .81],
  ["graves", 3680, .8], ["lantern", 4170, .82], ["barrel", 4240, .76],
  ["wall", 4630, .8], ["shrub", 5005, .76], ["gate", 5330, .76],
  ["rockyGrass", 5615, .71], ["banner", 6000, .74], ["weeds", 6270, .81],
];

// Silhouettes traced against the original 2172 × 724 village image.
const villageSkyline = [
  [0, 460], [83, 442], [104, 421], [153, 381], [200, 342], [244, 311], [256, 313],
  [332, 350], [430, 402], [445, 405], [445, 376], [484, 372], [535, 396], [537, 448],
  [622, 461], [693, 444], [748, 426], [852, 417], [853, 402], [867, 403], [876, 414],
  [943, 409], [951, 401], [958, 409], [983, 461], [1022, 469], [1045, 437], [1082, 375],
  [1102, 349], [1122, 366], [1123, 307], [1131, 302], [1138, 286], [1141, 279], [1146, 281],
  [1153, 302], [1162, 313], [1163, 371], [1177, 376], [1182, 363], [1189, 365], [1193, 378],
  [1225, 383], [1243, 363], [1262, 351], [1262, 233], [1272, 225], [1281, 190], [1287, 168],
  [1292, 151], [1298, 150], [1303, 166], [1341, 176], [1345, 174], [1361, 182], [1368, 175],
  [1377, 180], [1380, 205], [1399, 220], [1404, 310], [1474, 259], [1476, 239], [1482, 238],
  [1487, 253], [1555, 321], [1566, 320], [1569, 306], [1577, 304], [1581, 334], [1586, 380],
  [1624, 396], [1684, 410], [1726, 383], [1828, 330], [1834, 309], [1907, 271], [1983, 232],
  [2045, 205], [2045, 163], [2040, 159], [2043, 144], [2061, 126], [2084, 119], [2111, 126],
  [2124, 139], [2131, 164], [2132, 174], [2172, 152],
];

const villageTrees = [
  [[24, 490], [25, 389], [37, 310], [48, 256], [43, 199], [16, 136], [0, 113], [0, 96],
    [30, 143], [54, 186], [56, 146], [34, 89], [34, 48], [25, 0], [31, 0], [46, 47],
    [46, 86], [60, 116], [77, 144], [93, 96], [105, 73], [134, 26], [148, 0], [158, 0],
    [148, 27], [114, 78], [100, 116], [82, 174], [75, 240], [64, 270], [57, 308], [49, 380], [49, 490]],
  [[56, 448], [65, 377], [77, 309], [89, 270], [129, 193], [166, 155], [214, 136], [256, 112],
    [291, 102], [322, 100], [377, 84], [384, 87], [335, 104], [292, 108], [258, 118], [210, 147],
    [174, 170], [148, 192], [112, 244], [101, 278], [92, 319], [86, 372], [76, 447]],
  [[669, 479], [673, 419], [655, 382], [643, 343], [638, 304], [622, 279], [627, 275], [650, 303],
    [662, 331], [669, 309], [680, 281], [695, 255], [716, 228], [730, 217], [723, 228], [702, 253],
    [686, 284], [676, 328], [675, 360], [686, 387], [701, 362], [727, 333], [759, 307], [798, 296],
    [824, 295], [817, 300], [792, 301], [760, 314], [741, 332], [718, 360], [701, 386], [686, 423], [682, 479]],
];

let artwork;
let sceneWidth;
let sceneHeight;
let pixelScale;
let frameId = null;
let previousFrame;

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

async function loadImage(src) {
  const image = new Image();
  image.src = src;
  await image.decode();
  return image;
}

function findSpriteBase(paint, width, height) {
  const pixels = paint.getImageData(0, 0, width, height).data;
  const minimum = Math.max(2, Math.ceil(width * .02));
  for (let row = height - 1; row >= 0; row--) {
    let solid = 0;
    for (let col = 0; col < width; col++) {
      if (pixels[(row * width + col) * 4 + 3] >= 64 && ++solid >= minimum) return row + 1;
    }
  }
  return height;
}

function cutSprite(atlas, [x, y, width, height, outline], mirrored = false) {
  const sprite = document.createElement("canvas");
  sprite.width = width;
  sprite.height = height;
  const paint = sprite.getContext("2d");
  if (mirrored) {
    paint.translate(width, 0);
    paint.scale(-1, 1);
  }
  if (outline) {
    paint.beginPath();
    paint.moveTo(outline[0][0] - x, outline[0][1] - y);
    for (const [pointX, pointY] of outline.slice(1)) paint.lineTo(pointX - x, pointY - y);
    paint.closePath();
    paint.clip();
  }
  paint.drawImage(atlas, x, y, width, height, 0, 0, width, height);
  return { image: sprite, base: findSpriteBase(paint, width, height) };
}

function cutVillageSky(image) {
  const village = document.createElement("canvas");
  village.width = image.width;
  village.height = image.height;
  const paint = village.getContext("2d");
  const silhouette = [...villageSkyline, [image.width, image.height], [0, image.height]];
  for (const [[x, y], ...points] of [silhouette, ...villageTrees]) {
    paint.beginPath();
    paint.moveTo(x, y);
    for (const [pointX, pointY] of points) paint.lineTo(pointX, pointY);
    paint.fill();
  }
  paint.globalCompositeOperation = "source-in";
  paint.drawImage(image, 0, 0);
  return village;
}

function drawBackground(image, frame, { factor, focus, anchor, y, height, alternate, animation }) {
  const width = height * image.width / image.height;
  const offset = Math.max(0, width * focus - frame.width * anchor) + frame.cameraX * factor;
  // Alternate the reflected panels so their edges meet as the camera travels.
  for (let panel = Math.floor(offset / width); panel * width < offset + frame.width; panel++) {
    const x = panel * width - offset;
    const mirrored = panel % 2 !== 0;
    if (mirrored) {
      context.save();
      context.translate(x + width, 0);
      context.scale(-1, 1);
    }
    const left = mirrored ? 0 : x;
    if (animation) {
      wind.draw(context, animation, 0, left, y, width, height, frame.time, frame.reduceMotion);
    } else {
      context.drawImage(panel !== 0 && alternate ? alternate : image, left, y, width, height);
    }
    if (mirrored) context.restore();
  }
}

function drawTransitionTrees(frame, maxCameraX, bleed) {
  const { image, base, animation } = artwork.sprites.tree;
  const scale = (sceneHeight + bleed * 2) / base;
  const width = image.width * scale;
  const height = image.height * scale;
  const left = -frame.cameraX * depth.foreground;
  const right = sceneWidth + (maxCameraX - frame.cameraX) * depth.foreground;
  if (left + width > 0) wind.draw(context, animation, 0, left, -bleed, width, height, frame.time, frame.reduceMotion);
  if (right - width < sceneWidth) {
    context.save();
    context.translate(right, 0);
    context.scale(-1, 1);
    wind.draw(context, animation, 0, 0, -bleed, width, height, frame.time, frame.reduceMotion);
    context.restore();
  }
}

function drawPlayer(frame, lights) {
  const x = player.x - frame.cameraX;
  const y = player.y - frame.cameraY;
  const radius = player.size / 2;
  const altitude = Math.max(0, frame.groundTop - y - radius);
  let glow = 0;
  let away = 0;
  for (const light of lights) {
    if (light.layer !== "gameplay" && light.layer !== "divider") continue;
    const distance = Math.hypot(light.x - x, light.y - y);
    const strength = Math.max(0, 1 - distance / light.radius) * light.intensity;
    if (strength > glow) {
      glow = strength;
      away = Math.sign(x - light.x) * 9 * strength;
    }
  }

  context.save();
  context.translate(x + away, frame.groundTop + 1);
  context.scale(1, .22);
  const spread = 30 + altitude * .075;
  const shadow = context.createRadialGradient(0, 0, 3, 0, 0, spread);
  shadow.addColorStop(0, `rgba(5,5,9,${.61 / (1 + altitude * .035)})`);
  shadow.addColorStop(1, "transparent");
  context.fillStyle = shadow;
  context.fillRect(-spread, -spread, spread * 2, spread * 2);
  context.restore();

  const marker = context.createLinearGradient(x, y - radius, x, y + radius);
  marker.addColorStop(0, glow > .17 ? "#f2d0a2" : "#d2c4b2");
  marker.addColorStop(1, glow > .17 ? "#ad7854" : "#8d827c");
  context.fillStyle = marker;
  context.fillRect(x - radius, y - radius, player.size, player.size);
  context.strokeStyle = "#19141a";
  context.lineWidth = 1;
  context.strokeRect(x - radius, y - radius, player.size, player.size);
}

function draw(time, delta) {
  if (!artwork || !pixelScale) return;
  const { far, near, nearAnimation, sky, weather, lighting } = artwork;
  const maxCameraX = world.width - sceneWidth;
  const cameraX = clamp(player.x - sceneWidth * .46, 0, maxCameraX);
  const groundTop = sceneHeight * groundScreenY;
  const cameraY = world.groundY - groundTop;
  const distantTop = -cameraY * depth.far;
  const villageHeight = sceneHeight * .89;
  const frame = { width: sceneWidth, height: sceneHeight, cameraX, cameraY, groundTop,
    time, delta, pixelScale, worldWidth: world.width, reduceMotion: motionPreference.matches };
  const lights = lighting.collect(frame);
  context.setTransform(pixelScale, 0, 0, pixelScale, 0, 0);
  drawBackground(far, frame, { factor: depth.far, focus: .83, anchor: .74,
    y: distantTop, height: sceneHeight - distantTop, alternate: sky.reflection });
  sky.clouds(context, frame);
  drawBackground(near, frame, { factor: depth.near, focus: .61, anchor: .68,
    y: groundTop - villageHeight, height: villageHeight, animation: nearAnimation });
  lighting.glow(context, frame, lights, "near");
  weather.behind(context, frame);

  context.save();
  context.translate(-cameraX * depth.gameplay, -cameraY * depth.gameplay);
  context.fillStyle = groundColor;
  context.fillRect(0, world.groundY, world.width, sceneHeight);
  for (const { animation, sourceX, x, y, width, height } of artwork.gameplay) {
    if (x < cameraX + sceneWidth && x + width > cameraX) {
      wind.draw(context, animation, sourceX, x, y, width, height, time, frame.reduceMotion);
    }
  }
  context.restore();
  lighting.shade(context, frame, lights);
  lighting.glow(context, frame, lights, "gameplay");
  weather.ground(context, frame, lights);
  drawPlayer(frame, lights);

  context.save();
  context.translate(-cameraX, -cameraY);
  for (const { animation, x, y, width, height } of artwork.dividers) {
    if (x < cameraX + sceneWidth && x + width > cameraX) {
      wind.draw(context, animation, 0, x, y, width, height, time, frame.reduceMotion);
    }
  }
  context.restore();
  lighting.glow(context, frame, lights, "divider");

  const bleed = 4;
  for (const [name, x, scale] of foreground) {
    const { image, base, animation } = artwork.sprites[name];
    const width = image.width * scale;
    const left = x - cameraX * depth.foreground;
    const top = sceneHeight + bleed - base * scale;
    if (left < sceneWidth && left + width > 0) {
      wind.draw(context, animation, 0, left, top, width, image.height * scale, time, frame.reduceMotion);
    }
  }
  drawTransitionTrees(frame, maxCameraX, bleed);
  lighting.glow(context, frame, lights, "foreground");
  weather.foreground(context, frame);
  sky.vignette(context, frame);
}

function resize() {
  const width = canvas.clientWidth;
  const height = canvas.clientHeight;
  if (!width || !height) return;
  const dpi = Math.min(window.devicePixelRatio || 1, 2);
  const scale = Math.max(height / 724, width / 2400);
  if (sceneWidth === undefined) player.x = Math.min(670, width / scale * .46);
  canvas.width = Math.round(width * dpi);
  canvas.height = Math.round(height * dpi);
  sceneWidth = width / scale;
  sceneHeight = height / scale;
  pixelScale = scale * dpi;
  draw(performance.now() / 1000, 0);
  requestFrame();
}

function movePlayer(elapsed) {
  const radius = player.size / 2;
  const direction = Number(held.has("d")) - Number(held.has("a"));
  player.x = clamp(player.x + direction * player.speed * elapsed, radius, world.width - radius);

  const floor = world.groundY - radius;
  const targetY = player.y + player.velocityY * elapsed + gravity * elapsed ** 2 / 2;
  player.y = Math.min(targetY, floor);
  player.grounded = targetY >= floor;
  player.velocityY = player.grounded ? 0 : player.velocityY + gravity * elapsed;
}

function animate(now) {
  frameId = null;
  const elapsed = previousFrame === undefined ? 0 : Math.min((now - previousFrame) / 1000, .05);
  if (elapsed > 0 && (held.size || !player.grounded)) movePlayer(elapsed);
  draw(now / 1000, elapsed);
  if (!motionPreference.matches || held.size || !player.grounded) {
    previousFrame = now;
    requestFrame();
  } else {
    previousFrame = undefined;
  }
}

function requestFrame() {
  if (frameId === null && pixelScale && !document.hidden) frameId = requestAnimationFrame(animate);
}

async function start() {
  const [far, near, atlas, dividerAtlas, ...images] = await Promise.all([
    farArt, nearArt, foregroundArt, dividerArt, ...gameplayParts.map(({ src }) => src),
  ].map(loadImage));
  const sprites = Object.fromEntries(Object.entries(frames).map(([name, bounds]) => [name, cutSprite(atlas, bounds)]));
  const gameplay = gameplayParts.map(({ scale, sourceX = 0, x, y }, index) => {
    const image = images[index];
    const sourceWidth = image.width - sourceX;
    return { image, sourceX, sourceWidth, x, y, width: sourceWidth * scale, height: image.height * scale };
  });
  world.width = Math.ceil(Math.max(...gameplay.map(({ x, width }) => x + width)));
  const dividers = dividerPlacements.map(({ crop, scale, seamX, centerX, mirrored }) => {
    const { image, base } = cutSprite(dividerAtlas, crop, mirrored);
    const anchorX = mirrored ? image.width - centerX : centerX;
    return {
      image, x: seamX - anchorX * scale, y: world.groundY + 94 - base * scale,
      width: image.width * scale, height: image.height * scale,
    };
  });
  const lighting = createLevelLighting(gameplay, dividers, foreground, sprites);
  const farNight = lighting.grade(far, "far");
  const nearNight = lighting.grade(cutVillageSky(near), "near");
  for (const [name, sprite] of Object.entries(sprites)) {
    sprite.image = lighting.grade(sprite.image, "foreground");
    sprite.animation = wind.create(sprite.image, "foreground", name);
  }
  gameplay.forEach((piece, i) => {
    piece.animation = wind.create(lighting.grade(piece.image, "gameplay"), "gameplay", i + 1);
  });
  dividers.forEach((piece, i) => {
    piece.animation = wind.create(lighting.grade(piece.image, "divider"), "divider", i);
  });
  artwork = { far: farNight, near: nearNight, nearAnimation: wind.create(nearNight, "near"), sprites,
    gameplay: gameplay.toReversed(), dividers, lighting, weather: createLevelWeather(), sky: createLevelSky(farNight) };
  new ResizeObserver(resize).observe(canvas);
  resize();
  status.hidden = true;
  canvas.classList.add("level-scene-ready");

  window.addEventListener("keydown", (event) => {
    const key = event.key.toLowerCase();
    if (!movementKeys.has(key) || event.ctrlKey || event.metaKey || event.altKey) return;
    event.preventDefault();
    if (key === "w") {
      if (event.repeat || !player.grounded) return;
      player.velocityY = -jumpSpeed;
      player.grounded = false;
    } else {
      held.add(key);
    }
    requestFrame();
  });
  window.addEventListener("keyup", (event) => held.delete(event.key.toLowerCase()));
  window.addEventListener("blur", () => held.clear());
  motionPreference.addEventListener("change", requestFrame);
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) {
      held.clear();
      if (frameId !== null) cancelAnimationFrame(frameId);
      frameId = null;
      previousFrame = undefined;
    } else {
      requestFrame();
    }
  });
}

start().catch(() => { status.textContent = "Não foi possível carregar o cenário."; });
