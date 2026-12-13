import sheetOne from "../src/levels/sprite-sheets/armeiro-sprite-sheet-1.png";
import sheetTwo from "../src/levels/sprite-sheets/armeiro-sprite-sheet-2.png";
import idleSheet from "../src/levels/sprite-sheets/dante/dante-idle.png";
import walkSheet from "../src/levels/sprite-sheets/dante/dante-walk.png";
import runSheet from "../src/levels/sprite-sheets/dante/dante-run.png";
import crouchIdleSheet from "../src/levels/sprite-sheets/dante/dante-crouch-idle.png";
import crouchWalkSheet from "../src/levels/sprite-sheets/dante/dante-crouch-walk.png";
import skidSheet from "../src/levels/sprite-sheets/dante/dante-skid.png";
import meleeSheet from "../src/levels/sprite-sheets/dante/dante-melee.png";
import shortGunSheet from "../src/levels/sprite-sheets/dante/dante-gun-short.png";
import crouchShortGunSheet from "../src/levels/sprite-sheets/dante/dante-crouch-gun-short.png";
import walkingLegsOne from "../src/levels/sprite-sheets/dante/dante-legs-walk-1.png";
import walkingLegsTwo from "../src/levels/sprite-sheets/dante/dante-legs-walk-2.png";
import { inventoryCatalog } from "../shared/starting-kit.js";
import { localAimTilt } from "./level-aim.js";
import { movementPace, walkStrideLength } from "./level-motion.js";
import {
  danteArmedWalkLegs, danteArmedWalkWaists, danteCrouchShortAimFrames,
  danteFrameSheets, danteMotionSheets, danteShortAimFrames,
} from "./dante-sprite-frames.js";

const baseSources = [sheetOne, sheetTwo];
const motionSources = [idleSheet, walkSheet, runSheet, crouchIdleSheet, crouchWalkSheet, skidSheet, meleeSheet];
const shortAimSheets = [
  { source: shortGunSheet, layouts: danteShortAimFrames, scale: .68, waists: danteArmedWalkWaists },
  { source: crouchShortGunSheet, layouts: danteCrouchShortAimFrames, scale: .50 },
];
const walkingLegSources = [walkingLegsOne, walkingLegsTwo];
const optionalSources = [...motionSources, ...shortAimSheets.map(({ source }) => source), ...walkingLegSources];
export const danteAnimationSources = [...baseSources, ...optionalSources];
const crouchedSheetTwo = new Set([
  "crouchAimA", "crouchAimB", "crouchAimC", "crouchAimD", "crouchWalkA", "crouchWalkB",
  "kneel", "kneelRecover", "kneelThrowDraw",
]);

const cycles = {
  idle: ["idleA", "idleB", "idleC", "idleD"],
  walk: ["walkA", "walkD", "walkB", "walkC"],
  run: ["runA", "runB", "runC", "runD"],
  crouch: ["crouchA", "crouchB", "kneel", "kneelRecover"],
  creep: ["creepA", "creepB", "creepC", "creepD"],
  aim: ["aimA", "aimB", "aimC", "aimD"],
  aimWalk: ["aimWalkA", "aimWalkB", "aimWalkC", "aimWalkD"],
  crouchAim: ["crouchAimA", "crouchAimB", "crouchAimC", "crouchAimD"],
  crouchAimWalk: ["crouchAimC", "crouchWalkB", "crouchAimD", "crouchWalkA"],
};

// Os tempos acompanham os eventos do jogo. O impacto e a soltura da
// granada coincidem com os quadros em que a mão atinge a extensão.
const tracks = {
  skid: [[0, "skidBrace"], [.23, "skidReach"], [.52, "skidLow"], [.78, "skidRecover"]],
  fire: [[0, "fireSet"], [.10, "aimD"], [.33, "fireRecover"], [.66, "aimC"]],
  crouchFire: [[0, "crouchAimA"], [.10, "crouchAimD"], [.34, "crouchAimC"], [.66, "crouchAimB"]],
  knife: [[0, "knifeReady"], [.22, "knifeWind"], [.36, "knifeStrike"], [.55, "knifeRecover"], [.83, "knifeReady"]],
  ready: [[0, "throwReady"], [.18, "knifeReady"], [.45, "throwDraw"], [.78, "throwWind"]],
  throw: [[0, "throwWind"], [.36, "throwRelease"], [.60, "throwRecover"], [.87, "throwReady"]],
  crouchThrow: [[0, "kneel"], [.22, "crouchB"], [.36, "kneelThrowDraw"], [.65, "kneelRecover"], [.87, "crouchA"]],
  crouchReady: [[0, "crouchA"], [.22, "crouchB"], [.50, "kneel"], [.79, "kneelThrowDraw"]],
  heal: [[0, "healReady"], [.17, "reloadA"], [.30, "healRaise"], [.66, "healLower"], [.84, "healReady"]],
  reload: [[0, "reloadA"], [.22, "reloadB"], [.56, "reloadC"], [.75, "reloadA"], [.91, "healLower"]],
};

const clamp = (value, low, high) => Math.min(high, Math.max(low, value));
const phaseOf = value => ((value % 1) + 1) % 1;
const isMoving = player => Boolean(player.direction && Math.abs(player.speed) > 7);
const TAU = 2 * Math.PI;
// Largura do cinto das pernas de caminhada, em unidades da cena. Equivale à cintura do sprite de
// mira parada (cerca de 55 px × .68), o que dá às coxas e canelas a mesma espessura visual.
const walkingBeltWidth = 37.5;
// Recuo do disparo: o impulso sobe em cerca de 30 ms e se dissipa em ~0,25 s.
function fireKick(action, reduced) {
  if (action?.kind !== "fire") return 0;
  const rise = clamp(action.age / .03, 0, 1);
  const fall = Math.max(0, 1 - Math.max(0, action.age - .03) / .24);
  return rise * fall * fall * (reduced ? .45 : 1);
}
// O ferrolho vai para trás quase instantaneamente e volta antes do resto do corpo.
function slideKick(action, reduced) {
  if (action?.kind !== "fire") return 0;
  const rise = clamp(action.age / .014, 0, 1);
  const fall = Math.max(0, 1 - Math.max(0, action.age - .014) / .085);
  return rise * fall * (reduced ? .5 : 1);
}
// A cadência visual toma como referência os oito quadros da caminhada.
const locomotionFrameRate = 8 * movementPace.walk / walkStrideLength;
const locomotionRates = {
  walk: locomotionFrameRate * 1.20,
  run: locomotionFrameRate * 1.20,
  creep: locomotionFrameRate * .82,
};
function crouchScale(name) {
  if (name.startsWith("creep")) return 1.18;
  return /^(crouch|kneel)/.test(name) ? 1.155 : 1;
}

function isolateSilhouette({ data, width, height }) {
  // Os recortes retangulares se sobrepõem na folha de corrida. Conserva
  // a silhueta principal e os pixels semitransparentes junto ao contorno.
  const size = width * height;
  const visited = new Uint8Array(size);
  const pending = new Uint32Array(size);
  let main = new Uint32Array();
  for (let start = 0; start < size; start++) {
    if (visited[start] || data[start * 4 + 3] < 60) continue;
    let read = 0, count = 1;
    pending[0] = start;
    visited[start] = 1;
    while (read < count) {
      const pixel = pending[read++];
      const x = pixel % width;
      const neighbors = [x > 0 ? pixel - 1 : -1, x < width - 1 ? pixel + 1 : -1, pixel - width, pixel + width];
      for (const neighbor of neighbors) {
        if (neighbor < 0 || neighbor >= size || visited[neighbor] || data[neighbor * 4 + 3] < 60) continue;
        pending[count++] = neighbor;
        visited[neighbor] = 1;
      }
    }
    if (count > main.length) main = pending.slice(0, count);
  }
  visited.fill(0);
  for (const pixel of main) visited[pixel] = 1;
  for (let pixel = 0; pixel < size; pixel++) {
    const alpha = pixel * 4 + 3;
    if (visited[pixel] || !data[alpha]) continue;
    const x = pixel % width, y = Math.floor(pixel / width);
    let edge = false;
    if (data[alpha] < 60) {
      for (let dy = Math.max(-1, -y); dy <= Math.min(1, height - y - 1); dy++) {
        for (let dx = Math.max(-1, -x); dx <= Math.min(1, width - x - 1); dx++) {
          edge ||= visited[pixel + dy * width + dx] === 1;
        }
      }
    }
    if (!edge) data[alpha] = 0;
  }
}

function compileFrame(sheet, [bounds, anchor, eye, hand, muzzle], scale, { matte, isolated, lift, melee, shoulder } = {}) {
  const [left, top, right, bottom] = bounds;
  const margin = 4;
  const image = document.createElement("canvas");
  image.width = right - left + 1 + margin * 2;
  image.height = bottom - top + 1 + margin * 2;
  const context = image.getContext("2d", { willReadFrequently: true });
  context.drawImage(sheet, left - margin, top - margin, image.width, image.height,
    0, 0, image.width, image.height);
  const pixels = context.getImageData(0, 0, image.width, image.height);
  // A folha de idle tem fundo claro parcialmente opaco. O alpha e a
  // luminância separam esse fundo e a sombra do contorno do personagem.
  for (let i = 3; i < pixels.data.length; i += 4) {
    const alpha = pixels.data[i];
    if (matte) {
      const luminance = .2126 * pixels.data[i - 3] + .7152 * pixels.data[i - 2] + .0722 * pixels.data[i - 1];
      const edge = alpha >= 228 ? 1 : clamp((212 - luminance) / 40, 0, 1);
      pixels.data[i] = alpha * clamp((alpha - 172) / 63, 0, 1) * edge;
    } else if (alpha < 96) {
      pixels.data[i] = Math.max(0, (alpha - 26) * 96 / 70);
    }
  }
  if (isolated) isolateSilhouette(pixels);
  context.putImageData(pixels, 0, 0);
  const project = point => point && [(point[0] - anchor) * scale, (point[1] - bottom - 1) * scale];
  return {
    image, scale, lift,
    left: (left - margin - anchor) * scale,
    top: (top - margin - bottom - 1) * scale,
    eye: project(eye), hand: project(hand), muzzle: project(muzzle), shoulder: project(shoulder),
    meleeAngle: melee?.angle, supportGrip: project(melee?.support),
  };
}

function cropWalkingTorso(frame, [bounds, anchor], hem) {
  const image = document.createElement("canvas");
  image.width = frame.image.width;
  image.height = frame.image.height;
  const context = image.getContext("2d");
  context.drawImage(frame.image, 0, 0);
  const pixels = context.getImageData(0, 0, image.width, image.height);
  const sourceLeft = Math.round(anchor + frame.left / frame.scale);
  const sourceTop = Math.round(bounds[3] + 1 + frame.top / frame.scale);
  const feather = 5;
  let segment = 0;
  for (let x = 0; x < image.width; x++) {
    const sheetX = sourceLeft + x;
    while (segment < hem.length - 2 && sheetX > hem[segment + 1][0]) segment++;
    const [[x1, y1], [x2, y2]] = hem.slice(segment, segment + 2);
    const cutoff = y1 + (y2 - y1) * clamp((sheetX - x1) / (x2 - x1), 0, 1) - sourceTop;
    for (let y = Math.max(0, Math.floor(cutoff - feather)); y < image.height; y++) {
      const alpha = (y * image.width + x) * 4 + 3;
      pixels.data[alpha] *= clamp((cutoff - y) / feather, 0, 1);
    }
  }
  context.putImageData(pixels, 0, 0);
  return image;
}

function compileWalkingLegs(sheets) {
  if (sheets.length !== walkingLegSources.length || !sheets.every(Boolean)) return null;
  return danteArmedWalkLegs.map(([index, bounds, [beltLeft, beltRight]]) => {
    const beltCenter = (beltLeft + beltRight) / 2;
    const { image, left, top } = compileFrame(sheets[index], [bounds, beltCenter], 1,
      { matte: index === 0, isolated: true });
    const scaleX = walkingBeltWidth / (beltRight - beltLeft + 1);
    const length = bounds[3] - bounds[1] + 1;
    return { image, left: left * scaleX, width: image.width * scaleX, top: top / length, height: image.height / length };
  });
}

function shortAimDeformation(frame, [gripX, gripY], rotation) {
  const [handX, handY] = frame.hand;
  const dx = gripX - handX, dy = gripY - handY;
  if (Math.hypot(dx, dy) < .001 && Math.abs(rotation) < .0001) return null;
  const [shoulderX, shoulderY] = frame.shoulder;
  const [gloveLeft, high, low] = frame.glove;
  const armStart = Math.min(shoulderX - 4, gloveLeft - 12);
  const top = Math.min(frame.top, high - 8 + 1.5 * Math.min(0, dy));
  const bottom = Math.max(low + 20 + 1.5 * Math.max(0, dy), shoulderY + 33);
  const cos = Math.cos(rotation), sin = Math.sin(rotation);
  return {
    columns: [frame.left, armStart, gloveLeft, frame.left + frame.image.width * frame.scale],
    rows: [top, high, low, bottom],
    point(x, y) {
      // A luva inteira acompanha a empunhadura sem deformar. A transição fica na manga.
      const horizontal = clamp((x - armStart) / (gloveLeft - armStart), 0, 1);
      const vertical = y < high ? clamp((y - top) / (high - top), 0, 1)
        : y > low ? clamp((bottom - y) / (bottom - low), 0, 1) : 1;
      const weight = horizontal * vertical;
      const wristX = x - handX, wristY = y - handY;
      return [x + (dx + wristX * cos - wristY * sin - wristX) * weight,
        y + (dy + wristX * sin + wristY * cos - wristY) * weight];
    },
  };
}

function aimDeformation(frame, angle) {
  const [handX, handY] = frame.hand;
  const [muzzleX, muzzleY] = frame.muzzle;
  const pivotX = Math.min(handX, muzzleX) - 24;
  const pivotY = handY + 4;
  const high = Math.min(handY, muzzleY) - 10;
  const low = Math.max(handY, muzzleY) + 13;
  const right = frame.left + frame.image.width * frame.scale;
  const bottom = Math.min(frame.top + frame.image.height * frame.scale - 2, low + 39);
  const shoulder = Math.max(frame.left + 1, pivotX - 12);
  const forward = Math.min(right - 1, Math.max(shoulder + 1, handX - 7, pivotX + 15));
  const cos = Math.cos(angle), sin = Math.sin(angle);
  return {
    columns: [frame.left, shoulder, forward, right],
    rows: [frame.top, high, low, bottom],
    point(x, y) {
      // A faixa entre a mão e a boca da arma gira inteira. O ombro,
      // o topo da cabeça e a cintura prendem a deformação ao restante da pose.
      const horizontal = clamp((x - shoulder) / (forward - shoulder), 0, 1);
      const vertical = y < high ? clamp((y - frame.top) / (high - frame.top), 0, 1)
        : y > low ? clamp((bottom - y) / (bottom - low), 0, 1) : 1;
      const weight = horizontal * vertical;
      const dx = x - pivotX, dy = y - pivotY;
      return [x + (dx * cos - dy * sin - dx) * weight, y + (dx * sin + dy * cos - dy) * weight];
    },
  };
}

function paintTriangle(context, frame, source, output) {
  const [[sx, sy], [sx1, sy1], [sx2, sy2]] = source;
  const [[x, y], [x1, y1], [x2, y2]] = output;
  const ux = sx1 - sx, uy = sy1 - sy, vx = sx2 - sx, vy = sy2 - sy;
  const determinant = ux * vy - uy * vx;
  const a = ((x1 - x) * vy - (x2 - x) * uy) / determinant;
  const b = ((y1 - y) * vy - (y2 - y) * uy) / determinant;
  const c = ((x2 - x) * ux - (x1 - x) * vx) / determinant;
  const d = ((y2 - y) * ux - (y1 - y) * vx) / determinant;
  const cx = (x + x1 + x2) / 3, cy = (y + y1 + y2) / 3;
  context.save();
  context.beginPath();
  for (const [n, [px, py]] of output.entries()) {
    const overlap = .52 / Math.max(1, Math.hypot(px - cx, py - cy));
    const edgeX = px + (px - cx) * overlap, edgeY = py + (py - cy) * overlap;
    if (n === 0) context.moveTo(edgeX, edgeY);
    else context.lineTo(edgeX, edgeY);
  }
  context.closePath();
  context.clip();
  context.transform(a, b, c, d, x - a * sx - c * sy, y - b * sx - d * sy);
  context.drawImage(frame.image, frame.left, frame.top,
    frame.image.width * frame.scale, frame.image.height * frame.scale);
  context.restore();
}

function drawAimingFrame(context, frame, aim) {
  const { columns, rows } = aim;
  const lastRow = rows.at(-1);
  const cutAt = (lastRow - frame.top) / frame.scale;
  const height = frame.image.height - cutAt;
  context.drawImage(frame.image, 0, cutAt, frame.image.width, height,
    frame.left, lastRow, frame.image.width * frame.scale, height * frame.scale);

  const vertex = rows.map(y => columns.map(x => aim.point(x, y)));
  for (let row = 0; row < rows.length - 1; row++) {
    for (let column = 0; column < columns.length - 1; column++) {
      const [x, right] = [columns[column], columns[column + 1]];
      const [y, bottom] = [rows[row], rows[row + 1]];
      const [a, b] = [vertex[row][column], vertex[row][column + 1]];
      const [c, d] = [vertex[row + 1][column], vertex[row + 1][column + 1]];
      paintTriangle(context, frame, [[x, y], [right, y], [x, bottom]], [a, b, c]);
      paintTriangle(context, frame, [[right, y], [right, bottom], [x, bottom]], [b, d, c]);
    }
  }
}

export function createDanteAnimator(sheets) {
  const frames = {};
  const availableCycles = { ...cycles };
  const availableTracks = { ...tracks };
  for (const [index, sheet] of sheets.slice(0, baseSources.length).entries()) {
    for (const [name, layout] of Object.entries(danteFrameSheets[index])) {
      const scale = index === 0 ? .84 : crouchedSheetTwo.has(name) ? 1.10 : 1.22;
      frames[name] = compileFrame(sheet, layout, scale * crouchScale(name));
    }
  }
  for (const [index, { cycle, order, tracks: sheetTracks, frames: layouts, matte, isolated }] of danteMotionSheets.entries()) {
    const sheet = sheets[baseSources.length + index];
    if (!sheet) continue;
    const names = sheetTracks ? Object.values(sheetTracks).flatMap(keys => keys.map(([, frame]) => frame)) : order;
    for (const name of names) {
      const [layout, height, lift, melee] = layouts[name];
      const [, top, , bottom] = layout[0];
      const scale = height * crouchScale(name) / (bottom - top + 1);
      frames[name] = compileFrame(sheet, layout, scale, { matte, isolated, lift, melee });
    }
    if (sheetTracks) {
      Object.assign(availableTracks, sheetTracks);
    } else {
      availableCycles[cycle] = order;
    }
  }
  const aimSheetStart = baseSources.length + motionSources.length;
  const walkingLegs = compileWalkingLegs(sheets.slice(aimSheetStart + shortAimSheets.length));
  const [standingShortAim, crouchedShortAim] = shortAimSheets.map(({ layouts, scale, waists }, index) => {
    const sheet = sheets[aimSheetStart + index];
    if (!sheet) return null;
    return layouts.map(([degrees, layout, shoulder, glove]) => {
      const tilt = degrees * Math.PI / 180;
      const frame = compileFrame(sheet, layout, scale, { isolated: true, shoulder });
      const [bounds, anchor] = layout;
      const ground = bounds[3] + 1;
      frame.glove = [(glove[0] - anchor) * scale, (glove[1] - ground) * scale, (glove[2] - ground) * scale];
      const [handX, handY] = frame.hand;
      // A referência da arma gira com os pixels do punho.
      frame.handForward = [handX + 3 * Math.cos(tilt), handY + 3 * Math.sin(tilt)];
      const waist = walkingLegs && waists?.[degrees];
      if (!waist) return { tilt, frame };
      const [[waistX, waistY], hem] = waist;
      return { tilt, frame, torso: { ...frame, image: cropWalkingTorso(frame, layout, hem) },
        waist: [(waistX - anchor) * scale, (waistY - ground) * scale] };
    });
  });

  function shortAimFor(player, weapon = player.survival?.weapon ?? "usp-s") {
    if (inventoryCatalog[weapon]?.aimClass !== "short") return null;
    if (isMoving(player) && (player.crouched || !walkingLegs)) return null;
    return player.crouched ? crouchedShortAim : standingShortAim;
  }

  function supportsShortAim(player) {
    return Boolean(shortAimFor(player));
  }

  function selectShortAim(shortAimPoses, targetTilt, action, weapon, gait, reduced) {
    const lowestTilt = shortAimPoses[0].tilt, highestTilt = shortAimPoses.at(-1).tilt;
    const heading = clamp(targetTilt, lowestTilt, highestTilt);
    const sway = gait !== null && !reduced ? Math.sin(gait * TAU) : 0;
    const tilt = clamp(heading - sway * .018, lowestTilt, highestTilt);
    const index = shortAimPoses.findIndex(pose => pose.tilt >= tilt);
    const after = shortAimPoses[index];
    const before = shortAimPoses[Math.max(0, index - 1)];
    const blend = before === after ? 0 : (tilt - before.tilt) / (after.tilt - before.tilt);
    const selected = blend < .5 ? before : after;
    const { frame, tilt: authoredTilt } = selected;
    const kick = fireKick(action, reduced);
    const slide = slideKick(action, reduced);
    // A mão recua ao longo da arma e sobe um pouco; o cano "empina" e o tronco pende para trás.
    const grip = before.frame.hand.map((coordinate, axis) =>
      coordinate + (after.frame.hand[axis] - coordinate) * blend
        - kick * 5.4 * (axis ? Math.sin(tilt) : Math.cos(tilt)) - (axis ? kick * 1.7 : 0));
    const lean = -kick * .016;
    const aim = shortAimDeformation(frame, grip, tilt - authoredTilt - kick * .17);
    const pose = { frame, shiftX: -kick * 2.2, shiftY: 0, angle: lean, aim, gun: { weapon, slide: slide * 2.4 } };
    if (gait === null) return pose;

    const legs = walkingLegs[Math.floor(gait * walkingLegs.length)];
    const [waistX, waistY] = selected.waist;
    // A cintura fica na mesma altura da pose de mira parada; só oscila com o passo.
    const strideHeight = -waistY + 3.8 + sway ** 2 * 2.4;
    const hipX = sway * 1.5;
    const angle = heading - tilt + lean;
    const cos = Math.cos(angle), sin = Math.sin(angle);
    return { ...pose, frame: selected.torso, angle,
      shiftX: hipX - waistX * cos + waistY * sin - kick * 2.2,
      shiftY: 5 - strideHeight - waistX * sin - waistY * cos,
      legs: { frame: legs, hipX, strideHeight } };
  }

  function select(player, time, reduced) {
    const skid = player.turn?.kind === "skid" ? player.turn : null;
    const action = skid ? null : player.attack;
    const moving = isMoving(player);
    const backwards = moving && player.direction !== player.facing;
    const armed = !skid && (player.aiming || action?.kind === "fire");
    const weapon = player.survival?.weapon ?? "usp-s";
    const shortAim = armed && shortAimFor(player, weapon);
    const heading = action?.kind === "fire" ? action.heading : player.weaponHeading;
    const targetTilt = armed ? localAimTilt(heading, player.facing) : 0;
    // As ações em marcha sem quadros correspondentes e a mira quase
    // vertical continuam usando as articulações do rig anterior.
    if (!skid && ((player.preparingGrenade && moving) || (action?.kind === "heal" && moving)
      || (player.crouched && action?.kind === "reload")
      || (armed && !shortAim && weapon !== "usp-s"))) return null;

    let cycle;
    let track;
    let progress;
    let item;
    let melee;
    if (skid) {
      track = skid.motion === player.facing ? "skid" : "skidBackward";
      if (!availableTracks[track]) return null;
      progress = skid.age / skid.duration;
    } else if (action?.kind === "knife") {
      melee = action.melee ?? player.survival?.melee ?? "knife";
      const style = inventoryCatalog[melee]?.meleeHands === 2 ? "meleeTwoHands" : "meleeOneHand";
      track = availableTracks[style] ? style : "knife";
      progress = action.age / action.duration;
    } else if (action?.kind === "heal") {
      track = "heal";
      progress = action.age / action.duration;
      if (action.age < action.cue) item = action.item.type;
    } else if (action?.kind === "reload") {
      track = "reload";
      progress = action.age / action.duration;
    } else if (action?.kind === "throw") {
      track = action.crouched ? "crouchThrow" : "throw";
      progress = action.age / action.duration;
      if (action.age < action.cue) item = action.type;
    } else if (player.preparingGrenade) {
      track = player.crouched ? "crouchReady" : "ready";
      progress = (time - player.grenadeRaisedAt) / .24;
      item = player.preparingGrenade;
    } else if (shortAim) {
      const tilt = localAimTilt(player.aiming ? player.weaponHeading : heading, player.facing);
      const gait = moving ? phaseOf(player.gait * (backwards ? -1 : 1)) : null;
      return selectShortAim(shortAim, tilt, action, weapon, gait, reduced);
    } else if (action?.kind === "fire") {
      if (moving) cycle = player.crouched ? "crouchAimWalk" : "aimWalk";
      else {
        track = player.crouched ? "crouchFire" : "fire";
        progress = action.age / action.duration;
      }
    } else if (armed) {
      cycle = player.crouched ? (moving ? "crouchAimWalk" : "crouchAim") : (moving ? "aimWalk" : "aim");
    } else if (player.crouched) {
      cycle = moving ? "creep" : "crouch";
    } else if (moving) {
      cycle = player.running && !backwards ? "run" : "walk";
    } else {
      cycle = "idle";
    }

    let name;
    let step;
    let next;
    const direction = backwards ? -1 : 1;
    let motionPhase = player.gait * direction;
    if (track) {
      const keys = availableTracks[track];
      const index = keys.findLastIndex(([start]) => clamp(progress, 0, 1) >= start);
      const [start, frame] = keys[Math.max(0, index)];
      name = frame;
      step = clamp((progress - start) / ((keys[index + 1]?.[0] ?? 1) - start), 0, 1);
    } else {
      const sequence = availableCycles[cycle];
      const frameRate = locomotionRates[cycle];
      if (frameRate) {
        motionPhase = direction * time * frameRate / sequence.length;
      }
      const phase = moving || frameRate ? phaseOf(motionPhase) : phaseOf(time / 2.7);
      const index = (reduced && !moving ? 0 : phase) * sequence.length;
      const key = Math.floor(index);
      name = sequence[key];
      next = frames[sequence[(key + (backwards ? sequence.length - 1 : 1)) % sequence.length]];
      step = phaseOf(index);
    }
    const frame = frames[name];
    const motion = reduced ? 0 : Math.sin(Math.PI * step);
    const anticipation = clamp(((backwards ? 1 - step : step) - .38) / .62, 0, 1);
    const transfer = moving && next && !reduced
      ? clamp((next.eye[0] - frame.eye[0]) * .55, -7, 7) * anticipation ** 2 : 0;
    const runAir = name === "runA" ? -5.2 : name === "runD" ? -2.4 : 0;
    const breath = !moving && !track && !armed && !reduced ? -Math.sin(time * 2.8) * .55 : 0;
    const recoil = action?.kind === "fire" ? (1 - clamp(action.age / .18, 0, 1)) ** 2 : 0;
    const throwLean = track === "throw" && progress < .36 ? Math.sin(Math.PI * progress / .36) * 2.6 : 0;
    const shiftX = transfer + throwLean - recoil * 2.8;
    const shiftY = frame.lift === undefined
      ? runAir + breath - Number(cycle === "run") * motion * 1.35 : -frame.lift;
    const angle = moving && cycle && !reduced
      ? Math.sin(motionPhase * TAU) * (cycle === "run" ? .023 : .014) : 0;
    let aim = null;
    if (armed && frame.muzzle && frame.hand) {
      const horizontal = frame.muzzle[0] - frame.hand[0];
      const authoredTilt = Math.atan2(frame.muzzle[1] - frame.hand[1] + 4 * frame.scale, horizontal);
      if (Math.abs(targetTilt) > .99) return null;
      const adjust = targetTilt - authoredTilt - recoil * .10 - angle;
      if (Math.abs(adjust) > .022) aim = aimDeformation(frame, clamp(adjust, -.83, .83));
    }
    return { frame, shiftX, shiftY, angle, aim, item, melee, track, progress };
  }

  function point(pose, name) {
    const from = pose?.frame[name];
    if (!from) return null;
    const [x, y] = pose.aim ? pose.aim.point(...from) : from;
    const sin = Math.sin(pose.angle), cos = Math.cos(pose.angle);
    return [x * cos - y * sin + pose.shiftX, x * sin + y * cos + pose.shiftY];
  }

  function draw(context, pose, x, ground) {
    const { frame, shiftX, shiftY, angle, aim } = pose;
    context.save();
    context.translate(x + shiftX, ground + shiftY);
    if (angle) context.rotate(angle);
    if (aim) drawAimingFrame(context, frame, aim);
    else context.drawImage(frame.image, frame.left, frame.top,
      frame.image.width * frame.scale, frame.image.height * frame.scale);
    context.restore();
  }

  function drawLegs(context, pose, x, ground) {
    if (!pose.legs) return;
    const { frame, hipX, strideHeight } = pose.legs;
    context.drawImage(frame.image, x + hipX + frame.left, ground + frame.top * strideHeight,
      frame.width, frame.height * strideHeight);
  }

  return { select, point, draw, drawLegs, supportsShortAim };
}

export async function loadDanteAnimator(loadImage) {
  const optionalSheets = optionalSources.map(async src => {
    try {
      return await loadImage(src);
    } catch (error) {
      console.warn("Usando o ciclo anterior do Dante para uma folha indisponível.", error);
      return null;
    }
  });
  const sheets = await Promise.all([...baseSources.map(async src => loadImage(src)), ...optionalSheets]);
  return createDanteAnimator(sheets);
}
