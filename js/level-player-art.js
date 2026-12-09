import dante from "../assets/sprites/level-1/dante.png";
import elisa from "../assets/sprites/level-1/elisa.png";
import marcos from "../assets/sprites/level-1/marcos.png";
import julia from "../assets/sprites/level-1/julia.png";
import poses from "../assets/sprites/level-1/poses.json";
import knifeImage from "../src/inv/sprites/knife.png";

export const knifeAction = { duration: .64, cue: .235 };

export const characters = [
  { id: "dante", name: "Dante Ribeiro", role: "Armeiro", image: dante },
  { id: "elisa", name: "Elisa Kazami", role: "Química", image: elisa },
  { id: "marcos", name: "Marcos Almeida", role: "Engenheiro", image: marcos },
  { id: "julia", name: "Julia Vargas", role: "Pesquisadora", image: julia },
];

// Each entry uses the original crop's joint coordinates. The atlas also keeps the intact pose
// for reduced motion. Limbs share a few pixels around each joint to cover the seams as they bend.
const bones = [
  [1, 0], [2, 3], [4, 5], [5, 6], [7, 8], [8, 9],
  [10, 11], [11, 12], [13, 14], [14, 15],
];
const layers = [8, 9, 6, 7, 4, 5, 1, 0, 2, 3];
const bodyScale = .72;
const sole = 178;
const tau = 2 * Math.PI;
const clamp = (value, low, high) => Math.max(low, Math.min(high, value));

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

function gait(phase, center, stride, lift, duty) {
  const p = ((phase % 1) + 1) % 1;
  if (p < duty) return [center + stride * (.5 - p / duty), sole];
  const swing = (p - duty) / (1 - duty);
  return [center - stride * .5 * Math.cos(Math.PI * swing), sole - lift * Math.sin(Math.PI * swing)];
}

function poseFor(player) {
  if (player.attack?.kind === "knife") return "walk";
  if (player.crouched) return "crouch";
  if (player.attack?.kind === "fire" && player.attack.age < .11) return "fire";
  if (player.aiming) return "aim";
  if (player.turn) return player.turn.kind === "skid" && player.turn.motion === player.facing ? "run" : "walk";
  if (player.running && player.direction === player.facing) return "run";
  if (player.direction) return "walk";
  return "idle";
}

function braceTurn(joints, rest, player, center, raised, reduced) {
  const turn = player.turn;
  const t = clamp(turn.age / turn.duration, 0, 1);
  const skid = turn.kind === "skid";
  const load = Math.sin(Math.PI * t ** .62) * (reduced ? .72 : 1);
  const travel = player.facing * turn.motion;
  const pivot = [...joints[3]];
  const lean = raised ? 0 : -travel * load * (skid ? .32 : .15);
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
  for (const leg of [[10, 11, 12], [13, 14, 15]]) {
    const [hip, , foot] = leg;
    joints[hip] = [rest[hip][0] + shift, rest[hip][1] + dip];
    poseLimb(joints, rest, leg, [rest[foot][0], rest[foot][1]]);
  }
  for (const index of [8, 9]) joints[index] = rotate(joints[index], joints[7], balance);
  const [x, y] = joints[4];
  const arm = jointDistance(rest, 4, 5) + jointDistance(rest, 5, 6);
  // Keep the elbow on the lower side of the shoulder-to-hand line throughout the strike.
  poseLimb(joints, rest, [4, 5, 6], [x + reach * arm, y + drop * arm], -1);
  return { grip: joints[6], angle, glint: Math.max(0, 1 - Math.abs(age - .285) / .085) };
}

function rig(player, time, reduced) {
  const pose = poseFor(player);
  const { joints: rest, parts, weapon } = poses[player.character][pose];
  const joints = rest.map(point => [...point]);
  const center = restsFootCenter(rest, pose);
  const phase = player.direction && player.direction !== player.facing ? -player.gait : player.gait;
  const step = phase * tau;
  const knife = player.attack?.kind === "knife" ? player.attack : null;
  const shot = player.attack?.kind === "fire" ? player.attack : null;
  const recoil = shot ? Math.max(0, 1 - shot.age / .19) ** 2 : 0;
  const sidearm = player.character !== "marcos";
  const raised = pose === "aim" || pose === "fire" || pose === "crouch";
  const aiming = raised && !knife ? (player.aiming ? player.aimAngle : shot?.angle ?? 0) - recoil * .085 : 0;
  const breath = reduced ? 0 : Math.sin(time * 3.1) * 1.05;

  let blade = null;
  if (knife) {
    blade = knifePose(joints, rest, knife.age);
  } else if (!reduced && player.grounded && (pose === "walk" || pose === "run")) {
    const run = pose === "run";
    const stride = run ? 99 : player.running ? 84 : 73;
    const lift = run ? 41 : player.running ? 30 : 24;
    const duty = run ? .45 : .62;
    const dip = (run ? 5 : 4) - Math.abs(Math.cos(step)) * 4;
    joints.forEach((p, i) => {
      if (![11, 12, 14, 15].includes(i)) p[1] += dip;
    });
    poseLimb(joints, rest, [10, 11, 12], gait(phase + .45, center + 1, stride, lift, duty));
    poseLimb(joints, rest, [13, 14, 15], gait(phase + .95, center - 1, stride, lift, duty));
    const swing = Math.sin(step) * (run ? .42 : .29);
    for (const [shoulder, elbow, hand, angle] of [[4, 5, 6, swing], [7, 8, 9, -swing]]) {
      joints[elbow] = rotate(joints[elbow], joints[shoulder], angle);
      joints[hand] = rotate(joints[hand], joints[shoulder], angle);
    }
  } else {
    const creep = pose === "crouch" && player.direction && player.grounded && !reduced;
    const armedStep = player.direction && raised && !creep && player.grounded && !reduced;
    for (let i = 0; i < 10; i++) joints[i][1] += breath + (creep || armedStep ? Math.cos(step * 2) * 1.6 : 0);
    if (creep || armedStep) {
      const stride = creep ? 11 : 21;
      poseLimb(joints, rest, [10, 11, 12], [rest[12][0] + Math.cos(step) * stride, rest[12][1] - Math.max(0, Math.sin(step)) * 6]);
      poseLimb(joints, rest, [13, 14, 15], [rest[15][0] - Math.cos(step) * stride, rest[15][1] + Math.min(0, Math.sin(step)) * 6]);
    }
  }
  if (player.turn && !knife) braceTurn(joints, rest, player, center, raised, reduced);

  let weaponPivot = null;
  if (raised) {
    // Dante keeps the jacket anchored at the hips and leads the pistol with his shoulder.
    if (player.character === "dante") {
      const lean = aiming * .17 - recoil * .045;
      const pelvis = joints[3];
      for (const i of [0, 1, 2, 4]) joints[i] = rotate(joints[i], pelvis, lean);
    }
    const pivot = [...joints[4]];
    const kick = recoil * (sidearm ? 4 : 6);
    weaponPivot = [pivot[0] - kick, pivot[1]];
    const [mx, my] = rotate([pivot[0] + rest[16][0] - rest[4][0], pivot[1] + rest[16][1] - rest[4][1]], pivot, aiming);
    joints[16] = [mx - kick, my];
  }
  const pitch = player.headPitch ?? 0;
  joints[0] = rotate(joints[0], joints[1], pitch);

  const intact = reduced && !knife && !player.turn && Math.abs(pitch) < .013 && Math.abs(aiming) < .013 && recoil === 0;
  return { rest, joints, parts, center, blade, intact, weapon, weaponPivot, aiming };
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

function paintBlade(ctx, blade, image, reduced) {
  ctx.save();
  ctx.translate(...blade.grip);
  ctx.rotate(blade.angle);
  if (blade.glint > 0 && !reduced) {
    ctx.strokeStyle = `rgba(234,218,198,${blade.glint * .43})`;
    ctx.lineWidth = 1.65;
    ctx.beginPath();
    ctx.moveTo(36, -1);
    ctx.quadraticCurveTo(41, 2, 38, 12 * blade.glint);
    ctx.stroke();
  }
  ctx.rotate(Math.PI / 4);
  ctx.drawImage(image, -7, -25, 32, 33);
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

export async function createLevelPlayer(loadImage) {
  const [knife, sheets] = await Promise.all([
    loadImage(knifeImage),
    Promise.all(characters.map(async ({ id, image }) => [id, await loadImage(image)])),
  ]);
  const atlases = Object.fromEntries(sheets);
  const buffer = document.createElement("canvas");
  buffer.width = 284;
  buffer.height = 278;
  const paint = buffer.getContext("2d");
  const margin = 54;

  function muzzle(player, time, reduced) {
    const { joints, center } = rig(player, time, reduced);
    return {
      x: player.x + (joints[16][0] - center) * player.facing * bodyScale,
      y: player.y + (joints[16][1] - sole) * bodyScale,
    };
  }

  function eyes(player, time, reduced) {
    const { joints, center } = rig(player, time, reduced);
    const [crownX, crownY] = joints[0];
    const [neckX, neckY] = joints[1];
    return {
      x: player.x + ((crownX * .57 + neckX * .43 - center) * bodyScale + 3) * player.facing,
      y: player.y + (crownY * .57 + neckY * .43 - sole) * bodyScale,
    };
  }

  function draw(ctx, player, frame, lights) {
    const x = player.x - frame.cameraX;
    const y = player.y - frame.cameraY;
    const altitude = Math.max(0, frame.groundTop - y);
    if (player.turn?.kind === "skid" && !frame.reduceMotion) paintSkid(ctx, x, frame.groundTop, player.turn);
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
    if (player.attack?.kind === "fire" && player.attack.age < .09) {
      warmth = Math.max(warmth, .65 * (1 - player.attack.age / .09));
      lightSide = 1;
    }
    ctx.save();
    ctx.translate(x - lightSide * player.facing * 10 * warmth, frame.groundTop + 1);
    ctx.scale(1, .22);
    const spread = 35 + altitude * .09;
    const shadow = ctx.createRadialGradient(0, 0, 3, 0, 0, spread);
    shadow.addColorStop(0, `rgba(3,3,7,${.69 / (1 + altitude * .035)})`);
    shadow.addColorStop(1, "transparent");
    ctx.fillStyle = shadow;
    ctx.fillRect(-spread, -spread, spread * 2, spread * 2);
    ctx.restore();

    const { rest, joints, parts, center, blade, intact, weapon, weaponPivot, aiming } = rig(player, frame.time, frame.reduceMotion);
    const atlas = atlases[player.character];
    paint.setTransform(1, 0, 0, 1, 0, 0);
    paint.clearRect(0, 0, buffer.width, buffer.height);
    paint.save();
    paint.translate(margin, margin);
    if (intact) putTile(paint, atlas, parts[0]);
    else for (const part of layers) {
      if (weapon && part === 0) {
        paint.save();
        paint.translate(...weaponPivot);
        paint.rotate(aiming);
        paint.translate(-rest[4][0], -rest[4][1]);
        putTile(paint, atlas, weapon);
        paint.restore();
      }
      if (blade && part === 3) paintBlade(paint, blade, knife, frame.reduceMotion);
      const tile = parts[part + 1];
      if (!tile) continue;
      const [from, to] = bones[part];
      paint.save();
      paint.translate(...joints[from]);
      paint.rotate(boneAngle(joints, from, to) - boneAngle(rest, from, to));
      paint.translate(-rest[from][0], -rest[from][1]);
      putTile(paint, atlas, tile);
      paint.restore();
    }
    paint.restore();

    paint.globalCompositeOperation = "source-atop";
    paint.fillStyle = `rgba(16,24,43,${.22 - .13 * Math.min(1, warmth)})`;
    paint.fillRect(0, 0, buffer.width, buffer.height);
    if (warmth > .02) {
      const rim = paint.createLinearGradient(center + margin - lightSide * 65, 30, center + margin + lightSide * 68, 130);
      rim.addColorStop(0, "transparent");
      rim.addColorStop(1, `rgba(255,173,105,${Math.min(.29, warmth * .34)})`);
      paint.fillStyle = rim;
      paint.fillRect(0, 0, buffer.width, buffer.height);
    }
    paint.globalCompositeOperation = "source-over";

    ctx.save();
    ctx.translate(x, y);
    ctx.scale(player.facing * bodyScale, bodyScale);
    ctx.drawImage(buffer, -center - margin, -sole - margin);
    ctx.restore();
  }

  return { draw, muzzle, eyes };
}
