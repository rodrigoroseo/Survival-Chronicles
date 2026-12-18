import { juliaActionSheets, juliaPoseSheets } from "./julia-action-frames.js";
import { juliaArmedWalkLegs, juliaFlashlightFrames, juliaShortAimFrames } from "./julia-aim-frames.js";
import { juliaLocomotion, juliaTraversal } from "./julia-locomotion-frames.js";
import { juliaPropSheets } from "./julia-prop-frames.js";
import { juliaUtilitySheets } from "./julia-utility-frames.js";
import { createSpriteAnimator } from "./sprite-animation.js";

const files = import.meta.glob("../src/levels/sprite-sheets/julia/julia-*.png", {
  eager: true, query: "?url", import: "default",
});
const sourceFor = name => files[`../src/levels/sprite-sheets/julia/julia-${name}.png`];
const motionSheets = [...juliaLocomotion, ...juliaActionSheets, ...juliaPropSheets];
const extraSheets = [
  ...Object.entries({ ...juliaPoseSheets, ...juliaUtilitySheets })
    .map(([name, sheet]) => ({ source: sourceFor(name), ...sheet })),
  { source: sourceFor("elevation"), tracks: {
    stairs: juliaTraversal.stairs, stairsDown: juliaTraversal.stairsDown,
    stepUp: juliaTraversal.stepUp, stepDown: juliaTraversal.stepDown,
  } },
  { source: sourceFor("depression"), tracks: { ladder: juliaTraversal.ladder } },
  { source: sourceFor("roll"), tracks: { rollForward: juliaTraversal.rollForward, rollBackward: juliaTraversal.rollBackward } },
];

export const juliaAnimationSources = [
  ...motionSheets.map(sheet => sheet.source ?? sourceFor(sheet.sheet)),
  sourceFor("gun-short"), sourceFor("legs"), sourceFor("flash-light"),
  ...extraSheets.map(({ source }) => source),
];

export async function loadJuliaAnimator(loadImage) {
  const sheets = await Promise.all(juliaAnimationSources.map(src => loadImage(src)));
  return createSpriteAnimator(sheets, {
    motionSheets, extraSheets, armedWalkLegs: juliaArmedWalkLegs,
    shortAimFrames: juliaShortAimFrames, flashlightFrames: juliaFlashlightFrames,
    stairsSize: null, legFit: { beltWidth: 28.8, thighTaper: .07, bootRecovery: .045 },
    crouchScaleFor: () => 1, distanceCycles: true, runWidth: 1,
    preserveAimRange: true, keepGrenadeTorso: true, grenadeProp: false,
  });
}
