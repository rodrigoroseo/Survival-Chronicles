export const lowPower = (navigator.deviceMemory > 0 && navigator.deviceMemory <= 4)
  || (navigator.hardwareConcurrency > 0 && navigator.hardwareConcurrency <= 4);

export function canvasDensity(width, maxWidth, limit) {
  return Math.min(devicePixelRatio || 1, lowPower ? .8 : limit, (lowPower ? maxWidth * .67 : maxWidth) / width);
}
