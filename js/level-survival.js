import { createStartingItems, equipmentSlot, inventoryCatalog, startingKits } from "../shared/starting-kit.js";

export const defaultMaxHealth = 100;

const shortcutStorage = character => `sc_weapon_shortcuts_${character}`;

function loadShortcuts(character, primary) {
  try {
    const saved = JSON.parse(localStorage.getItem(shortcutStorage(character)));
    if (saved && typeof saved === "object") {
      return Object.fromEntries(Object.entries(saved).filter(([number, type]) => /^\d$/.test(number)
        && Object.hasOwn(inventoryCatalog, type) && inventoryCatalog[type].firearm));
    }
  } catch {}
  return { 1: primary };
}

const loadoutKey = (roomCode, character) => `sc_loadout_${roomCode}_${character}`;

export function startingEquipment(character, roomCode) {
  const kit = startingKits[character];
  const equipment = { weapon: kit.weapon, melee: kit.melee, herb: kit.herb, grenade: kit.grenades[0] };
  if (!roomCode) return equipment;
  try {
    const saved = JSON.parse(sessionStorage.getItem(loadoutKey(roomCode, character)));
    for (const item of createStartingItems(character)) {
      const slot = equipmentSlot(item);
      if (slot && saved?.[slot] === item.type) equipment[slot] = item.type;
    }
  } catch {}
  return equipment;
}

export function saveStartingEquipment(roomCode, character, equipment) {
  if (!roomCode) return;
  try { sessionStorage.setItem(loadoutKey(roomCode, character), JSON.stringify(equipment)); } catch {}
}

export function createSurvivalState(character, roomCode) {
  const kit = startingKits[character];
  const inventory = createStartingItems(character);
  const magazines = { [kit.weapon]: 12 };
  return {
    health: defaultMaxHealth, maxHealth: defaultMaxHealth, stamina: 100, armor: 100, infection: 0,
    exhausted: false, staminaDelay: 0, staminaDenials: 0, staminaEffortBlocked: false,
    character, kit, inventory, capacity: 12,
    ...startingEquipment(character, roomCode),
    shortcuts: loadShortcuts(character, kit.weapon),
    get loaded() { return magazines[this.weapon] ?? 0; },
    set loaded(rounds) { magazines[this.weapon] = rounds; },
    magazineRounds(type) { return magazines[type] ?? 0; },
    setMagazineRounds(type, rounds) { magazines[type] = rounds; },
    get reserve() { return this.inventory.find(item => item.type === "pistol-ammo")?.quantity ?? 0; },
  };
}

export const sprintStaminaRate = 28;

const infectionStaminaPenalty = state => Math.min(100, Math.max(0, state.infection ?? 0)) / 200;

function drainStamina(state, amount) {
  state.stamina = Math.max(0, state.stamina - amount);
  state.staminaDelay = .8;
  if (state.stamina === 0) state.exhausted = true;
}

export function spendStamina(state, amount) {
  const cost = amount * (1 + infectionStaminaPenalty(state));
  if (state.stamina < cost) {
    state.staminaDenials = (state.staminaDenials ?? 0) + 1;
    return false;
  }
  drainStamina(state, cost);
  return true;
}

export function setStaminaEffortBlocked(state, blocked) {
  if (blocked && !state.staminaEffortBlocked) state.staminaDenials = (state.staminaDenials ?? 0) + 1;
  state.staminaEffortBlocked = blocked;
}

export function updateStamina(state, effort, seconds) {
  if (effort > 0 && seconds > 0) {
    drainStamina(state, seconds * sprintStaminaRate * effort * (1 + infectionStaminaPenalty(state)));
    return;
  }
  const recovery = Math.max(0, seconds - state.staminaDelay);
  state.staminaDelay = Math.max(0, state.staminaDelay - seconds);
  state.stamina = Math.min(100, state.stamina + recovery * 14 * (1 - infectionStaminaPenalty(state)));
  if (state.stamina >= 24) state.exhausted = false;
}

export function reloadWeapon(state) {
  const ammo = state.inventory.find(item => item.type === "pistol-ammo" && item.quantity > 0);
  if (!ammo) return;
  const rounds = Math.min(state.capacity - state.loaded, ammo.quantity);
  state.loaded += rounds;
  ammo.quantity -= rounds;
}

export function equippedConsumable(state, slot) {
  return state.inventory.find(item => item.type === state[slot] && item.quantity > 0);
}

export function cycleConsumable(state, slot) {
  const items = state.inventory.filter(item => item.slot === slot);
  const types = [...new Set(items.map(item => item.type))];
  const available = new Set(items.filter(item => item.quantity > 0).map(item => item.type));
  const next = types.indexOf(state[slot]) + 1;
  state[slot] = [...types.slice(next), ...types.slice(0, next)].find(type => available.has(type)) ?? null;
}

export function consumeItem(state, item) {
  if (item.quantity <= 0) return false;
  item.quantity--;
  if (item.slot && !equippedConsumable(state, item.slot)) cycleConsumable(state, item.slot);
  return true;
}

export function equipItem(state, item) {
  const slot = equipmentSlot(item);
  if (!slot || !state.inventory.includes(item) || item.quantity <= 0) return false;
  state[slot] = item.type;
  return true;
}

export function replaceInventory(state, items) {
  state.inventory = items;
  for (const slot of ["weapon", "melee", "herb", "grenade"]) {
    if (items.some(item => item.type === state[slot] && item.quantity > 0)) continue;
    if (slot === "weapon" && state.weapon) state.loaded = 0;
    state[slot] = items.find(item => item.quantity > 0 && equipmentSlot(item) === slot)?.type ?? null;
  }
}

export function assignWeaponShortcut(state, number, item) {
  if (!/^\d$/.test(number) || !item?.firearm || item.quantity <= 0 || !state.inventory.includes(item)) return false;
  for (const [key, type] of Object.entries(state.shortcuts)) {
    if (type === item.type) delete state.shortcuts[key];
  }
  state.shortcuts[number] = item.type;
  try { localStorage.setItem(shortcutStorage(state.character), JSON.stringify(state.shortcuts)); } catch {}
  return true;
}

export function equipShortcut(state, number) {
  const type = state.shortcuts[number];
  if (!state.inventory.some(item => item.type === type && item.firearm && item.quantity > 0)) return false;
  state.weapon = type;
  return true;
}
