import { LEVEL_BASE_Y } from "./level-net.js";
import { advanceClimb, beginClimb, elevationGoal, houseRooms, settleElevation, walkElevation } from "./level-elevation.js";

const patrols = [[1025, 94, 0], [2030, 145, 2], [2950, 116, 4], [4520, 105, 1]];
const closedDoor = () => false;

export function createEnemyMotion() {
  return patrols.map(([origin, span, phase], id) => ({
    id, origin, span, phase, x: origin, y: LEVEL_BASE_Y, surface: "ground", interior: false,
    grounded: true, facing: 1, gait: 0, style: "", moving: false, health: 100,
  }));
}

function pursuitDistance(enemy, target, doorIsUnlocked, heightWeight = 1) {
  const from = houseRooms.get(enemy.interior);
  const to = houseRooms.get(target.interior);
  if (from === to) return Math.hypot(target.x - enemy.x, (target.y - enemy.y) * heightWeight);
  if ((from && !doorIsUnlocked(from.door.id)) || (to && !doorIsUnlocked(to.door.id))) return Infinity;
  const exit = from?.door.x ?? enemy.x;
  const entry = to?.door.x ?? target.x;
  return Math.abs(enemy.x - exit) + Math.abs(exit - entry) + Math.abs(entry - target.x);
}

function pursuitGoal(enemy, target, doorIsUnlocked) {
  const from = houseRooms.get(enemy.interior);
  const to = houseRooms.get(target.interior);
  if (from === to) return elevationGoal(enemy, target);

  // A passagem entre casas sempre passa pela rua. A escada leva primeiro ao piso da porta.
  const room = from ?? to;
  if (!doorIsUnlocked(room.door.id)) return { x: enemy.x };
  const { x, surface, floorY } = room.door;
  const entryFloor = from ? room.bottom.id : surface;
  const entrance = { x, y: from ? LEVEL_BASE_Y : floorY, surface: entryFloor,
    interior: from?.door.id ?? false, grounded: true };
  const goal = elevationGoal(enemy, entrance);
  if (enemy.surface !== entryFloor || !enemy.grounded) return goal;
  return { x, exitFloor: from ? surface : room.bottom.id, facing: from ? -1 : 1 };
}

export function assignEnemyPursuits(enemies, targets, doorIsUnlocked = closedDoor) {
  const assignments = new Map();
  for (const target of targets) {
    if (target.condition) continue;
    let nearest, distance = Infinity;
    for (const enemy of enemies) {
      if (enemy.health === 0 || assignments.has(enemy.id)) continue;
      const candidate = pursuitDistance(enemy, target, doorIsUnlocked);
      if (candidate >= distance) continue;
      distance = candidate;
      nearest = enemy;
    }
    if (nearest) assignments.set(nearest.id, target);
  }
  return assignments;
}

export function moveEnemy(enemy, targets, time, elapsed, assigned, doorIsUnlocked = closedDoor) {
  if (!elapsed) return;
  let target = assigned?.condition ? null : assigned;
  if (!target) {
    let nearest = enemy.alert ? 1300 : 690;
    for (const candidate of targets) {
      if (candidate.condition) continue;
      const distance = pursuitDistance(enemy, candidate, doorIsUnlocked, 1.17);
      if (distance >= nearest) continue;
      nearest = distance;
      target = candidate;
    }
  }
  enemy.alert = Boolean(target);
  target ??= { x: enemy.origin + Math.sin(time * .34 + enemy.phase) * enemy.span, y: LEVEL_BASE_Y, grounded: true };
  const previousX = enemy.x, previousY = enemy.y, previousInterior = enemy.interior;
  if (enemy.climb) {
    advanceClimb(enemy, enemy.climb.direction, elapsed);
  } else {
    const goal = pursuitGoal(enemy, target, doorIsUnlocked);
    const dx = goal.x - enemy.x;
    if (goal.exitFloor && Math.abs(dx) < 4) {
      enemy.x = goal.x;
      settleElevation(enemy, goal.exitFloor);
      enemy.facing = goal.facing;
    } else if (goal.route && Math.abs(dx) < 4) {
      beginClimb(enemy, goal.route, goal.direction);
      advanceClimb(enemy, goal.direction, elapsed);
    } else if (!enemy.alert || goal.route || goal.exitFloor || Math.abs(target.x - enemy.x) >= 37) {
      const pace = enemy.alert || goal.route ? 111 : 60;
      const moved = Math.sign(dx) * Math.min(Math.abs(dx), pace * elapsed);
      if (Math.abs(moved) > .05) enemy.facing = Math.sign(dx);
      walkElevation(enemy, enemy.x + moved, elapsed);
    }
  }
  const distance = enemy.interior === previousInterior ? Math.hypot(enemy.x - previousX, enemy.y - previousY) : 0;
  enemy.style = enemy.climb?.route.kind ?? "";
  enemy.moving = distance > elapsed * 6;
  enemy.gait += distance / (enemy.climb ? 69 : 101);
}

export function enemyMotionSnapshot(enemies) {
  return enemies.map(({ x, y, facing, style, gait, grounded, moving, interior }) =>
    [Math.round(x * 10) / 10, Math.round(y * 10) / 10, facing, style, Math.round(gait * 100) / 100, grounded, moving, interior]);
}
