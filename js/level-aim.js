const turn = Math.PI * 2;
const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
const wrap = angle => ((angle + Math.PI) % turn + turn) % turn - Math.PI;

export const headingDifference = (current, target) => wrap(target - current);

export function soften(current, target, response, delta) {
  return current + (target - current) * (1 - Math.exp(-delta * response));
}

export function followHeading(current, target, delta) {
  const error = headingDifference(current, target);
  const limit = delta * 9;
  return wrap(current + clamp(soften(0, error, 12, delta), -limit, limit));
}

export function aimSpread(movement) {
  return .008 + movement * .064;
}

export function shotDirection(angle, spread, random = Math.random) {
  return angle + (random() - random()) * spread;
}
