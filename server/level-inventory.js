import { findInventorySpace, inventoryItemFits, inventoryLayout, packInventory } from "../shared/inventory-layout.js";
import { createStartingItems, inventoryCatalog } from "../shared/starting-kit.js";

export function createLevelInventory(character) {
  const placed = packInventory(createStartingItems(character));
  const items = inventoryLayout(placed.map(({ item, column, row }) => ({ ...item, column, row })));
  for (const item of items) if (inventoryCatalog[item.type].firearm) item.rounds = 12;
  return { version: 0, items };
}

export function updateLevelInventory(inventory, reported, version) {
  if (version !== inventory.version || !Array.isArray(reported) || reported.length > Object.keys(inventoryCatalog).length) return;
  const entries = new Map(reported.map(item => [item?.type, item]));
  const placed = [];
  for (const current of inventory.items) {
    const item = entries.get(current.type);
    if (!item) continue;
    const { column, row, turns, quantity } = item;
    if (!Number.isInteger(column) || !Number.isInteger(row) || !Number.isInteger(turns) || turns < 0 || turns > 3
      || !Number.isInteger(quantity) || quantity <= 0) return;
    const base = inventoryCatalog[current.type];
    const width = turns % 2 ? base.height : base.width;
    const height = turns % 2 ? base.width : base.height;
    const next = { type: current.type, quantity: Math.min(quantity, current.quantity), column, row, turns, width, height };
    if (!inventoryItemFits(next, next, placed)) return;
    if (base.firearm) next.rounds = Number.isInteger(item.rounds) ? Math.min(12, Math.max(0, item.rounds)) : current.rounds;
    placed.push(next);
  }
  inventory.items = placed;
}

export function transferInventory(from, to, type) {
  const item = from.items.find(item => item.type === type);
  if (!item) return { error: "missing" };
  const stack = to.items.find(item => item.type === type);
  const space = stack ? null : findInventorySpace(inventoryCatalog[type], to.items);
  if (!stack && !space) return { error: "full" };

  const rounds = item.quantity === 1 ? item.rounds ?? 0 : 0;
  item.quantity--;
  if (!item.quantity) from.items = from.items.filter(entry => entry !== item);
  let refundedRounds = 0;
  if (stack) {
    stack.quantity++;
    // A maleta usa um carregador por modelo. Se o aliado já tem a arma, os cartuchos ficam com quem enviou.
    if (rounds) {
      const ammo = from.items.find(entry => entry.type === "pistol-ammo");
      if (ammo) ammo.quantity += rounds;
      else from.items.push({ type: "pistol-ammo", quantity: rounds, column: item.column, row: item.row,
        width: 1, height: 1, turns: 0 });
      refundedRounds = rounds;
    }
  } else {
    const received = { type, quantity: 1, ...space };
    if (inventoryCatalog[type].firearm) received.rounds = rounds;
    to.items.push(received);
  }
  from.version++;
  to.version++;
  return { refundedRounds };
}
