import concept from "../src/levels/mini-game/lock-pick/lock-pick-concept.png";
import sheetOne from "../src/levels/mini-game/lock-pick/lock-pick-sprite-sheet-1.png";
import sheetTwo from "../src/levels/mini-game/lock-pick/lock-pick-sprite-sheet-2.png";

const width = 720;
const height = 540;
const pivot = [366, 256];
const plugCenter = [367, 311];
const radians = Math.PI / 180;
const fullTurn = Math.PI * 2;
const amber = "255,164,65";
const crimson = "255,67,43";
const clamp = value => Math.min(1, Math.max(0, value));
const ease = value => {
  const t = clamp(value);
  return t * t * (3 - 2 * t);
};
const dustMotes = Array.from({ length: 21 }, (_, i) => ({
  x: 110 + (i * 137) % 517, y: 103 + (i * 83) % 348,
  phase: ((i * 37) % 53) / 53, speed: .09 + (i % 6) * .021, radius: 1.4 + (i % 4) * .68,
}));

// Os retângulos são medidos nas duas folhas transparentes, mantendo as bordas e a luz dos sprites.
const one = {
  plate: [121, 123, 402, 354], plug: [701, 506, 156, 158], tension: [1174, 606, 66, 160],
  needle: [72, 650, 386, 21], spark: [1074, 909, 214, 112], dust: [364, 853, 351, 165],
};
const two = {
  redWood: [1029, 596, 162, 303], darkWood: [1225, 596, 83, 305], dial: [933, 34, 210, 196],
  metal: [1333, 598, 165, 144], screw: [537, 484, 64, 63], openedPlug: [1154, 391, 148, 151],
  boltTop: [1314, 239, 90, 109], bolt: [1314, 343, 90, 100], boltBottom: [1314, 440, 90, 101],
  openedBolt: [1416, 365, 83, 172],
  pickGrip: [9, 409, 318, 99], pickShaft: [327, 409, 294, 63], brokenShaft: [327, 409, 195, 63], pickTip: [522, 411, 99, 33],
  amberDial: [1139, 24, 198, 212], redDial: [1329, 24, 199, 212], redSpark: [22, 677, 145, 108],
  amberOff: [944, 238, 53, 54], amberOn: [943, 294, 54, 53], redOff: [1138, 239, 51, 54], redOn: [1137, 294, 54, 53],
};

function imageLayer() {
  const layer = document.createElement("canvas");
  layer.width = width;
  layer.height = height;
  return layer;
}

function loadImage(source) {
  const image = new Image();
  image.src = source;
  return image.decode().then(() => image);
}

function sprite(ctx, image, crop, x, y, w, h) {
  ctx.drawImage(image, ...crop, x, y, w, h);
}

function glow(ctx, x, y, radius, color, amount) {
  const light = ctx.createRadialGradient(x, y, 0, x, y, radius);
  light.addColorStop(0, `rgba(${color},${amount})`);
  light.addColorStop(.38, `rgba(${color},${amount * .34})`);
  light.addColorStop(1, `rgba(${color},0)`);
  ctx.fillStyle = light;
  ctx.fillRect(x - radius, y - radius, radius * 2, radius * 2);
}

function prepareBacking(reference, parts) {
  const layer = imageLayer();
  const ctx = layer.getContext("2d");
  sprite(ctx, reference, [0, 0, width, height], 0, 0, width, height);
  ctx.save();
  // Conserva a moldura fotografada da concept e libera a madeira para receber as peças móveis.
  const interior = new Path2D("M49 60H304L331 55L348 66Q366 77 384 66L405 55L435 60H671Q678 60 678 72V496Q678 504 670 504H52Q47 504 47 496V69Q47 60 49 60Z");
  ctx.clip(interior);
  ctx.fillStyle = "#1b110c";
  ctx.fillRect(42, 50, 641, 458);
  for (let x = 130; x < 680; x += 107) sprite(ctx, parts, two.darkWood, x, 51, 110, 456);
  sprite(ctx, parts, two.redWood, 48, 52, 188, 455);
  const shadows = ctx.createRadialGradient(355, 263, 142, 355, 263, 352);
  shadows.addColorStop(0, "#0b06081c");
  shadows.addColorStop(1, "#0805059e");
  ctx.fillStyle = shadows;
  ctx.fillRect(42, 50, 641, 458);
  ctx.fillStyle = "#0a0705";
  ctx.fillRect(578, 195, 93, 159);
  ctx.globalAlpha = .61;
  sprite(ctx, parts, two.boltTop, 592, 84, 83, 126);
  sprite(ctx, parts, two.boltBottom, 592, 331, 83, 157);
  ctx.restore();
  return layer;
}

function prepareMetal(hardware, parts) {
  const layer = imageLayer();
  const ctx = layer.getContext("2d");
  ctx.save();
  ctx.beginPath();
  ctx.ellipse(...pivot, 158, 165, 0, 0, fullTurn);
  ctx.clip();
  ctx.fillStyle = "#292018";
  ctx.fillRect(180, 82, 390, 360);
  ctx.globalAlpha = .48;
  sprite(ctx, parts, two.metal, 207, 99, 318, 329);
  const shade = ctx.createRadialGradient(375, 212, 30, 366, 256, 160);
  shade.addColorStop(0, "#100a066d");
  shade.addColorStop(.64, "#100a069c");
  shade.addColorStop(1, "#080503d9");
  ctx.globalAlpha = 1;
  ctx.fillStyle = shade;
  ctx.fillRect(204, 89, 325, 338);
  ctx.restore();
  sprite(ctx, hardware, one.plate, 149, 63, 438, 419);
  sprite(ctx, parts, two.dial, 208, 100, 314, 294);
  [
    [203, 152, -.22], [534, 153, 1.59], [204, 390, .08], [535, 389, 1.12],
  ].forEach(([x, y, angle]) => {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);
    sprite(ctx, parts, two.screw, -25, -24, 50, 49);
    ctx.restore();
  });
  ctx.globalCompositeOperation = "source-atop";
  ctx.fillStyle = "#160b0633";
  ctx.fillRect(0, 0, width, height);
  return layer;
}

function ringSection(ctx, angle, halfWidth, inner, outer) {
  const start = (angle - halfWidth - 90) * radians;
  const end = (angle + halfWidth - 90) * radians;
  ctx.beginPath();
  ctx.arc(...pivot, outer, start, end);
  ctx.arc(...pivot, inner, end, start, true);
  ctx.closePath();
}

function drawTarget(ctx, parts, target, halfWidth, red, brightness) {
  const tone = red ? "255,57,33" : "255,159,52";
  const angle = (target - 90) * radians;
  const x = pivot[0] + Math.cos(angle) * 140;
  const y = pivot[1] + Math.sin(angle) * 140;
  ctx.save();
  ctx.globalCompositeOperation = "screen";
  glow(ctx, x, y, 89, tone, brightness * .44);
  ringSection(ctx, target, halfWidth, 133, 148);
  const light = ctx.createRadialGradient(x, y, 3, x, y, 76);
  light.addColorStop(0, red ? "#ee4e31" : "#ffd27a");
  light.addColorStop(1, red ? "#6e160e" : "#8b4d24");
  ctx.globalAlpha = brightness * .68;
  ctx.fillStyle = light;
  ctx.fill();
  if (parts) {
    ctx.clip();
    ctx.translate(...pivot);
    ctx.rotate((target - 52) * radians);
    ctx.globalAlpha = brightness;
    sprite(ctx, parts, red ? two.redDial : two.amberDial, red ? -167 : -155, -185, 337, 360);
  }
  ctx.restore();
  ctx.save();
  ctx.globalCompositeOperation = "screen";
  glow(ctx, x, y, 41, tone, brightness * .40);
  ctx.restore();
}

function drawFallbackDial(ctx) {
  ctx.save();
  ringSection(ctx, 0, 113, 132, 156);
  ctx.fillStyle = "#332519";
  ctx.fill();
  ctx.translate(...pivot);
  for (let a = -108; a <= 108; a += 4) {
    ctx.save();
    ctx.rotate(a * radians);
    ctx.fillStyle = a % 12 === 0 ? "#ad7950" : "#79563a";
    ctx.fillRect(0, -150, 1.8, a % 12 === 0 ? 14 : 8);
    ctx.restore();
  }
  ctx.restore();
}

function drawCounters(ctx, parts, pins, misses) {
  for (let i = 0; i < 3; i++) {
    for (const [x, filled, red] of [[115 + i * 36, i < pins, false], [545 + i * 36, i < misses, true]]) {
      if (filled) glow(ctx, x, 80, 31, red ? "255,39,29" : "255,163,49", .34);
      if (parts) {
        const tile = red ? filled ? two.redOn : two.redOff : filled ? two.amberOn : two.amberOff;
        sprite(ctx, parts, tile, x - 18, 62, 36, 36);
      } else {
        ctx.save();
        ctx.translate(x, 80);
        ctx.rotate(Math.PI / 4);
        ctx.strokeStyle = red ? "#d04b3d" : "#c48a4e";
        ctx.fillStyle = filled ? red ? "#ff5745" : "#ffd386" : "#20130e";
        ctx.fillRect(-9, -9, 18, 18);
        ctx.strokeRect(-9, -9, 18, 18);
        ctx.restore();
      }
    }
  }
}

function drawNeedle(ctx, hardware, angle, opacity, shine = 0) {
  if (opacity <= 0) return;
  ctx.save();
  ctx.translate(...pivot);
  ctx.rotate((angle - 90) * radians);
  ctx.globalAlpha = opacity;
  if (hardware) sprite(ctx, hardware, one.needle, -12, -7, 163, 14);
  else {
    ctx.fillStyle = "#e4c7a5";
    ctx.fillRect(-11, -1.6, 162, 3.2);
  }
  if (shine) {
    const edge = ctx.createLinearGradient(32, 0, 148, 0);
    edge.addColorStop(0, "transparent");
    edge.addColorStop(.72, `rgba(255,190,114,${shine * .55})`);
    edge.addColorStop(1, "#ffefd1");
    ctx.fillStyle = edge;
    ctx.fillRect(32, -.8, 116, 2.6);
  }
  ctx.restore();
}

function drawMetalLight(ctx, angle, alignment, red) {
  const direction = (angle - 90) * radians;
  const tone = red ? crimson : amber;
  const x = pivot[0] + Math.cos(direction) * 147;
  const y = pivot[1] + Math.sin(direction) * 147;
  ctx.save();
  ctx.globalCompositeOperation = "screen";
  glow(ctx, 265, 143, 124, "132,157,192", .13);
  glow(ctx, x, y, 65, tone, .10 + .26 * alignment);
  ctx.strokeStyle = `rgba(${tone},${.16 + alignment * .31})`;
  ctx.lineWidth = 2.8;
  ctx.beginPath();
  ctx.arc(...pivot, 157, direction - .21, direction + .21);
  ctx.stroke();
  ctx.restore();

  const contact = ctx.createRadialGradient(plugCenter[0] - 2, plugCenter[1] + 9, 76,
    plugCenter[0] - 2, plugCenter[1] + 9, 117);
  contact.addColorStop(0, "#070302d9");
  contact.addColorStop(.48, "#10070499");
  contact.addColorStop(1, "transparent");
  ctx.fillStyle = contact;
  ctx.fillRect(247, 203, 240, 233);
}

function drawTools(ctx, hardware, parts, { travel, twist, snap, opened }) {
  const retreat = opened * 90 + snap * 100;
  if (hardware) {
    ctx.save();
    ctx.translate(365 + twist * .17, 346 + snap * 38 + opened * 18);
    ctx.rotate(twist * radians * .31);
    ctx.shadowColor = "#090401db";
    ctx.shadowBlur = 8;
    ctx.shadowOffsetY = 4;
    sprite(ctx, hardware, one.tension, -6, -8, 65, 181);
    ctx.restore();
  }

  ctx.save();
  ctx.translate(364 - retreat + travel * 13, 260 + snap * 27 + opened * 23);
  ctx.rotate(-.122 - travel * .065 + snap * .14);
  if (parts) {
    ctx.shadowColor = "#080402cf";
    ctx.shadowBlur = 7;
    ctx.shadowOffsetY = 4;
    sprite(ctx, parts, two.pickGrip, -371, -8, 194, 61);
    sprite(ctx, parts, snap ? two.brokenShaft : two.pickShaft, -177, -8, snap ? 119 : 179, 39);
  } else {
    ctx.strokeStyle = "#b79c7e";
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(-330, 10);
    ctx.lineTo(-24, 1);
    ctx.lineTo(0, -3);
    ctx.stroke();
  }
  ctx.restore();

  if (parts && snap > 0) {
    ctx.save();
    ctx.globalAlpha = clamp(1.6 - snap * 1.45);
    ctx.translate(359 - snap * 30, 260 + 167 * snap ** 2);
    ctx.rotate(-.2 + snap * 3.5);
    sprite(ctx, parts, two.pickTip, -49, -4, 53, 18);
    ctx.restore();
  }
}

function drawFloatingDust(ctx, time, opened) {
  ctx.save();
  ctx.globalCompositeOperation = "screen";
  for (const mote of dustMotes) {
    const t = (time * mote.speed + mote.phase) % 1;
    const x = mote.x + Math.sin(t * fullTurn) * 12;
    const y = mote.y - t * 46;
    const doorLight = opened * clamp(1 - Math.abs(x - 630) / 144);
    ctx.globalAlpha = Math.sin(t * Math.PI) * (.16 + .45 * doorLight);
    ctx.fillStyle = doorLight > .12 ? "#ffd29b" : "#c7ad89";
    ctx.beginPath();
    ctx.arc(x, y, mote.radius, 0, fullTurn);
    ctx.fill();
  }
  ctx.restore();
}

function drawImpact(ctx, hardware, parts, phase, age, reduced) {
  const red = phase === "jammed" || phase === "broken";
  const broken = phase === "broken";
  const fade = 1 - clamp(age / .92);
  if (!fade) return;
  const flash = fade ** 3;
  const tone = red ? crimson : amber;
  ctx.save();
  ctx.globalCompositeOperation = "screen";
  glow(ctx, 368, 256, broken ? 143 : 104, tone, flash * (reduced ? .23 : .70));
  glow(ctx, 367, 253, 27, "255,219,163", flash * (reduced ? .14 : .70));
  if (!reduced) {
    ctx.globalAlpha = flash;
    if (red && parts) sprite(ctx, parts, two.redSpark, 286, 186, 199, 143);
    if (!red && hardware) sprite(ctx, hardware, one.spark, 280, 182, 226, 122);
    ctx.lineCap = "round";
    for (let i = 0; i < (broken ? 24 : 15); i++) {
      const a = i * 2.4 - 1.32;
      const speed = (46 + (i * 29) % 128) * (broken ? 1.44 : 1);
      const vx = Math.cos(a) * speed;
      const vy = Math.sin(a) * speed;
      const tail = Math.max(0, age - .045 - (i % 3) * .018);
      const gravity = broken ? 115 : 51;
      const x = 368 + vx * age;
      const y = 253 + vy * age + gravity * age ** 2;
      ctx.globalAlpha = fade * (.43 + (i % 4) * .14);
      ctx.strokeStyle = i % 3 === 0 ? "#ffe8b2" : red ? "#e95b37" : "#dc934e";
      ctx.lineWidth = 1.8 + (i % 3) * .74;
      ctx.beginPath();
      ctx.moveTo(368 + vx * tail, 253 + vy * tail + gravity * tail ** 2);
      ctx.lineTo(x, y);
      ctx.stroke();
      ctx.fillStyle = "#fff0cd";
      ctx.fillRect(x - .8, y - .8, 2.2, 2.2);
    }
  }
  ctx.restore();
}

function drawOpeningLight(ctx, hardware, amount, time, reduced) {
  ctx.save();
  ctx.globalCompositeOperation = "screen";
  glow(ctx, 645, 278, 123, amber, amount * .59);
  glow(ctx, 624, 274, 69, "255,200,127", amount * .29);
  const reflection = ctx.createLinearGradient(595, 0, 662, 0);
  reflection.addColorStop(0, "transparent");
  reflection.addColorStop(.84, `rgba(255,158,61,${amount * .40})`);
  reflection.addColorStop(.94, `rgba(255,220,155,${amount * .85})`);
  reflection.addColorStop(1, "transparent");
  ctx.fillStyle = reflection;
  ctx.fillRect(595, 230, 67, 87);
  if (hardware && !reduced) {
    ctx.globalAlpha = amount * (.39 + .12 * Math.sin(time * 4));
    sprite(ctx, hardware, one.dust, 506, 276, 200, 135);
  }
  ctx.restore();
}

export function createLockArt(canvas) {
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  let layers;
  let requested = false;

  function preload() {
    if (requested) return;
    requested = true;
    Promise.all([concept, sheetOne, sheetTwo].map(loadImage)).then(([reference, hardware, parts]) => {
      layers = { backing: prepareBacking(reference, parts), metal: prepareMetal(hardware, parts), hardware, parts };
      canvas.dataset.art = "ready";
    }).catch(error => console.warn("Não foi possível carregar a arte da fechadura.", error));
  }

  function draw(attempt, time, reduced) {
    const { backing, metal, hardware, parts } = layers ?? {};
    const { phase, pins, misses, target, angle, width: targetWidth, feedback, turnFrom, velocity } = attempt;
    const red = phase === "jammed" || phase === "broken";
    const opened = phase === "opened" ? ease((feedback - .21) / .68) : 0;
    const snap = phase === "broken" ? ease((feedback - .14) / .77) : 0;
    const responding = phase !== "picking";
    const force = responding ? ease(feedback / .16) * (1 - ease((feedback - .19) / .57)) : 0;
    const turnTo = pins === 3 ? 48 : pins * 13;
    const from = turnFrom * 13;
    const twist = phase === "opened" ? from + (turnTo - from) * ease(feedback * 1.9)
      : phase === "set" ? from + (turnTo - from) * ease(feedback * 1.4)
        : turnTo + (red && !reduced ? Math.sin(feedback * 19) * force * 3 : 0);
    const recoil = red && !reduced ? Math.sin(feedback * 29) * (1 - feedback) ** 2 * (phase === "broken" ? 6 : 4) : 0;
    const alignment = clamp(1 - Math.abs(angle - target) / (targetWidth * 1.55));

    ctx.clearRect(0, 0, width, height);
    if (backing) ctx.drawImage(backing, 0, 0);
    ctx.save();
    ctx.beginPath();
    ctx.rect(48, 60, 626, 445);
    ctx.clip();
    if (parts) {
      ctx.save();
      ctx.beginPath();
      ctx.rect(528, 210, 142, 125);
      ctx.clip();
      if (opened) glow(ctx, 655, 270, 72, "255,137,49", opened * .59);
      sprite(ctx, parts, two.bolt, 587 - opened * 57 + recoil, 212, 96, 119);
      if (opened) {
        ctx.globalAlpha = opened;
        sprite(ctx, parts, two.openedBolt, 621, 209, 51, 125);
      }
      ctx.restore();
      ctx.drawImage(metal, 0, 0);
    } else drawFallbackDial(ctx);

    if (parts) drawMetalLight(ctx, angle, alignment, red);
    drawTarget(ctx, parts, target, targetWidth, red, responding ? .88 + force * .12 : .77 + alignment * .15);
    ctx.save();
    ctx.translate(...plugCenter);
    ctx.rotate(twist * radians);
    if (hardware) sprite(ctx, hardware, one.plug, -97, -96, 194, 195);
    else {
      ctx.fillStyle = "#473428";
      ctx.strokeStyle = "#9e7756";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, 91, 0, fullTurn);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = "#100907";
      ctx.fillRect(-12, -6, 24, 65);
      ctx.beginPath();
      ctx.arc(0, -12, 21, 0, fullTurn);
      ctx.fill();
    }
    ctx.restore();
    if (parts && opened > .66) {
      ctx.save();
      ctx.globalAlpha = ease((opened - .66) / .34);
      sprite(ctx, parts, two.openedPlug, plugCenter[0] - 95, plugCenter[1] - 96, 190, 192);
      ctx.restore();
    }

    if (!reduced && velocity) {
      for (const [delay, opacity] of [[.09, .055], [.057, .09], [.027, .15]]) {
        drawNeedle(ctx, hardware, angle - velocity * delay, opacity * Math.min(1, Math.abs(velocity) / 110));
      }
    }
    drawNeedle(ctx, hardware, angle + recoil, (1 - opened) * (1 - snap), alignment);
    drawTools(ctx, hardware, parts, { travel: force + (!reduced && !responding ? Math.sin(time * 2.9) * .07 : 0),
      twist: twist + recoil, snap, opened });

    if (!reduced) drawFloatingDust(ctx, time, opened);
    if (responding) drawImpact(ctx, hardware, parts, phase, feedback, reduced);
    if (opened) drawOpeningLight(ctx, hardware, opened, time, reduced);
    ctx.restore();
    drawCounters(ctx, parts, pins, misses);
  }

  return { preload, draw };
}
