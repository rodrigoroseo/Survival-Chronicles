import sheetOne from "../src/levels/sprite-sheets/armeiro-sprite-sheet-1.png";
import sheetTwo from "../src/levels/sprite-sheets/armeiro-sprite-sheet-2.png";
import idleSheet from "../src/levels/sprite-sheets/dante/dante-idle.png";
import walkSheet from "../src/levels/sprite-sheets/dante/dante-walk.png";
import runSheet from "../src/levels/sprite-sheets/dante/dante-run.png";
import crouchIdleSheet from "../src/levels/sprite-sheets/dante/dante-crouch-idle.png";
import crouchWalkSheet from "../src/levels/sprite-sheets/dante/dante-crouch-walk.png";
import skidSheet from "../src/levels/sprite-sheets/dante/dante-skid.png";
import meleeSheet from "../src/levels/sprite-sheets/dante/dante-melee.png";
import throwSheet from "../src/levels/sprite-sheets/dante/dante-throw.png";
import healingSheet from "../src/levels/sprite-sheets/dante/dante-healing.png";
import reloadSheet from "../src/levels/sprite-sheets/dante/dante-reload.png";
import groundMeleeSheet from "../src/levels/sprite-sheets/dante/dante-finish-ground.png";
import shortGunSheet from "../src/levels/sprite-sheets/dante/dante-gun-short.png";
import walkingLegsSheet from "../src/levels/sprite-sheets/dante/dante-legs-walk.png";
import flashlightSheet from "../src/levels/sprite-sheets/dante/dante-flashlight.png";
import { inventoryCatalog } from "../shared/starting-kit.js";
import { flashlightAimLimits, localAimTilt, shortAimLimits } from "./level-aim.js";
import { movementPace, walkStrideLength } from "./level-motion.js";
import { danteExtraSheets } from "./dante-extra-frames.js";
import {
  danteArmedWalkLegs, danteArmedWalkWaists, danteFlashlightFrames, danteFrameSheets, danteMotionSheets, danteShortAimFrames,
} from "./dante-sprite-frames.js";

const baseSources = [sheetOne, sheetTwo];
const motionSources = [idleSheet, walkSheet, runSheet, crouchIdleSheet, crouchWalkSheet, skidSheet, meleeSheet,
  throwSheet, healingSheet, reloadSheet, groundMeleeSheet];
const optionalSources = [...motionSources, shortGunSheet, walkingLegsSheet, flashlightSheet,
  ...danteExtraSheets.map(({ source }) => source)];
export const danteAnimationSources = [...baseSources, ...optionalSources];
const crouchedSheetTwo = new Set(["kneel", "kneelRecover"]);

const cycles = {
  idle: ["idleA", "idleB", "idleC", "idleD"],
  walk: ["walkA", "walkD", "walkB", "walkC"],
  run: ["runA", "runB", "runC", "runD"],
  crouch: ["crouchA", "crouchB", "kneel", "kneelRecover"],
  creep: ["creepA", "creepB", "creepC", "creepD"],
  aim: ["aimA", "aimB", "aimC", "aimD"],
  aimWalk: ["aimWalkA", "aimWalkB", "aimWalkC", "aimWalkD"],
};

// Os tempos acompanham os eventos do jogo. O impacto e a soltura da
// granada coincidem com os quadros em que a mão atinge a extensão.
const tracks = {
  skid: [[0, "skidBrace"], [.23, "skidReach"], [.52, "skidLow"], [.78, "skidRecover"]],
  fire: [[0, "fireSet"], [.10, "aimD"], [.33, "fireRecover"], [.66, "aimC"]],
  knife: [[0, "knifeReady"], [.22, "knifeWind"], [.36, "knifeStrike"], [.55, "knifeRecover"], [.83, "knifeReady"]],
  ready: [[0, "throwReady"], [.18, "knifeReady"], [.45, "throwDraw"], [.78, "throwWind"]],
  throw: [[0, "throwWind"], [.36, "throwRelease"], [.60, "throwRecover"], [.87, "throwReady"]],
  heal: [[0, "healReady"], [.17, "reloadA"], [.30, "healRaise"], [.66, "healLower"], [.84, "healReady"]],
  reload: [[0, "reloadA"], [.22, "reloadB"], [.56, "reloadC"], [.75, "reloadA"], [.91, "healLower"]],
};

const clamp = (value, low, high) => Math.min(high, Math.max(low, value));
const phaseOf = value => ((value % 1) + 1) % 1;
const isMoving = player => Boolean(player.direction && Math.abs(player.speed) > 7);
const TAU = 2 * Math.PI;
// Nas sequências de oito quadros, a ação do jogo acontece no começo do quinto.
function progressAtCue({ age, cue, duration }) {
  return age < cue ? .5 * age / cue : .5 + .5 * (age - cue) / (duration - cue);
}

// Largura do cinto das pernas de caminhada, em unidades da cena. Equivale à cintura do sprite de
// mira parada (cerca de 55 px × .68), o que dá às coxas e canelas a mesma espessura visual.
const walkingBeltWidth = 37.5;
const waistOverlap = 5;
const idleBreath = .55;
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
  run: locomotionFrameRate * 1.30,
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

function softenDarkOutlines({ data, width, height }, highlightGain = 1) {
  const source = data.slice();
  const row = width * 4;
  for (let y = 2; y < height - 2; y++) {
    for (let x = 2; x < width - 2; x++) {
      const i = y * row + x * 4;
      const alpha = source[i + 3];
      if (!alpha) continue;
      const luminance = .2126 * source[i] + .7152 * source[i + 1] + .0722 * source[i + 2];
      const shadow = 1 - clamp((luminance - 16) / 50, 0, 1);
      const edge = 1 - Math.min(source[i - 8 + 3], source[i + 8 + 3], source[i - 2 * row + 3], source[i + 2 * row + 3]) / 255;
      const lift = (11 + 21 * edge) * shadow;
      const gain = 1 + (highlightGain - 1) * clamp((luminance - 38) / 84, 0, 1);
      data[i] = source[i] * gain + lift * 1.1;
      data[i + 1] = source[i + 1] * gain + lift;
      data[i + 2] = source[i + 2] * gain + lift * .94;
      data[i + 3] = alpha * (1 - .23 * edge * shadow);
    }
  }
}

function compileFrame(sheet, [bounds, anchor, eye, hand, muzzle], scale,
  { matte, isolated, softenShadows, highlightGain, lift, melee, shoulder } = {}) {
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
  if (softenShadows) softenDarkOutlines(pixels, highlightGain);
  context.putImageData(pixels, 0, 0);
  const frameTop = (top - margin - bottom - 1) * scale;
  const firstVisiblePixel = pixels.data.findIndex((alpha, index) => index % 4 === 3 && alpha >= 128);
  const visibleTop = frameTop + Math.floor(Math.max(0, firstVisiblePixel) / 4 / image.width) * scale;
  const project = point => point && [(point[0] - anchor) * scale, (point[1] - bottom - 1) * scale];
  return {
    image, scale, lift,
    left: (left - margin - anchor) * scale,
    top: frameTop, visibleTop,
    eye: project(eye), hand: project(hand), muzzle: project(muzzle), shoulder: project(shoulder),
    meleeAngle: melee?.angle, supportGrip: project(melee?.support),
  };
}

function cropAlongHem(frame, [bounds, anchor], hem, lowerBody = false) {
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
    const [x1, y1] = hem[segment], [x2, y2] = hem[segment + 1];
    const cutoff = y1 + (y2 - y1) * clamp((sheetX - x1) / (x2 - x1), 0, 1) - sourceTop;
    const start = lowerBody ? 0 : Math.max(0, Math.floor(cutoff - feather));
    const end = lowerBody ? Math.min(image.height, Math.ceil(cutoff - feather)) : image.height;
    for (let y = start; y < end; y++) {
      const alpha = (y * image.width + x) * 4 + 3;
      // A calça passa alguns pixels por trás da barra da jaqueta.
      const coverage = lowerBody ? (y - cutoff + feather * 2) / feather : (cutoff - y) / feather;
      pixels.data[alpha] *= clamp(coverage, 0, 1);
    }
  }
  context.putImageData(pixels, 0, 0);
  return image;
}

function registerWalkingTorso(frame, layout, [[waistX, waistY], hem]) {
  const [bounds, anchor] = layout;
  return { torso: { ...frame, image: cropAlongHem(frame, layout, hem) },
    waist: [(waistX - anchor) * frame.scale, (waistY - bounds[3] - 1) * frame.scale] };
}

function registerActionStance(frame, layout, registration) {
  const torso = registerWalkingTorso(frame, layout, registration);
  const image = cropAlongHem(frame, layout, registration[1], true);
  const height = waistOverlap - torso.waist[1];
  const stanceLegs = { image, left: frame.left - torso.waist[0], width: image.width * frame.scale,
    top: frame.top / height, height: image.height * frame.scale / height };
  return { ...torso, stanceLegs };
}

function narrowWalkingLegs(source, beltCenter) {
  const image = document.createElement("canvas");
  image.width = source.width;
  image.height = source.height;
  const context = image.getContext("2d");
  for (let y = 0; y < image.height; y++) {
    const progress = y / image.height;
    const thigh = clamp((progress - .09) / .23, 0, 1);
    const boot = clamp((progress - .75) / .19, 0, 1);
    // O cós mantém a largura da jaqueta. A calça afina sem apertar a bota na mesma proporção.
    const width = 1 - .12 * thigh ** 2 * (3 - 2 * thigh) + .05 * boot ** 2 * (3 - 2 * boot);
    context.drawImage(source, 0, y, source.width, 1, beltCenter * (1 - width), y, source.width * width, 1);
  }
  return image;
}

function compileWalkingLegs(sheet) {
  if (!sheet) return null;
  return danteArmedWalkLegs.map(([bounds, [beltLeft, beltRight]]) => {
    const beltCenter = (beltLeft + beltRight) / 2;
    const { image: source, left, top } = compileFrame(sheet, [bounds, beltCenter], 1, { isolated: true });
    const image = narrowWalkingLegs(source, -left);
    const scaleX = walkingBeltWidth / (beltRight - beltLeft + 1);
    const length = bounds[3] - bounds[1] + 1;
    return { image, left: left * scaleX, width: image.width * scaleX, top: top / length, height: image.height / length };
  });
}

function shortAimDeformation(frame, [gripX, gripY], rotation, flashlight = false) {
  const [handX, handY] = frame.hand;
  const dx = gripX - handX, dy = gripY - handY;
  if (Math.hypot(dx, dy) < .001 && Math.abs(rotation) < .0001) return null;
  const [shoulderX, shoulderY] = frame.shoulder;
  const [gloveLeft, high, low] = frame.glove;
  // A transição da lanterna fica no punho e no aparelho, com uma faixa curta de acomodação.
  const armStart = flashlight ? gloveLeft - 8 : Math.min(shoulderX - 4, gloveLeft - 12);
  const top = flashlight ? Math.max(frame.top, high - 7) : Math.min(frame.top, high - 8 + 1.5 * Math.min(0, dy));
  const bottom = flashlight ? low + 7 : Math.max(low + 20 + 1.5 * Math.max(0, dy), shoulderY + 33);
  const rows = top > frame.top ? [frame.top, top, high, low, bottom] : [top, high, low, bottom];
  const cos = Math.cos(rotation), sin = Math.sin(rotation);
  return {
    columns: [frame.left, armStart, gloveLeft, frame.left + frame.image.width * frame.scale],
    rows,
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
  const actionStances = {};
  const availableCycles = { ...cycles };
  const availableTracks = { ...tracks };
  const aimSheetIndex = baseSources.length + motionSources.length;
  const walkingLegs = compileWalkingLegs(sheets[aimSheetIndex + 1]);
  for (const [index, sheet] of sheets.slice(0, baseSources.length).entries()) {
    for (const [name, layout] of Object.entries(danteFrameSheets[index])) {
      const scale = index === 0 ? .84 : crouchedSheetTwo.has(name) ? 1.10 : 1.22;
      frames[name] = compileFrame(sheet, layout, scale * crouchScale(name));
    }
  }
  for (const [index, { cycle, order, tracks: sheetTracks, frames: layouts, waists, matte, isolated, softenShadows }] of danteMotionSheets.entries()) {
    const sheet = sheets[baseSources.length + index];
    if (!sheet) continue;
    const names = sheetTracks ? Object.values(sheetTracks).flatMap(keys => keys.map(([, frame]) => frame)) : order;
    for (const name of names) {
      const [layout, height, lift, melee] = layouts[name];
      const [, top, , bottom] = layout[0];
      const scale = height * crouchScale(name) / (bottom - top + 1);
      const frame = compileFrame(sheet, layout, scale, { matte, isolated, softenShadows, lift, melee });
      frames[name] = frame;
      if (waists?.[name]) {
        actionStances[name] = sheetTracks?.reloadShort
          ? registerWalkingTorso(frame, layout, waists[name]) : registerActionStance(frame, layout, waists[name]);
      }
    }
    if (sheetTracks) {
      Object.assign(availableTracks, sheetTracks);
    } else {
      availableCycles[cycle] = order;
    }
  }
  const supportsGroundMelee = Boolean(availableTracks.groundMeleeOneHand && availableTracks.groundMeleeTwoHands);
  const extraPoses = {};
  for (const [index, { scale, highlightGain, tracks: sheetTracks }] of danteExtraSheets.entries()) {
    const sheet = sheets[aimSheetIndex + 3 + index];
    if (!sheet) continue;
    for (const [track, boundsList] of Object.entries(sheetTracks)) {
      extraPoses[track] = boundsList.map(bounds => {
        const [left, top, right, bottom] = bounds;
        const center = (left + right) / 2;
        const layout = [bounds, center, [center, top + (bottom - top) * .13]];
        const frame = compileFrame(sheet, layout, scale, { isolated: true, softenShadows: true, highlightGain });
        if (!walkingLegs || !track.startsWith("radio")) return { frame };
        const belt = top + (bottom - top) * .47;
        return { frame, ...registerWalkingTorso(frame, layout, [[center - 7, belt], [[left, belt + 9], [right + 1, belt + 7]]]) };
      });
    }
  }
  const idleCycle = availableCycles.idle;
  const idleEyeY = idleCycle.reduce((sum, name) => sum + frames[name].eye[1], 0) / idleCycle.length;
  const idleHeadY = Math.max(...idleCycle.map(name => frames[name].visibleTop)) + idleBreath;
  function compileAimSheet(sheet, layouts, scale, waists) {
    if (!sheet) return null;
    return layouts.map(([degrees, layout, shoulder, glove, waist, headTop]) => {
      const tilt = degrees * Math.PI / 180;
      const [bounds, anchor] = layout;
      const ground = bounds[3] + 1;
      const frameScale = headTop === undefined ? scale : -idleHeadY / (ground - headTop);
      const frame = compileFrame(sheet, layout, frameScale, { isolated: true, shoulder });
      if (headTop !== undefined) frame.headTop = (headTop - ground) * frameScale;
      frame.glove = [(glove[0] - anchor) * frameScale, (glove[1] - ground) * frameScale, (glove[2] - ground) * frameScale];
      const [handX, handY] = frame.hand;
      // A referência do cano gira com os pixels do punho.
      frame.handForward = [handX + 3 * Math.cos(tilt), handY + 3 * Math.sin(tilt)];
      if (!walkingLegs) return { tilt, frame };
      return { tilt, frame, ...registerWalkingTorso(frame, layout, waist ?? waists[degrees]) };
    });
  }
  const standingShortAim = compileAimSheet(sheets[aimSheetIndex], danteShortAimFrames, .68, danteArmedWalkWaists);
  const flashlightHeadTops = [208, 207, 210, 211, 219, 219, 221, 220, 222, 223, 222, 218];
  const flashlightAim = compileAimSheet(sheets[aimSheetIndex + 2],
    danteFlashlightFrames.map((layout, index) => [...layout, flashlightHeadTops[index]]), .42);
  const walkingAimWaistY = standingShortAim?.find(({ tilt }) => tilt === 0)?.waist?.[1];

  function shortAimFor(player, weapon = player.survival?.weapon ?? "usp-s") {
    if (player.crouched || inventoryCatalog[weapon]?.aimClass !== "short" || (isMoving(player) && !walkingLegs)) return null;
    return standingShortAim;
  }

  function supportsShortAim(player) {
    return Boolean(shortAimFor(player));
  }

  function poseWithLegs(pose, { torso, waist: [waistX, torsoWaistY] }, legs, hipX, strideHeight) {
    const waistY = torsoWaistY * (pose.scaleY ?? 1);
    const cos = Math.cos(pose.angle), sin = Math.sin(pose.angle);
    return { ...pose, frame: torso,
      shiftX: pose.shiftX + hipX - waistX * cos + waistY * sin,
      shiftY: pose.shiftY + waistOverlap - strideHeight - waistX * sin - waistY * cos,
      legs: { frame: legs, hipX, strideHeight } };
  }

  function walkingPose(pose, registration, gait, sway, legWaistY = registration.waist[1], headY) {
    const legs = walkingLegs[Math.floor(gait * walkingLegs.length)];
    const strideHeight = -legWaistY + 3.8 + sway ** 2 * 2.4;
    if (headY !== undefined) {
      // A escala vertical compensa a diferença entre os recortes e a altura da passada.
      const torsoHeight = registration.waist[1] - (registration.torso.headTop ?? registration.torso.visibleTop);
      const hipY = pose.shiftY + waistOverlap - strideHeight;
      pose = { ...pose, angle: 0, scaleY: (hipY - headY) / torsoHeight };
    }
    return poseWithLegs(pose, registration, legs, sway * 1.5, strideHeight);
  }

  function selectAim(poses, targetTilt, action, weapon, gait, reduced) {
    const { up: lowestTilt, down: highestTilt } = weapon ? shortAimLimits : flashlightAimLimits;
    const heading = clamp(targetTilt, lowestTilt, highestTilt);
    const sway = gait !== null && !reduced ? Math.sin(gait * TAU) : 0;
    const tilt = clamp(heading - sway * .018, lowestTilt, highestTilt);
    const index = poses.findIndex(pose => pose.tilt >= tilt);
    const after = poses[index];
    const before = poses[Math.max(0, index - 1)];
    const blend = before === after ? 0 : (tilt - before.tilt) / (after.tilt - before.tilt);
    const selected = blend < .5 ? before : after;
    const { frame, tilt: authoredTilt } = selected;
    const kick = fireKick(action, reduced);
    const slide = slideKick(action, reduced);
    // A mão recua ao longo da arma e sobe um pouco; o cano "empina" e o tronco pende para trás.
    let grip = before.frame.hand.map((coordinate, axis) =>
      coordinate + (after.frame.hand[axis] - coordinate) * blend
        - kick * 5.4 * (axis ? Math.sin(tilt) : Math.cos(tilt)) - (axis ? kick * 1.7 : 0));
    const lean = -kick * .016;
    let rotation = tilt - authoredTilt - kick * .17;
    if (!weapon) {
      rotation = clamp(rotation, -.075, .075);
      const lens = before.frame.muzzle.map((coordinate, axis) =>
        coordinate + (after.frame.muzzle[axis] - coordinate) * blend);
      const dx = frame.muzzle[0] - frame.hand[0], dy = frame.muzzle[1] - frame.hand[1];
      const cos = Math.cos(rotation), sin = Math.sin(rotation);
      const offsetX = lens[0] - dx * cos + dy * sin - frame.hand[0];
      const offsetY = lens[1] - dx * sin - dy * cos - frame.hand[1];
      const weight = 2.5 / Math.max(2.5, Math.hypot(offsetX, offsetY));
      grip = [frame.hand[0] + offsetX * weight, frame.hand[1] + offsetY * weight];
    }
    const aim = shortAimDeformation(frame, grip, rotation, !weapon);
    const pose = { frame, shiftX: -kick * 2.2, shiftY: 0, angle: lean, aim };
    if (weapon) pose.gun = { weapon, slide: slide * 2.4 };
    else pose.flashlightTilt = heading;
    if (gait === null) return pose;
    const legWaistY = weapon ? selected.waist[1] : walkingAimWaistY;
    return walkingPose({ ...pose, angle: weapon ? heading - tilt + lean : 0 }, selected, gait, sway,
      legWaistY, weapon ? undefined : idleHeadY);
  }

  function standingActionPose(pose, registration, gait, reduced) {
    if (gait !== null) {
      const sway = reduced ? 0 : Math.sin(gait * TAU);
      const headY = pose.track === "grenadeReady" || pose.track === "reloadShort" ? idleHeadY : undefined;
      return walkingPose({ ...pose, angle: sway * .018 }, registration, gait, sway, walkingAimWaistY, headY);
    }
    const [waistX, waistY] = registration.waist;
    const height = waistOverlap + pose.frame.eye[1] - waistY - idleEyeY;
    return poseWithLegs(pose, registration, registration.stanceLegs, waistX, height);
  }

  function select(player, time, reduced) {
    const skid = player.turn?.kind === "skid" ? player.turn : null;
    const action = skid ? null : player.attack;
    const moving = isMoving(player);
    const backwards = moving && player.direction !== player.facing;
    const special = player.specialPose;
    const extra = extraPoses[special?.track];
    if (extra) {
      const registration = extra[Math.min(extra.length - 1, Math.floor(clamp(special.progress, 0, 1) * extra.length))];
      const pose = { frame: registration.frame, shiftX: 0, shiftY: 0, angle: 0, track: special.track };
      if (!moving || !registration.torso) return pose;
      const gait = phaseOf(player.gait * (backwards ? -1 : 1));
      const sway = reduced ? 0 : Math.sin(gait * TAU);
      return walkingPose(pose, registration, gait, sway, walkingAimWaistY, idleHeadY);
    }
    const preparingGrenade = !player.crouched && player.preparingGrenade;
    const grenadeReady = availableTracks.grenadeReady && (!moving || walkingLegs);
    const healing = action?.kind === "heal";
    const useAnimation = healing ? inventoryCatalog[action.item.type]?.useAnimation : null;
    const healingTrack = useAnimation === "apply" ? "healApply" : "healEat";
    const spriteHealing = healing && availableTracks[healingTrack] && (!moving || walkingLegs);
    const firing = !player.crouched && action?.kind === "fire";
    const armed = !skid && !player.crouched && (player.aiming || firing);
    const weapon = player.survival?.weapon ?? "usp-s";
    const shortAim = armed && shortAimFor(player, weapon);
    const heading = firing ? action.heading : player.weaponHeading;
    const targetTilt = armed ? localAimTilt(heading, player.facing) : 0;
    // As ações em marcha sem quadros correspondentes e a mira quase
    // vertical continuam usando as articulações do rig anterior.
    if (!skid && ((preparingGrenade && moving && !grenadeReady) || (healing && moving && !spriteHealing)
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
      const twoHands = inventoryCatalog[melee]?.meleeHands === 2;
      const style = action.ground && supportsGroundMelee
        ? (twoHands ? "groundMeleeTwoHands" : "groundMeleeOneHand")
        : (twoHands ? "meleeTwoHands" : "meleeOneHand");
      track = availableTracks[style] ? style : "knife";
      progress = action.age / action.duration;
    } else if (healing) {
      track = spriteHealing ? healingTrack : "heal";
      progress = spriteHealing ? progressAtCue(action) : action.age / action.duration;
      if (action.age < action.cue && (!spriteHealing || (healingTrack === "healEat" && progress >= .125))) {
        item = action.item.type;
      }
    } else if (action?.kind === "reload") {
      track = availableTracks.reloadShort && inventoryCatalog[weapon]?.aimClass === "short" ? "reloadShort" : "reload";
      progress = action.age / action.duration;
    } else if (action?.kind === "throw") {
      if (availableTracks.grenadeThrow) {
        track = "grenadeThrow";
        progress = progressAtCue(action);
      } else {
        track = "throw";
        progress = action.age / action.duration;
      }
      if (action.age < action.cue) item = action.type;
    } else if (preparingGrenade) {
      track = grenadeReady ? "grenadeReady" : "ready";
      progress = (time - player.grenadeRaisedAt) / (grenadeReady ? .36 : .24);
      item = preparingGrenade;
    } else if (shortAim || (!armed && player.flashlight && flashlightAim && !player.crouched)) {
      const tilt = localAimTilt(shortAim && !player.aiming ? heading : player.weaponHeading, player.facing);
      const gait = moving && walkingLegs ? phaseOf(player.gait * (backwards ? -1 : 1)) : null;
      return selectAim(shortAim || flashlightAim, tilt, action, shortAim ? weapon : null, gait, reduced);
    } else if (firing) {
      if (moving) cycle = "aimWalk";
      else {
        track = "fire";
        progress = action.age / action.duration;
      }
    } else if (armed) {
      cycle = moving ? "aimWalk" : "aim";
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
    const breath = !moving && !track && !armed && !reduced ? -Math.sin(time * 2.8) * idleBreath : 0;
    const recoil = firing ? (1 - clamp(action.age / .18, 0, 1)) ** 2 : 0;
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
    const pose = { frame, shiftX, shiftY, angle, aim, item, melee, track, progress, scaleX: cycle === "run" ? 1.09 : 1 };
    if (track === "grenadeReady" || track === "healEat" || track === "healApply" || (track === "reloadShort" && moving && walkingLegs)) {
      const gait = moving ? phaseOf(motionPhase) : null;
      return standingActionPose(pose, actionStances[name], gait, reduced);
    }
    return pose;
  }

  function point(pose, name) {
    const from = pose?.frame[name];
    if (!from) return null;
    const [x, y] = pose.aim ? pose.aim.point(...from) : from;
    const sin = Math.sin(pose.angle), cos = Math.cos(pose.angle);
    const scaledX = x * (pose.scaleX ?? 1);
    const scaledY = y * (pose.scaleY ?? 1);
    return [scaledX * cos - scaledY * sin + pose.shiftX, scaledX * sin + scaledY * cos + pose.shiftY];
  }

  function draw(context, pose, x, ground) {
    const { frame, shiftX, shiftY, angle, aim, scaleX = 1, scaleY = 1 } = pose;
    context.save();
    context.translate(x + shiftX, ground + shiftY);
    if (angle) context.rotate(angle);
    if (scaleX !== 1 || scaleY !== 1) context.scale(scaleX, scaleY);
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

  return { select, point, draw, drawLegs, supportsShortAim, supportsGroundMelee, supportsFlashlight: Boolean(flashlightAim) };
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
