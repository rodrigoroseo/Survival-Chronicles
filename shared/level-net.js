// Estado de mundo compartilhado da fase. Cada chave só muda uma vez (falso → verdadeiro),
// por isso duas confirmações simultâneas de jogadores diferentes nunca entram em conflito.
// O servidor guarda esses valores e os entrega a quem entra ou reconecta depois.
export const LEVEL_WORLD_KEYS = new Set([
  "door.front.unlocked",
  "mission.traversal",
]);
