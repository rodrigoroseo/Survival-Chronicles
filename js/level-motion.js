import { soften } from "./level-aim.js";

export const movementPace = { run: 388, walk: 194, aim: 149, crouch: 93 };

export function updateTravel(player, direction, pace, facingChanged, delta) {
  const speed = player.speed;
  const motion = Math.sign(speed);
  const reversing = direction !== 0 && motion !== 0 && motion !== direction && Math.abs(speed) > 22;
  const turning = facingChanged && Math.abs(speed) > 42;
  const speedMagnitude = Math.abs(speed);
  const fast = speedMagnitude > movementPace.run * .70 || (player.runBlend > .42 && speedMagnitude > movementPace.walk);
  const stoppingRun = (fast || (player.runBlend > .14 && speedMagnitude > movementPace.walk))
    && (!direction || pace < movementPace.run);

  if ((reversing || turning || stoppingRun) && (!player.turn || ((reversing || stoppingRun) && player.turn.kind === "pivot"))) {
    const kind = fast || stoppingRun ? "skid" : reversing ? "step" : "pivot";
    const duration = kind === "skid" ? .42 : kind === "step" ? .23 : .19;
    player.turn = { kind, duration, age: 0, startSpeed: speed, motion };
  }

  const turn = player.turn;
  if (turn) {
    const previousProgress = turn.age / turn.duration;
    turn.age = Math.min(turn.duration, turn.age + delta);
    const progress = turn.age / turn.duration;
    if (turn.kind === "skid") {
      const exitSpeed = direction === turn.motion && pace < movementPace.run ? Math.min(pace, speedMagnitude) : 0;
      const remaining = ((1 - progress) / (1 - previousProgress)) ** 1.6;
      player.speed = turn.motion * (exitSpeed + (speedMagnitude - exitSpeed) * remaining);
    } else if (turn.kind === "step") {
      const braking = .55;
      player.speed = progress < braking
        ? turn.startSpeed * (1 - progress / braking) ** 1.25
        : direction * pace * ((progress - braking) / (1 - braking)) ** 1.7 * .62;
    } else {
      player.speed = soften(speed, direction * pace, 13, delta);
    }
    if (progress === 1) player.turn = null;
  } else {
    const response = direction ? 14 : fast ? 8.5 : 24;
    player.speed = soften(speed, direction * pace, response, delta);
  }

  if (Math.abs(player.speed) < .5) player.speed = 0;
}
