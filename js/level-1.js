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
import { characters, createLevelPlayer, knifeAction } from "./level-player-art.js";
import { createLevelCombatFX } from "./level-combat-fx.js";
import { playLevelAttack } from "./level-sound.js";
import { aimSpread, followHeading, headingDifference, shotDirection, soften } from "./level-aim.js";
import { movementPace, updateTravel } from "./level-motion.js";
import { createLevelVision, sampleExposure, visionCone } from "./level-vision.js";

const canvas = document.getElementById("level-scene");
const status = document.getElementById("level-status");
const characterButton = document.getElementById("level-character");
const reticle = document.getElementById("level-reticle");
const weaponMarker = document.getElementById("level-weapon-marker");
const context = canvas.getContext("2d", { alpha: false });
const world = { width: 0, groundY: 912, ambientLight: .44, actors: [] };
const characterParam = new URLSearchParams(location.search).get("character");
let characterIndex = Math.max(0, characters.findIndex(character => character.id === characterParam));
const player = {
  character: characters[characterIndex].id, x: 0, y: world.groundY, facing: 1, direction: 0,
  grounded: true, running: false, crouched: false, aiming: false,
  aimAngle: 0, lookHeading: .14, lookTilt: .14, headPitch: 0,
  movePenalty: 0, gait: 0, runBlend: 0, speed: 0, turn: null, attack: null,
};
const playerRadius = 21;
const pointer = { x: 0, y: 0, known: false, moved: false };
const combat = createLevelCombatFX();
const vision = createLevelVision();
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
const movementKeys = new Set(["KeyA", "KeyD", "ShiftLeft", "ShiftRight", "ControlLeft", "ControlRight"]);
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
let cameraX = 0;
let exposure;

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
  paint.globalCompositeOperation = "destination-out";
  const edge = paint.createLinearGradient(0, image.height * .76, 0, image.height);
  edge.addColorStop(0, "transparent");
  edge.addColorStop(1, "black");
  paint.fillStyle = edge;
  paint.fillRect(0, image.height * .76, image.width, image.height * .24);
  return village;
}

function backgroundPanel(image, viewWidth, cameraX, { factor, focus, anchor, y, height }) {
  const scale = height / image.height;
  const width = image.width * scale;
  const offset = Math.max(0, width * focus - viewWidth * anchor) + cameraX * factor;
  return { y, width, height, offset, scale };
}

function drawBackground(image, frame, { y, width, height, offset }, { alternate, animation } = {}) {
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

function cameraLimit() {
  return Math.max(0, world.width - sceneWidth);
}

function cameraTarget() {
  return clamp(player.x - sceneWidth * .46, 0, cameraLimit());
}

function followCamera() {
  const groundTop = sceneHeight * groundScreenY;
  return {
    x: cameraX,
    y: world.groundY - groundTop,
    maxX: cameraLimit(),
    groundTop,
  };
}

function pointerInWorld(bounds = canvas.getBoundingClientRect()) {
  return {
    x: (pointer.x - bounds.left) * sceneWidth / bounds.width + cameraX,
    y: (pointer.y - bounds.top) * sceneHeight / bounds.height + world.groundY - sceneHeight * groundScreenY,
  };
}

function facePointer() {
  if (!pointer.known || player.attack?.kind === "knife") return false;
  const previous = player.facing;
  const dx = pointerInWorld().x - player.x;
  if (Math.abs(dx) > 1.5) player.facing = Math.sign(dx);
  return player.facing !== previous;
}

function updateLook(time, delta) {
  const eyes = artwork.playerArt.eyes(player, time, motionPreference.matches);
  let target = player.facing > 0 ? .14 : Math.PI - .14;
  let tilt = .14;
  if (pointer.known) {
    const mouse = pointerInWorld();
    const dx = mouse.x - eyes.x;
    const dy = mouse.y - eyes.y;
    if (dx * dx + dy * dy > 49) {
      target = Math.atan2(dy, dx);
      tilt = Math.atan2(dy, Math.abs(dx));
    } else {
      target = player.lookHeading;
      tilt = player.lookTilt;
    }
    if (player.aiming) updateAim(mouse, time, delta);
  }
  player.lookHeading = followHeading(player.lookHeading, target, delta);
  // Changing sides mirrors the sprite. Only mouse elevation should tilt the head.
  player.lookTilt = followHeading(player.lookTilt, tilt, delta);
  player.headPitch = clamp(player.lookTilt, -.32, .29);
  return Math.abs(headingDifference(player.lookHeading, target)) > .002 || Math.abs(player.lookTilt - tilt) > .002;
}

function updateAim({ x, y }, time, delta) {
  const muzzle = artwork.playerArt.muzzle(player, time, motionPreference.matches);
  const distance = Math.max(37, (x - muzzle.x) * player.facing);
  const tilt = clamp(Math.atan2(y - muzzle.y, distance), -.88, .78);
  player.aimAngle = followHeading(player.aimAngle, tilt, delta);
}

function drawReticle(time) {
  if (!player.aiming || !pointer.known) return;
  const spread = aimSpread(player.movePenalty);
  reticle.style.setProperty("--gap", `${(6 + spread * 113).toFixed(2)}px`);
  const bounds = canvas.getBoundingClientRect();
  const target = pointerInWorld(bounds);
  const muzzle = artwork.playerArt.muzzle(player, time, motionPreference.matches);
  const distance = Math.max(16, Math.hypot(target.x - muzzle.x, target.y - muzzle.y));
  const aimX = muzzle.x + Math.cos(player.aimAngle) * player.facing * distance;
  const aimY = muzzle.y + Math.sin(player.aimAngle) * distance;
  const px = bounds.left + (aimX - cameraX) * bounds.width / sceneWidth;
  const py = bounds.top + (aimY - (world.groundY - sceneHeight * groundScreenY)) * bounds.height / sceneHeight;
  const difference = Math.hypot(px - pointer.x, py - pointer.y);
  weaponMarker.style.opacity = String(clamp((difference - 6) / 24, 0, .87));
  weaponMarker.style.transform = `translate(${px}px, ${py}px)`;
}

function draw(time, delta) {
  if (!artwork || !pixelScale) return;
  const { far, near, nearAnimation, sky, weather, lighting, playerArt } = artwork;
  const { x: cameraX, y: cameraY, maxX: maxCameraX, groundTop } = followCamera();
  const distantTop = -cameraY * depth.far;
  const nearPanel = backgroundPanel(near, sceneWidth, cameraX, { factor: depth.near, focus: .61, anchor: .68,
    y: groundTop - sceneHeight * .935, height: sceneHeight * .76 });
  const frame = { width: sceneWidth, height: sceneHeight, cameraX, cameraY, groundTop,
    time, delta, pixelScale, nearPanel, worldWidth: world.width, reduceMotion: motionPreference.matches };
  const lights = lighting.collect(frame);
  const eyes = playerArt.eyes(player, time, frame.reduceMotion);
  const eyeX = eyes.x - cameraX;
  const eyeY = eyes.y - cameraY;
  const light = sampleExposure(eyeX, eyeY, lights, world.ambientLight);
  exposure = exposure === undefined || frame.reduceMotion ? light : soften(exposure, light, 4.7, delta);
  const cone = visionCone(eyeX, eyeY, player.lookHeading, exposure);
  vision.prepare(frame, cone, player.x - cameraX, groundTop - 57, world.actors.length > 0);
  context.setTransform(pixelScale, 0, 0, pixelScale, 0, 0);
  const farPanel = backgroundPanel(far, sceneWidth, cameraX, { factor: depth.far, focus: .83, anchor: .74,
    y: distantTop, height: sceneHeight - distantTop });
  drawBackground(far, frame, farPanel, { alternate: sky.reflection });
  sky.clouds(context, frame);
  drawBackground(near, frame, nearPanel, { animation: nearAnimation });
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
  vision.drawActors(context, frame, world.actors);
  playerArt.draw(context, player, frame, lights);
  combat.draw(context, frame);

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
  vision.darken(context, frame);
  sky.vignette(context, frame);
  drawReticle(time);
}

function resize() {
  const width = canvas.clientWidth;
  const height = canvas.clientHeight;
  if (!width || !height) return;
  const dpi = Math.min(window.devicePixelRatio || 1, 2);
  const scale = Math.max(height / 724, width / 2400);
  const firstLayout = sceneWidth === undefined;
  if (firstLayout) player.x = Math.min(670, width / scale * .46);
  canvas.width = Math.round(width * dpi);
  canvas.height = Math.round(height * dpi);
  sceneWidth = width / scale;
  sceneHeight = height / scale;
  pixelScale = scale * dpi;
  cameraX = firstLayout ? cameraTarget() : clamp(cameraX, 0, cameraLimit());
  draw(performance.now() / 1000, 0);
  requestFrame();
}

function movePlayer(elapsed, facingChanged) {
  const action = player.attack;
  const planted = action?.kind === "knife";
  const direction = planted ? 0 : Number(held.has("KeyD")) - Number(held.has("KeyA"));
  player.crouched = !planted && (held.has("ControlLeft") || held.has("ControlRight"));
  player.running = Boolean(direction && !player.crouched && !player.aiming && !action
    && (held.has("ShiftLeft") || held.has("ShiftRight")));
  const pace = player.crouched ? movementPace.crouch : player.aiming ? movementPace.aim
    : player.running ? movementPace.run : movementPace.walk;
  if (planted) {
    player.speed = 0;
    player.turn = null;
  } else {
    updateTravel(player, direction, pace, facingChanged, elapsed);
  }
  const proposedX = player.x + player.speed * elapsed;
  const x = clamp(proposedX, playerRadius, world.width - playerRadius);
  const distance = Math.abs(x - player.x);
  const stepSide = Math.sign(player.speed);
  player.x = x;
  if (x !== proposedX) {
    player.speed = 0;
    player.turn = null;
  }
  player.direction = distance > .001 ? stepSide : x === proposedX ? direction : 0;
  if (!pointer.known && player.direction && !action) player.facing = player.direction;
  if (elapsed > 0) {
    const referencePace = player.crouched ? movementPace.crouch : movementPace.aim;
    const penalty = clamp(distance / (elapsed * referencePace), 0, 1) * (player.crouched ? .4 : 1);
    player.movePenalty = soften(player.movePenalty, penalty, penalty > player.movePenalty ? 17 : 12, elapsed);
  }
  player.runBlend = soften(player.runBlend, Number(player.running), 12, elapsed);
  const stepLength = player.crouched ? 88 : player.aiming ? 115 : 127 + player.runBlend * 48;
  if (!player.turn) player.gait = (player.gait + distance / stepLength) % 1;

  if (action) {
    const previous = action.age;
    action.age += elapsed;
    if (planted && previous < action.cue && action.age >= action.cue) playLevelAttack("knife");
    if (action.age >= action.duration) {
      player.attack = null;
      characterButton.disabled = false;
    }
  }
  combat.step(elapsed);
}

function animate(now) {
  frameId = null;
  const elapsed = previousFrame === undefined ? 0 : Math.min((now - previousFrame) / 1000, .05);
  const facingChanged = facePointer();
  movePlayer(elapsed, facingChanged && pointer.moved);
  pointer.moved = false;
  const target = cameraTarget();
  const movingCamera = Math.abs(target - cameraX) > .12;
  cameraX = movingCamera && !motionPreference.matches ? soften(cameraX, target, 5.6, elapsed) : target;
  const seconds = now / 1000;
  const looking = updateLook(seconds, elapsed);
  draw(seconds, elapsed);
  if (!motionPreference.matches || held.size || player.speed || player.turn || player.attack || combat.active || player.aiming || looking) {
    previousFrame = now;
    requestFrame();
  } else {
    previousFrame = undefined;
  }
}

function requestFrame() {
  if (frameId === null && pixelScale && !document.hidden) frameId = requestAnimationFrame(animate);
}

function setAiming(active) {
  if (active && !player.aiming && !player.attack) {
    player.aimAngle = 0;
  }
  player.aiming = active;
  reticle.hidden = !active;
  weaponMarker.hidden = !active;
  canvas.classList.toggle("is-aiming", active);
  requestFrame();
}

function trackPointer(event) {
  pointer.moved ||= !pointer.known || Math.abs(event.clientX - pointer.x) > .5;
  pointer.x = event.clientX;
  pointer.y = event.clientY;
  pointer.known = true;
  reticle.style.transform = `translate(${pointer.x}px, ${pointer.y}px)`;
  requestFrame();
}

function attack() {
  if (player.attack) return;
  if (!player.aiming) {
    facePointer();
    player.attack = { kind: "knife", age: 0, ...knifeAction };
    player.speed = 0;
    player.turn = null;
    characterButton.disabled = true;
    requestFrame();
    return;
  }
  const muzzle = artwork.playerArt.muzzle(player, performance.now() / 1000, motionPreference.matches);
  const angle = player.aimAngle;
  player.attack = { kind: "fire", age: 0, duration: .27, angle };
  const shot = shotDirection(angle, aimSpread(player.movePenalty));
  combat.fire(muzzle, player.facing, shot, world.groundY, angle);
  playLevelAttack("fire");
  requestFrame();
}

function resetInput() {
  held.clear();
  player.direction = 0;
  player.running = false;
  player.crouched = false;
  player.speed = 0;
  player.turn = null;
  setAiming(false);
}

function setCharacter() {
  const { id, name, role } = characters[characterIndex];
  player.character = id;
  player.gait = 0;
  player.attack = null;
  combat.clear();
  characterButton.querySelector("span").textContent = role;
  characterButton.title = `${name} · Trocar personagem de teste`;
  characterButton.setAttribute("aria-label", `Trocar personagem de teste. Atual: ${name}, ${role}`);
  requestFrame();
}

function bindControls() {
  characterButton.addEventListener("click", () => {
    if (player.attack && player.attack.kind !== "fire") return;
    characterIndex = (characterIndex + 1) % characters.length;
    setCharacter();
    canvas.focus({ preventScroll: true });
  });
  characterButton.disabled = false;
  setCharacter();

  window.addEventListener("keydown", (event) => {
    const { code } = event;
    if (event.target.closest?.("button, a, input, select, textarea") && !event.ctrlKey && !event.shiftKey) return;
    if (event.metaKey || event.altKey) return;
    if (event.ctrlKey || (event.shiftKey && code !== "Tab")) event.preventDefault();
    if (!movementKeys.has(code)) return;
    event.preventDefault();
    held.add(code);
    requestFrame();
  });
  window.addEventListener("keyup", (event) => {
    if (held.delete(event.code)) requestFrame();
  });
  canvas.addEventListener("pointerdown", (event) => {
    if (event.pointerType === "mouse" && event.button === 2) canvas.setPointerCapture(event.pointerId);
  });
  // Mouse events report each individual press even when both buttons are held at once.
  canvas.addEventListener("mousedown", (event) => {
    if (event.button !== 0 && event.button !== 2) return;
    canvas.focus({ preventScroll: true });
    trackPointer(event);
    if (event.button === 2) {
      if (!player.attack || player.attack.kind === "fire") setAiming(true);
    }
    else attack();
    event.preventDefault();
  });
  window.addEventListener("pointermove", (event) => {
    trackPointer(event);
    if (!(event.buttons & 2) && player.aiming) setAiming(false);
  });
  function releaseAim(event) {
    if (player.aiming && (event.button === 2 || !(event.buttons & 2))) setAiming(false);
  }
  window.addEventListener("mouseup", releaseAim, true);
  window.addEventListener("pointerup", releaseAim, true);
  canvas.addEventListener("lostpointercapture", releaseAim);
  window.addEventListener("pointercancel", resetInput);
  document.getElementById("level").addEventListener("contextmenu", event => event.preventDefault());
  window.addEventListener("blur", resetInput);
  motionPreference.addEventListener("change", requestFrame);
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) {
      resetInput();
      if (frameId !== null) cancelAnimationFrame(frameId);
      frameId = null;
      previousFrame = undefined;
    } else {
      requestFrame();
    }
  });
}

async function start() {
  const [playerArt, far, near, atlas, dividerAtlas, ...images] = await Promise.all([
    createLevelPlayer(loadImage),
    ...[farArt, nearArt, foregroundArt, dividerArt, ...gameplayParts.map(({ src }) => src)].map(loadImage),
  ]);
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
    gameplay: gameplay.toReversed(), dividers, lighting, weather: createLevelWeather(), sky: createLevelSky(farNight), playerArt };
  new ResizeObserver(resize).observe(canvas);
  resize();
  status.hidden = true;
  canvas.classList.add("level-scene-ready");
  bindControls();
}

start().catch(() => { status.textContent = "Não foi possível carregar o cenário."; });
