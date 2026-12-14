import { houseEntrances } from "./level-houses.js";

const interiorIds = new Set(houseEntrances.map(({ id }) => id));
export const doorUnlockKey = id => `door.${id}.unlocked`;
export const interiorId = value => value === true ? "front" : interiorIds.has(value) ? value : false;

// Estado de mundo compartilhado da fase. Cada chave só muda uma vez (falso → verdadeiro),
// por isso duas confirmações simultâneas de jogadores diferentes nunca entram em conflito.
// O servidor guarda esses valores e os entrega a quem entra ou reconecta depois.
export const LEVEL_WORLD_KEYS = new Set([
  ...houseEntrances.map(({ id }) => doorUnlockKey(id)),
  "mission.traversal",
]);

export const LEVEL_BASE_Y = 912;
export const LEVEL_ENEMY_COUNT = 4;
export const LEVEL_ENEMY_DAMAGE = { knife: 44, heavy: 70, shot: 65 };
export const LEVEL_BLEEDOUT_SECONDS = 28;
export const LEVEL_HELP_SECONDS = 1.55;
export const LEVEL_HELP_RANGE = 74;
export const LEVEL_HELP_HEIGHT = 36;
export const LEVEL_POSES = new Set([
  "lockpick", "radioRaise", "radioTalk", "radioLower", "ladder", "stairs", "stairsDown",
  "stepUp", "stepDown", "rollForward", "rollBackward",
  "damage", "restrained", "escape", "downed", "crawl", "helping", "helped", "dying",
]);
