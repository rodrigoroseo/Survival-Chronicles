import { soften } from "./level-aim.js";

export const movementPace = { run: 388, backpedal: 238, walk: 154, aim: 112, crouch: 70 };
export const walkStrideLength = 158;
const defaultStride = { walk: walkStrideLength, crouch: 122, aim: 142, run: 50 };
const characterStrides = {
  elisa: { walk: 104, crouch: 81, aim: 108, run: 84 },
  julia: { walk: 112, crouch: 86, aim: 115, run: 84 },
};

export function gaitStrideLength(player) {
  const stride = characterStrides[player.character] ?? defaultStride;
  if (player.crouched) return stride.crouch;
  if (player.aiming || player.flashlight) return stride.aim;
  return stride.walk + player.runBlend * (player.direction === player.facing ? stride.run : 25);
}
const skidBrakeDuration = .65;
const skidDuration = .77;
const rollBasePace = 170;
const rollPaceGain = 145;

export const rollPace = ({ age, duration }) => rollBasePace + rollPaceGain * Math.sin(Math.PI * age / duration);
// Distância de um rolamento completo em piso livre, pela integral da curva de velocidade.
export const rollDistance = duration => duration * (rollBasePace + 2 * rollPaceGain / Math.PI);

export function stancePace(player, aiming, crouched, delta) {
  player.aimSlowdown = aiming ? .28 : Math.max(0, player.aimSlowdown - delta);
  player.crouchSlowdown = crouched ? .36 : Math.max(0, player.crouchSlowdown - delta);
  if (player.crouchSlowdown > 0) return movementPace.crouch;
  if (player.aimSlowdown > 0) return movementPace.aim;
  return Infinity;
}

export function canAct(player) {
  return player.turn?.kind !== "skid" && !player.radio && !player.climb && !player.ability && !player.condition && !player.inventoryTransfer;
}

export function updateTravel(player, direction, pace, delta) {
  const speed = player.speed;
  const speedMagnitude = Math.abs(speed);
  const fast = speedMagnitude > movementPace.run * .70 || (player.runBlend > .42 && speedMagnitude > movementPace.walk);
  const reversing = speed * direction < 0;
  const stoppingRun = (fast || (player.runBlend > .14 && speedMagnitude > movementPace.walk))
    && (!direction || reversing || pace < movementPace.backpedal);

  if (stoppingRun && !player.turn) {
    player.turn = { kind: "skid", duration: skidDuration, age: 0, motion: Math.sign(speed), speed: speedMagnitude };
  }

  const turn = player.turn;
  if (turn) {
    const previousAge = turn.age;
    turn.age = Math.min(turn.duration, turn.age + delta);
    // O personagem para de deslizar antes dos últimos quadros de recuperação.
    const remaining = age => Math.max(0, 1 - age / skidBrakeDuration);
    const brakeCurve = .72;
    const mixture = delta > 0
      ? skidBrakeDuration * (remaining(previousAge) ** (1 + brakeCurve) - remaining(turn.age) ** (1 + brakeCurve))
        / (delta * (1 + brakeCurve))
      : remaining(turn.age) ** brakeCurve;
    player.speed = turn.motion * turn.speed * mixture;
    if (turn.age === turn.duration) player.turn = null;
  } else if (reversing) {
    player.speed = direction * Math.min(speedMagnitude, pace);
  } else {
    const response = direction ? 14 : fast ? 8.5 : 24;
    player.speed = soften(speed, direction * pace, response, delta);
  }

  if (Math.abs(player.speed) < .5) player.speed = 0;
}
