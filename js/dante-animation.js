import idleSheet from "../src/levels/sprite-sheets/dante/dante-idle.png";
import walkSheet from "../src/levels/sprite-sheets/dante/dante-walk.png";
import runSheet from "../src/levels/sprite-sheets/dante/dante-run.png";
import crouchIdleSheet from "../src/levels/sprite-sheets/dante/dante-crouch-idle.png";
import crouchWalkSheet from "../src/levels/sprite-sheets/dante/dante-crouch-walk.png";
import skidSheet from "../src/levels/sprite-sheets/dante/dante-skid.png";
import meleeSheet from "../src/levels/sprite-sheets/dante/dante-melee.png";
import throwSheet from "../src/levels/sprite-sheets/dante/dante-throw.png";
import healingSheet from "../src/levels/sprite-sheets/dante/dante-healing.png";
import reloadSheet from "../src/levels/sprite-sheets/dante/dante-reload.png";
import groundMeleeSheet from "../src/levels/sprite-sheets/dante/dante-finish-ground.png";
import shortGunSheet from "../src/levels/sprite-sheets/dante/dante-gun-short.png";
import walkingLegsSheet from "../src/levels/sprite-sheets/dante/dante-legs-walk.png";
import flashlightSheet from "../src/levels/sprite-sheets/dante/dante-flashlight.png";
import { createSpriteAnimator } from "./sprite-animation.js";
import { danteExtraSheets } from "./dante-extra-frames.js";
import {
  danteArmedWalkLegs, danteArmedWalkWaists, danteFlashlightFrames, danteMotionSheets, danteShortAimFrames,
} from "./dante-sprite-frames.js";

const motionSources = [idleSheet, walkSheet, runSheet, crouchIdleSheet, crouchWalkSheet, skidSheet, meleeSheet,
  throwSheet, healingSheet, reloadSheet, groundMeleeSheet];
export const danteAnimationSources = [...motionSources, shortGunSheet, walkingLegsSheet, flashlightSheet,
  ...danteExtraSheets.map(({ source }) => source)];

export function createDanteAnimator(sheets) {
  return createSpriteAnimator(sheets, {
    motionSheets: danteMotionSheets, extraSheets: danteExtraSheets, armedWalkLegs: danteArmedWalkLegs,
    armedWalkWaists: danteArmedWalkWaists, shortAimFrames: danteShortAimFrames, flashlightFrames: danteFlashlightFrames,
    flashlightHeadTops: [208, 207, 210, 211, 219, 219, 221, 220, 222, 223, 222, 218],
  });
}

export async function loadDanteAnimator(loadImage) {
  const sheets = await Promise.all(danteAnimationSources.map(src => loadImage(src)));
  return createDanteAnimator(sheets);
}
