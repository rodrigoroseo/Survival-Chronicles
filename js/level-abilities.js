import { LEVEL_BLEEDOUT_SECONDS, LEVEL_HELP_SECONDS } from "../shared/level-net.js";

export const rollDuration = .66;
export const radioRaiseDuration = .26;
export const radioLowerDuration = .27;

const fraction = (value, duration) => Math.min(1, Math.max(0, value / duration));
const progress = (track, time, duration) => ({ track, progress: fraction(time, duration) });
const loop = (track, time, duration) => progress(track, time % duration, duration);

export function beginRoll(player, direction) {
  player.ability = { kind: "roll", age: 0, duration: rollDuration, direction };
  player.speed = 0;
  player.bodyTurn = null;
}

export function beginHelp(player, receiving) {
  player.ability = { kind: receiving ? "helped" : "helping", age: 0, duration: LEVEL_HELP_SECONDS };
  player.speed = 0;
  player.bodyTurn = null;
}

export function escapeGrapple(player) {
  if (player.ability?.kind !== "restrained") return false;
  player.ability = { kind: "escape", age: 0, duration: .78 };
  player.invulnerable = 1.62;
  return true;
}

export function damagePlayer(player, amount, grapple = false) {
  if (player.condition || player.invulnerable > 0 || player.ability || player.climb) return false;
  player.survival.health = Math.max(0, player.survival.health - amount);
  player.attack = null;
  player.speed = 0;
  player.turn = null;
  if (player.survival.health === 0) {
    player.condition = "downed";
    player.bleedout = LEVEL_BLEEDOUT_SECONDS;
  } else {
    player.ability = grapple ? { kind: "restrained", age: 0, duration: 2.2 }
      : { kind: "damage", age: 0, duration: .59 };
    player.invulnerable = grapple ? 2.9 : 1.25;
  }
  return true;
}

export function stepAbilities(player, delta) {
  player.invulnerable = Math.max(0, (player.invulnerable ?? 0) - delta);
  const ability = player.ability;
  if (ability) {
    ability.age += delta;
    if (ability.age >= ability.duration) {
      player.ability = null;
      if (ability.kind === "roll") player.speed = 0;
      if (ability.kind === "helped") {
        player.condition = null;
        player.bleedout = 0;
        player.survival.health = 35;
        player.invulnerable = 2.6;
      }
      if (ability.kind === "restrained") {
        player.ability = { kind: "escape", age: 0, duration: .78 };
      }
      if (ability.kind === "dying") player.condition = "dead";
    }
  }
  if (player.condition === "downed" && player.ability?.kind !== "helped") {
    player.bleedout = Math.max(0, player.bleedout - delta);
    if (player.bleedout === 0) {
      player.condition = "dying";
      player.ability = { kind: "dying", age: 0, duration: 1.65 };
    }
  }
}

export function stepRadio(player, delta, radioHeld) {
  let radio = player.radio;
  const wantsRadio = radioHeld && !player.attack && !player.ability && !player.condition && !player.climb
    && !player.turn && !player.preparingGrenade;
  if (!radio && wantsRadio) radio = { kind: "radioRaise", age: 0 };
  if (radio) {
    radio.age += delta;
    if (!wantsRadio && radio.kind !== "radioLower") radio = { kind: "radioLower", age: 0 };
    if (radio.kind === "radioRaise" && radio.age >= radioRaiseDuration) radio = { kind: "radioTalk", age: 0 };
    if (radio.kind === "radioLower" && radio.age >= radioLowerDuration) radio = null;
  }
  player.radio = radio;
}

export function abilityPose(player, time) {
  const { ability, condition, radio, climb } = player;
  if (ability) {
    if (ability.kind === "roll") return progress(ability.direction === player.facing ? "rollForward" : "rollBackward", ability.age, ability.duration);
    return progress(ability.kind, ability.age, ability.duration);
  }
  if (condition === "dead") return { track: "dying", progress: 1 };
  if (condition === "downed") {
    const downFor = LEVEL_BLEEDOUT_SECONDS - player.bleedout;
    return loop(Math.abs(player.speed) > 3 ? "crawl" : "downed", Math.min(time, downFor), 1.55);
  }
  if (climb) return { track: climb.route.kind, progress: climb.cycle };
  if (!radio) return null;
  if (radio.kind === "radioTalk") return loop(radio.kind, radio.age, .65);
  return progress(radio.kind, radio.age, radio.kind === "radioRaise" ? radioRaiseDuration : radioLowerDuration);
}
