export const inventoryCatalog = {
  "glock-18": { name: "Glock-18", width: 3, height: 2, firearm: true, aimClass: "short" },
  "usp-s": { name: "USP-S", width: 4, height: 2, firearm: true, aimClass: "short" },
  p2000: { name: "P2000", width: 3, height: 2, firearm: true, aimClass: "short" },
  "pistol-ammo": { name: "Munição de pistola", width: 1, height: 1 },
  knife: { name: "Faca", width: 2, height: 2, slot: "melee", meleeHands: 1 },
  crowbar: { name: "Pé de cabra", width: 3, height: 2, slot: "melee", meleeHands: 2 },
  shovel: { name: "Pá", width: 3, height: 2, slot: "melee", meleeHands: 2 },
  "green-herb": { name: "Erva verde", width: 2, height: 2, slot: "herb", healing: 35, useAnimation: "eat" },
  "mixed-herbs": { name: "Mistura de ervas (VE + VR + AM)", width: 2, height: 2, slot: "herb", healing: 65, useAnimation: "eat" },
  "frag-grenade": { name: "Granada de fragmentação", width: 1, height: 2, slot: "grenade" },
  "smoke-grenade": { name: "Granada de fumaça", width: 1, height: 2, slot: "grenade" },
  flashbang: { name: "Granada flashbang", width: 1, height: 2, slot: "grenade" },
  "incendiary-grenade": { name: "Granada incendiária", width: 1, height: 2, slot: "grenade" },
  molotov: { name: "Molotov", width: 1, height: 2, slot: "grenade" },
  "antiviral-serum": { name: "Soro antiviral", width: 1, height: 2, antiviral: true, useAnimation: "apply" },
  "test-healing-spray": { name: "Spray curativo (teste)", width: 1, height: 2, healing: 15, useAnimation: "apply" },
  "test-syringe": { name: "Seringa de cura (teste)", width: 1, height: 2, healing: 25, useAnimation: "apply" },
  gazua: { name: "Gazua", width: 1, height: 1 },
};

export const equipmentSlot = item => item.firearm ? "weapon" : item.slot;
export const isUsableItem = item => Boolean(item.healing || item.antiviral);

export const startingKits = {
  dante: { weapon: "glock-18", ammo: 30, herb: "green-herb", melee: "knife", grenades: ["frag-grenade"] },
  elisa: { weapon: "p2000", ammo: 15, herb: "mixed-herbs", melee: "crowbar", grenades: ["molotov"] },
  marcos: { weapon: "glock-18", ammo: 15, herb: "green-herb", melee: "knife",
    grenades: ["frag-grenade", "flashbang", "incendiary-grenade", "smoke-grenade"] },
  julia: { weapon: "p2000", ammo: 15, herb: "green-herb", melee: "shovel",
    grenades: ["flashbang"], extra: "antiviral-serum" },
};

// Itens provisórios para testar o golpe com duas mãos e a cura aplicada no corpo.
const danteTestItems = ["shovel", "test-healing-spray", "test-syringe"];

export function createStartingItems(character) {
  const { weapon, ammo, herb, melee, grenades, extra } = startingKits[character];
  const items = [weapon, "pistol-ammo", melee, herb, ...grenades, "gazua"];
  if (extra) items.push(extra);
  if (character === "dante") items.push(...danteTestItems);
  return items.map(type => ({ type, quantity: type === "pistol-ammo" ? ammo : type === "gazua" ? 3 : 1, ...inventoryCatalog[type] }));
}
