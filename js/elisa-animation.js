import { elisaActionSheets } from "./elisa-action-frames.js";
import { elisaArmedWalkLegs, elisaFlashlightFrames, elisaShortAimFrames } from "./elisa-aim-frames.js";
import { elisaLocomotion, elisaTraversal } from "./elisa-locomotion-frames.js";
import { elisaIdle, elisaPoseSheets } from "./elisa-pose-frames.js";
import { createSpriteAnimator } from "./sprite-animation.js";

const files = import.meta.glob("../src/levels/sprite-sheets/elisa/elisa-*.png", {
  eager: true, query: "?url", import: "default",
});
const sourceFor = name => files[`../src/levels/sprite-sheets/elisa/elisa-${name}.png`];
const motionSheets = [{ sheet: "idle", ...elisaIdle }, ...elisaLocomotion, ...elisaActionSheets];
const extraSheets = [
  ...Object.entries(elisaPoseSheets).map(([name, sheet]) => ({ source: sourceFor(name), ...sheet })),
  { source: sourceFor("elevation"), tracks: {
    stairs: elisaTraversal.stairs, ladder: elisaTraversal.ladder, stepUp: elisaTraversal.stepUp,
  } },
  { source: sourceFor("depression"), tracks: { stairsDown: elisaTraversal.stairsDown, stepDown: elisaTraversal.stepDown } },
  { source: sourceFor("roll"), tracks: { rollForward: elisaTraversal.rollForward, rollBackward: elisaTraversal.rollBackward } },
];

export const elisaAnimationSources = [
  ...motionSheets.map(sheet => sheet.source ?? sourceFor(sheet.sheet)),
  sourceFor("gun-short"), sourceFor("legs-walk"), sourceFor("flashlight"),
  ...extraSheets.map(({ source }) => source),
];

export async function loadElisaAnimator(loadImage) {
  const sheets = await Promise.all(elisaAnimationSources.map(src => loadImage(src)));
  return createSpriteAnimator(sheets, {
    motionSheets, extraSheets, armedWalkLegs: elisaArmedWalkLegs,
    shortAimFrames: elisaShortAimFrames, flashlightFrames: elisaFlashlightFrames,
    stairsSize: null, legFit: { beltWidth: 24.4, thighTaper: 0, bootRecovery: .10 },
    spriteScale: 1.045, cycleScales: { walk: 1.025, run: 1, crouch: .985 }, crouchScaleFor: () => 1, distanceCycles: true,
    runWidth: .98, preserveAimRange: true, reloadProp: true, keepGrenadeTorso: true, groundMeleeGearScale: .94,
  });
}
