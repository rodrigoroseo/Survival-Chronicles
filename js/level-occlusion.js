import { floorLip, surfaceAt } from "../shared/level-elevation.js";
import { villagePoint } from "../shared/level-layout.js";

// Tábuas e postes à frente da passada. A folga nos postes deixa as aberturas da madeira visíveis.
const fences = [
  [0, "bridge", [[545, 440], [700, 440], [815, 433], [919, 447]],
    [590, 687, 771, 849, 907], [32, 47]],
  [0, "bridge", [[977, 450], [1006, 450]], [982], [27, 45]],
  [1, "secondBridge", [[1465, 309], [1565, 305], [1717, 267], [1749, 256], [1890, 251],
    [2045, 246], [2140, 260]], [1476, 1539, 1617, 1748, 1843, 1933, 2051], [29, 49]],
  [2, "courtyard", [[700, 375], [755, 355], [928, 354], [1110, 357], [1260, 373], [1358, 390]],
    [707, 754, 866, 944, 1056, 1138, 1235, 1310], [16, 32]],
  [2, "courtyard", [[1431, 394], [1481, 394], [1552, 387]], [1451, 1515], [11]],
  [3, "lastTerrace", [[3, 367], [227, 367], [420, 375], [587, 364], [821, 363], [893, 384],
    [1050, 395]], [64, 136, 219, 303, 379, 414, 518, 627, 732, 843, 923, 987, 1051], [13, 30]],
  [3, "lastTerrace", [[1226, 360], [1402, 357], [1594, 358], [1691, 371]],
    [1260, 1427, 1535, 1611, 1685], [9, 32]],
];

const masks = [];
function strip(surface, points, above, below) {
  const first = points[0][0], last = points.at(-1)[0];
  const polygon = points.map(([x, y]) => [x, y - above])
    .concat(points.toReversed().map(([x, y]) => [x, y + below]));
  const path = new Path2D();
  path.moveTo(...polygon[0]);
  for (const point of polygon.slice(1)) path.lineTo(...point);
  path.closePath();
  masks.push({ surface, left: first, right: last, path });
}

for (const { id, line } of floorLip()) strip(id, line, 4, 11);
for (const [part, id, edge, posts, rails] of fences) {
  for (const offset of rails) strip(id, edge.map(([x, y]) => villagePoint(part, x, y + offset)), 3, 3);
  for (const x of posts) {
    const right = edge.findIndex(([px]) => px >= x);
    if (right < 1) continue;
    const [x0, y0] = edge[right - 1], [x1, y1] = edge[right];
    const y = y0 + (y1 - y0) * (x - x0) / (x1 - x0);
    strip(id, [villagePoint(part, x - 4, y), villagePoint(part, x + 4, y)], 4, (rails.at(-1) + 8) * .86);
  }
}

export function clipElevationOcclusion(ctx, frame, actor) {
  const { cameraX, cameraY, width, height } = frame;
  if (frame.indoors || actor.x < cameraX - 80 || actor.x > cameraX + width + 80) return;
  const surface = surfaceAt(actor.x, actor.y, actor.grounded ? 12 : 19);
  if (!surface || surface === "ground") return;
  const viewport = new Path2D();
  viewport.rect(cameraX - 1, cameraY - 1, width + 2, height + 2);
  const transform = new DOMMatrix().translate(-cameraX, -cameraY);
  for (const { surface: id, left, right, path } of masks) {
    if (id !== surface || actor.x < left - 50 || actor.x > right + 50) continue;
    const cutout = new Path2D(viewport);
    cutout.addPath(path);
    const projected = new Path2D();
    projected.addPath(cutout, transform);
    ctx.clip(projected, "evenodd");
  }
}
