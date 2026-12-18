import { elisaShortAimFrames } from "./elisa-aim-frames.js";

const turn = Math.PI * 2;
const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
const wrap = angle => ((angle + Math.PI) % turn + turn) % turn - Math.PI;

export const aimDrawTime = .12;
export const shotInterval = .34;
export const shotAccuracyRecovery = .48;
export const shortAimLimits = {
  up: elisaShortAimFrames[0][0] * Math.PI / 180,
  down: elisaShortAimFrames.at(-1)[0] * Math.PI / 180,
};
export const flashlightAimLimits = { up: -Math.PI / 2, down: Math.PI / 4 };
export const headingDifference = (current, target) => wrap(target - current);
export const worldAimHeading = (tilt, facing) => facing > 0 ? tilt : Math.PI - tilt;
export const localAimTilt = (heading, facing) => Math.atan2(Math.sin(heading), Math.cos(heading) * facing);
export const weaponAimTilt = (heading, facing) => clamp(localAimTilt(heading, facing), shortAimLimits.up, shortAimLimits.down);
export const weaponAimHeading = (heading, facing) => worldAimHeading(weaponAimTilt(heading, facing), facing);

export function soften(current, target, response, delta) {
  return current + (target - current) * (1 - Math.exp(-delta * response));
}

export function followHeading(current, target, delta) {
  const error = headingDifference(current, target);
  const limit = delta * 9;
  return wrap(current + clamp(soften(0, error, 12, delta), -limit, limit));
}

export function followBody(player, delta) {
  const side = player.targetFacing;
  if (player.turn?.kind === "skid") {
    player.bodyTurn = null;
    return false;
  }
  if (player.bodyTurn?.side !== side) {
    player.bodyTurn = side === player.facing ? null
      : { kind: "pivot", side, motion: player.facing, age: 0, duration: .25 };
  }
  const turn = player.bodyTurn;
  if (!turn) return false;
  turn.age += delta;
  if ((turn.age >= .105 && Math.cos(player.lookHeading) * side >= -.1) || turn.age >= .205) {
    player.facing = side;
  }
  if (turn.age >= turn.duration) player.bodyTurn = null;
  return player.bodyTurn !== null;
}

export function shotTravel(originY, direction, floor) {
  const descent = Math.sin(direction);
  return descent > .01 ? clamp((floor - originY) / descent, 0, 750) : 750;
}

export function isGroundMeleeAngle(dx, dy) {
  return dy > 0 && dy >= Math.abs(dx);
}

export function aimSpread(movement, shotRecovery = 0) {
  const unsettled = clamp(shotRecovery / shotAccuracyRecovery, 0, 1);
  return .008 + movement * .064 + .21 * unsettled ** 1.5;
}

export function shotDirection(angle, spread, random = Math.random) {
  return angle + (random() - random()) * spread;
}
