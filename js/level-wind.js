// Source rectangles bound each moving area so its supports and neighbouring walls stay in place.
// The final two values are horizontal travel in source pixels and whether the area hangs from above.
const panels = {
  1: [
    [1026, 359, 77, 111, 13, true],
    [551, 477, 122, 79, 4], [1220, 660, 154, 58, 4],
  ],
  2: [
    [1494, 323, 111, 178, 16, true],
    [109, 0, 279, 348, 9], [394, 0, 226, 162, 7],
    [1226, 545, 143, 76, 5], [2018, 303, 152, 113, 4, true],
  ],
  3: [
    [852, 427, 111, 147, 16, true], [995, 334, 104, 84, 11, true],
    [445, 582, 120, 67, 7, true],
    [988, 418, 174, 135, 4, true], [1780, 543, 133, 123, 5],
  ],
  4: [
    [628, 343, 95, 83, 12, true], [875, 438, 95, 151, 15, true],
    [1736, 140, 81, 190, 17, true],
    [10, 407, 123, 123, 5, true], [735, 403, 140, 149, 5, true],
    [1164, 398, 169, 93, 4, true], [1860, 374, 120, 151, 5, true],
  ],
};

const foreground = {
  banner: [[53, 18, 159, 337, 22, true], [215, 74, 62, 245, 12, true]],
  tree: [[58, 0, 852, 321, 18], [0, 500, 400, 210, 7]],
  shrub: [[0, 0, 369, 153, 16]],
  weeds: [[0, 0, 570, 159, 18]],
  stones: [[209, 0, 206, 178, 10]],
  wheel: [[2, 65, 340, 76, 6]],
  wall: [[254, 8, 112, 168, 6, true], [2, 218, 561, 94, 7]],
  gate: [[263, 31, 156, 179, 6, true], [0, 241, 437, 72, 7]],
  graves: [[0, 162, 576, 78, 7]],
  wagon: [[0, 165, 582, 63, 7]],
  barrel: [[0, 65, 111, 121, 8], [234, 103, 84, 85, 7]],
  rockyGrass: [[0, 0, 249, 157, 11], [339, 0, 437, 155, 13]],
};

const dividers = [
  [[2, 110, 137, 334, 7, true], [98, 512, 176, 176, 7]],
  [[4, 65, 111, 387, 7, true], [0, 484, 249, 163, 9]],
  [[3, 325, 66, 208, 5, true], [55, 525, 120, 132, 10, true], [0, 650, 279, 64, 6]],
];

const near = [[10, 0, 375, 305, 7], [588, 201, 267, 222, 6]];

function drawStill(ctx, image, sourceX, x, y, width, height) {
  ctx.drawImage(image, sourceX, 0, image.width - sourceX, image.height, x, y, width, height);
}

function drawPatch(ctx, image, patch, time) {
  const { x, y, width, height, travel, hanging, phase, bands } = patch;
  const half = width / 2;
  const band = height / bands;
  const gust = .83 + .22 * Math.sin(time * .93 + phase * .43);

  for (let i = 0; i < bands; i++) {
    const progress = (i + .5) / bands;
    const bend = hanging ? progress : 1 - progress;
    const weight = bend ** 1.5 * Math.min(1, (1 - bend) * 8);
    const ripple = .73 * Math.sin(time * (hanging ? 3.85 : 2.6) - bend * 3.1 + phase)
      + .27 * Math.sin(time * 7.2 + bend * 10 + phase);
    const shift = travel * gust * weight * (ripple - .18);
    const rowY = y + i * band;
    // Fractional coverage overlaps adjacent bands by less than a pixel, preventing hairline gaps.
    const bandHeight = i === bands - 1 ? band : band + .35;
    ctx.drawImage(image, x, rowY, half, bandHeight, x, rowY, half + shift, bandHeight);
    ctx.drawImage(image, x + half, rowY, half, bandHeight, x + half + shift, rowY, half - shift, bandHeight);
  }
}

export function createLevelWind() {
  function create(image, layer, index) {
    const regions = { gameplay: panels[index], foreground: foreground[index], divider: dividers[index], near }[layer] || [];
    const patches = regions.map(([x, y, width, height, travel, hanging]) => ({
      x, y, width: Math.min(width, image.width - x), height: Math.min(height, image.height - y), travel, hanging,
      phase: x * .018 + y * .012, bands: Math.min(10, Math.max(5, Math.round(height / 19))),
    })).filter(({ width, height }) => width > 1 && height > 1);
    if (patches.length === 0) return { image, patches };

    const still = new Path2D();
    still.rect(0, 0, image.width, image.height);
    for (const { x, y, width, height } of patches) still.rect(x, y, width, height);
    return { image, patches, still };
  }

  function draw(ctx, animated, sourceX, x, y, width, height, time, reduceMotion) {
    const { image, patches, still } = animated;
    if (reduceMotion || patches.length === 0) {
      drawStill(ctx, image, sourceX, x, y, width, height);
      return;
    }
    const scaleX = width / (image.width - sourceX);
    ctx.save();
    ctx.translate(x - sourceX * scaleX, y);
    ctx.scale(scaleX, height / image.height);
    const matrix = ctx.getTransform();
    const visible = patches.filter((patch) => {
      if (patch.x + patch.width <= sourceX) return false;
      // A rotated view can still render the whole set. The level uses horizontal camera motion.
      if (matrix.b || matrix.c) return true;
      const left = matrix.a * patch.x + matrix.e;
      const right = left + matrix.a * patch.width;
      const top = matrix.d * patch.y + matrix.f;
      const bottom = top + matrix.d * patch.height;
      return Math.max(left, right) > 0 && Math.min(left, right) < ctx.canvas.width
        && Math.max(top, bottom) > 0 && Math.min(top, bottom) < ctx.canvas.height;
    });
    if (visible.length === 0) {
      ctx.restore();
      drawStill(ctx, image, sourceX, x, y, width, height);
      return;
    }

    // The animation replaces these exact areas. Transparent cuts reveal the proper lower layer.
    ctx.beginPath();
    ctx.rect(sourceX, 0, image.width - sourceX, image.height);
    ctx.clip();
    ctx.save();
    ctx.clip(still, "evenodd");
    ctx.drawImage(image, 0, 0);
    ctx.restore();
    for (const patch of visible) drawPatch(ctx, image, patch, time);
    ctx.restore();
  }

  return { create, draw };
}
