import marcos from "../assets/sprites/level-1/marcos.png";
import poses from "../assets/sprites/level-1/poses.json";
import knifeImage from "../src/inv/sprites/knife.png";
import crowbarImage from "../src/inv/sprites/crowbar.png";
import shovelImage from "../src/inv/sprites/shovel.png";
import { weaponAimTilt, worldAimHeading } from "./level-aim.js";
import { inventoryCatalog, isUsableItem, startingKits } from "../shared/starting-kit.js";
import { LEVEL_BASE_Y, LEVEL_BLEEDOUT_SECONDS } from "../shared/level-net.js";
import { elevationScale, stepLandingFoot } from "../shared/level-elevation.js";
import { itemSprite } from "./item-sprites.js";
import { danteAnimationSources, loadDanteAnimator } from "./dante-animation.js";
import { groundMeleeAction } from "./dante-sprite-frames.js";
import { elisaAnimationSources, loadElisaAnimator } from "./elisa-animation.js";
import { juliaAnimationSources, loadJuliaAnimator } from "./julia-animation.js";
export { groundMeleeAction };

export const knifeAction = { duration: .64, cue: .235 };
export const grenadeThrow = { duration: .49, cue: .18 };
export const reloadAction = { duration: 1.1 };

export function meleeActionFor(melee, ground) {
  const action = ground ? groundMeleeAction : knifeAction;
  if (inventoryCatalog[melee]?.meleeHands !== 2) return action;
  const timeScale = ground ? 1.35 : 1.49;
  return { duration: action.duration * timeScale, cue: action.cue * timeScale };
}

export const characters = [
  { id: "dante", name: "Dante Ribeiro", role: "Armeiro" },
  { id: "elisa", name: "Elisa Kazami", role: "Química" },
  { id: "marcos", name: "Marcos Almeida", role: "Engenheiro", image: marcos },
  { id: "julia", name: "Julia Vargas", role: "Pesquisadora" },
];

const legacyCharacters = characters.filter(({ image }) => image);

// Each entry uses the original crop's joint coordinates. The atlas also keeps the intact pose
// for reduced motion. Limbs share a few pixels around each joint to cover the seams as they bend.
const bones = [
  [1, 0], [2, 3], [4, 5], [5, 6], [7, 8], [8, 9],
  [10, 11], [11, 12], [13, 14], [14, 15],
];
const layers = [8, 9, 6, 7, 4, 5, 1, 0, 2, 3];
const legs = [[10, 11, 12], [13, 14, 15]];
const baseBodyScale = .72;
const bodyScale = player => baseBodyScale * elevationScale(player.y, LEVEL_BASE_Y);
const sole = 178;
const lowLegacyPoses = new Set(["downed", "crawl", "helping", "helped", "dying", "rollForward", "rollBackward", "lockpick"]);
const stairFooting = new Set(["stairs", "stairsDown", "stepUp", "stepDown"]);
const risingPoses = new Set(["helping", "helped", "rollForward", "rollBackward"]);
const stairBlendDuration = .11;
const tau = 2 * Math.PI;
const clamp = (value, low, high) => Math.max(low, Math.min(high, value));
const meleeArt = {
  knife: { src: knifeImage, grip: [41, 150], scale: .175, angle: Math.PI / 4 },
  crowbar: { src: crowbarImage, grip: [55, 155], scale: .24, angle: Math.PI / 4 },
  shovel: { src: shovelImage, grip: [145, 60], scale: .26, angle: -3 * Math.PI / 4 },
};
// Âncoras normalizadas nos sprites de inventário, com o cano voltado à esquerda.
const shortGunArt = {
  "usp-s": { width: 47, grip: [.83, .85], muzzle: [.025, .24], slide: .43 },
  p2000: { width: 31.5, grip: [.79, .86], muzzle: [.045, .25], slide: .44 },
  "glock-18": { width: 32.5, grip: [.81, .88], muzzle: [.045, .23], slide: .43 },
};
const wearableIds = Object.entries(inventoryCatalog).filter(([, item]) =>
  item.firearm || item.slot === "grenade" || isUsableItem(item)).map(([id]) => id);
export const playerImageSources = [
  ...Object.values(meleeArt).map(gear => gear.src),
  ...wearableIds.map(itemSprite),
  ...legacyCharacters.map(({ image }) => image),
  ...danteAnimationSources,
  ...elisaAnimationSources,
  ...juliaAnimationSources,
];

function rotate([x, y], [px, py], angle) {
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  return [px + (x - px) * c - (y - py) * s, py + (x - px) * s + (y - py) * c];
}

function jointDistance(points, from, to) {
  return Math.hypot(points[to][0] - points[from][0], points[to][1] - points[from][1]);
}

function poseLimb(joints, rest, [root, hinge, end], target, bendSide = 1) {
  const [x, y] = joints[root];
  const upper = jointDistance(rest, root, hinge);
  const lower = jointDistance(rest, hinge, end);
  const dx = target[0] - x;
  const dy = target[1] - y;
  const length = Math.max(.001, Math.hypot(dx, dy));
  const reach = clamp(length, Math.abs(upper - lower) + 1, upper + lower - .25);
  const along = (upper ** 2 - lower ** 2 + reach ** 2) / (reach * 2);
  const bend = bendSide * Math.sqrt(Math.max(0, upper ** 2 - along ** 2));
  const ux = dx / length;
  const uy = dy / length;
  joints[hinge] = [x + ux * along + uy * bend, y + uy * along - ux * bend];
  joints[end] = [x + ux * reach, y + uy * reach];
}

function gait(phase, [center, ground], stride, lift, duty) {
  const p = phase % 1;
  if (p < duty) return [center + stride * (.5 - p / duty), ground];
  const swing = (p - duty) / (1 - duty);
  // Match the ground stroke at takeoff and landing. The vertical speed goes to zero at contact.
  const blend = swing * swing * (3 - 2 * swing);
  const tangent = -((1 - duty) / duty) * swing * (1 - swing) * (1 - 2 * swing);
  return [center + stride * (blend + tangent - .5), ground - lift * Math.sin(Math.PI * swing) ** 2];
}

function poseFor(player) {
  if (player.turn?.kind === "skid") return player.turn.motion === player.facing ? "run" : "walk";
  if (player.attack?.kind === "knife" || player.attack?.kind === "heal") return "walk";
  if (player.attack?.kind === "throw") {
    return player.attack.travel ? "walk" : "idle";
  }
  if (player.crouched || lowLegacyPoses.has(player.specialPose?.track)) return "crouch";
  if (player.attack?.kind === "fire" && player.attack.age < .11) return "fire";
  if (player.aiming) return "aim";
  if (player.turn) return "walk";
  if (player.running && player.direction === player.facing) return "run";
  if (player.direction) return "walk";
  return "idle";
}

function braceTurn(joints, rest, turn, facing, center, raised, reduced) {
  const t = clamp(turn.age / turn.duration, 0, 1);
  const skid = turn.kind === "skid";
  const load = Math.sin(Math.PI * t ** .62) * (reduced ? .72 : 1);
  const travel = facing * turn.motion;
  const pivot = [...joints[3]];
  const lean = -travel * load * (skid ? .32 : raised ? .08 : .15);
  const bend = load * (skid ? 21 : 10);
  const sway = -travel * load * (skid ? 13 : 5);
  for (const index of [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 13, 16]) {
    const [x, y] = rotate(joints[index], pivot, lean);
    joints[index] = [x + sway, y + bend];
  }
  if (!raised) {
    for (const [shoulder, elbow, hand, angle] of [[4, 5, 6, travel * .42], [7, 8, 9, -travel * .32]]) {
      joints[elbow] = rotate(joints[elbow], joints[shoulder], angle * load);
      joints[hand] = rotate(joints[hand], joints[shoulder], angle * load);
    }
  }
  const forward = center + travel * (skid ? 52 : 29);
  const trailing = center - travel * (skid ? 25 : 22);
  const [front, back] = (rest[12][0] - rest[15][0]) * travel >= 0 ? [forward, trailing] : [trailing, forward];
  const [nearX, nearY] = joints[12];
  const [farX, farY] = joints[15];
  poseLimb(joints, rest, [10, 11, 12], [nearX + (front - nearX) * load, nearY + (sole - nearY) * load]);
  const lift = skid ? 0 : 8;
  poseLimb(joints, rest, [13, 14, 15], [farX + (back - farX) * load, farY + (sole - lift - farY) * load]);
}

const knifeKeys = [
  // Time, weight shift, dip, torso lean, hand reach and drop, blade angle, free arm.
  [0, 0, 0, 0, .59, .65, 1.09, 0],
  [.18, -6, 8, -.16, .25, .32, -1.32, .41],
  [.29, 13, 4, .25, .92, .10, -.2, -.28],
  [.42, 10, 9, .18, .63, .69, .99, -.42],
  [knifeAction.duration, 0, 0, 0, .59, .65, 1.09, 0],
];

function knifePose(joints, rest, age) {
  const endIndex = knifeKeys.findIndex(key => key[0] >= clamp(age, .001, knifeAction.duration));
  const end = knifeKeys[endIndex];
  const start = knifeKeys[endIndex - 1];
  const progress = clamp((age - start[0]) / (end[0] - start[0]), 0, 1);
  const eased = progress * progress * (3 - 2 * progress);
  const [, shift, dip, lean, reach, drop, angle, balance] = start.map((v, i) => v + (end[i] - v) * eased);
  const pivot = rest[3];
  for (let i = 0; i < 10; i++) {
    const [x, y] = rotate(rest[i], pivot, lean);
    joints[i] = [x + shift, y + dip];
  }
  for (const leg of legs) {
    const [hip, , foot] = leg;
    joints[hip] = [rest[hip][0] + shift, rest[hip][1] + dip];
    poseLimb(joints, rest, leg, [rest[foot][0], rest[foot][1]]);
  }
  for (const index of [8, 9]) joints[index] = rotate(joints[index], joints[7], balance);
  const [x, y] = joints[4];
  const arm = jointDistance(rest, 4, 5) + jointDistance(rest, 5, 6);
  // Keep the elbow on the lower side of the shoulder-to-hand line throughout the strike.
  poseLimb(joints, rest, [4, 5, 6], [x + reach * arm, y + drop * arm], -1);
  return { grip: joints[6], angle };
}

function equippedItemPose(joints, rest, player) {
  const action = player.attack;
  const [sx, sy] = joints[4];
  if (action?.kind === "heal") {
    const lift = Math.min(1, action.age / .26, (action.duration - action.age) / .25);
    const t = lift * lift * (3 - 2 * lift);
    const [x, y] = joints[6];
    const [nx, ny] = joints[1];
    poseLimb(joints, rest, [4, 5, 6], [x + (nx + 13 - x) * t, y + (ny + 9 - y) * t], -1);
    return action.age < action.cue ? action.item.type : null;
  }
  return null;
}

function ease(time) {
  const t = clamp(time, 0, 1);
  return t * t * (3 - 2 * t);
}

function stepContact(player) {
  const { track, progress } = player.specialPose ?? {};
  const ascending = track === "stepUp";
  if (!ascending && track !== "stepDown") return null;
  const contact = ascending ? .44 : .57;
  const weight = ease((progress - .10) / (contact - .10)) * (1 - ease((progress - .84) / .16));
  if (!weight) return null;
  const point = stepLandingFoot(player, progress, ascending);
  if (!point) return null;
  const scale = bodyScale(player);
  return {
    x: (point[0] - player.x) * player.facing / scale,
    y: (point[1] - player.y) / scale,
    weight,
  };
}

function poseArm(joints, rest, [shoulder, elbow, hand], x, y, weight) {
  const original = [joints[elbow], joints[hand]];
  poseLimb(joints, rest, [shoulder, elbow, hand], [x, y], -1);
  for (const [i, joint] of [elbow, hand].entries()) {
    joints[joint] = original[i].map((v, axis) => v + (joints[joint][axis] - v) * weight);
  }
}

function grenadePose(joints, rest, player, time) {
  const action = player.attack?.kind === "throw" ? player.attack : null;
  const [x, y] = joints[4];
  if (!action) {
    const lift = ease((time - player.grenadeRaisedAt) / .16);
    poseArm(joints, rest, [4, 5, 6], x + 9, y - 19, lift);
    return player.preparingGrenade;
  }
  const swing = ease(action.age / action.cue);
  const recoil = ease((action.age - action.cue) / (action.duration - action.cue));
  const lift = ease((action.raisedFor + action.age) / .16);
  poseArm(joints, rest, [4, 5, 6], x + 9 + 38 * swing - 21 * recoil,
    y - 19 + 9 * swing + 28 * recoil, lift * (1 - recoil));
  return action.age < action.cue ? action.type : null;
}

function reloadPose(joints, rest, action) {
  const t = action.age;
  const lift = ease(t / .21) * ease((action.duration - t) / .16);
  const rack = ease((t - .69) / .13) * ease((.99 - t) / .12);
  const [x, y] = joints[4];
  poseArm(joints, rest, [4, 5, 6], x + 29 - 6 * rack, y + 22 - 14 * rack, lift);
  const [handX, handY] = joints[6];
  const lower = ease((t - .25) / .18) * ease((.68 - t) / .19);
  const feedWeight = ease((t - .10) / .15) * ease((action.duration - t) / .15);
  poseArm(joints, rest, [7, 8, 9], handX - lower * 8 + rack * 17,
    handY + 6 + lower * 21 - rack * 12, feedWeight);
  return { x: handX + 2, y: handY - 3, angle: .46 - lift * .24 - rack * .40,
    magazine: t >= .26 && t < .68 && lower > .08, support: joints[9] };
}

function rig(player, time, reduced) {
  const pose = poseFor(player);
  const { joints: base, parts, weapon, supportArm } = poses[player.character][pose];
  const skidding = player.turn?.kind === "skid";
  const action = skidding ? null : player.attack;
  const hasGrenade = !skidding && (action?.kind === "throw" || (!player.crouched && player.preparingGrenade));
  const reloading = action?.kind === "reload";
  const handAction = hasGrenade || reloading;
  const rest = base.map(point => [...point]);
  const joints = rest.map(point => [...point]);
  const center = restsFootCenter(rest, pose);
  const phase = player.gait;
  const stoppingToThrow = action?.kind === "throw" && action.travel;
  const direction = stoppingToThrow ? Math.sign(stoppingToThrow) : player.direction;
  const travelSide = direction && direction !== player.facing ? -1 : 1;
  const plantedBlend = stoppingToThrow ? ease(action.age / .16) : 0;
  const step = phase * tau;
  const knife = action?.kind === "knife" ? action : null;
  const shot = action?.kind === "fire" ? action : null;
  const recoil = shot ? Math.max(0, 1 - shot.age / .19) ** 2 : 0;
  const sidearm = player.character !== "marcos";
  const raised = !player.specialPose && !handAction && (pose === "aim" || pose === "fire" || pose === "crouch");
  const heading = player.aiming ? player.weaponHeading : shot?.heading;
  const aiming = raised && heading !== undefined ? weaponAimTilt(heading, player.facing) : 0;
  const breath = reduced ? 0 : Math.sin(time * 3.1) * 1.05;

  let blade = null;
  const climb = player.specialPose;
  const ladder = climb?.track === "ladder";
  if (knife) {
    blade = knifePose(joints, rest, knife.age * knifeAction.duration / knife.duration);
  } else if (ladder || stairFooting.has(climb?.track)) {
    const short = climb.track === "stepUp" || climb.track === "stepDown";
    const cycle = reduced ? .2 : climb.progress;
    const contact = short && stepContact(player);
    for (const [i, leg] of legs.entries()) {
      const [x, y] = rest[leg[2]];
      const offset = i * .5;
      const lift = short ? Math.sin(Math.PI * cycle) * (i === 0 ? 19 : 5) : 14;
      const foot = gait(cycle + offset, [x, y], ladder ? 8 : short ? 28 : 43, lift, .58);
      if (i === 0 && contact) {
        foot[0] += (center + contact.x - foot[0]) * contact.weight;
        foot[1] += (sole + contact.y - foot[1]) * contact.weight;
      }
      poseLimb(joints, rest, leg, foot);
    }
    if (ladder) {
      for (const [i, arm] of [[4, 5, 6], [7, 8, 9]].entries()) {
        const [shoulderX, shoulderY] = joints[arm[0]];
        const reach = Math.sin(cycle * tau + i * Math.PI);
        poseLimb(joints, rest, arm, [shoulderX + 14, shoulderY - 24 - reach * 12]);
      }
    }
  } else if (!reduced && player.grounded && (pose === "walk" || pose === "run")) {
    const run = pose === "run";
    const weight = clamp(Math.abs(stoppingToThrow || player.speed) / (run ? 224 : 92), .16, 1);
    const stride = (run ? 84 : player.running ? 71 : 62) * travelSide * weight;
    const lift = (run ? 18 : player.running ? 13 : 9) * weight;
    const duty = run ? .53 : .63;
    const feet = [gait(phase + .5, [center + 1, sole], stride, lift, duty), gait(phase, [center - 1, sole], stride, lift, duty)];
    for (const foot of feet) foot[1] += (sole - foot[1]) * plantedBlend;
    const bounce = (run ? 3.8 : 2.4) - Math.cos(step * 2) * (run ? 1.6 : .9) * weight;
    let dip = bounce;
    for (const [i, [hip, knee, foot]] of legs.entries()) {
      const reach = jointDistance(rest, hip, knee) + jointDistance(rest, knee, foot) - .25;
      const [x, y] = feet[i];
      const verticalReach = Math.sqrt(Math.max(0, reach ** 2 - (x - rest[hip][0]) ** 2));
      dip = Math.max(dip, Math.min(y - rest[hip][1] - verticalReach, bounce + (run ? 7 : 5)));
    }
    joints.forEach((p, i) => {
      if (![11, 12, 14, 15].includes(i)) p[1] += dip;
    });
    for (const [i, leg] of legs.entries()) poseLimb(joints, rest, leg, feet[i]);
    const swing = Math.sin(step) * (run ? .37 : .24) * travelSide * weight;
    for (const [shoulder, elbow, hand, angle] of [[4, 5, 6, swing], [7, 8, 9, -swing]]) {
      joints[elbow] = rotate(joints[elbow], joints[shoulder], angle);
      joints[hand] = rotate(joints[hand], joints[shoulder], angle);
    }
  } else {
    const creep = pose === "crouch" && player.direction && player.grounded && !reduced;
    const armedStep = player.direction && raised && !creep && player.grounded && !reduced;
    for (let i = 0; i < 10; i++) joints[i][1] += breath + (creep || armedStep ? Math.cos(step * 2) * .9 : 0);
    if (creep || armedStep) {
      const stride = (creep ? 19 : 31) * travelSide;
      const lift = creep ? 4.5 : 6;
      for (const [i, leg] of legs.entries()) {
        const foot = leg[2];
        poseLimb(joints, rest, leg, gait(phase + (i === 0 ? .5 : 0), rest[foot], stride, lift, .67));
      }
    }
  }
  const turn = player.turn ?? player.bodyTurn;
  if (turn && !knife) braceTurn(joints, rest, turn, player.facing, center, raised, reduced);
  const heldItem = skidding ? null : hasGrenade ? grenadePose(joints, rest, player, time) : equippedItemPose(joints, rest, player);
  const reload = reloading ? reloadPose(joints, rest, action) : null;

  let weaponPivot = null;
  if (raised) {
    const [pivotX, pivotY] = joints[4];
    const kick = recoil * (sidearm ? 4 : 6);
    weaponPivot = [pivotX - Math.cos(aiming) * kick, pivotY - Math.sin(aiming) * kick];
    const [mx, my] = rotate(rest[16], rest[4], aiming);
    joints[16] = [weaponPivot[0] + mx - rest[4][0], weaponPivot[1] + my - rest[4][1]];
  }
  const pitch = player.headPitch ?? 0;
  joints[0] = rotate(joints[0], joints[1], pitch);

  const intact = reduced && !player.specialPose && !knife && !turn && !heldItem && !handAction
    && action?.kind !== "heal" && Math.abs(pitch) < .013 && Math.abs(aiming) < .013 && recoil === 0;
  return { rest, joints, parts, center, blade, heldItem, intact, weapon, supportArm, weaponPivot, aiming, reload };
}

function restsFootCenter(rest, pose) {
  const [x, y] = rest[3];
  return pose === "crouch" ? x + (rest[15][0] - x) * .23 : x + (pose === "run" && y < 100 ? -5 : 0);
}

function putTile(ctx, atlas, tile) {
  const [sx, sy, width, height, x, y] = tile;
  ctx.drawImage(atlas, sx, sy, width, height, x, y, width, height);
}

function boneAngle(points, from, to) {
  return Math.atan2(points[to][1] - points[from][1], points[to][0] - points[from][0]);
}

function paintBlade(ctx, blade, gear) {
  ctx.save();
  ctx.translate(...blade.grip);
  ctx.rotate(blade.angle + gear.angle);
  const scale = blade.scale ?? gear.scale;
  ctx.scale(scale, scale);
  ctx.drawImage(gear.image, -gear.grip[0], -gear.grip[1]);
  ctx.restore();
}

function paintReload(ctx, reload, gun, suppressed) {
  if (reload.magazine) {
    const [x, y] = reload.support;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(-.32);
    ctx.fillStyle = "#202122";
    ctx.strokeStyle = "#8d8580";
    ctx.lineWidth = .8;
    ctx.fillRect(-3, -7, 5, 11);
    ctx.strokeRect(-3, -7, 5, 11);
    ctx.fillStyle = "#b2976f";
    ctx.fillRect(-2, -8, 3, 2);
    ctx.restore();
  }
  const scale = (suppressed ? 46 : 33) / gun.width;
  ctx.save();
  ctx.translate(reload.x, reload.y);
  ctx.rotate(reload.angle);
  ctx.scale(-scale, scale);
  ctx.drawImage(gun, -gun.width * .77, -gun.height * .55);
  ctx.restore();
}

function paintSkid(ctx, x, y, turn) {
  const progress = turn.age / turn.duration;
  const strength = Math.sin(Math.PI * progress) * (1 - progress * .42);
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(turn.motion, 1);
  for (let i = 0; i < 7; i++) {
    const distance = i * 4 + progress * (12 + i * 4);
    const lift = (i % 3 + 1) * 2 * strength;
    ctx.strokeStyle = `rgba(151,163,177,${strength * (.22 - i * .016)})`;
    ctx.lineWidth = i % 2 ? .8 : 1.2;
    ctx.beginPath();
    ctx.moveTo(11 - distance, 1 - lift);
    ctx.lineTo(8 - distance - strength * (4 + i), 1 - lift * .41);
    ctx.stroke();
  }
  ctx.restore();
}

function paintBleedout(ctx, x, y, seconds, frame) {
  const remaining = clamp(seconds, 0, LEVEL_BLEEDOUT_SECONDS);
  const urgency = 1 - remaining / LEVEL_BLEEDOUT_SECONDS;
  const pulse = frame.reduceMotion ? .65 : .62 + .38 * Math.sin(frame.time * (4 + urgency * 7));
  ctx.save();
  ctx.translate(x, y);
  const glow = ctx.createRadialGradient(0, 14, 2, 0, 14, 47);
  glow.addColorStop(0, `rgba(255,59,31,${.15 + pulse * .25})`);
  glow.addColorStop(.44, `rgba(190,25,18,${.10 + pulse * .17})`);
  glow.addColorStop(1, "transparent");
  ctx.globalCompositeOperation = "screen";
  ctx.fillStyle = glow;
  ctx.fillRect(-47, -33, 94, 94);
  ctx.globalCompositeOperation = "source-over";
  ctx.lineWidth = 1.6;
  ctx.strokeStyle = "#230806e0";
  ctx.beginPath();
  ctx.arc(0, 0, 16, 0, tau);
  ctx.stroke();
  ctx.strokeStyle = "#f75a48";
  ctx.shadowColor = "#ff3927";
  ctx.shadowBlur = 4 + pulse * 8;
  ctx.beginPath();
  ctx.arc(0, 0, 16, -Math.PI / 2, -Math.PI / 2 + tau * remaining / LEVEL_BLEEDOUT_SECONDS);
  ctx.stroke();
  ctx.fillStyle = "#ffb29c";
  ctx.font = "bold 15px Georgia, serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(Math.ceil(remaining), 0, .5);
  ctx.restore();
}

export async function createLevelPlayer(loadImage) {
  const [melee, wearables, sheets, danteFrames, elisaFrames, juliaFrames] = await Promise.all([
    Promise.all(Object.entries(meleeArt).map(async ([id, gear]) => [id, { ...gear, image: await loadImage(gear.src) }])),
    Promise.all(wearableIds.map(async id => [id, await loadImage(itemSprite(id))])),
    Promise.all(legacyCharacters.map(async ({ id, image }) => [id, await loadImage(image)])),
    loadDanteAnimator(loadImage),
    loadElisaAnimator(loadImage),
    loadJuliaAnimator(loadImage),
  ]);
  const animators = { dante: danteFrames, elisa: elisaFrames, julia: juliaFrames };
  const atlases = Object.fromEntries(sheets);
  const equippedMelee = Object.fromEntries(melee);
  const items = Object.fromEntries(wearables);
  const buffer = document.createElement("canvas");
  const marginX = 88;
  const marginY = 108;
  buffer.width = 370;
  buffer.height = 320;
  const paint = buffer.getContext("2d");
  const blendBuffer = document.createElement("canvas");
  blendBuffer.width = buffer.width;
  blendBuffer.height = buffer.height;
  const blendPaint = blendBuffer.getContext("2d");
  const previousBodies = new WeakMap();

  function framePose(player, time, reduced) {
    const animator = animators[player.character];
    if (!animator) return null;
    const pose = animator.select(player, time, reduced);
    pose.animator = animator;
    const contact = pose.foot && stepContact(player);
    if (contact) {
      // A sola fica no mesmo ponto do piso enquanto os quadros do corpo mudam.
      pose.shiftX += (contact.x - pose.foot[0]) * contact.weight;
      pose.shiftY += (contact.y - pose.foot[1]) * contact.weight;
    }
    return pose;
  }

  function worldPoint(player, [x, y], facing = player.facing) {
    const scale = bodyScale(player);
    return { x: player.x + x * facing * scale, y: player.y + y * scale };
  }

  function shortGunPose(pose) {
    const { weapon, slide: slideTravel = 0 } = pose.gun;
    const image = items[weapon];
    const { width, grip, muzzle, slide } = shortGunArt[weapon] ?? shortGunArt.p2000;
    const [x, y] = pose.animator.point(pose, "hand");
    const [forwardX, forwardY] = pose.animator.point(pose, "handForward");
    const tilt = Math.atan2(forwardY - y, forwardX - x);
    return { image, x, y, tilt, scale: width / image.width,
      gripX: grip[0] * image.width, gripY: grip[1] * image.height,
      muzzleX: muzzle[0] * image.width, muzzleY: muzzle[1] * image.height,
      slideY: Math.round(slide * image.height), slideTravel };
  }

  function muzzle(player, time, reduced) {
    const frame = framePose(player, time, reduced);
    if (frame) {
      if (frame.gun) {
        const gun = shortGunPose(frame);
        const dx = (gun.gripX - gun.muzzleX) * gun.scale - gun.slideTravel;
        const dy = (gun.muzzleY - gun.gripY) * gun.scale;
        const muzzle = worldPoint(player, rotate([gun.x + dx, gun.y + dy], [gun.x, gun.y], gun.tilt));
        return { ...muzzle, heading: worldAimHeading(gun.tilt, player.facing) };
      }
      return worldPoint(player, frame.animator.point(frame, "eye"));
    }
    const { joints, center } = rig(player, time, reduced);
    return worldPoint(player, [joints[16][0] - center, joints[16][1] - sole]);
  }

  function eyes(player, time, reduced) {
    const frame = framePose(player, time, reduced);
    if (frame) return worldPoint(player, frame.animator.point(frame, "eye"));
    const { joints, center } = rig(player, time, reduced);
    const [crownX, crownY] = joints[0];
    const [neckX, neckY] = joints[1];
    return worldPoint(player, [crownX * .57 + neckX * .43 - center + 3 / baseBodyScale, crownY * .57 + neckY * .43 - sole]);
  }

  function flashlightBeam(player, time, reduced) {
    if (!player.flashlight) return null;
    const pose = framePose(player, time, reduced);
    if (pose?.flashlightTilt === undefined) return null;
    const lens = worldPoint(player, pose.animator.point(pose, "muzzle"));
    return { ...lens, heading: worldAimHeading(pose.flashlightTilt, player.facing) };
  }

  function grenadeRelease(player, facing) {
    const travel = Math.abs(player.speed) > 8 ? player.speed : 0;
    const action = { ...grenadeThrow, kind: "throw", age: grenadeThrow.cue, raisedFor: .16, travel };
    const throwing = { ...player, attack: action, facing, crouched: false, preparingGrenade: null, turn: null,
      bodyTurn: null, specialPose: null };
    const frame = framePose(throwing, 0, false);
    if (frame) return worldPoint(player, frame.animator.point(frame, "hand"), facing);
    const { joints, center } = rig(throwing, 0, false);
    return worldPoint(player, [joints[6][0] - center, joints[6][1] - sole - 6], facing);
  }

  function paintShortGun(gun, center, top, bottom, recoil = 0) {
    const height = bottom - top;
    paint.save();
    paint.translate(center + gun.x, sole + gun.y);
    paint.rotate(gun.tilt);
    if (recoil) paint.translate(-recoil, 0);
    paint.scale(-gun.scale, gun.scale);
    paint.drawImage(gun.image, 0, top, gun.image.width, height,
      -gun.gripX, top - gun.gripY, gun.image.width, height);
    paint.restore();
  }

  function paintSpriteFrame(pose, center, floorY) {
    const animator = pose.animator;
    animator.drawLegs(paint, pose, center, sole);
    if (pose.gun) {
      const gun = shortGunPose(pose);
      // A mão cobre o cabo. O cano e o ferrolho ficam visíveis acima dos dedos.
      paintShortGun(gun, center, gun.slideY, gun.image.height);
      animator.draw(paint, pose, center, sole);
      paintShortGun(gun, center, 0, gun.slideY, gun.slideTravel);
      return;
    }
    animator.draw(paint, pose, center, sole);
    const grip = animator.point(pose, "hand");
    if (!grip) return;
    const [x, y] = [center + grip[0], sole + grip[1]];
    const progress = Math.min(1, Math.max(0, pose.progress ?? 0));
    if (pose.melee) {
      const gear = equippedMelee[pose.melee] ?? equippedMelee.knife;
      const twoHands = inventoryCatalog[pose.melee]?.meleeHands === 2;
      const blade = { grip: [x, y], angle: pose.frame.meleeAngle ?? (progress < .36 ? -1.1 : (progress - .36) * 2.6),
        scale: gear.scale * pose.meleeGearScale * (twoHands && pose.frame.meleeAngle !== undefined ? 1.4 : 1) };
      paint.save();
      if (pose.track === "groundMeleeOneHand") {
        // O piso encobre a parte da lâmina que passa do plano de colisão.
        paint.beginPath();
        paint.rect(-marginX, -marginY, buffer.width, floorY + marginY);
        paint.clip();
      }
      paintBlade(paint, blade, gear);
      paint.restore();
      if (pose.frame.meleeAngle !== undefined) {
        // As luvas cobrem a empunhadura enquanto a lâmina ou a haste passa por fora.
        const support = animator.point(pose, "supportGrip");
        paint.save();
        paint.beginPath();
        paint.arc(x, y, 4, 0, tau);
        if (support) {
          const [sx, sy] = [center + support[0], sole + support[1]];
          paint.moveTo(sx + 4, sy);
          paint.arc(sx, sy, 4, 0, tau);
        }
        paint.clip();
        animator.draw(paint, pose, center, sole);
        paint.restore();
      }
    } else if (pose.reload) {
      const angle = pose.frame.reloadAngle ?? .40;
      const image = items[pose.reload];
      const { width, grip } = shortGunArt[pose.reload];
      const gun = { image, x: x - center, y: y - sole, tilt: angle, scale: width / image.width,
        gripX: grip[0] * image.width, gripY: grip[1] * image.height };
      paintShortGun(gun, center, 0, image.height);
      paint.save();
      paint.beginPath();
      paint.arc(x, y, 4, 0, tau);
      paint.clip();
      animator.draw(paint, pose, center, sole);
      paint.restore();
    } else if (pose.item) {
      const image = items[pose.item];
      const size = 16 / Math.max(image.width, image.height);
      const gripOffset = pose.track === "grenadeReady" || pose.track === "grenadeThrow" ? .5 : .77;
      paint.drawImage(image, x - image.width * size / 2, y - image.height * size * gripOffset,
        image.width * size, image.height * size);
    }
  }

  function poseBlend(player, frame, body) {
    const track = player.specialPose?.track;
    const onStairs = track === "ladder" || stairFooting.has(track);
    const onFloor = player.grounded && !track && !player.attack && !player.turn && !player.preparingGrenade;
    const blendGait = player.character === "elisa" || player.character === "julia";
    const rising = blendGait && risingPoses.has(track);
    if (frame.reduceMotion || !(onStairs || onFloor || rising)) {
      previousBodies.delete(player);
      return null;
    }
    const { time, indoors } = frame;
    const { character, x, y } = player;
    const last = previousBodies.get(player);
    let blend = null;
    if (last?.character === character && last.indoors === indoors
      && time >= last.time && time - last.time <= .35 && Math.hypot(x - last.x, y - last.y) < 40) {
      blend = last.blend;
      const stairChange = onStairs !== last.onStairs;
      const gaitChange = blendGait && last.body.pose?.cycle && body.pose?.cycle
        && last.body.pose.cycle !== body.pose.cycle;
      const standsUp = last.rising && onFloor;
      const duration = stairChange ? stairBlendDuration : standsUp ? .14 : gaitChange ? .09 : 0;
      if (duration) blend = { from: last.body, age: 0, duration };
      else if (blend) {
        blend.age += frame.delta;
        if (blend.age >= blend.duration) blend = null;
      }
    }
    previousBodies.set(player, { character, x, y, time, indoors, onStairs, rising, body, blend });
    return blend;
  }

  function paintBody(player, frame, body, center, floor) {
    paint.save();
    paint.translate(marginX + center, marginY);
    paint.scale(body.facing * player.facing, 1);
    paint.translate(-body.center, 0);
    if (body.pose) paintSpriteFrame(body.pose, body.center, floor);
    else drawLegacy(player, frame, body.legacy);
    paint.restore();
  }

  function draw(ctx, player, frame, lights, showTimer = true) {
    const x = player.x - frame.cameraX;
    const y = player.y - frame.cameraY;
    const scale = bodyScale(player);
    const floorY = player.grounded || stairFooting.has(player.specialPose?.track) ? y : frame.groundTop;
    const altitude = Math.max(0, floorY - y);
    const contact = stepContact(player);
    const shadowX = x + (contact ? contact.x * player.facing * scale * contact.weight : 0);
    const shadowY = floorY + (contact ? contact.y * scale * contact.weight : 0);
    if (player.turn?.kind === "skid" && !frame.reduceMotion) paintSkid(ctx, x, floorY, player.turn);
    let warmth = 0;
    let lightSide = 0;
    for (const light of lights) {
      if (light.layer !== "gameplay" && light.layer !== "divider") continue;
      const distance = Math.hypot(light.x - x, light.y - (y - 63));
      const strength = Math.max(0, 1 - distance / light.radius) * light.intensity;
      if (strength > warmth) {
        warmth = strength;
        lightSide = Math.sign(light.x - x) * player.facing;
      }
    }
    ctx.save();
    ctx.translate(shadowX - lightSide * player.facing * 10 * warmth, shadowY + 1);
    ctx.scale(1, .22);
    const spread = 35 + altitude * .09;
    const shadow = ctx.createRadialGradient(0, 0, 3, 0, 0, spread);
    shadow.addColorStop(0, `rgba(3,3,7,${.69 / (1 + altitude * .035)})`);
    shadow.addColorStop(1, "transparent");
    ctx.fillStyle = shadow;
    ctx.fillRect(-spread, -spread, spread * 2, spread * 2);
    ctx.restore();

    const pose = framePose(player, frame.time, frame.reduceMotion);
    const legacy = pose ? null : rig(player, frame.time, frame.reduceMotion);
    const center = legacy?.center ?? 97;
    const body = { pose, legacy, center, facing: player.facing };
    const blend = poseBlend(player, frame, body);
    const floor = sole + (floorY - y) / scale;
    paint.setTransform(1, 0, 0, 1, 0, 0);
    paint.clearRect(0, 0, buffer.width, buffer.height);
    if (blend) {
      paintBody(player, frame, blend.from, center, floor);
      blendPaint.clearRect(0, 0, buffer.width, buffer.height);
      blendPaint.drawImage(buffer, 0, 0);
      paint.clearRect(0, 0, buffer.width, buffer.height);
    }
    paintBody(player, frame, body, center, floor);
    if (blend) {
      // Pondera as duas poses já compostas, com a mesma origem no chão.
      const amount = ease(blend.age / blend.duration);
      paint.save();
      paint.globalAlpha = amount;
      paint.globalCompositeOperation = "destination-in";
      paint.fillStyle = "#000";
      paint.fillRect(0, 0, buffer.width, buffer.height);
      paint.globalAlpha = 1 - amount;
      paint.globalCompositeOperation = "lighter";
      paint.drawImage(blendBuffer, 0, 0);
      paint.restore();
    }

    paint.globalCompositeOperation = "source-atop";
    paint.fillStyle = `rgba(16,24,43,${.22 - .13 * Math.min(1, warmth)})`;
    paint.fillRect(0, 0, buffer.width, buffer.height);
    if (warmth > .02) {
      const rim = paint.createLinearGradient(center + marginX - lightSide * 65, marginY - 24,
        center + marginX + lightSide * 68, marginY + 76);
      rim.addColorStop(0, "transparent");
      rim.addColorStop(1, `rgba(255,173,105,${Math.min(.29, warmth * .34)})`);
      paint.fillStyle = rim;
      paint.fillRect(0, 0, buffer.width, buffer.height);
    }
    paint.globalCompositeOperation = "source-over";

    ctx.save();
    ctx.translate(x, y);
    ctx.scale(player.facing * scale, scale);
    if (legacy && player.specialPose?.track === "dying") ctx.scale(1.12, 1 - player.specialPose.progress * .67);
    ctx.drawImage(buffer, -center - marginX, -sole - marginY);
    ctx.restore();
    if (showTimer) drawBleedout(ctx, player, frame);
  }

  function drawBleedout(ctx, player, frame) {
    if (player.condition !== "downed") return;
    const eye = eyes(player, frame.time, frame.reduceMotion);
    paintBleedout(ctx, player.x - frame.cameraX, eye.y - frame.cameraY - 35, player.bleedout, frame);
  }

  function drawLegacy(player, frame, legacy) {
    const { rest, joints, parts, blade, heldItem, intact, weapon, supportArm, weaponPivot, aiming, reload } = legacy;
    const atlas = atlases[player.character];
    if (intact) putTile(paint, atlas, parts[0]);
    else for (const part of layers) {
      // The support hand follows the weapon, while the nearer arm can pass in front of the face.
      const overlay = part === 0 ? supportArm : part === 2 ? weapon : null;
      if (overlay && weaponPivot) {
        paint.save();
        paint.translate(...weaponPivot);
        paint.rotate(aiming);
        paint.translate(-rest[4][0], -rest[4][1]);
        putTile(paint, atlas, overlay);
        paint.restore();
      }
      if (blade && part === 3) {
        const melee = player.attack?.melee ?? player.survival?.melee ?? startingKits[player.character].melee;
        paintBlade(paint, blade, equippedMelee[melee] ?? equippedMelee.knife);
      }
      if (reload && part === 3) {
        const type = player.survival.weapon;
        paintReload(paint, reload, items[type], type === "usp-s");
      }
      if (heldItem && part === 3) {
        const image = items[heldItem];
        const [x, y] = joints[6];
        const size = 19 / Math.max(image.width, image.height);
        paint.drawImage(image, x - image.width * size / 2, y - image.height * size * .81,
          image.width * size, image.height * size);
      }
      const tile = parts[part + 1];
      if (!tile) continue;
      const [from, to] = bones[part];
      paint.save();
      paint.translate(...joints[from]);
      paint.rotate(boneAngle(joints, from, to) - boneAngle(rest, from, to));
      const [originX, originY] = rest[from];
      paint.translate(-originX, -originY);
      putTile(paint, atlas, tile);
      paint.restore();
    }
  }

  return { draw, drawBleedout, muzzle, eyes, grenadeRelease, flashlightBeam, itemImage: type => items[type],
    supportsShortAim: player => Boolean(animators[player.character]) && !player.crouched
      && inventoryCatalog[player.survival?.weapon ?? "usp-s"]?.aimClass === "short",
    supportsFlashlight: player => Boolean(animators[player.character]),
    supportsGroundMelee: player => Boolean(animators[player.character]) };
}
