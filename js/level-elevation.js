const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

export function elevationScale(y, baseline) {
  return .5 + .5 * clamp(y / baseline, 0, 1);
}

// Pontos da arte nos patamares e nas extremidades das escadas.
const placements = [
  { routes: [["ladder", 950, 697, 950, 489], ["stairs", 975, 695, 1259, 554]],
    floors: [[532, 489, 1100, 493], [1247, 554, 1411, 555]] },
  { routes: [["stairs", 1152, 603, 1310, 407]],
    floors: [[1289, 414, 1520, 399], [1511, 399, 1745, 334], [1737, 334, 2172, 335]] },
  { routes: [["stairs", 806, 652, 563, 478], ["stairs", 560, 478, 396, 371], ["ladder", 1397, 663, 1397, 417]],
    floors: [[319, 366, 405, 372], [540, 478, 675, 478], [682, 418, 1555, 419]] },
  { routes: [["stairs", 1391, 640, 1192, 422]],
    floors: [[0, 420, 824, 421], [817, 422, 1093, 443], [1088, 443, 1233, 422], [1188, 423, 1695, 411]] },
];

export function createLevelElevation(parts, baseline) {
  const routes = [];
  const floors = [];
  for (const [index, part] of parts.entries()) {
    const x = value => part.x + (value - (part.sourceX ?? 0)) * part.scale;
    const y = value => part.y + value * part.scale;
    for (const [kind, lowX, lowY, highX, highY] of placements[index].routes) {
      const start = [x(lowX), Math.min(baseline, y(lowY))];
      const end = [x(highX), y(highY)];
      routes.push({ kind, start, end, length: Math.hypot(start[0] - end[0], start[1] - end[1]) });
    }
    for (const [left, top, right, lower] of placements[index].floors) {
      floors.push({ left: x(left), right: x(right), top: y(top), bottom: y(lower) });
    }
  }

  function attach(player, direction) {
    if (!direction || !player.grounded) return;
    const position = direction > 0 ? 0 : 1;
    const route = routes.map(route => {
      const [x, y] = position ? route.end : route.start;
      const dx = Math.abs(player.x - x), dy = Math.abs(player.y - y);
      return { route, distance: dx <= 32 && dy <= 26 ? Math.hypot(dx, dy) : Infinity };
    }).reduce((nearest, candidate) => candidate.distance < nearest.distance ? candidate : nearest, { distance: Infinity }).route;
    if (!route) return;
    player.climb = { route, position, cycle: 0 };
    player.speed = 0;
    player.fallSpeed = 0;
    player.bodyTurn = null;
  }

  function stepClimb(player, direction, elapsed) {
    const climb = player.climb;
    if (!climb) return false;
    const { route } = climb;
    const [x0, y0] = route.start, [x1, y1] = route.end;
    const rate = route.kind === "ladder" ? 82 : 103;
    climb.position = clamp(climb.position + direction * rate * elapsed / route.length, 0, 1);
    player.x = x0 + (x1 - x0) * climb.position;
    player.y = y0 + (y1 - y0) * climb.position;
    if (route.kind === "stairs" && direction) player.facing = player.targetFacing = Math.sign(x1 - x0) * direction;
    if (direction) climb.cycle = (climb.cycle + direction * elapsed * (route.kind === "ladder" ? 1.3 : 1.5) + 1) % 1;
    player.grounded = climb.position === 0 || climb.position === 1;
    if (player.grounded && direction && elapsed > 0) {
      if (Math.abs(player.y - baseline) < 16) player.y = baseline;
      player.climb = null;
    }
    return true;
  }

  function resolveFloor(player, elapsed) {
    const y = player.y;
    const fallSpeed = (player.fallSpeed ?? 0) + elapsed * 710;
    const nextY = Math.min(baseline, y + fallSpeed * elapsed);
    let floorY = baseline;
    for (const floor of floors) {
      if (player.x < floor.left || player.x > floor.right) continue;
      const height = floor.top + (floor.bottom - floor.top) * (player.x - floor.left) / (floor.right - floor.left);
      if (height >= y - 12 && height <= nextY + 10) floorY = Math.min(height, floorY);
    }
    player.grounded = floorY <= nextY + 10;
    player.y = player.grounded ? floorY : nextY;
    player.fallSpeed = player.grounded ? 0 : fallSpeed;
  }

  return { attach, stepClimb, resolveFloor };
}
