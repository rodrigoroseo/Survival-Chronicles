// Practical lights in the source images, before cropping and placement.
const panelLights = [
  [[353, 483, "lantern", 185], [643, 574, "lantern", 154], [1162, 342, "lantern", 210],
    [1692, 247, "window", 116], [1740, 491, "lantern", 166]],
  [[140, 350, "lantern", 141], [668, 418, "window", 129], [890, 441, "lantern", 171],
    [1640, 546, "fire", 248], [1800, 441, "lantern", 181]],
  [[507, 548, "lantern", 156], [886, 296, "lantern", 183], [1106, 314, "window", 117],
    [1213, 298, "lantern", 148], [1165, 532, "lantern", 149], [853, 616, "fire", 228],
    [1652, 256, "lantern", 173], [1820, 274, "window", 102], [1783, 499, "lantern", 172]],
  [[357, 332, "window", 114], [493, 323, "lantern", 164], [291, 514, "lantern", 151],
    [480, 541, "lantern", 176], [717, 510, "lantern", 160], [860, 605, "fire", 243],
    [938, 320, "lantern", 204], [1219, 325, "window", 108], [1266, 324, "lantern", 154],
    [1499, 304, "lantern", 135], [1632, 303, "lantern", 132], [1395, 548, "window", 110],
    [1470, 526, "lantern", 149], [1627, 527, "lantern", 152], [1899, 224, "window", 147],
    [1877, 461, "lantern", 194]],
];

// Door recesses, arch interiors and the undersides of balconies.
const panelShadows = [
  [[254, 572, 100, 120], [660, 629, 122, 84], [1502, 528, 110, 104]],
  [[575, 469, 143, 127], [1962, 543, 120, 92]],
  [[1142, 597, 133, 88], [1697, 537, 104, 91]],
  [[268, 585, 124, 88], [676, 578, 124, 97], [1560, 578, 84, 103]],
];

const distantWindows = [
  [782, 581], [1194, 478], [1319, 524], [1663, 440], [1809, 399], [1841, 559], [1928, 486], [1994, 517],
];

const lightTones = {
  window: { color: "#f0ac75", rgb: "240,172,117", intensity: .78, flicker: .045, core: 12 },
  lantern: { color: "#ffc082", rgb: "255,192,130", intensity: 1, flicker: .115, core: 9 },
  fire: { color: "#fa995e", rgb: "250,153,94", intensity: 1.15, flicker: .24, core: 19 },
};

const nightGrades = {
  far: { brightness: .43, saturation: .45, warmth: .035, red: .83, green: .98, blue: 1.19 },
  near: { brightness: .36, saturation: .52, warmth: .26, red: .89, green: .97, blue: 1.1 },
  gameplay: { brightness: .63, saturation: .67, warmth: .72, red: .94, green: .975, blue: 1.055 },
  divider: { brightness: .57, saturation: .63, warmth: .70, red: .94, green: .975, blue: 1.055 },
  foreground: { brightness: .54, saturation: .61, warmth: .75, red: .92, green: .96, blue: 1.075 },
};

const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
const rgba = (rgb, alpha) => `rgba(${rgb},${alpha})`;
const flashlightRgb = [222, 235, 215];

function createFlashlightCone() {
  const image = document.createElement("canvas");
  image.width = 256;
  image.height = 128;
  const paint = image.getContext("2d");
  const pixels = paint.createImageData(image.width, image.height);
  const [red, green, blue] = flashlightRgb;
  for (let x = 0; x < image.width; x++) {
    const progress = x / (image.width - 1);
    const spread = .028 + .972 * progress;
    const brightness = (.55 + .45 * Math.min(1, progress / .14)) * (1 - progress) ** 1.4;
    for (let y = 0; y < image.height; y++) {
      const distance = Math.abs((y + .5) / image.height * 2 - 1) / spread;
      const edge = clamp((distance - .18) / .82, 0, 1);
      const intensity = brightness * (1 - edge ** 2 * (3 - 2 * edge));
      const i = (y * image.width + x) * 4;
      pixels.data[i] = red;
      pixels.data[i + 1] = green;
      pixels.data[i + 2] = blue;
      pixels.data[i + 3] = intensity * 153;
    }
  }
  paint.putImageData(pixels, 0, 0);
  return image;
}

export function createLevelLighting(gameplay, dividers, foreground, sprites) {
  const cache = new WeakMap();
  const worldLights = [];
  const shadows = [];
  const foregroundLanterns = foreground.filter(([name]) => name === "lantern");
  const shadeLayer = document.createElement("canvas");
  const shadowPaint = shadeLayer.getContext("2d");
  let flashlightCone;
  const smoke = document.createElement("canvas");
  smoke.width = 96;
  smoke.height = 96;
  const smokePaint = smoke.getContext("2d");
  for (const [x, y, radius] of [[34, 53, 31], [58, 33, 30], [62, 67, 25]]) {
    const cloud = smokePaint.createRadialGradient(x, y, 0, x, y, radius);
    cloud.addColorStop(0, "#413a421c");
    cloud.addColorStop(.45, "#342e3718");
    cloud.addColorStop(1, "#25202b00");
    smokePaint.fillStyle = cloud;
    smokePaint.fillRect(x - radius, y - radius, radius * 2, radius * 2);
  }

  gameplay.forEach((part, index) => {
    const scale = part.width / part.sourceWidth;
    for (const [x, y, kind, radius] of panelLights[index] || []) {
      if (x < part.sourceX || x >= part.sourceX + part.sourceWidth) continue;
      worldLights.push({ x: part.x + (x - part.sourceX) * scale, y: part.y + y * scale,
        radius: radius * scale, kind, layer: "gameplay" });
    }
    for (const [x, y, rx, ry] of panelShadows[index] || []) {
      if (x < part.sourceX || x >= part.sourceX + part.sourceWidth) continue;
      shadows.push({ x: part.x + (x - part.sourceX) * scale, y: part.y + y * scale, rx: rx * scale, ry: ry * scale });
    }
  });

  const dividerLights = [[], [[184, 280, "lantern", 178]],
    [[79, 199, "window", 117], [219, 361, "lantern", 181], [105, 422, "window", 122]]];
  dividers.forEach((part, index) => {
    const scale = part.width / part.image.width;
    for (const [x, y, kind, radius] of dividerLights[index] || []) {
      worldLights.push({ x: part.x + x * scale, y: part.y + y * scale,
        radius: radius * scale, kind, layer: "divider" });
    }
  });

  function grade(image, layer) {
    let grades = cache.get(image);
    if (grades?.[layer]) return grades[layer];
    if (!grades) cache.set(image, grades = {});
    const result = document.createElement("canvas");
    result.width = image.width;
    result.height = image.height;
    const paint = result.getContext("2d", { willReadFrequently: true });
    paint.drawImage(image, 0, 0);

    const pixels = paint.getImageData(0, 0, result.width, result.height);
    const { data } = pixels;
    const style = nightGrades[layer];
    const luminance = Array.from({ length: 256 }, (_, index) => 4 + (index / 255) ** 1.06 * 251 * style.brightness);
    for (let i = 0; i < data.length; i += 4) {
      if (!data[i + 3]) continue;
      const r = data[i];
      const g = data[i + 1];
      const b = data[i + 2];
      const grey = (54 * r + 183 * g + 19 * b) >> 8;
      const base = luminance[grey];
      // Only the warm, bright parts keep most of their exposure. Rust and timber stay subdued.
      const practical = style.warmth * clamp((r - b - 25) / 81, 0, 1) * clamp((grey - 66) / 109, 0, 1);
      const saturation = style.saturation * style.brightness;
      const lit = 1 - practical;
      data[i] = (base * style.red + (r - grey) * saturation) * lit + r * practical;
      data[i + 1] = (base * style.green + (g - grey) * saturation) * lit + g * practical;
      data[i + 2] = (base * style.blue + (b - grey) * saturation) * lit + b * practical;
    }
    paint.putImageData(pixels, 0, 0);
    grades[layer] = result;
    return result;
  }

  function collect(frame) {
    const { width, height, cameraX, cameraY, nearPanel, time, reduceMotion } = frame;
    const lights = [];
    function add(x, y, radius, kind, layer, index) {
      if (x < -radius || x > width + radius || y < -radius || y > height + radius) return;
      const tone = lightTones[kind];
      const variance = reduceMotion ? 0 : tone.flicker * (.56 * Math.sin(time * 6.7 + index * 1.93)
        + .29 * Math.sin(time * 13.8 - index * 2.61) + .15 * Math.sin(time * 23 + index));
      const intensity = (layer === "near" ? .43 : 1) * tone.intensity * (1 + variance);
      lights.push({ x, y, radius, intensity, kind, layer, color: tone.color, rgb: tone.rgb, core: tone.core, phase: index });
    }

    worldLights.forEach(({ x, y, radius, kind, layer }, index) => add(x - cameraX, y - cameraY, radius, kind, layer, index));
    foregroundLanterns.forEach(([, x, scale], index) => {
      const lantern = sprites.lantern;
      const screenX = x - cameraX * 1.2 + 117 * scale;
      const screenY = height + 4 + (169 - lantern.base) * scale;
      add(screenX, screenY, 248 * scale, "lantern", "foreground", 80 + index);
    });

    const { y: villageY, width: villageWidth, offset, scale } = nearPanel;
    for (let tile = Math.floor(offset / villageWidth); tile * villageWidth < offset + width; tile++) {
      distantWindows.forEach(([x, y], index) => {
        const screenX = tile * villageWidth - offset + (tile % 2 ? 2172 - x : x) * scale;
        add(screenX, villageY + y * scale, 70 * scale, "window", "near", 100 + index);
      });
    }
    return lights;
  }

  function oval(ctx, x, y, rx, ry, stops) {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(rx, ry);
    const glow = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
    for (const [position, color] of stops) glow.addColorStop(position, color);
    ctx.fillStyle = glow;
    ctx.fillRect(-1, -1, 2, 2);
    ctx.restore();
  }

  function shade(ctx, frame, lights) {
    const { width, height, cameraX, cameraY, groundTop } = frame;
    const bufferWidth = Math.max(1, Math.round(width * .39));
    const bufferHeight = Math.max(1, Math.round(height * .39));
    if (shadeLayer.width !== bufferWidth || shadeLayer.height !== bufferHeight) {
      shadeLayer.width = bufferWidth;
      shadeLayer.height = bufferHeight;
    }
    shadowPaint.setTransform(bufferWidth / width, 0, 0, bufferHeight / height, 0, 0);
    shadowPaint.clearRect(0, 0, width, height);
    shadowPaint.globalCompositeOperation = "source-over";

    const groundShadow = shadowPaint.createLinearGradient(0, groundTop - 167, 0, height);
    groundShadow.addColorStop(0, "#07091200");
    groundShadow.addColorStop(.63, "#090b131d");
    groundShadow.addColorStop(1, "#04050c77");
    shadowPaint.fillStyle = groundShadow;
    shadowPaint.fillRect(0, groundTop - 167, width, height - groundTop + 167);

    for (const { x, y, rx, ry } of shadows) {
      const screenX = x - cameraX;
      if (screenX + rx < 0 || screenX - rx > width) continue;
      oval(shadowPaint, screenX, y - cameraY, rx, ry, [
        [0, "#04050976"], [.58, "#080a104b"], [1, "#080a1000"],
      ]);
    }

    shadowPaint.globalCompositeOperation = "destination-out";
    for (const light of lights) {
      if (light.layer === "near" || light.kind === "muzzle") continue;
      const radius = light.radius * .88;
      oval(shadowPaint, light.x, light.y + radius * .26, radius * .84, radius * 1.12, [
        [0, "#000e"], [.42, "#0009"], [1, "#0000"],
      ]);
    }
    shadowPaint.globalCompositeOperation = "source-over";
    ctx.drawImage(shadeLayer, 0, 0, width, height);
  }

  function motes(ctx, light, time) {
    if (light.kind === "window" || light.layer === "near") return;
    const fire = light.kind === "fire";
    const travel = fire ? 116 : 53;
    const period = fire ? 1.6 : 3.3;
    for (let index = 0; index < (fire ? 13 : 4); index++) {
      const phase = (time / period + index * .293 + light.phase * .781) % 1;
      const flicker = .61 + .27 * Math.sin(phase * 19 + index * 3);
      const y = light.y + (fire ? 7 : 19) - phase * travel;
      const x = light.x + Math.sin(index * 4.8) * (fire ? 15 : 25) + phase * (fire ? -31 : -21)
        + Math.sin(phase * 7 + index) * phase * 9;
      ctx.fillStyle = rgba(light.rgb, Math.sin(Math.PI * phase) * flicker * (fire ? .82 : .35));
      const size = .65 + (index % 3) * .22 + phase * (fire ? .65 : .18);
      ctx.beginPath();
      ctx.ellipse(x, y, size, size * (fire ? 1.7 : 1), -.43, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function fireSmoke(ctx, frame, lights, layer) {
    ctx.save();
    for (const light of lights) {
      if (light.layer !== layer || light.kind !== "fire") continue;
      for (let i = 0; i < 5; i++) {
        const time = frame.reduceMotion ? 0 : frame.time;
        const phase = (time * .37 + i / 5 + light.phase * .21) % 1;
        const size = 33 + phase * 132;
        const x = light.x - phase * 115 + Math.sin(time + i * 2) * phase * 17;
        const y = light.y - phase * 143;
        ctx.globalAlpha = Math.sin(phase * Math.PI) * .77;
        ctx.drawImage(smoke, x - size / 2, y - size * .82, size, size * .9);
      }
    }
    ctx.restore();
  }

  function glow(ctx, frame, lights, layer) {
    fireSmoke(ctx, frame, lights, layer);
    ctx.save();
    ctx.globalCompositeOperation = "screen";
    for (const light of lights) {
      if (light.layer !== layer) continue;
      const { x, y, radius, rgb, core, intensity, kind } = light;
      if (kind === "muzzle") {
        oval(ctx, x, y + radius * .12, radius, radius * .84, [
          [0, rgba("255,194,126", .31 * intensity)], [.38, rgba("255,162,95", .145 * intensity)],
          [1, rgba("255,148,86", 0)],
        ]);
        continue;
      }
      const window = kind === "window";
      const distant = layer === "near";
      const spread = window ? .9 : 1;
      if (!window && !distant && y < frame.groundTop) {
        const throwLength = Math.min(frame.groundTop - y, radius * 1.27);
        const drift = frame.reduceMotion ? 0 : 8 * Math.sin(frame.time * 1.72 + light.phase);
        oval(ctx, x + drift, y + throwLength * .67, radius * .49, throwLength * .74, [
          [0, rgba(rgb, .124 * intensity)], [.41, rgba(rgb, .049 * intensity)], [1, rgba(rgb, 0)],
        ]);
        if (frame.groundTop - y < radius * 1.38) {
          oval(ctx, x + drift, frame.groundTop - 1, radius * .71, 16 + radius * .022, [
            [0, rgba(rgb, .275 * intensity)], [.31, rgba(rgb, .134 * intensity)], [1, rgba(rgb, 0)],
          ]);
        }
      }
      // Warm spill expands beneath the practical, with the tightest bloom at the wick or glass.
      oval(ctx, x, y + (distant ? 4 : radius * .21), radius * spread, radius * (window ? .92 : 1.14), [
        [0, rgba(rgb, .155 * intensity)], [.27, rgba(rgb, .101 * intensity)],
        [.59, rgba(rgb, .039 * intensity)], [1, rgba(rgb, 0)],
      ]);
      oval(ctx, x, y, core * (distant ? 1.45 : 2.8), core * (distant ? 1.65 : 3.15), [
        [0, rgba(rgb, .47 * intensity)], [.23, rgba(rgb, .29 * intensity)],
        [.6, rgba(rgb, .079 * intensity)], [1, rgba(rgb, 0)],
      ]);
      if (!frame.reduceMotion) motes(ctx, light, frame.time);
    }
    ctx.restore();
  }

  function flashlights(ctx, frame, beams) {
    if (!beams.length) return;
    const reach = frame.indoors ? 590 : 860;
    const halfWidth = reach * .26;
    const tone = flashlightRgb.join(",");
    flashlightCone ??= createFlashlightCone();
    ctx.save();
    ctx.globalCompositeOperation = "screen";
    for (const beam of beams) {
      const x = beam.x - frame.cameraX, y = beam.y - frame.cameraY;
      const down = Math.sin(beam.heading);
      const floorDistance = down > 0 ? (frame.groundTop - y) / down : Infinity;
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, 0, frame.width, frame.groundTop);
      ctx.clip();
      ctx.translate(x, y);
      ctx.rotate(beam.heading);
      ctx.drawImage(flashlightCone, 0, -halfWidth, reach, halfWidth * 2);
      ctx.globalAlpha = .27;
      ctx.drawImage(flashlightCone, 0, -halfWidth * .42, reach * .93, halfWidth * .84);
      ctx.restore();
      if (floorDistance > 0 && floorDistance < reach) {
        const strength = 1 - floorDistance / reach;
        const spot = clamp(floorDistance * .17 / down, 20, 115);
        oval(ctx, x + Math.cos(beam.heading) * floorDistance, frame.groundTop - 1, spot, 7 + spot * .09, [
          [0, rgba(tone, .58 * strength)], [.5, rgba(tone, .27 * strength)], [1, rgba(tone, 0)],
        ]);
      }
      oval(ctx, x, y, 16, 13, [[0, rgba(tone, .64)], [.4, rgba(tone, .27)], [1, rgba(tone, 0)]]);
    }
    ctx.restore();
  }

  return { grade, collect, shade, glow, flashlights };
}
