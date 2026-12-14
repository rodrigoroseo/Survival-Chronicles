import { LEVEL_BASE_Y } from "./level-net.js";

const first = { x: 0, y: LEVEL_BASE_Y - 698 * .8, scale: .8 };
const second = { x: 1889 * first.scale, y: first.y + 198 * first.scale - 151 * .88, scale: .88 };
const third = { x: second.x + 2144 * second.scale,
  y: second.y + 315 * second.scale - 350 * .84, sourceX: 319, scale: .84 };
const fourth = { x: third.x + (1875 - third.sourceX) * third.scale,
  y: third.y + 398 * third.scale - 418 * .94, scale: .94 };

export const villageParts = [first, second, third, fourth];

export function villagePoint(part, x, y) {
  const { x: left, y: top, scale, sourceX = 0 } = villageParts[part];
  return [left + (x - sourceX) * scale, top + y * scale];
}
