export const inventoryColumns = 10;
export const inventoryRows = 7;
export const inventorySlots = Array.from({ length: inventoryColumns * inventoryRows }, (_, index) => ({
  column: index % inventoryColumns,
  row: Math.floor(index / inventoryColumns),
}));

export function inventoryItemFits(item, { column, row, width = item.width, height = item.height }, placedItems) {
  const right = column + width;
  const bottom = row + height;
  return column >= 0 && right <= inventoryColumns && row >= 0 && bottom <= inventoryRows
    && !placedItems.some(other => other !== item && (other.quantity ?? 1) > 0
      && column < other.column + other.width && right > other.column
      && row < other.row + other.height && bottom > other.row);
}

export function packInventory(items) {
  const packed = [];
  const ordered = [...items].sort((a, b) => b.height - a.height || b.width - a.width);
  for (const item of ordered) {
    const position = inventorySlots.find(slot => inventoryItemFits(item, slot, packed));
    if (!position) return null;
    packed.push({ item, ...position, width: item.width, height: item.height });
  }
  return packed;
}

export function findInventorySpace(item, placedItems) {
  const { width, height } = item;
  for (const [w, h, turns] of [[width, height, 0], [height, width, 1]]) {
    const slot = inventorySlots.find(position => inventoryItemFits(item, { ...position, width: w, height: h }, placedItems));
    if (slot) return { ...slot, width: w, height: h, turns };
  }
  return null;
}

export function inventoryLayout(items) {
  return items.filter(item => item.quantity > 0).map(({ type, quantity, column, row, turns, width, height }) => ({
    type, quantity, column, row, turns: turns ?? 0, width, height,
  }));
}
