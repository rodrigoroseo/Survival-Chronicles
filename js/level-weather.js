const wrap = (value, period) => ((value % period) + period) % period;
const unit = (seed) => {
  const value = Math.sin(seed * 127.1 + 19.3) * 43758.5453;
  return value - Math.floor(value);
};

function fogTexture(seed) {
  const texture = document.createElement("canvas");
  texture.width = 192;
  texture.height = 68;
  const paint = texture.getContext("2d");
  const pixels = paint.createImageData(texture.width, texture.height);

  function noise(x, y) {
    const ix = Math.floor(x);
    const iy = Math.floor(y);
    let u = x - ix;
    let v = y - iy;
    u *= u * (3 - 2 * u);
    v *= v * (3 - 2 * v);
    const a = unit(ix + 157 * iy + seed);
    const b = unit(ix + 1 + 157 * iy + seed);
    const c = unit(ix + 157 * (iy + 1) + seed);
    const d = unit(ix + 1 + 157 * (iy + 1) + seed);
    return (a + (b - a) * u) * (1 - v) + (c + (d - c) * u) * v;
  }

  for (let y = 0; y < texture.height; y++) {
    for (let x = 0; x < texture.width; x++) {
      const u = x / texture.width * 2 - 1;
      const v = y / texture.height * 2 - 1;
      const cloud = .64 * noise(x / 28, y / 13) + .26 * noise(x / 12, y / 6) + .1 * noise(x / 5, y / 3);
      const edge = Math.max(0, 1 - u * u - v * v);
      const index = (y * texture.width + x) * 4;
      pixels.data[index] = 119 + cloud * 18;
      pixels.data[index + 1] = 119 + cloud * 17;
      pixels.data[index + 2] = 132 + cloud * 21;
      pixels.data[index + 3] = 195 * edge ** 1.7 * cloud ** 1.6;
    }
  }
  paint.putImageData(pixels, 0, 0);
  return texture;
}

function rainField(count, shortest, longest, slowest, fastest, depth, color, thickness, seed) {
  const drops = Array.from({ length: count }, (_, index) => {
    const id = index * 67 + seed;
    return {
      id, x: unit(id + 1), phase: unit(id + 2), lane: unit(id + 3),
      length: shortest + unit(id + 4) * (longest - shortest),
      speed: slowest + unit(id + 5) * (fastest - slowest),
    };
  });
  return { drops, depth, color, thickness };
}

function windTravel(time) {
  return .31 * time + .17 * (1 - Math.cos(time * .79)) / .79 + .07 * (1 - Math.cos(time * 2.4)) / 2.4;
}

function drawRain(ctx, frame, field, landsOnRoad = false) {
  const { time, width, height, groundTop, cameraX } = frame;
  const wind = .31 + .17 * Math.sin(time * .79) + .07 * Math.sin(time * 2.4);
  const drift = windTravel(time);
  const paddedWidth = width + 168;
  const cameraOffset = cameraX * field.depth;
  let splashes;
  ctx.strokeStyle = field.color;
  ctx.lineWidth = field.thickness;
  ctx.beginPath();
  for (const drop of field.drops) {
    const floor = landsOnRoad ? groundTop + (drop.lane - .45) * 22 : height + drop.length;
    const span = floor + drop.length;
    const distance = drop.phase * span + time * drop.speed;
    const y = wrap(distance, span) - drop.length;
    const seed = Math.floor(distance / span);
    const x0 = (drop.x + unit(drop.id + seed * 197) * .37) * paddedWidth - cameraOffset;
    const x = wrap(x0 - drift * drop.speed, paddedWidth) - 84;
    ctx.moveTo(x + drop.length * wind, y - drop.length);
    ctx.lineTo(x, y);
    const age = (y + drop.length) / drop.speed;
    if (landsOnRoad && seed > 0 && age < .36) {
      const previousX = (drop.x + unit(drop.id + (seed - 1) * 197) * .37) * paddedWidth - cameraOffset;
      const impactX = wrap(previousX - windTravel(time - age) * drop.speed, paddedWidth) - 84;
      (splashes ??= []).push({ x: impactX, y: floor, age });
    }
  }
  ctx.stroke();
  if (!splashes) return;

  for (const { x, y, age } of splashes) {
    const radius = 1 + age * 36;
    ctx.globalAlpha = .62 * (1 - age / .36);
    ctx.strokeStyle = "#afb8c9";
    ctx.lineWidth = .85;
    ctx.beginPath();
    ctx.ellipse(x, y, radius, radius * .28, 0, 0, Math.PI * 2);
    if (age < .21) {
      const height = Math.sin(Math.PI * age / .21) * 8;
      ctx.moveTo(x - age * 29, y - height);
      ctx.lineTo(x - age * 29 - 2, y - height + 2);
      ctx.moveTo(x + age * 21, y - height * .77);
      ctx.lineTo(x + age * 21 + 1.5, y - height * .77 + 2);
    }
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
}

function addPuddle(path, x, y, radius, depth) {
  path.moveTo(x - radius, y);
  path.bezierCurveTo(x - radius * .75, y - depth * .8, x - radius * .27, y - depth * 1.22, x + radius * .19, y - depth * .6);
  path.bezierCurveTo(x + radius * .85, y - depth * .88, x + radius * 1.18, y - depth * .25, x + radius * .86, y + depth * .38);
  path.bezierCurveTo(x + radius * .42, y + depth * .9, x + radius * .18, y + depth * .41, x - radius * .25, y + depth * .92);
  path.bezierCurveTo(x - radius * .82, y + depth * 1.12, x - radius * 1.08, y + depth * .44, x - radius, y);
  path.closePath();
}

export function createLevelWeather() {
  const distantRain = rainField(78, 11, 26, 240, 420, .61, "#b6bed04c", .85, 310);
  const middleRain = rainField(40, 19, 42, 390, 680, .96, "#b8cad465", 1.25, 701);
  const closeRain = rainField(18, 32, 66, 590, 970, 1.24, "#d3e2ec59", 1.6, 934);
  const mist = [fogTexture(17), fogTexture(388), fogTexture(105)];
  const reflection = document.createElement("canvas");
  const reflectionPaint = reflection.getContext("2d");

  function paintFog(ctx, { width, height, cameraX, time, reduceMotion }) {
    const t = reduceMotion ? 0 : time;
    const haze = ctx.createLinearGradient(0, 0, 0, height);
    haze.addColorStop(0, "#4d59723d");
    haze.addColorStop(.32, "#57597344");
    haze.addColorStop(.60, "#716d854d");
    haze.addColorStop(.83, "#87839761");
    haze.addColorStop(1, "#66627452");
    ctx.fillStyle = haze;
    ctx.fillRect(0, 0, width, height);

    for (let band = 0; band < 4; band++) {
      const spacing = 346 - band * 32;
      const scroll = cameraX * (.43 + band * .065) - t * (6 + band * 4);
      const first = Math.floor((scroll - 570) / spacing);
      const last = Math.floor((scroll + width + 100) / spacing);
      for (let i = first; i <= last; i++) {
        const seed = i + band * 73;
        const x = i * spacing - scroll + unit(seed) * 154;
        const y = height * (-.13 + band * .25 + unit(seed + 8) * .12) + Math.sin(t * .31 + seed) * 17;
        ctx.globalAlpha = .28 + band * .064 + unit(seed + 71) * .19;
        ctx.drawImage(mist[wrap(seed, mist.length)], x, y, 398 + unit(seed + 31) * 196,
          height * (.18 + unit(seed + 53) * .115));
      }
    }
    ctx.globalAlpha = 1;
  }

  function paintThunder(ctx, { time, width, height, cameraX }) {
    const age = wrap(time - 10.8, 23.4);
    if (age > 1.1) return;
    const strength = Math.sin(Math.PI * age / 1.1) ** 2;
    const strike = Math.floor((time - 10.8) / 23.4);
    const x = wrap(420 + unit(strike * 19 + 5) * 970 - cameraX * .19, width);
    const flare = ctx.createRadialGradient(x, height * .16, 5, x, height * .16, Math.max(200, width * .63));
    flare.addColorStop(0, "#bdc6dc47");
    flare.addColorStop(.42, "#9caed12b");
    flare.addColorStop(1, "#8993b300");
    ctx.globalAlpha = strength * .52;
    ctx.fillStyle = flare;
    ctx.fillRect(0, 0, width, height);
    if (age < .45) {
      ctx.save();
      ctx.globalAlpha = .45 * Math.sin(age / .45 * Math.PI);
      ctx.strokeStyle = "#d2dbee";
      ctx.shadowColor = "#a9b8ec";
      ctx.shadowBlur = 10;
      ctx.lineWidth = 1.25;
      ctx.beginPath();
      ctx.moveTo(x - 24, -6);
      ctx.lineTo(x - 9, height * .07);
      ctx.lineTo(x - 18, height * .108);
      ctx.lineTo(x + 8, height * .156);
      ctx.lineTo(x + 3, height * .192);
      ctx.lineTo(x + 40, height * .239);
      ctx.moveTo(x - 18, height * .108);
      ctx.lineTo(x - 34, height * .148);
      ctx.lineTo(x - 25, height * .175);
      ctx.stroke();
      ctx.restore();
    }
    ctx.globalAlpha = 1;
  }

  function paintPuddles(ctx, frame, lights) {
    const { width, height, groundTop, cameraX, time, worldWidth, reduceMotion } = frame;
    const first = Math.max(0, Math.floor((cameraX - 128) / 140));
    const last = Math.min(Math.floor(worldWidth / 140), Math.ceil((cameraX + width + 100) / 140));
    const puddles = [];
    const path = new Path2D();
    for (let i = first; i <= last; i++) {
      const seed = i * 23;
      const x = i * 140 + unit(seed + 721) * 113 - cameraX;
      if (x + cameraX >= worldWidth) continue;
      const y = groundTop - 5 + unit(seed + 607) * 22;
      const radius = 19 + unit(seed + 202) * 49;
      const depth = 2.5 + unit(seed + 324) * 5;
      addPuddle(path, x, y, radius, depth);
      puddles.push({ x, y, radius, depth, seed });
    }
    if (!puddles.length) return;

    const scale = frame.pixelScale || ctx.canvas.height / height;
    const sourceHeight = Math.min(215, groundTop);
    const sampleWidth = Math.max(1, Math.min(560, Math.round(width * .52)));
    if (reflection.width !== sampleWidth || reflection.height !== 92) {
      reflection.width = sampleWidth;
      reflection.height = 92;
    }
    reflectionPaint.clearRect(0, 0, reflection.width, reflection.height);
    reflectionPaint.drawImage(ctx.canvas, 0, (groundTop - sourceHeight) * scale, ctx.canvas.width,
      sourceHeight * scale, 0, 0, reflection.width, reflection.height);
    ctx.fillStyle = "#151723db";
    ctx.fill(path);
    ctx.save();
    ctx.clip(path);
    ctx.save();
    ctx.globalAlpha = .57;
    ctx.translate(0, groundTop + 23);
    ctx.scale(1, -1);
    ctx.drawImage(reflection, 0, 0, width, 37);
    ctx.restore();

    const t = reduceMotion ? 0 : time;
    for (const { x, y, radius, depth, seed } of puddles) {
      ctx.globalAlpha = .4;
      ctx.strokeStyle = "#b3b0c2";
      ctx.lineWidth = .75;
      ctx.beginPath();
      ctx.moveTo(x - radius * .74, y + depth * .37);
      ctx.quadraticCurveTo(x - radius * .12, y + depth * .81, x + radius * .58, y + depth * .32);
      ctx.stroke();

      for (const light of lights) {
        const range = light.radius * .72;
        if (Math.abs(x - light.x) >= range + radius || light.y > groundTop + 24) continue;
        const lightX = Math.max(x - radius * .82, Math.min(x + radius * .82, light.x));
        const reach = Math.max(0, 1 - Math.abs(lightX - light.x) / range);
        const strength = Math.min(.78, reach * light.intensity * .68);
        ctx.fillStyle = light.color;
        for (let strip = 0; strip < 4; strip++) {
          const glintWidth = (6 + unit(seed + strip + 61) * 26) * (.55 + reach * .45);
          const glintX = lightX + Math.sin(t * 5 + strip * 4 + seed) * (3 + strip);
          ctx.globalAlpha = strength * (.56 + Math.sin(t * 4.2 + strip + seed) * .24);
          ctx.fillRect(glintX - glintWidth / 2, y + (strip - 1.5) * depth * .48, glintWidth, strip % 2 ? .95 : 1.4);
        }
      }

      if (reduceMotion) continue;
      const phase = wrap(t * (0.72 + unit(seed + 22) * .63) + unit(seed + 27), 1);
      if (phase < .7) {
        const spread = 2 + phase * 30;
        ctx.globalAlpha = .53 * Math.sin(Math.PI * phase / .7);
        ctx.strokeStyle = "#d5ced4";
        ctx.lineWidth = .85;
        ctx.beginPath();
        ctx.ellipse(x + (unit(seed + 17) - .5) * radius, y, spread, spread * .28, 0, 0, Math.PI * 2);
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  function paintFlyby(ctx, { time, width, height, cameraX }) {
    const age = wrap(time - 7.3, 19.6);
    if (age > 2.4) return;
    const gust = Math.floor((time - 7.3) / 19.6);
    for (let i = 0; i < 4; i++) {
      const x = width + 50 - age * (width + 220) / 2.2 + i * 37 - wrap(cameraX * 1.27, 55);
      const y = height * (.3 + unit(gust * 8 + i) * .61) + Math.sin(age * 4 + i * 3) * 15;
      const edge = Math.sin(Math.PI * age / 2.4);
      ctx.globalAlpha = .68 * edge;
      ctx.fillStyle = i % 2 ? "#382621" : "#503731";
      ctx.beginPath();
      ctx.ellipse(x, y, 5 + i * 1.7, 1.1 + Math.abs(Math.sin(age * 7 + i)), -.38 + Math.sin(age * 4 + i), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  return {
    behind(ctx, frame) {
      ctx.save();
      paintFog(ctx, frame);
      if (!frame.reduceMotion) {
        paintThunder(ctx, frame);
        drawRain(ctx, frame, distantRain);
      }
      ctx.restore();
    },
    ground(ctx, frame, lights = []) {
      ctx.save();
      paintPuddles(ctx, frame, lights);
      if (!frame.reduceMotion) drawRain(ctx, frame, middleRain, true);
      ctx.restore();
    },
    foreground(ctx, frame) {
      if (frame.reduceMotion) return;
      ctx.save();
      paintFlyby(ctx, frame);
      drawRain(ctx, frame, closeRain);
      ctx.restore();
    },
  };
}
