import farArt from "../src/levels/level-1/level-1-bg.jpg";
import nearArt from "../src/levels/level-1/level-1-near-bg.jpg";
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
import { characters, createLevelPlayer, grenadeThrow, meleeActionFor, playerImageSources,
  reloadAction } from "./level-player-art.js";
import { createLevelCombatFX } from "./level-combat-fx.js";
import { createLevelVitalsEffects } from "./level-vitals-effects.js";
import { playLevelSound, updateLevelBreathing, updateLevelRain } from "./level-sound.js";
import { aimDrawTime, aimSpread, flashlightAimLimits, followBody, followHeading, headingDifference, isGroundMeleeAngle, shortAimLimits,
  shotAccuracyRecovery, shotDirection, shotInterval, shotTravel, soften, worldAimHeading } from "./level-aim.js";
import { canAct, movementPace, rollPace, stancePace, updateTravel, walkStrideLength } from "./level-motion.js";
import { createLevelVision, sampleExposure, visionCone } from "./level-vision.js";
import { createLevelHud } from "./level-hud.js";
import { equipmentSlot, inventoryCatalog, isUsableItem } from "../shared/starting-kit.js";
import { findInventorySpace, inventoryLayout } from "../shared/inventory-layout.js";
import { assignWeaponShortcut, consumeItem, createSurvivalState, cycleConsumable, equipItem, equipShortcut,
  equippedConsumable, reloadWeapon, replaceInventory, setStaminaEffortBlocked, spendStamina, updateStamina } from "./level-survival.js";
import { createLevelSigns, drawLevelSigns, signImageSources } from "./level-signs.js";
import { createInventoryCase } from "./inventory-case.js";
import { createLevelGrenades, drawGrenadePreview, planGrenade } from "./level-grenades.js";
import { bindLevelCaseDrag } from "./level-case.js";
import { createLevelDoor } from "./level-door.js";
import { createInteriorArt, interiorImageSources } from "./level-interior.js";
import { createLevelMission } from "./level-mission.js";
import { createLevelNet, openLevelSession } from "./level-net.js";
import { createRemoteCrew } from "./level-remote.js";
import { createLevelRadio } from "./level-radio.js";
import { abilityPose, beginHelp, beginRoll, escapeGrapple, rollStaminaCost, stepAbilities, stepRadio } from "./level-abilities.js";
import { advanceClimb, attachElevation, climbInput, interiorFloor, settleElevation, walkElevation } from "../shared/level-elevation.js";
import { villageParts } from "../shared/level-layout.js";
import { clipElevationOcclusion } from "./level-occlusion.js";
import { createLevelEnemies } from "./level-enemies.js";
import { doorUnlockKey, LEVEL_BASE_Y } from "../shared/level-net.js";
import { canvasDensity, lowPower } from "./render-budget.js";
import { createLevelGame, createTravelBody } from "./level-game.js";

const canvas = document.getElementById("level-scene");
const status = document.getElementById("level-status");
const helpPrompt = document.getElementById("level-help-prompt");
const characterButton = document.getElementById("level-character");
const reticle = document.getElementById("level-reticle");
const weaponMarker = document.getElementById("level-weapon-marker");
const hud = createLevelHud(document.getElementById("level-hud"));
const vitalsEffects = createLevelVitalsEffects();
const voice = window.SCVoice;
const radioHud = createLevelRadio(document.getElementById("level-radio"), voice);
const inventoryCase = document.getElementById("level-inventory");
const caseDrag = bindLevelCaseDrag(inventoryCase);
const dialogButtons = document.querySelectorAll(".level-actions button:is([data-audio-options], [aria-haspopup=dialog])");
const dialogs = [...document.querySelectorAll("dialog.game-dialog")];
const hasOpenDialog = () => dialogs.some(dialog => dialog.open);
const completeTraversal = createLevelMission(document.getElementById("level"), () => net.world("mission.traversal"));
const world = { width: 0, groundY: LEVEL_BASE_Y, ambientLight: .44, actors: [] };
const params = new URLSearchParams(location.search);
const session = openLevelSession();
// Dentro de uma sala, o personagem é o escolhido no lobby (não o do parâmetro de teste).
const characterParam = session?.me.character ?? params.get("character");
let frameVisible = !params.has("preload");
let characterIndex = Math.max(0, characters.findIndex(character => character.id === characterParam));
const player = {
  character: characters[characterIndex].id, x: 0, y: world.groundY, facing: 1, direction: 0,
  grounded: true, running: false, crouched: false, aiming: false, flashlight: false,
  weaponHeading: .14, aimAge: 0, lookHeading: .14, lookTilt: .14, headPitch: 0,
  targetFacing: 1, bodyTurn: null, aimSlowdown: 0, crouchSlowdown: 0,
  movePenalty: 0, shotRecovery: 0, gait: .24, runBlend: 0, speed: 0, turn: null, attack: null,
  survival: createSurvivalState(characters[characterIndex].id),
  preparingGrenade: null, grenadeRaisedAt: null,
};
const roundTo = (value, places = 0) => Math.round(value * 10 ** places) / 10 ** places;

function toast(message) {
  const note = document.createElement("p");
  note.setAttribute("role", "status");
  note.textContent = message;
  note.style.cssText = "position:fixed;left:50%;bottom:2.2rem;z-index:30;margin:0;padding:.5rem 1.1rem;"
    + "transform:translateX(-50%);color:#ead6c3;background:#120b0ee6;border:1px solid #a3887099;"
    + "font:15px/1.2 Georgia,serif;pointer-events:none;transition:opacity .4s;";
  document.body.append(note);
  setTimeout(() => { note.style.opacity = "0"; }, 2600);
  setTimeout(() => note.remove(), 3100);
}

// Fase compartilhada: os outros jogadores da sala, o estado de mundo e o relógio comum.
let crew = null;
let inventoryVersion = 0;
const net = createLevelNet(session, {
  capture: () => ({
    x: roundTo(player.x, 1), v: Math.round(player.speed),
    y: roundTo(player.y, 1), g: player.grounded, b: Boolean(player.blocked),
    i: artwork?.door.active || player.climb || player.blocked ? 0 : movementInput(),
    r: player.running, c: player.crouched, a: player.aiming, la: player.flashlight,
    wh: roundTo(player.weaponHeading, 3), lh: roundTo(player.lookHeading, 3), lt: roundTo(player.lookTilt, 3),
    tf: player.targetFacing, f: player.facing, in: artwork?.door.inside || false,
    pg: player.preparingGrenade ?? "", w: player.survival.weapon,
    pose: player.specialPose && [player.specialPose.track, roundTo(player.specialPose.progress, 3)],
    condition: player.condition ?? null, bleedout: roundTo(player.bleedout ?? 0, 2),
    inventory: inventoryLayout(player.survival.inventory).map(item => inventoryCatalog[item.type].firearm
      ? { ...item, rounds: player.survival.magazineRounds(item.type) } : item), iv: inventoryVersion,
  }),
  reset: () => crew?.clear(),
  member: (info, announce) => {
    crew?.add(info);
    if (announce && info.name) toast(`${info.name} entrou na fase.`);
    requestFrame();
  },
  leave: id => {
    const name = crew?.remove(id);
    if (name) toast(`${name} saiu da fase.`);
    requestFrame();
  },
  state: (id, state, delay) => {
    crew?.state(id, state, delay);
    requestFrame();
  },
  event: (id, event, delay) => {
    crew?.event(id, event, delay);
    requestFrame();
  },
  world: key => {
    if (key.startsWith("door.")) artwork?.door.setUnlocked(key.split(".")[1]);
    if (key === "mission.traversal") completeTraversal(true);
    requestFrame();
  },
  enemy: (id, health) => {
    enemies.setHealth(id, health);
    requestFrame();
  },
  enemyMotion: (states, immediate) => {
    enemies.setMotion(states, immediate);
    requestFrame();
  },
  revive: x => {
    if (player.condition !== "downed" || player.ability || player.bleedout <= 0) return;
    player.facing = player.targetFacing = Math.sign(x - player.x) || player.facing;
    beginHelp(player, true);
    requestFrame();
  },
  inventory: syncInventory,
});
const enemies = createLevelEnemies((id, kind) => {
  if (net.online) net.enemyHit(id, kind);
  else enemies.applyHit(id, kind);
});
const inventory = createInventoryCase(inventoryCase, {
  play: kind => window.SCSession.playInventory(kind),
  hotkeyFor: item => Object.keys(player.survival.shortcuts).find(key => player.survival.shortcuts[key] === item.type) ?? null,
  equipped: item => player.survival[equipmentSlot(item)] === item.type,
  actionsFor(item) {
    const busy = artwork?.door.active || player.attack || player.preparingGrenade || !canAct(player);
    const blocked = busy ? "Aguarde o fim da ação atual." : "";
    const actions = [];
    if (equipmentSlot(item)) actions.push({ label: "Equipar", unavailable: blocked, run() {
      if (artwork?.door.active || player.attack || player.preparingGrenade || !canAct(player)) return false;
      if (!equipItem(player.survival, item)) return false;
      refreshEquipment();
      requestFrame();
      return true;
    } });
    if (isUsableItem(item)) actions.push({ label: "Usar", unavailable: blocked
      || (item.antiviral && player.survival.infection === 0 ? "Sem infecção." : ""), run: () => startHealing(item) });
    actions.push({ label: "Enviar item", unavailable: blocked || (!crew?.inventoryTargets().length ? "Nenhum outro jogador na fase." : ""),
      children: () => (crew?.inventoryTargets() ?? []).map(({ id, name, inventory }) => ({
        label: name,
        unavailable: !inventory ? "Aguardando a maleta do aliado."
          : inventory.some(entry => entry.type === item.type) || findInventorySpace(inventoryCatalog[item.type], inventory)
            ? "" : "A maleta está sem espaço para esse item.",
        run: () => sendInventoryItem(id, item),
      })),
    });
    return actions;
  },
});
const playerRadius = 21;
const facingDeadZone = 6;
const pointer = { x: 0, y: 0, known: false };
let hovered;
let aimHeld = false;
const combat = createLevelCombatFX();
const grenades = createLevelGrenades();
const vision = createLevelVision();
const groundScreenY = .88;
const depth = { far: .125, near: .5, gameplay: 1, foreground: 1.2 };
const groundColor = "#17171d";
const motionPreference = window.matchMedia("(prefers-reduced-motion: reduce)");
const wind = createLevelWind();
const [{ scale: firstPartScale }, { x: secondPartX, scale: secondPartScale },
  { x: thirdPartX, sourceX: thirdPartSourceX, scale: thirdPartScale }] = villageParts;
const gameplayParts = [partOneArt, partTwoArt, partThreeArt, partFourArt]
  .map((src, index) => ({ ...villageParts[index], src }));
const dividerPlacements = [
  { crop: [1348, 19, 285, 692], centerX: 140, seamX: 1903 * firstPartScale, scale: .90 },
  { crop: [1631, 65, 254, 648], centerX: 78, seamX: secondPartX + 2160 * secondPartScale, scale: .61 },
  { crop: [1893, 0, 279, 714], centerX: 219, seamX: thirdPartX + (1904 - thirdPartSourceX) * thirdPartScale,
    scale: .84, mirrored: true },
];
const movementKeys = new Set(["KeyA", "KeyD", "KeyW", "KeyS", "ShiftLeft", "ShiftRight", "ControlLeft", "ControlRight"]);
const held = new Set();
const consumableKeys = { KeyE: "herb", KeyQ: "grenade" };
const itemHolds = new Map();
const holdThreshold = 260;
const crouchHeld = () => held.has("ControlLeft") || held.has("ControlRight");

function movementInput() {
  // A última tecla de direção pressionada prevalece quando A e D se sobrepõem.
  let direction = 0;
  for (const key of held) {
    if (key === "KeyA") direction = -1;
    else if (key === "KeyD") direction = 1;
  }
  return direction;
}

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
  ["stones", 235, .72], ["lantern", 430, .67],
  ["weeds", 760, .78], ["gate", 1078, .66], ["shrub", 1404, .82],
  ["banner", 1760, .73], ["wagon", 1960, .76], ["wheel", 2350, .63],
  ["rockyGrass", 2540, .86], ["wall", 3020, .70], ["weeds", 3420, .81],
  ["graves", 3680, .8], ["lantern", 4170, .73], ["barrel", 4240, .76],
  ["wall", 4630, .71], ["shrub", 5005, .76], ["gate", 5330, .68],
  ["rockyGrass", 5615, .71], ["banner", 6000, .66], ["weeds", 6270, .81],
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
let levelScene;
let travel;
let sceneWidth;
let sceneHeight;
let pixelScale;
let frameRequested = false;
let pendingPaint;
let previousFrame;
let exposure;

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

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

function drawBackground(context, image, frame, { y, width, height, offset }, { alternate, animation } = {}) {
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

function drawTransitionTrees(context, frame, maxCameraX, bleed) {
  const { image, base, animation } = artwork.sprites.tree;
  const scale = (sceneHeight + bleed * 2) / base;
  const width = image.width * scale;
  const height = image.height * scale;
  const left = -frame.cameraX * depth.foreground;
  const right = sceneWidth + (maxCameraX - frame.cameraX) * depth.foreground;
  if (left + width > 0) wind.draw(context, animation, 0, left, -bleed, width, height, frame.time, frame.reduceMotion);
  const exitScale = scale * .89;
  const exitWidth = image.width * exitScale;
  if (right - exitWidth < sceneWidth) {
    context.save();
    context.translate(right, 0);
    context.scale(-1, 1);
    wind.draw(context, artwork.exitTree, 0, 0, sceneHeight + bleed - base * exitScale,
      exitWidth, image.height * exitScale, frame.time, frame.reduceMotion);
    context.restore();
  }
}

function cameraLimit() {
  return Math.max(0, world.width - sceneWidth);
}

function cameraTarget() {
  const room = artwork?.door.room;
  if (room) {
    const left = room.bottom.left - 106;
    const right = room.bottom.right + 106;
    if (right - left <= sceneWidth) return (left + right - sceneWidth) / 2;
    return clamp(player.x - sceneWidth * .50, left, right - sceneWidth);
  }
  return clamp(player.x - sceneWidth * .46, 0, cameraLimit());
}

function followCamera() {
  const camera = levelScene.cameras.main;
  const groundTop = sceneHeight * groundScreenY;
  return {
    x: camera.scrollX,
    y: camera.scrollY,
    maxX: cameraLimit(),
    groundTop,
  };
}

function pointerInWorld(bounds = canvas.getBoundingClientRect()) {
  const camera = levelScene.cameras.main;
  return {
    x: (pointer.x - bounds.left) * sceneWidth / bounds.width + camera.scrollX,
    y: (pointer.y - bounds.top) * sceneHeight / bounds.height + camera.scrollY,
  };
}

function steerTowardPointer() {
  if (!pointer.known || artwork.door.active || player.ability || player.condition === "dead"
    || player.attack?.kind === "knife" || player.attack?.kind === "throw") return;
  const dx = pointerInWorld().x - player.x;
  if (Math.abs(dx) > facingDeadZone) player.targetFacing = Math.sign(dx);
}

function updateLook(time, delta) {
  const eyes = artwork.playerArt.eyes(player, time, motionPreference.matches);
  let target = worldAimHeading(.14, player.targetFacing);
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
    if (player.aiming || player.flashlight) updateAim(mouse, time, delta);
  }
  player.lookHeading = followHeading(player.lookHeading, target, delta);
  player.lookTilt = followHeading(player.lookTilt, tilt, delta);
  player.headPitch = clamp(player.lookTilt, -.32, .29);
  const turning = !player.ability && player.condition !== "dead" && followBody(player, delta);
  return turning || Math.abs(headingDifference(player.lookHeading, target)) > .002 || Math.abs(player.lookTilt - tilt) > .002;
}

function updateAim({ x, y }, time, delta) {
  const flashlight = player.flashlight;
  const settleTime = flashlight ? 0 : Math.max(0, aimDrawTime - player.aimAge);
  player.aimAge = Math.min(aimDrawTime, player.aimAge + delta);
  if (settleTime >= delta) return;
  const origin = flashlight ? artwork.playerArt.flashlightBeam(player, time, motionPreference.matches)
    : artwork.playerArt.muzzle(player, time, motionPreference.matches);
  if (!origin) return;
  const shortAim = flashlight || artwork.playerArt.supportsShortAim(player);
  const distance = Math.max(shortAim ? 6 : 37, (x - origin.x) * player.targetFacing);
  const limits = flashlight ? flashlightAimLimits : shortAimLimits;
  const tilt = clamp(Math.atan2(y - origin.y, distance), shortAim ? limits.up : -.88, shortAim ? limits.down : .78);
  const heading = worldAimHeading(tilt, player.targetFacing);
  player.weaponHeading = followHeading(player.weaponHeading, heading, delta - settleTime);
}

function drawReticle(time) {
  if (!player.aiming || !pointer.known) return;
  const spread = aimSpread(player.movePenalty, player.shotRecovery);
  reticle.style.setProperty("--gap", `${(6 + spread * 113).toFixed(2)}px`);
  const bounds = canvas.getBoundingClientRect();
  const target = pointerInWorld(bounds);
  const muzzle = artwork.playerArt.muzzle(player, time, motionPreference.matches);
  const heading = muzzle.heading ?? player.weaponHeading;
  const floor = interiorFloor(player) ? player.y : world.groundY;
  const distance = Math.min(shotTravel(muzzle.y, heading, floor), Math.max(16, Math.hypot(target.x - muzzle.x, target.y - muzzle.y)));
  const aimX = muzzle.x + Math.cos(heading) * distance;
  const aimY = muzzle.y + Math.sin(heading) * distance;
  const camera = levelScene.cameras.main;
  const px = bounds.left + (aimX - camera.scrollX) * bounds.width / sceneWidth;
  const py = bounds.top + (aimY - camera.scrollY) * bounds.height / sceneHeight;
  const difference = Math.hypot(px - pointer.x, py - pointer.y);
  weaponMarker.style.opacity = String(clamp(.5 + difference / 67, .5, .91));
  weaponMarker.style.transform = `translate(${px}px, ${py}px)`;
}

function draw(context, time, delta) {
  const { far, near, nearAnimation, sky, weather, lighting, playerArt } = artwork;
  const { x: cameraX, y: cameraY, maxX: maxCameraX, groundTop } = followCamera();
  const distantTop = -cameraY * depth.far;
  const nearPanel = backgroundPanel(near, sceneWidth, cameraX, { factor: depth.near, focus: .61, anchor: .68,
    y: groundTop - sceneHeight * .845, height: sceneHeight * .72 });
  const { door } = artwork;
  const frame = { width: sceneWidth, height: sceneHeight, cameraX, cameraY, groundTop, indoors: door.inside,
    time, delta, pixelScale, nearPanel, worldWidth: world.width, reduceMotion: motionPreference.matches };
  const flashLights = combat.lights(frame);
  const allies = crew?.visible(door.inside) ?? [];
  world.actors = allies.concat(enemies.actors.filter(({ position }) => position.interior === door.inside));
  const beams = world.actors.flatMap(actor => actor.flashlight?.(frame) ?? []);
  const beam = playerArt.flashlightBeam(player, time, frame.reduceMotion);
  if (beam) beams.push(beam);
  updateHelpPrompt(frame);
  context.setTransform(pixelScale, 0, 0, pixelScale, 0, 0);
  if (door.inside) {
    const room = vision.beginGameplay(context, frame);
    const insideLights = artwork.interiors.draw(room, frame, door.room);
    const eyes = playerArt.eyes(player, time, frame.reduceMotion);
    const eyeX = eyes.x - cameraX;
    const eyeY = eyes.y - cameraY;
    const cone = visionCone(eyeX, eyeY, beam?.heading ?? player.lookHeading,
      sampleExposure(eyeX, eyeY, insideLights, .19), Boolean(beam));
    vision.prepare(frame, cone, player.x - cameraX, eyeY, world.actors.length > 0);
    const lights = insideLights.concat(flashLights);
    lighting.glow(room, frame, flashLights, "gameplay");
    lighting.flashlights(room, frame, beams);
    crew?.setLights(lights);
    vision.drawActors(room, frame, world.actors);
    playerArt.draw(room, player, frame, lights, false);
    artwork.interiors.drawRails(room, frame, door.room);
    combat.draw(room, frame);
    grenades.draw(room, frame);
    vision.drawGameplay(context, frame);
    if (player.preparingGrenade) drawGrenadePreview(context, frame, grenadePlan());
    sky.vignette(context, frame);
    vitalsEffects.draw(context, frame);
    playerArt.drawBleedout(context, player, frame);
    drawReticle(time);
    door.update(frame, player, canvas.clientWidth / sceneWidth, hasOpenDialog());
    return;
  }
  const ambientLights = lighting.collect(frame);
  const lights = ambientLights.concat(flashLights);
  crew?.setLights(lights);
  const eyes = playerArt.eyes(player, time, frame.reduceMotion);
  const eyeX = eyes.x - cameraX;
  const eyeY = eyes.y - cameraY;
  const light = sampleExposure(eyeX, eyeY, ambientLights, world.ambientLight);
  exposure = exposure === undefined || frame.reduceMotion ? light : soften(exposure, light, 4.7, delta);
  const cone = visionCone(eyeX, eyeY, beam?.heading ?? player.lookHeading, exposure, Boolean(beam));
  vision.prepare(frame, cone, player.x - cameraX, eyeY, world.actors.length > 0);
  const farPanel = backgroundPanel(far, sceneWidth, cameraX, { factor: depth.far, focus: .83, anchor: .74,
    y: distantTop, height: sceneHeight - distantTop });
  drawBackground(context, far, frame, farPanel, { alternate: sky.reflection });
  sky.clouds(context, frame);
  drawBackground(context, near, frame, nearPanel, { animation: nearAnimation });
  lighting.glow(context, frame, lights, "near");
  weather.behind(context, frame);

  const gameplayPaint = vision.beginGameplay(context, frame);
  gameplayPaint.save();
  gameplayPaint.translate(-cameraX * depth.gameplay, -cameraY * depth.gameplay);
  gameplayPaint.fillStyle = groundColor;
  gameplayPaint.fillRect(0, world.groundY, world.width, sceneHeight);
  for (const { animation, sourceX, x, y, width, height } of artwork.gameplay) {
    if (x < cameraX + sceneWidth && x + width > cameraX) {
      wind.draw(gameplayPaint, animation, sourceX, x, y, width, height, time, frame.reduceMotion);
    }
  }
  drawLevelSigns(gameplayPaint, artwork.signs, frame);
  gameplayPaint.restore();
  gameplayPaint.globalCompositeOperation = "source-atop";
  lighting.shade(gameplayPaint, frame, lights);
  gameplayPaint.globalCompositeOperation = "source-over";
  lighting.glow(gameplayPaint, frame, lights, "gameplay");
  weather.ground(gameplayPaint, frame, lights);
  lighting.flashlights(gameplayPaint, frame, beams);
  vision.drawActors(gameplayPaint, frame, world.actors, clipElevationOcclusion);
  gameplayPaint.save();
  clipElevationOcclusion(gameplayPaint, frame, player);
  playerArt.draw(gameplayPaint, player, frame, lights, false);
  gameplayPaint.restore();
  combat.draw(gameplayPaint, frame);
  grenades.draw(gameplayPaint, frame);
  vision.drawGameplay(context, frame);
  door.drawHighlight(context, frame, player);
  if (player.preparingGrenade) drawGrenadePreview(context, frame, grenadePlan());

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
  drawTransitionTrees(context, frame, maxCameraX, bleed);
  lighting.glow(context, frame, lights, "foreground");
  weather.foreground(context, frame);
  sky.vignette(context, frame);
  vitalsEffects.draw(context, frame);
  playerArt.drawBleedout(context, player, frame);
  drawReticle(time);
  door.update(frame, player, canvas.clientWidth / sceneWidth, hasOpenDialog(), lights, world.ambientLight);
}

function helpTarget() {
  const { door } = artwork;
  if (!player.grounded || !canAct(player) || door.active || player.attack || player.preparingGrenade
    || !inventoryCase.hidden || hasOpenDialog()) return null;
  return crew?.nearestDowned(player, door.inside);
}

function updateHelpPrompt({ cameraX, cameraY }) {
  const target = helpTarget();
  helpPrompt.hidden = !target;
  if (!target) return;
  const scale = canvas.clientWidth / sceneWidth;
  const x = (target.player.x - cameraX) * scale;
  const y = (target.player.y - cameraY - 106) * scale;
  helpPrompt.style.transform = `translate(${x}px,${y}px) translate(-50%,-100%)`;
}

function startRescue() {
  const target = helpTarget();
  if (!target) return false;
  player.facing = player.targetFacing = Math.sign(target.player.x - player.x) || player.facing;
  beginHelp(player, false);
  const helping = player.ability;
  aimHeld = false;
  itemHolds.clear();
  requestFrame();
  net.help(target.id).then(confirmed => {
    if (confirmed || player.ability !== helping) return;
    player.ability = null;
    requestFrame();
  });
  return true;
}

function resize() {
  if (!frameVisible) return;
  const width = canvas.clientWidth;
  const height = canvas.clientHeight;
  if (!width || !height) return;
  const dpi = canvasDensity(width, 2400, 1.5);
  const scale = Math.max(height / 724, width / 2400);
  const firstLayout = sceneWidth === undefined;
  if (firstLayout) player.x = Math.max(60, Math.min(670, width / scale * .46) - (session?.slot ?? 0) * 58);
  const renderWidth = Math.round(width * dpi);
  const renderHeight = Math.round(height * dpi);
  if (canvas.width !== renderWidth || canvas.height !== renderHeight) levelScene.scale.resize(renderWidth, renderHeight);
  sceneWidth = width / scale;
  sceneHeight = height / scale;
  pixelScale = scale * dpi;
  const camera = levelScene.cameras.main;
  camera.setZoom(pixelScale);
  camera.setScroll(firstLayout || artwork?.door.room ? cameraTarget() : clamp(camera.scrollX, 0, cameraLimit()),
    world.groundY - sceneHeight * groundScreenY);
  syncVoiceState();
  requestFrame();
}

function movePlayer(elapsed, attackPressed = false) {
  player.shotRecovery = Math.max(0, player.shotRecovery - elapsed);
  const { door } = artwork;
  const time = net.seconds(performance.now());
  stepAbilities(player, elapsed);
  enemies.step(time, elapsed, player, net.online, door.isUnlocked);
  const radioHeld = voice?.isPttHeld() && !door.active && !hasOpenDialog();
  const wasUsingRadio = Boolean(player.radio);
  stepRadio(player, elapsed, radioHeld && Math.abs(player.speed) <= movementPace.backpedal);
  if (player.radio && !wasUsingRadio) {
    aimHeld = false;
    itemHolds.clear();
  }
  const climbDirection = Number(held.has("KeyW")) - Number(held.has("KeyS"));
  const horizontal = movementInput();
  const sprintHeld = held.has("ShiftLeft") || held.has("ShiftRight");
  if (!door.active && !player.attack && !player.preparingGrenade && canAct(player)) {
    // Usa também a intenção de mirar no primeiro quadro do botão direito.
    const drawingWeapon = aimHeld && player.survival.weapon && !crouchHeld();
    attachElevation(player, climbDirection, player.aiming || drawingWeapon ? 0 : horizontal);
  }
  const climb = player.climb;
  const climbMotion = climbInput(player, climbDirection, horizontal);
  const wantsClimbBoost = climb && climb.route.kind !== "step" && sprintHeld && climbMotion !== 0 && !player.ability;
  const boostClimb = wantsClimbBoost && !player.survival.exhausted && player.survival.stamina > 0;
  let resumingWalk = false;
  let boostedSeconds = 0;
  let walkElapsed = elapsed;
  if (advanceClimb(player, climbMotion, elapsed, Boolean(player.ability), boostClimb ? 1.3 : 1)) {
    boostedSeconds = boostClimb ? climb.movingSeconds : 0;
    if (boostedSeconds > 0) updateStamina(player.survival, .3, boostedSeconds);
    player.running = player.crouched = player.flashlight = aimHeld = false;
    player.blocked = false;
    setAiming(false);
    resumingWalk = climb.landingRemainder !== undefined && horizontal !== 0 && canAct(player);
    if (!resumingWalk) {
      setStaminaEffortBlocked(player.survival, Boolean(wantsClimbBoost && !boostClimb));
      if (elapsed) enemies.collide(player, player.x, playerRadius);
      if (player.climb || player.ability || Math.sign(player.speed) !== horizontal) player.speed = 0;
      player.direction = Math.sign(player.speed);
      player.specialPose = abilityPose(player, 0);
      if (!boostedSeconds) updateStamina(player.survival, 0, elapsed);
      combat.step(elapsed);
      grenades.step(elapsed);
      return;
    }
    walkElapsed = climb.landingRemainder;
  }
  steerTowardPointer();
  const action = player.attack;
  const knife = action?.kind === "knife";
  const throwing = action?.kind === "throw";
  const healing = action?.kind === "heal";
  const planted = knife || throwing;
  const reloading = action?.kind === "reload";
  const restricted = Boolean(player.ability || player.condition);
  const direction = planted || door.active || player.ability || (player.condition && player.condition !== "downed") ? 0 : movementInput();
  player.crouched = !restricted && !planted && !healing && !reloading && !player.radio && !door.active && crouchHeld();
  if (player.crouched && player.preparingGrenade) {
    itemHolds.delete("grenade");
    setGrenadePreparation(null);
  }
  const handsOccupied = planted || healing || reloading || player.preparingGrenade;
  const aimRequested = aimHeld && Boolean(player.survival.weapon) && !restricted && !player.crouched && !player.radio;
  const flashlightRequested = held.has("KeyF") && !aimRequested && !player.crouched && !action
    && !player.preparingGrenade && !player.radio && !restricted && !door.active;
  const raised = (aimRequested && !planted) || reloading || Boolean(player.preparingGrenade) || flashlightRequested;
  const speedLimit = stancePace(player, raised, player.crouched, elapsed);
  const wantsSprint = Boolean(direction && speedLimit === Infinity && !attackPressed && !action
    && !restricted && !player.radio && !radioHeld && sprintHeld);
  player.running = wantsSprint && !player.survival.exhausted && player.survival.stamina > 0;
  setStaminaEffortBlocked(player.survival, wantsSprint && !player.running);
  if (!pointer.known && direction) player.targetFacing = direction;
  const runPace = direction === player.targetFacing ? movementPace.run : movementPace.backpedal;
  const pace = Math.min(speedLimit, player.condition === "downed" ? 38 : player.running ? runPace : movementPace.walk);
  if (player.ability?.kind === "roll") {
    player.speed = player.ability.direction * rollPace(player.ability);
  } else if ((restricted && !direction) || (planted && canAct(player))) {
    player.speed = 0;
  } else {
    if (resumingWalk) player.speed = direction * Math.min(pace, movementPace.walk);
    updateTravel(player, direction, pace, walkElapsed);
  }
  const pickProgress = door.pickProgress;
  const moved = travel(player, walkElapsed, door.room);
  const x = door.active || !walkElapsed ? moved.x : enemies.collide(player, moved.x, playerRadius);
  const interrupted = Boolean(action && !player.attack);
  if (interrupted) characterButton.disabled = false;
  if (player.ability?.kind === "damage" || player.ability?.kind === "restrained" || player.condition === "downed") {
    aimHeld = false;
    if (player.preparingGrenade) setGrenadePreparation(null);
    itemHolds.clear();
  }
  const previousX = player.x;
  const stepSide = Math.sign(player.speed);
  const ledge = walkElevation(player, x, elapsed);
  if (!door.inside && player.x >= world.width - playerRadius - 24) completeTraversal();
  const blocked = player.blocked = moved.blocked || x !== moved.x || ledge;
  const distance = Math.abs(player.x - previousX);
  if (blocked) {
    player.running = false;
    player.speed = player.runBlend = 0;
    player.turn = null;
  }
  setAiming(aimRequested && !handsOccupied && canAct(player));
  const flashlight = flashlightRequested && canAct(player);
  if (flashlight && !player.flashlight) player.weaponHeading = worldAimHeading(0, player.facing);
  player.flashlight = flashlight;
  const sprinting = player.running && player.grounded && distance > 0 && !player.turn;
  const staminaTime = sprinting || boostedSeconds > 0 ? walkElapsed : elapsed;
  updateStamina(player.survival, sprinting ? 1 : 0, staminaTime);
  player.direction = blocked ? 0 : player.turn?.motion ?? (distance > .001 ? stepSide : direction);
  if (walkElapsed > 0) {
    const referencePace = player.crouched ? movementPace.crouch : movementPace.aim;
    const penalty = clamp(distance / (walkElapsed * referencePace), 0, 1) * (player.crouched ? .4 : 1);
    player.movePenalty = soften(player.movePenalty, penalty, penalty > player.movePenalty ? 17 : 12, walkElapsed);
  }
  player.runBlend = soften(player.runBlend, Number(player.running), 12, elapsed);
  const stepLength = player.crouched ? 122 : (player.aiming || player.flashlight) ? 142
    : walkStrideLength + player.runBlend * (player.direction === player.facing ? 50 : 25);
  if (!player.turn && !restricted && player.grounded && distance > 0) {
    const phase = player.gait + distance / stepLength;
    if (Math.floor(phase * 2) > Math.floor(player.gait * 2)) {
      const heavy = player.running && Math.abs(player.speed) > movementPace.walk * 1.15;
      const strength = player.crouched ? .62 : .74 + .26 * Math.min(1, Math.abs(player.speed) / movementPace.walk);
      playLevelSound(heavy ? "heavy" : "soft", strength, Math.floor(phase * 2) % 2 === 0 ? .97 : 1.035);
    }
    player.gait = phase % 1;
  }

  if (action && !interrupted) {
    const previous = action.age;
    action.age += elapsed;
    if (previous < action.cue && action.age >= action.cue) {
      if (knife) {
        playLevelSound("knife");
        if (!action.ground) enemies.hitMelee(player, action);
      }
      if (throwing) grenades.throwGrenade(action.type, artwork.playerArt.itemImage(action.type), action.plan, action.indoors);
      if (healing && consumeItem(player.survival, action.item)) {
        if (action.item.antiviral) player.survival.infection = 0;
        else player.survival.health = Math.min(player.survival.maxHealth, player.survival.health + action.item.healing);
        refreshEquipment();
      }
    }
    if (reloading) {
      if (previous < .26 && action.age >= .26) playLevelSound("reload", .74, .84);
      if (previous < .68 && action.age >= .68) playLevelSound("reload", 1, 1.16);
      if (previous < .84 && action.age >= .84) playLevelSound("reload", .64, 1.4);
    }
    if (action.age >= action.duration) {
      if (reloading) {
        reloadWeapon(player.survival);
        refreshEquipment();
      }
      player.attack = null;
      characterButton.disabled = false;
    }
  }
  player.specialPose = pickProgress === null ? abilityPose(player, time) : { track: "lockpick", progress: pickProgress };
  combat.step(elapsed);
  grenades.step(elapsed);
}

function syncVoiceState() {
  if (!voice || !artwork) return;
  voice.setLevelState({
    active: frameVisible && !document.hidden,
    listenerX: player.x,
    indoors: artwork.door.inside,
    doorX: artwork.door.room?.door.x,
    radioReady: player.radio?.kind === "radioTalk",
    localRadio: { name: session?.me.name ?? characters[characterIndex].name, character: player.character },
    remotes: crew ? crew.voiceTargets() : [],
  });
}

function updateFrame(now) {
  if (!frameRequested || !artwork || !pixelScale || !frameVisible || document.hidden) return;
  frameRequested = false;
  const elapsed = previousFrame === undefined ? 0 : Math.min((now - previousFrame) / 1000, .05);
  advanceItemHolds(now);
  movePlayer(elapsed);
  updateLevelRain(artwork.door.inside, player.x, artwork.door.x);
  const target = cameraTarget();
  const camera = levelScene.cameras.main;
  const movingCamera = Math.abs(target - camera.scrollX) > .12;
  camera.scrollX = movingCamera && !motionPreference.matches ? soften(camera.scrollX, target, 5.6, elapsed) : target;
  const seconds = net.seconds(now);
  crew?.update(elapsed, seconds);
  syncVoiceState();
  const looking = updateLook(seconds, elapsed);
  const effort = player.running && player.grounded && player.turn?.kind !== "skid"
    ? Math.abs(player.speed) / movementPace.run : 0;
  const breathing = updateLevelBreathing(player.character, effort, elapsed);
  hud.update(player.survival, player.attack?.kind === "reload");
  const animatingVitals = vitalsEffects.update(player, elapsed, motionPreference.matches);
  pendingPaint = { seconds, elapsed };
  if (!motionPreference.matches || animatingVitals || held.size || player.speed || player.turn || player.attack
    || player.aimSlowdown || player.crouchSlowdown || player.shotRecovery || player.survival.stamina < 100
    || combat.active || grenades.active || itemHolds.size || player.aiming || player.flashlight || looking || breathing || artwork.door.active
    || player.radio || player.ability || player.invulnerable > 0 || player.condition === "downed"
    || player.climb || !player.grounded || crew?.active
    || enemies.active) {
    previousFrame = now;
    requestFrame();
  } else {
    previousFrame = undefined;
  }
}

function requestFrame() {
  frameRequested = true;
}

function paintFrame(context) {
  if (!pendingPaint) return;
  const { seconds, elapsed } = pendingPaint;
  pendingPaint = null;
  draw(context, seconds, elapsed);
}

function setAiming(active) {
  if (active === player.aiming) return;
  if (active) {
    player.aimAge = 0;
    player.weaponHeading = worldAimHeading(.92, player.facing);
    playLevelSound("aim");
  }
  player.aiming = active;
  reticle.hidden = !active;
  weaponMarker.hidden = !active;
  canvas.classList.toggle("is-aiming", active);
  requestFrame();
}

function trackPointer(event) {
  pointer.x = event.clientX;
  pointer.y = event.clientY;
  pointer.known = true;
  reticle.style.transform = `translate(${pointer.x}px, ${pointer.y}px)`;
  requestFrame();
}

function groundMeleeSide() {
  if (aimHeld || !player.grounded || !pointer.known || !artwork.playerArt.supportsGroundMelee(player)) return 0;
  const cursor = pointerInWorld();
  const eyes = artwork.playerArt.eyes(player, net.seconds(performance.now()), motionPreference.matches);
  const dx = cursor.x - player.x;
  if (!isGroundMeleeAngle(dx, cursor.y - eyes.y)) return 0;
  return Math.abs(dx) > facingDeadZone ? Math.sign(dx) : player.facing;
}

function attack() {
  if (player.attack || player.preparingGrenade || !canAct(player)) return;
  if (!player.aiming) {
    const melee = player.survival.melee;
    if (!melee) return;
    if (melee === "knife" && !spendStamina(player.survival, rollStaminaCost)) {
      requestFrame();
      return;
    }
    const groundSide = groundMeleeSide();
    const ground = Boolean(groundSide);
    if (ground) player.facing = groundSide;
    player.targetFacing = player.facing;
    player.bodyTurn = null;
    player.attack = { kind: "knife", age: 0, melee, ground, ...meleeActionFor(melee, ground) };
    player.speed = 0;
    characterButton.disabled = true;
    net.event({ e: "knife", f: player.facing, melee, ground });
    requestFrame();
    return;
  }
  if (player.crouched || player.aimAge < aimDrawTime || player.survival.loaded === 0) return;
  const muzzle = artwork.playerArt.muzzle(player, net.seconds(performance.now()), motionPreference.matches);
  const heading = muzzle.heading ?? player.weaponHeading;
  player.survival.loaded--;
  player.attack = { kind: "fire", age: 0, duration: shotInterval, heading };
  const shot = shotDirection(heading, aimSpread(player.movePenalty, player.shotRecovery));
  player.shotRecovery = shotAccuracyRecovery;
  const indoors = artwork.door.inside;
  combat.fire(muzzle, shot, indoors ? player.y : world.groundY, heading, indoors);
  enemies.hitShot(muzzle, shot, indoors);
  playLevelSound("fire");
  net.event({ e: "fire", f: player.facing, ox: roundTo(muzzle.x, 1), oy: roundTo(muzzle.y, 1),
    dir: roundTo(shot, 4), hd: roundTo(heading, 4), in: indoors });
  requestFrame();
}

function startReload() {
  const state = player.survival;
  if (!state.weapon || player.attack || player.preparingGrenade || state.loaded === state.capacity || state.reserve === 0) return;
  movePlayer(0, true);
  if (player.crouched || !canAct(player)) return;
  player.attack = { kind: "reload", age: 0, ...reloadAction };
  setAiming(false);
  net.event({ e: "reload", f: player.facing });
  requestFrame();
}

function refreshEquipment() {
  inventory.refresh();
  hud.updateEquipment(player.survival);
}

function syncInventory(snapshot, transfer) {
  if (snapshot.version <= inventoryVersion) return;
  const applyDelta = transfer && snapshot.version === inventoryVersion + 1;
  const current = new Map(player.survival.inventory.map(item => [item.type, item.quantity]));
  const items = snapshot.items.map(entry => {
    const delta = entry.type === transfer?.item ? transfer.delta : entry.type === "pistol-ammo" ? transfer?.refundedRounds ?? 0 : 0;
    const quantity = applyDelta ? Math.min(entry.quantity, (current.get(entry.type) ?? 0) + delta) : entry.quantity;
    return { ...inventoryCatalog[entry.type], ...entry, quantity };
  }).filter(item => item.quantity > 0);
  for (const type of current.keys()) {
    if (inventoryCatalog[type].firearm && !items.some(item => item.type === type)) player.survival.setMagazineRounds(type, 0);
  }
  inventoryVersion = snapshot.version;
  replaceInventory(player.survival, items);
  for (const item of items) {
    if (item.firearm && (!applyDelta || !current.has(item.type))) player.survival.setMagazineRounds(item.type, item.rounds ?? 0);
  }
  inventory.setItems(items, player.character);
  refreshEquipment();
  if (transfer) {
    const item = inventoryCatalog[transfer.item].name;
    toast(transfer.delta > 0 ? `${transfer.name} enviou ${item}.` : `${item} enviado para ${transfer.name}.`);
  }
  requestFrame();
}

function sendInventoryItem(target, item) {
  if (!canAct(player) || artwork.door.active || player.attack || player.preparingGrenade
    || !player.survival.inventory.includes(item) || item.quantity <= 0) return false;
  player.inventoryTransfer = true;
  const version = inventoryVersion;
  net.transfer(target, item.type, version).then(sent => {
    if (!sent) toast("O envio não pôde ser concluído.");
  }).catch(error => {
    if (inventoryVersion === version) toast(error.message);
  }).finally(() => {
    player.inventoryTransfer = false;
    requestFrame();
  });
  return true;
}

function setGrenadePreparation(type, now = performance.now()) {
  player.preparingGrenade = type;
  player.grenadeRaisedAt = type ? net.seconds(now) : null;
  canvas.classList.toggle("is-preparing-grenade", Boolean(type));
}

function grenadePlan() {
  const cursor = pointer.known ? pointerInWorld() : { x: player.x + player.facing * 290, y: player.y - 90 };
  const side = Math.sign(cursor.x - player.x) || player.facing;
  const origin = artwork.playerArt.grenadeRelease(player, side);
  return planGrenade(origin, cursor, player.interior ? player.y : world.groundY, world.width, interiorFloor(player));
}

function startHealing(item) {
  if (artwork?.door.active || player.attack || player.preparingGrenade || !canAct(player)
    || !isUsableItem(item) || item.quantity <= 0 || (item.antiviral && player.survival.infection === 0)) return false;
  movePlayer(0, true);
  if (!canAct(player)) return false;
  player.attack = { kind: "heal", age: 0, duration: 1.08, cue: .66, item };
  net.event({ e: "heal", f: player.facing, item: item.type });
  aimHeld = false;
  player.flashlight = false;
  setAiming(false);
  requestFrame();
  return true;
}

function advanceItemHolds(now) {
  for (const [slot, gesture] of itemHolds) {
    if (gesture.used || now - gesture.started < holdThreshold || player.attack || player.preparingGrenade || !canAct(player)) continue;
    const item = equippedConsumable(player.survival, slot);
    gesture.used = true;
    if (!item) continue;
    if (slot === "herb") {
      gesture.used = startHealing(item);
      continue;
    }
    movePlayer(0, true);
    if (player.crouched) continue;
    if (!canAct(player)) {
      gesture.used = false;
      continue;
    }
    setGrenadePreparation(item.type, now);
    playLevelSound("aim");
    aimHeld = false;
    setAiming(false);
  }
}

function confirmGrenade() {
  if (player.crouched || crouchHeld() || !player.preparingGrenade || player.attack
    || !itemHolds.has("grenade") || !canAct(player)) return;
  const item = equippedConsumable(player.survival, "grenade");
  if (!item || !consumeItem(player.survival, item)) return;
  const plan = grenadePlan();
  player.facing = Math.sign(plan.origin.x - player.x);
  player.targetFacing = player.facing;
  player.bodyTurn = null;
  const raisedFor = net.seconds(performance.now()) - player.grenadeRaisedAt;
  const travel = Math.abs(player.speed) > 8 ? player.speed : 0;
  setGrenadePreparation(null);
  const indoors = artwork.door.inside;
  player.attack = { kind: "throw", age: 0, ...grenadeThrow, raisedFor, travel, indoors,
    type: item.type, plan };
  net.event({ e: "throw", f: player.facing, gt: item.type, rf: roundTo(raisedFor, 3), in: indoors,
    tr: Math.round(travel), plan: { ox: roundTo(plan.origin.x, 1), oy: roundTo(plan.origin.y, 1),
      lx: roundTo(plan.landingX, 1), fl: plan.floor, arc: roundTo(plan.arc, 2), du: roundTo(plan.duration, 3) } });
  refreshEquipment();
  requestFrame();
}

function clearControls() {
  held.clear();
  itemHolds.clear();
  setGrenadePreparation(null);
  aimHeld = false;
  player.flashlight = false;
  setAiming(false);
}

function resetInput() {
  clearControls();
  player.direction = 0;
  player.running = false;
  player.crouched = false;
  if (canAct(player)) player.speed = 0;
  player.bodyTurn = null;
}

function toggleInventory() {
  inventoryCase.hidden = !inventoryCase.hidden;
  if (inventoryCase.hidden) {
    inventory.cancelDrag();
    caseDrag.stop();
    if (inventoryCase.contains(document.activeElement)) canvas.focus({ preventScroll: true });
  } else {
    inventory.refresh();
    caseDrag.fit();
    window.SCSession.playUI("open");
  }
}

function setCharacter() {
  const { id, name, role } = characters[characterIndex];
  player.character = id;
  player.survival = createSurvivalState(id, session?.rooms.room?.code);
  inventoryVersion = 0;
  player.gait = .24;
  player.attack = null;
  player.shotRecovery = 0;
  player.flashlight = false;
  held.delete("KeyF");
  player.radio = null;
  player.climb = null;
  player.ability = player.condition = null;
  player.invulnerable = 0;
  player.bleedout = 0;
  combat.clear();
  grenades.clear();
  inventory.setItems(player.survival.inventory, id);
  characterButton.title = `${name} · Trocar personagem de teste (C)`;
  characterButton.setAttribute("aria-label", `Trocar personagem de teste. Atual: ${name}, ${role}`);
  hud.setCharacter(characters[characterIndex], player.survival);
  requestFrame();
}

function bindControls() {
  const { door } = artwork;
  helpPrompt.addEventListener("click", () => {
    if (startRescue()) canvas.focus({ preventScroll: true });
  });
  characterButton.addEventListener("click", () => {
    if (door.active || !canAct(player) || player.preparingGrenade || (player.attack && player.attack.kind !== "fire")) return;
    characterIndex = (characterIndex + 1) % characters.length;
    setCharacter();
    canvas.focus({ preventScroll: true });
  });
  characterButton.disabled = false;
  // Em uma sala, o personagem vem do lobby e não pode ser trocado durante a fase.
  if (net.online) {
    characterButton.hidden = true;
    characterButton.style.display = "none";
  }
  setCharacter();

  for (const button of dialogButtons) {
    button.addEventListener("click", () => {
      resetInput();
      const panel = document.getElementById(button.getAttribute("aria-controls"));
      if (!button.hasAttribute("data-audio-options") && !panel.open) panel.showModal();
      requestFrame();
    });
  }
  for (const panel of document.querySelectorAll(".level-shortcuts, .level-journal")) {
    panel.addEventListener("click", event => {
      if (event.target === panel) panel.close();
    });
  }
  window.addEventListener("keydown", (event) => {
    const { code } = event;
    if (hasOpenDialog() || event.isComposing || event.metaKey) return;
    if (code === "AltLeft" || code === "AltRight") {
      event.preventDefault();
      if (!event.repeat && !door.active && !player.attack && !player.preparingGrenade && player.grounded
        && canAct(player) && !inventory.inUse(event.target)) {
        if (beginRoll(player, movementInput() || player.facing)) {
          aimHeld = false;
          itemHolds.clear();
        }
        requestFrame();
      }
      return;
    }
    if (event.altKey) return;
    if (inventory.dismissMenuKey(event)) return;
    if (inventory.rotateKey(event)) {
      event.stopPropagation();
      return;
    }
    if (door.active && (code === "Space" || code === "Escape" || code === "KeyE" || code === "Tab")) {
      event.preventDefault();
      if (!event.repeat) {
        if (code === "Tab") door.moveFocus(event.shiftKey);
        else if (code === "Space" && !event.target?.closest?.(".lock-cancel")) door.strike();
        else door.close();
      }
      requestFrame();
      return;
    }
    if (code === "KeyE" && !event.repeat && (escapeGrapple(player) || startRescue())) {
      event.preventDefault();
      requestFrame();
      return;
    }
    const number = /^(?:Digit|Numpad)(\d)$/.exec(code)?.[1];
    const slot = consumableKeys[code];
    const isControl = code === "Tab" || code === "KeyR" || code === "KeyF" || slot || number !== undefined || movementKeys.has(code)
      || (code === "Escape" && !inventoryCase.hidden);
    if (!isControl) return;
    event.preventDefault();
    event.stopPropagation();
    if (code === "Tab" || code === "Escape") {
      if (!event.repeat) toggleInventory();
      return;
    }
    if (door.active || ((player.radio || player.climb) && !movementKeys.has(code))) return;
    if (code === "KeyF") {
      if (!event.repeat && artwork.playerArt.supportsFlashlight(player)) {
        held.add(code);
        requestFrame();
      }
      return;
    }
    if (number !== undefined) {
      if (!event.repeat && !inventoryCase.hidden) {
        const target = hovered ? document.elementFromPoint(hovered.x, hovered.y) : event.target;
        if (inventoryCase.contains(target)) {
          const item = inventory.itemAt(target);
          if (assignWeaponShortcut(player.survival, number, item)) {
            inventory.refresh();
            window.SCSession.playInventory("click");
          }
          return;
        }
      }
      if (!event.repeat && !player.attack && !player.preparingGrenade && canAct(player)) {
        movePlayer(0);
        if (canAct(player) && equipShortcut(player.survival, number)) refreshEquipment();
      }
      return;
    }
    if (slot) {
      if (!event.repeat && !itemHolds.has(slot)) itemHolds.set(slot, { started: performance.now(), used: false });
      requestFrame();
      return;
    }
    if (code === "KeyR") {
      event.preventDefault();
      if (!event.repeat) startReload();
      return;
    }
    if (!movementKeys.has(code)) return;
    event.preventDefault();
    held.add(code);
    requestFrame();
  }, true);
  window.addEventListener("keyup", (event) => {
    const slot = consumableKeys[event.code];
    if (slot && !hasOpenDialog() && !door.active) {
      event.preventDefault();
      const gesture = itemHolds.get(slot);
      const now = performance.now();
      if (inventory.inUse(event.target)) {
        itemHolds.delete(slot);
        if (slot === "grenade") setGrenadePreparation(null);
        requestFrame();
        return;
      }
      if (gesture && slot === "herb") advanceItemHolds(now);
      itemHolds.delete(slot);
      if (slot === "grenade") setGrenadePreparation(null);
      if (gesture && !gesture.used && now - gesture.started < holdThreshold && !player.attack
        && !player.preparingGrenade && canAct(player)) {
        if (slot === "herb" && door.interact()) {
          requestFrame();
          return;
        }
        movePlayer(0);
        if (canAct(player)) {
          cycleConsumable(player.survival, slot);
          refreshEquipment();
        }
      }
      requestFrame();
      return;
    }
    if (held.delete(event.code)) requestFrame();
  });
  inventoryCase.addEventListener("pointerenter", () => {
    if (!itemHolds.size) return;
    itemHolds.clear();
    setGrenadePreparation(null);
    requestFrame();
  });
  canvas.addEventListener("pointerdown", (event) => {
    if (event.pointerType === "mouse" && event.button === 2) canvas.setPointerCapture(event.pointerId);
  });
  // Mouse events report each individual press even when both buttons are held at once.
  canvas.addEventListener("mousedown", (event) => {
    if (door.active || player.radio || player.climb || hasOpenDialog() || (event.button !== 0 && event.button !== 2)) return;
    canvas.focus({ preventScroll: true });
    trackPointer(event);
    advanceItemHolds(performance.now());
    if (player.preparingGrenade) {
      if (event.button === 0) confirmGrenade();
      event.preventDefault();
      return;
    }
    if (event.button === 2) aimHeld = true;
    // A frenagem começa antes de verificar se a ação do clique está liberada.
    movePlayer(0, event.button === 0);
    if (event.button === 0) attack();
    event.preventDefault();
  });
  window.addEventListener("pointermove", (event) => {
    hovered = { x: event.clientX, y: event.clientY };
    if (event.target === canvas && !door.active && !hasOpenDialog()) trackPointer(event);
    if (!(event.buttons & 2)) {
      aimHeld = false;
      setAiming(false);
    }
  });
  function releaseAim(event) {
    if (event.button === 2 || !(event.buttons & 2)) {
      aimHeld = false;
      setAiming(false);
    }
  }
  window.addEventListener("mouseup", releaseAim, true);
  window.addEventListener("pointerup", releaseAim, true);
  canvas.addEventListener("lostpointercapture", releaseAim);
  window.addEventListener("pointercancel", resetInput);
  document.getElementById("level").addEventListener("contextmenu", event => event.preventDefault());
  window.addEventListener("blur", resetInput);
  voice?.events.addEventListener("change", requestFrame);
  motionPreference.addEventListener("change", requestFrame);
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) {
      resetInput();
      syncVoiceState();
      pendingPaint = null;
      previousFrame = undefined;
    } else {
      syncVoiceState();
      requestFrame();
    }
  });
  window.addEventListener("sc-frame-visibility", ({ detail }) => {
    frameVisible = detail;
    previousFrame = undefined;
    if (!detail) {
      resetInput();
      net.end();
      voice?.setLevelState({ active: false });
      pendingPaint = null;
      levelScene.game.pause();
    }
    if (detail) {
      levelScene.game.resume();
      resize();
      requestFrame();
      if (artwork) {
        net.begin();
        syncVoiceState();
      }
    }
  });
}

const scenerySources = [farArt, nearArt, foregroundArt, dividerArt, ...gameplayParts.map(({ src }) => src)];

async function start(scene, loadImage) {
  const [playerArt, signs, far, near, atlas, dividerAtlas, ...images] = await Promise.all([
    createLevelPlayer(loadImage),
    createLevelSigns(gameplayParts[0], loadImage),
    ...scenerySources.map(loadImage),
  ]);
  const yieldForPage = () => new Promise(resolve => setTimeout(resolve, 0));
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
  await yieldForPage();
  const nearNight = lighting.grade(cutVillageSky(near), "near");
  await yieldForPage();
  for (const [name, sprite] of Object.entries(sprites)) {
    sprite.image = lighting.grade(sprite.image, "foreground");
    sprite.animation = wind.create(sprite.image, "foreground", name);
    if (lowPower || !frameVisible) await yieldForPage();
  }
  // A árvore reduzida deixa visível o corte superior da folha. Dissolve a copa junto a esse limite.
  const exitTreeImage = document.createElement("canvas");
  exitTreeImage.width = sprites.tree.image.width;
  exitTreeImage.height = sprites.tree.image.height;
  const exitTreePaint = exitTreeImage.getContext("2d");
  exitTreePaint.drawImage(sprites.tree.image, 0, 0);
  exitTreePaint.globalCompositeOperation = "destination-in";
  const canopy = exitTreePaint.createLinearGradient(0, 0, 0, exitTreeImage.height * .12);
  canopy.addColorStop(0, "transparent");
  canopy.addColorStop(1, "#000");
  exitTreePaint.fillStyle = canopy;
  exitTreePaint.fillRect(0, 0, exitTreeImage.width, exitTreeImage.height);
  const exitTree = wind.create(exitTreeImage, "foreground", "tree");
  for (const [i, piece] of gameplay.entries()) {
    piece.animation = wind.create(lighting.grade(piece.image, "gameplay"), "gameplay", i + 1);
    await yieldForPage();
  }
  for (const [i, piece] of dividers.entries()) {
    piece.animation = wind.create(lighting.grade(piece.image, "divider"), "divider", i);
    if (lowPower || !frameVisible) await yieldForPage();
  }
  const door = createLevelDoor(
    (kind, entrance) => {
      window.SCSession.playUI(kind);
      net.event({ e: "door", s: kind, x: Math.round(entrance.x) });
    },
    () => {
      canvas.focus({ preventScroll: true });
      requestFrame();
    },
    (entrance, room) => {
      player.x = entrance.x + (room ? 34 : -28);
      settleElevation(player, room?.bottom.id ?? entrance.surface);
      player.facing = player.targetFacing = room ? 1 : -1;
      levelScene.cameras.main.scrollX = cameraTarget();
      updateLevelRain(Boolean(room), player.x, entrance.x);
      requestFrame();
    },
    x => {
      if (hasOpenDialog() || player.attack || player.preparingGrenade || !canAct(player)) return false;
      if (!inventoryCase.hidden) toggleInventory();
      resetInput();
      player.facing = player.targetFacing = Math.sign(x - player.x) || player.facing;
      requestFrame();
      return true;
    }, {
      onUnlock: id => net.world(doorUnlockKey(id)),
      hasPick: () => player.survival.inventory.some(item => item.type === "gazua" && item.quantity > 0),
      breakPick: () => {
        const item = player.survival.inventory.find(item => item.type === "gazua" && item.quantity > 0);
        if (item) {
          consumeItem(player.survival, item);
          refreshEquipment();
        }
      },
    });
  artwork = { far: farNight, near: nearNight, nearAnimation: wind.create(nearNight, "near"), sprites, exitTree,
    gameplay: gameplay.toReversed(), dividers, lighting, weather: createLevelWeather(), sky: createLevelSky(farNight), playerArt,
    door, signs, interiors: createInteriorArt(loadImage) };
  levelScene = scene;
  travel = createTravelBody(scene, world, playerRadius);
  const observer = new ResizeObserver(resize);
  observer.observe(canvas);
  resize();
  status.hidden = true;
  canvas.classList.add("level-scene-ready");
  bindControls();
  crew = createRemoteCrew({ playerArt, combat, grenades, groundY: world.groundY,
    listener: () => ({ x: player.x, inside: door.inside, doorX: door.room?.door.x }) });
  window.addEventListener("pagehide", ({ persisted }) => {
    net.end();
    voice?.setLevelState({ active: false });
    if (persisted) scene.game.pause();
    else {
      observer.disconnect();
      voice?.events.removeEventListener("change", requestFrame);
      radioHud.destroy();
      scene.game.destroy(false);
    }
  });
  window.addEventListener("pageshow", ({ persisted }) => {
    if (!persisted || !frameVisible) return;
    scene.game.resume();
    previousFrame = undefined;
    resize();
    net.begin();
    syncVoiceState();
  });
  window.SCSession.stageReady("level");
  if (frameVisible) {
    net.begin();
    syncVoiceState();
  } else scene.game.pause();
}

function reportLevelError(error) {
  console.error(error);
  status.textContent = "Não foi possível carregar o cenário.";
  window.SCSession.stageReady("level", false);
}

createLevelGame({
  canvas,
  sources: [...scenerySources, ...playerImageSources, ...signImageSources, ...interiorImageSources],
  prepare: start,
  update: updateFrame,
  paint: paintFrame,
  onError: reportLevelError,
});
