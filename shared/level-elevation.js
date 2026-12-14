import { houseEntrances, houseLayouts } from "./level-houses.js";
import { villageParts, villagePoint } from "./level-layout.js";
import { LEVEL_BASE_Y } from "./level-net.js";

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
const easeStep = position => position ** 2 * (3 - 2 * position);
const ground = "ground";
const baseline = LEVEL_BASE_Y;

export const elevationScale = (y, base = baseline) => .6 + .4 * clamp(y / base, 0, 1);

// Pontos em pixels da arte. A lista de cada superfície representa um único piso transitável.
const floorPoints = {
  bridge: [[0, 532, 485], [0, 950, 489], [0, 1100, 493]],
  firstLanding: [[0, 1247, 554], [0, 1411, 555]],
  porch: [[0, 1405, 638], [0, 1687, 634], [0, 1868, 636]],
  secondBridge: [[1, 1289, 414], [1, 1520, 399], [1, 1740, 326], [1, 2125, 328],
    [2, 337, 355], [2, 405, 371]],
  stairsLanding: [[2, 540, 478], [2, 674, 478]],
  courtyard: [[2, 682, 420], [2, 1010, 416], [2, 1397, 417], [2, 1555, 418]],
  lastTerrace: [[3, 0, 420], [3, 824, 421], [3, 1091, 442], [3, 1210, 421], [3, 1470, 410], [3, 1695, 411]],
  towerFoot: [[3, 1745, 607], [3, 1835, 598], [3, 1880, 590]],
};

const floors = new Map(Object.entries(floorPoints).map(([id, points]) => {
  const line = points.map(point => villagePoint(...point));
  return [id, { id, line, left: line[0][0], right: line.at(-1)[0] }];
}));
floors.set(ground, { id: ground, left: -Infinity, right: Infinity });

function heightAt(id, x) {
  if (id === ground) return baseline;
  const { line } = floors.get(id);
  const right = line.findIndex(point => x <= point[0]);
  if (right === 0) return line[0][1];
  if (right === -1) return line.at(-1)[1];
  const [x0, y0] = line[right - 1], [x1, y1] = line[right];
  return y0 + (y1 - y0) * (x - x0) / (x1 - x0);
}

function endpoint(part, id, sourceX) {
  const x = villagePoint(part, sourceX, 0)[0];
  return [x, heightAt(id, x)];
}

function route(part, kind, low, lowX, high, highX, automatic = false) {
  const start = endpoint(part, low, lowX), end = endpoint(part, high, highX);
  return { kind, start, end, low, high, automatic, length: Math.hypot(end[0] - start[0], end[1] - start[1]) };
}

export const elevationRoutes = [
  route(0, "ladder", ground, 950, "bridge", 950),
  route(0, "stairs", ground, 975, "firstLanding", 1259),
  route(0, "step", ground, 1361, "porch", 1411, true),
  route(0, "step", ground, 1903, "porch", 1862, true),
  route(1, "stairs", ground, 1152, "secondBridge", 1310),
  route(2, "stairs", ground, 806, "stairsLanding", 563),
  route(2, "stairs", "stairsLanding", 560, "secondBridge", 396),
  route(2, "step", "stairsLanding", 668, "courtyard", 711),
  route(2, "ladder", ground, 1397, "courtyard", 1397),
  route(3, "stairs", ground, 1391, "lastTerrace", 1192),
  route(3, "step", ground, 1707, "towerFoot", 1752, true),
];
const shortSteps = elevationRoutes.filter(({ kind }) => kind === "step");

export const houseDoors = houseEntrances.map(entrance => {
  const [x, y] = villagePoint(entrance.part, entrance.x, entrance.y);
  const { scale } = villageParts[entrance.part];
  return { ...entrance, x, y, width: entrance.width * scale, height: entrance.height * scale,
    floorY: heightAt(entrance.surface, x) };
});

export const houseRooms = new Map(houseDoors.map(door => {
  const layout = houseLayouts[door.layout];
  const { scale } = layout;
  // O eixo da porta do lado de dentro coincide com a entrada da casa na vila.
  const left = door.x - layout.entry[0] * scale;
  const top = baseline - layout.floor[2] * scale;
  const x = pixel => left + pixel * scale;
  const y = pixel => top + pixel * scale;
  const addFloor = (name, [from, to, level], manual = false) => {
    const id = `${door.id}:${name}`;
    const floor = { id, room: door.id, left: x(from), right: x(to), manual,
      line: [[x(from), y(level)], [x(to), y(level)]] };
    floors.set(id, floor);
    return floor;
  };
  const bottom = addFloor("ground", layout.floor);
  const routes = [];
  if (layout.stairs) {
    const landing = addFloor("landing", layout.landing, true);
    const upper = addFloor("upper", layout.upper);
    for (const [i, [from, to]] of layout.stairs.entries()) {
      const [low, high] = i === 0 ? [bottom.id, landing.id] : [landing.id, upper.id];
      const start = [x(from), heightAt(low, x(from))], end = [x(to), heightAt(high, x(to))];
      routes.push({ kind: "stairs", low, high, start, end, length: Math.hypot(end[0] - start[0], end[1] - start[1]) });
    }
  }
  return [door.id, { ...layout, door, left, top, x, y, bottom, routes }];
}));

export const interiorFloor = actor => actor.interior ? floors.get(actor.surface) : undefined;

export function stepLandingFoot(actor, progress, ascending) {
  const fraction = easeStep(ascending ? progress : 1 - progress);
  // Os personagens remotos recebem a fase e a posição da passada, mas não a rota.
  const route = actor.climb?.route ?? shortSteps.find(({ start, end }) => {
    const x = start[0] + (end[0] - start[0]) * fraction;
    const y = start[1] + (end[1] - start[1]) * fraction;
    return Math.hypot(actor.x - x, actor.y - y) < 66;
  });
  if (route?.kind !== "step") return null;
  const id = ascending ? route.high : route.low;
  const floor = floors.get(id);
  const landing = ascending ? route.end : route.start;
  const facing = Math.sign(route.end[0] - route.start[0]) * (ascending ? 1 : -1);
  const x = clamp(landing[0] + facing * (ascending ? -13 : 4), floor.left + 2, floor.right - 2);
  return [x, heightAt(id, x)];
}

export function surfaceAt(x, y, tolerance = 15, room = false) {
  let best = Math.abs(baseline - y), id = !room && best <= tolerance ? ground : null;
  if (!id) best = tolerance + .001;
  for (const floor of floors.values()) {
    if (floor.id === ground || (floor.room ?? false) !== room || x < floor.left - 2 || x > floor.right + 2) continue;
    const error = Math.abs(heightAt(floor.id, x) - y);
    if (error >= best) continue;
    best = error;
    id = floor.id;
  }
  return id;
}

function currentSurface(actor) {
  const room = actor.interior || false;
  if (floors.has(actor.surface)) {
    const floor = floors.get(actor.surface);
    if ((floor.room ?? false) === room && actor.x >= floor.left - 1 && actor.x <= floor.right + 1
      && Math.abs(heightAt(floor.id, actor.x) - actor.y) < 3) {
      return floor.id;
    }
  }
  return surfaceAt(actor.x, actor.y, 15, room);
}

export function settleElevation(actor, surface) {
  actor.surface = surface;
  actor.interior = floors.get(surface).room ?? false;
  actor.climb = null;
  actor.y = heightAt(surface, actor.x);
  actor.grounded = true;
  actor.fallSpeed = 0;
}

export function beginClimb(actor, connection, direction, horizontal = 0) {
  const position = direction > 0 ? 0 : 1;
  const track = climbTrack(connection.kind, direction);
  const entry = position === 0 ? connection.start : connection.end;
  const aligning = Math.abs(actor.x - entry[0]) > 1;
  actor.climb = { route: connection, position, direction, horizontal, track, aligning, cycle: 0 };
  actor.speed = 0;
  actor.fallSpeed = 0;
  actor.bodyTurn = actor.turn = null;
}

function climbTrack(kind, direction) {
  if (kind === "step") return direction > 0 ? "stepUp" : "stepDown";
  return kind === "stairs" && direction < 0 ? "stairsDown" : kind;
}

export function attachElevation(actor, vertical, horizontal) {
  if (!actor.grounded || actor.climb || (!vertical && !horizontal)) return;
  const at = currentSurface(actor);
  if (!at) return;
  let nearest = Infinity, choice;
  // No patamar das escadas em U, W e S escolhem entre dois lances do mesmo lado.
  if (!vertical && floors.get(at).manual) return;
  for (const connection of houseRooms.get(actor.interior)?.routes ?? elevationRoutes) {
    const direction = connection.low === at ? 1 : connection.high === at ? -1 : 0;
    if (!direction) continue;
    const here = direction > 0 ? connection.start : connection.end;
    const there = direction > 0 ? connection.end : connection.start;
    const dx = here[0] - actor.x;
    const distance = Math.abs(dx);
    if (distance >= nearest || Math.abs(here[1] - actor.y) > 18) continue;
    if (vertical) {
      if (vertical !== direction || distance > 32) continue;
    } else {
      const floor = floors.get(at);
      const edge = horizontal > 0 ? floor.right : floor.left;
      const pathEnds = (edge - here[0]) * horizontal <= 23;
      // O início da passada pode ficar para dentro da plataforma para dar apoio ao pé.
      const stepExit = connection.kind === "step" && direction < 0 && (there[0] - edge) * horizontal >= 0;
      const passedEntry = dx * horizontal < -7;
      if (actor.speed * horizontal < -25 || (passedEntry ? !stepExit : distance > 17)) continue;
      const toward = connection.kind === "ladder" || Math.sign(there[0] - here[0]) === horizontal;
      if (!toward || !(pathEnds || stepExit || (connection.automatic && at === ground))) continue;
    }
    nearest = distance;
    choice = { connection, direction };
  }
  if (choice) beginClimb(actor, choice.connection, choice.direction, horizontal);
}

export function climbInput(actor, vertical, horizontal) {
  const climb = actor.climb;
  if (!climb) return 0;
  if (vertical) return vertical;
  const side = Math.sign(climb.route.end[0] - climb.route.start[0]);
  if (side !== 0) return side * horizontal;
  return horizontal && horizontal === climb.horizontal ? climb.direction : 0;
}

export function advanceClimb(actor, input, elapsed, paused = false, paceMultiplier = 1) {
  const climb = actor.climb;
  if (!climb) return false;
  climb.movingSeconds = 0;
  const { route } = climb;
  const { kind, start, end, length } = route;
  const step = kind === "step";
  const direction = paused ? 0 : step ? climb.direction : input;
  if (climb.aligning) {
    if (!direction) return true;
    const entersLow = climb.direction > 0;
    const floor = entersLow ? route.low : route.high;
    if (direction !== climb.direction) {
      settleElevation(actor, floor);
      return true;
    }
    const distance = (entersLow ? start[0] : end[0]) - actor.x;
    const alignmentSpeed = 150;
    const alignmentTime = Math.abs(distance) / alignmentSpeed;
    actor.x += Math.sign(distance) * alignmentSpeed * Math.min(elapsed, alignmentTime);
    actor.y = heightAt(floor, actor.x);
    if (elapsed < alignmentTime) return true;
    elapsed -= alignmentTime;
    climb.aligning = false;
  }
  const previous = climb.position;
  const rate = step ? 1 / .39 : (kind === "ladder" ? 90 : 128) * paceMultiplier / length;
  climb.position = clamp(previous + direction * rate * elapsed, 0, 1);
  const fraction = step ? easeStep(climb.position) : climb.position;
  actor.x = start[0] + (end[0] - start[0]) * fraction;
  actor.y = start[1] + (end[1] - start[1]) * fraction;
  if (step) actor.y += Math.sin(fraction * Math.PI) * -4;
  if (direction && elapsed > 0) {
    climb.movingSeconds = Math.min(elapsed, Math.abs(climb.position - previous) / rate);
    const cycleTime = climb.movingSeconds * paceMultiplier;
    const track = climbTrack(kind, direction);
    if (track !== climb.track) climb.cycle = 0;
    climb.track = track;
    if (kind !== "ladder") actor.facing = actor.targetFacing = Math.sign(end[0] - start[0]) * direction;
    // Escadas diagonais repetem a sequência inteira em tempo fixo. A posição só controla o degrau isolado.
    if (step) climb.cycle = direction > 0 ? climb.position : 1 - climb.position;
    else if (kind === "ladder") climb.cycle = (climb.cycle + direction * cycleTime * 1.42 + 1) % 1;
    else climb.cycle = (climb.cycle + cycleTime / .84) % 1;
    if (direction > 0 ? climb.position >= 1 : climb.position <= 0) {
      if (step || kind === "ladder") climb.landingRemainder = elapsed - climb.movingSeconds;
      settleElevation(actor, direction > 0 ? route.high : route.low);
      if (kind === "stairs") actor.speed = direction * (end[0] - start[0]) * rate;
      return true;
    }
  }
  actor.grounded = false;
  return true;
}

export function walkElevation(actor, x, elapsed) {
  const at = actor.grounded && currentSurface(actor);
  if (at) {
    const floor = floors.get(at);
    actor.x = clamp(x, floor.left, floor.right);
    actor.y = heightAt(at, actor.x);
    actor.surface = at;
    return x !== actor.x;
  }
  actor.x = x;
  actor.fallSpeed = (actor.fallSpeed ?? 0) + elapsed * 710;
  const nextY = Math.min(baseline, actor.y + actor.fallSpeed * elapsed);
  const room = actor.interior || false;
  let landing = nextY === baseline ? houseRooms.get(room)?.bottom.id ?? ground : null;
  for (const floor of floors.values()) {
    if (floor.id === ground || (floor.room ?? false) !== room || x < floor.left || x > floor.right) continue;
    const y = heightAt(floor.id, x);
    if (y >= actor.y - 1 && y <= nextY && (!landing || y < heightAt(landing, x))) landing = floor.id;
  }
  if (landing) settleElevation(actor, landing);
  else {
    actor.y = nextY;
    actor.grounded = false;
    actor.surface = null;
  }
  return false;
}

function targetOnRoute(target, routes) {
  if (target.climb) return target.climb.route;
  if (!/^(ladder|stairs|step)/.test(target.pose?.[0] ?? "") || target.grounded) return null;
  return routes.find(({ start, end, length }) => {
    const dx = end[0] - start[0], dy = end[1] - start[1];
    const tx = target.x - start[0], ty = target.y - start[1];
    const along = (dx * tx + dy * ty) / length;
    return along >= -5 && along <= length + 5 && Math.abs(dx * ty - dy * tx) / length < 8;
  });
}

export function elevationGoal(actor, target) {
  const room = houseRooms.get(actor.interior);
  const routes = room?.routes ?? elevationRoutes;
  const base = room?.bottom.id ?? ground;
  const at = currentSurface(actor) ?? base;
  const occupied = targetOnRoute(target, routes);
  const destination = target.grounded ? currentSurface(target) ?? base : null;
  if (!occupied && (!destination || destination === at)) return { x: target.x };
  const queue = [{ floor: at, x: actor.x, distance: 0, first: null }];
  const visited = new Set();
  while (queue.length) {
    const next = queue.sort((a, b) => a.distance - b.distance).shift();
    const { floor, x, distance, first, arrival } = next;
    if (next.done) return first;
    if (visited.has(arrival)) continue;
    visited.add(arrival);
    if (occupied?.low === floor || occupied?.high === floor) {
      const direction = occupied.low === floor ? 1 : -1;
      const [entryX, entryY] = direction > 0 ? occupied.start : occupied.end;
      queue.push({ done: true, distance: distance + Math.abs(x - entryX) + Math.hypot(target.x - entryX, target.y - entryY),
        first: first ?? { route: occupied, direction, x: entryX } });
    }
    if (floor === destination) {
      queue.push({ done: true, distance: distance + Math.abs(x - target.x), first: first ?? { x: target.x } });
    }
    for (const connection of routes) {
      const direction = connection.low === floor ? 1 : connection.high === floor ? -1 : 0;
      if (!direction) continue;
      const [here, there] = direction > 0 ? [connection.start, connection.end] : [connection.end, connection.start];
      if (visited.has(there)) continue;
      queue.push({ floor: direction > 0 ? connection.high : connection.low, x: there[0], arrival: there,
        distance: distance + Math.abs(x - here[0]) + connection.length * 1.45,
        first: first ?? { route: connection, direction, x: here[0] } });
    }
  }
  return { x: actor.x };
}

export function floorLip() {
  return [...floors.values()].filter(floor => floor.id !== ground && !floor.room);
}
