import dante from "../assets/sprites/level-1/dante.png";
import elisa from "../assets/sprites/level-1/elisa.png";
import marcos from "../assets/sprites/level-1/marcos.png";
import julia from "../assets/sprites/level-1/julia.png";
import poses from "../assets/sprites/level-1/poses.json";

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

function plantLeg(joints, rest, [hip, knee, foot], target) {
  const [hx, hy] = joints[hip];
  const upper = Math.hypot(rest[knee][0] - rest[hip][0], rest[knee][1] - rest[hip][1]);
  const lower = Math.hypot(rest[foot][0] - rest[knee][0], rest[foot][1] - rest[knee][1]);
  const dx = target[0] - hx;
  const dy = target[1] - hy;
  const length = Math.hypot(dx, dy);
  const reach = clamp(length, Math.abs(upper - lower) + 1, upper + lower - .25);
  const along = (upper ** 2 - lower ** 2 + reach ** 2) / (reach * 2);
  const bend = Math.sqrt(Math.max(0, upper ** 2 - along ** 2));
  const ux = dx / length;
  const uy = dy / length;
  joints[knee] = [hx + ux * along + uy * bend, hy + uy * along - ux * bend];
  joints[foot] = [hx + ux * reach, hy + uy * reach];
}

function gait(phase, center, stride, lift, duty) {
  const p = phase % 1;
  if (p < duty) return [center + stride * (.5 - p / duty), sole];
  const swing = (p - duty) / (1 - duty);
  return [center - stride * .5 * Math.cos(Math.PI * swing), sole - lift * Math.sin(Math.PI * swing)];
}

function poseFor(player) {
  if (player.crouched) return "crouch";
  if (player.attack?.kind === "knife" && player.attack.age < .29) return "idle";
  if (player.attack?.kind === "fire" && player.attack.age < .11) return "fire";
  if (player.aiming) return "aim";
  if (player.running) return "run";
  if (player.direction) return "walk";
  return "idle";
}

function rig(player, time, reduced) {
  const pose = poseFor(player);
  const { joints: rest, parts } = poses[player.character][pose];
  const joints = rest.map(point => [...point]);
  const center = restsFootCenter(rest, pose);
  const step = player.gait * tau;
  const knife = player.attack?.kind === "knife" && player.attack.age < .29 ? player.attack : null;
  const shot = player.attack?.kind === "fire" ? player.attack : null;
  const recoil = shot ? Math.max(0, 1 - shot.age / .19) ** 2 : 0;
  const sidearm = player.character !== "marcos";
  const raised = pose === "aim" || pose === "fire" || pose === "crouch";
  const aiming = raised && !knife ? (player.aiming ? player.aimAngle : shot?.angle ?? 0) - recoil * .085 : 0;
  const breath = reduced ? 0 : Math.sin(time * 3.1) * 1.05;

  if (!reduced && player.grounded && (pose === "walk" || pose === "run")) {
    const run = pose === "run";
    const stride = run ? 99 : 73;
    const lift = run ? 41 : 24;
    const duty = run ? .45 : .62;
    const dip = (run ? 5 : 4) - Math.abs(Math.cos(step)) * 4;
    joints.forEach((p, i) => {
      if (![11, 12, 14, 15].includes(i)) p[1] += dip;
    });
    plantLeg(joints, rest, [10, 11, 12], gait(player.gait + .45, center + 1, stride, lift, duty));
    plantLeg(joints, rest, [13, 14, 15], gait(player.gait + .95, center - 1, stride, lift, duty));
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
      plantLeg(joints, rest, [10, 11, 12], [rest[12][0] + Math.cos(step) * stride, rest[12][1] - Math.max(0, Math.sin(step)) * 6]);
      plantLeg(joints, rest, [13, 14, 15], [rest[15][0] - Math.cos(step) * stride, rest[15][1] + Math.min(0, Math.sin(step)) * 6]);
    }
  }

  if (raised) {
    const pivot = [...joints[4]];
    for (const i of [4, 5, 6, 7, 8, 9, 16]) {
      if (i === 16) joints[i][1] += joints[4][1] - rest[4][1];
      joints[i] = rotate(joints[i], pivot, aiming);
      joints[i][0] -= recoil * (sidearm ? 4 : 6);
    }
    joints[0] = rotate(joints[0], joints[1], aiming * .36);
  }

  let blade = null;
  if (knife) {
    const progress = knife.age / .29;
    const reach = Math.sin(Math.PI * Math.min(1, progress * 1.13));
    const angle = -.92 + 1.63 * Math.min(1, progress * 1.9);
    const [x, y] = joints[4];
    const elbowAngle = .93 - reach * 1.14;
    const upperLength = Math.hypot(rest[5][0] - rest[4][0], rest[5][1] - rest[4][1]);
    const lowerLength = Math.hypot(rest[6][0] - rest[5][0], rest[6][1] - rest[5][1]);
    joints[4] = [x + 6 * reach, y];
    joints[5] = [joints[4][0] + Math.cos(elbowAngle) * upperLength, y + Math.sin(elbowAngle) * upperLength];
    joints[6] = [joints[5][0] + Math.cos(angle) * lowerLength, joints[5][1] + Math.sin(angle) * lowerLength];
    blade = { tip: joints[6], angle: angle - .22, sweep: reach, progress };
  }
  return { rest, joints, parts, center, blade, pose, intact: reduced && !knife && Math.abs(aiming) < .013 && recoil === 0 };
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

function paintBlade(ctx, blade) {
  ctx.save();
  ctx.translate(...blade.tip);
  ctx.rotate(blade.angle);
  ctx.fillStyle = "#231d20";
  ctx.fillRect(-1, -2, 6, 4);
  const metal = ctx.createLinearGradient(0, -2, 0, 2.8);
  metal.addColorStop(0, "#273543");
  metal.addColorStop(.55, "#88949e");
  metal.addColorStop(.72, "#e0dce0");
  metal.addColorStop(1, "#52535e");
  ctx.fillStyle = metal;
  ctx.beginPath();
  ctx.moveTo(4, -3);
  ctx.lineTo(28, -2);
  ctx.lineTo(36, 0);
  ctx.lineTo(27, 2);
  ctx.lineTo(3, 3);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

export async function createLevelPlayer(loadImage) {
  const atlases = Object.fromEntries(await Promise.all(characters.map(async ({ id, image }) => [id, await loadImage(image)])));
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

  function draw(ctx, player, frame, lights) {
    const x = player.x - frame.cameraX;
    const y = player.y - frame.cameraY;
    const altitude = Math.max(0, frame.groundTop - y);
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

    const { rest, joints, parts, center, blade, pose, intact } = rig(player, frame.time, frame.reduceMotion);
    const atlas = atlases[player.character];
    paint.setTransform(1, 0, 0, 1, 0, 0);
    paint.clearRect(0, 0, buffer.width, buffer.height);
    paint.save();
    paint.translate(margin, margin);
    if (intact) putTile(paint, atlas, parts[0]);
    else for (const part of layers) {
      const tile = parts[part + 1];
      if (!tile) continue;
      const [from, to] = bones[part];
      paint.save();
      paint.translate(...joints[from]);
      paint.rotate(boneAngle(joints, from, to) - boneAngle(rest, from, to));
      paint.translate(-rest[from][0], -rest[from][1]);
      if (blade && part === 3) {
        paint.beginPath();
        if (pose === "crouch") paint.rect(0, 0, rest[6][0] + 4, buffer.height);
        else paint.rect(0, 0, buffer.width, rest[6][1] + 5);
        paint.clip();
      }
      putTile(paint, atlas, tile);
      paint.restore();
    }
    if (blade) paintBlade(paint, blade);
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
    if (blade && blade.progress > .15 && blade.progress < .77 && !frame.reduceMotion) {
      ctx.strokeStyle = `rgba(234,218,198,${blade.sweep * .37})`;
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.ellipse(29, player.crouched ? -55 : -105, 41, 21, .27, -.7, .93);
      ctx.stroke();
    }
    ctx.restore();
  }

  return { draw, muzzle };
}
