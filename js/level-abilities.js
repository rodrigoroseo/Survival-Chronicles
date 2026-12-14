import { LEVEL_BLEEDOUT_SECONDS, LEVEL_HELP_SECONDS } from "../shared/level-net.js";
import { movementPace, rollDistance } from "./level-motion.js";
import { defaultMaxHealth, spendStamina, sprintStaminaRate } from "./level-survival.js";

export const rollDuration = .66;
export const rollStaminaCost = rollDistance(rollDuration) / movementPace.run * sprintStaminaRate;
export const radioRaiseDuration = .26;
export const radioLowerDuration = .27;
const hitProtection = .58;
const escapeDuration = .43;
const lockpickTimings = Array.from({ length: 24 }, (_, index) => {
  const frame = index < 16 ? index % 8 : index - 8;
  return { frame, duration: frame < 8 ? .115 : frame === 10 ? .29 : frame === 11 ? .33 : .156 };
});
const lockpickDuration = lockpickTimings.reduce((total, { duration }) => total + duration, 0);

export function lockpickPoseAt(time) {
  let elapsed = time % lockpickDuration;
  for (const { frame, duration } of lockpickTimings) {
    if (elapsed < duration) return (frame + .5) / 16;
    elapsed -= duration;
  }
  return .5 / 16;
}

const fraction = (value, duration) => Math.min(1, Math.max(0, value / duration));
const progress = (track, time, duration) => ({ track, progress: fraction(time, duration) });
const loop = (track, time, duration) => progress(track, time % duration, duration);

export function beginRoll(player, direction) {
  if (!spendStamina(player.survival, rollStaminaCost)) return false;
  player.ability = { kind: "roll", age: 0, duration: rollDuration, direction };
  player.speed = 0;
  player.bodyTurn = null;
  return true;
}

export function beginHelp(player, receiving) {
  player.ability = { kind: receiving ? "helped" : "helping", age: 0, duration: LEVEL_HELP_SECONDS };
  player.speed = 0;
  player.bodyTurn = null;
}

export function escapeGrapple(player) {
  if (player.ability?.kind !== "restrained") return false;
  player.ability = { kind: "escape", age: 0, duration: escapeDuration };
  player.invulnerable = escapeDuration + hitProtection;
  return true;
}

export function damagePlayer(player, amount, grapple = false, source) {
  if (amount <= 0 || player.condition || player.invulnerable > 0 || player.ability) return false;
  const survival = player.survival;
  // Cada ponto de durabilidade absorve dois pontos de dano, até 33% do golpe.
  const armorLoss = Math.min(Math.max(0, survival.armor ?? 0), amount * .165);
  if (armorLoss > 0) survival.armor -= armorLoss;
  const previousHealth = survival.health;
  survival.health = Math.max(0, previousHealth - (amount - armorLoss * 2));
  if (source === "enemy") {
    const maxHealth = survival.maxHealth ?? defaultMaxHealth;
    const infection = survival.health === 0 ? 15 : (previousHealth - survival.health) / maxHealth * 100 / 6;
    survival.infection = Math.min(100, (survival.infection ?? 0) + infection);
  }
  player.attack = null;
  player.speed = 0;
  player.turn = null;
  player.bodyTurn = null;
  if (player.survival.health === 0) {
    player.climb = null;
    player.condition = "downed";
    player.bleedout = LEVEL_BLEEDOUT_SECONDS;
  } else {
    const restrained = grapple && !player.climb;
    player.ability = restrained ? { kind: "restrained", age: 0, duration: .8 }
      : { kind: "damage", age: 0, duration: .34 };
    player.invulnerable = player.ability.duration + hitProtection + (restrained ? escapeDuration : 0);
  }
  return true;
}

export function stepAbilities(player, delta) {
  player.invulnerable = Math.max(0, (player.invulnerable ?? 0) - delta);
  const ability = player.ability;
  if (ability) {
    ability.age += delta;
    if (ability.age >= ability.duration) {
      if (ability.kind === "restrained") {
        escapeGrapple(player);
        return;
      }
      player.ability = null;
      if (ability.kind === "roll") player.speed = 0;
      if (ability.kind === "helped") {
        player.condition = null;
        player.bleedout = 0;
        player.survival.health = Math.min(35, player.survival.maxHealth ?? defaultMaxHealth);
        player.invulnerable = 2.6;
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
  if (climb) return { track: climb.track, progress: climb.cycle };
  if (!radio) return null;
  if (radio.kind === "radioTalk") return loop(radio.kind, radio.age, .65);
  return progress(radio.kind, radio.age, radio.kind === "radioRaise" ? radioRaiseDuration : radioLowerDuration);
}
