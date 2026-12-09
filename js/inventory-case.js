import { itemSprite } from "./item-sprites.js";

export function createInventoryCase(inventoryCase, { play, hotkeyFor = () => null, equipped = () => false } = {}) {
  const inventoryGrid = inventoryCase.querySelector(".inventory-grid");
  const dropPreview = inventoryCase.querySelector(".inventory-drop");
  const sortLatch = inventoryCase.querySelector(".inventory-sort-latch");
  const inventoryColumns = 10;
  const inventoryRows = 7;
  const inventorySlots = Array.from({ length: inventoryColumns * inventoryRows }, (_, index) => ({
    column: index % inventoryColumns,
    row: Math.floor(index / inventoryColumns),
  }));
  const inventoryDirections = {
    ArrowUp: [0, -1],
    ArrowDown: [0, 1],
    ArrowLeft: [-1, 0],
    ArrowRight: [1, 0],
  };
  function packItems(items) {
    const packed = [];
    const ordered = [...items].sort((a, b) => b.height - a.height || b.width - a.width);
    for (const item of ordered) {
      const position = inventorySlots.find((slot) => itemFits(item, slot, packed));
      if (!position) return null;
      packed.push({ item, ...position, width: item.width, height: item.height });
    }
    return packed;
  }

  inventoryGrid.style.setProperty("--columns", inventoryColumns);
  inventoryGrid.style.setProperty("--rows", inventoryRows);
  const inventoryCells = inventorySlots.map((_, index) => {
    const cell = document.createElement("button");
    cell.type = "button";
    cell.className = "inventory-cell";
    cell.tabIndex = index === 0 ? 0 : -1;
    return cell;
  });
  inventoryGrid.prepend(...inventoryCells);

  let activeItems = [];

  let drag = null;

  function positionItem(element, { column, row, width, height }) {
    element.style.setProperty("--item-column", column + 1);
    element.style.setProperty("--item-row", row + 1);
    element.style.setProperty("--item-width", width);
    element.style.setProperty("--item-height", height);
  }

  function containsCell(item, column, row) {
    return column >= item.column && column < item.column + item.width
      && row >= item.row && row < item.row + item.height;
  }

  function refreshCells() {
    inventoryCells.forEach((cell, index) => {
      const { column, row } = inventorySlots[index];
      const item = activeItems.find(entry => entry.quantity > 0 && containsCell(entry, column, row));
      cell.setAttribute("aria-disabled", String(Boolean(item)));
      cell.setAttribute("aria-label",
        `Célula ${item ? "ocupada por " + item.name : "vazia"}, linha ${row + 1}, coluna ${column + 1}`);
    });
  }

  function itemFits(item, { column, row }, placedItems = activeItems) {
    const right = column + item.width;
    const bottom = row + item.height;
    return column >= 0 && right <= inventoryColumns && row >= 0 && bottom <= inventoryRows
      && !placedItems.some((other) => other !== item && (other.quantity ?? 1) > 0
        && column < other.column + other.width && right > other.column
        && row < other.row + other.height && bottom > other.row);
  }

  function updateItem(item) {
    positionItem(item.button, item);
    const number = hotkeyFor(item);
    const quantity = item.quantity > 1 ? `, ${item.quantity} unidades` : "";
    const shortcut = number === null ? "" : `, atalho ${number}`;
    const selected = equipped(item);
    item.button.setAttribute("aria-label",
      `${item.name}${quantity}${shortcut}${selected ? ", equipado" : ""}, ${item.width} por ${item.height} células, linha ${item.row + 1}, coluna ${item.column + 1}`);
    item.button.title = `${item.name}${quantity}${shortcut}`;
    item.button.classList.toggle("is-equipped", selected);
    const count = item.button.querySelector(".inventory-quantity");
    count.hidden = item.quantity <= 1;
    count.textContent = item.quantity;
    const badge = item.button.querySelector(".inventory-shortcut");
    badge.hidden = number === null;
    badge.textContent = number;
    if (number !== null) item.button.setAttribute("aria-keyshortcuts", number);
    else item.button.removeAttribute("aria-keyshortcuts");
  }

  function placeItem(item, { column, row }) {
    item.column = column;
    item.row = row;
    updateItem(item);
    refreshCells();
    play?.("click");
  }

  sortLatch.addEventListener("click", () => {
    if (drag) clearDrag();
    const packed = packItems(activeItems.filter(item => item.quantity > 0));
    if (!packed) return;
    for (const { item, column, row } of packed) {
      Object.assign(item, { column, row });
      updateItem(item);
    }
    refreshCells();
    play?.("click");
  });

  function renderItem(item) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "inventory-item";
    button.title = item.quantity > 1 ? `${item.name} ×${item.quantity}` : item.name;
    const image = document.createElement("img");
    image.src = itemSprite(item.type);
    image.alt = "";
    image.draggable = false;
    button.append(image);
    const count = document.createElement("span");
    count.className = "inventory-quantity";
    count.setAttribute("aria-hidden", "true");
    const badge = document.createElement("kbd");
    badge.className = "inventory-shortcut";
    badge.setAttribute("aria-hidden", "true");
    button.append(count, badge);
    item.button = button;
    updateItem(item);
    button.addEventListener("pointerdown", (event) => startDrag(event, item));
    button.addEventListener("keydown", (event) => {
      if (drag && event.key === "Escape") {
        event.stopPropagation();
        clearDrag();
        return;
      }
      if (!Object.hasOwn(inventoryDirections, event.key)) return;
      event.preventDefault();
      if (drag) return;
      const [x, y] = inventoryDirections[event.key];
      const target = { column: item.column + x, row: item.row + y };
      if (itemFits(item, target)) placeItem(item, target);
    });
    return button;
  }

  function refresh() {
    if (drag && drag.item.quantity === 0) clearDrag();
    for (const item of activeItems) {
      if (item.quantity <= 0) {
        item.button?.remove();
      } else if (item.button?.parentElement === inventoryGrid) {
        updateItem(item);
      } else {
        inventoryGrid.append(renderItem(item));
      }
    }
    refreshCells();
  }

  function setItems(items, character) {
    if (drag) clearDrag();
    activeItems.forEach(item => item.button?.remove());
    inventoryCase.dataset.character = character;
    activeItems = items;
    if (items.some(item => item.column === undefined)) {
      const packed = packItems(items.filter(item => item.quantity > 0));
      if (!packed) throw new RangeError("Os itens iniciais não cabem na maleta.");
      for (const { item, column, row } of packed) Object.assign(item, { column, row });
    }
    refresh();
  }

  function startDrag(event, item) {
    if (event.button !== 0 || drag) return;
    const first = inventoryCells[0].getBoundingClientRect();
    const diagonal = inventoryCells[inventoryColumns + 1].getBoundingClientRect();
    drag = {
      item,
      pointerId: event.pointerId,
      x: event.clientX,
      y: event.clientY,
      cellWidth: diagonal.left - first.left,
      cellHeight: diagonal.top - first.top,
      scale: inventoryGrid.getBoundingClientRect().width / inventoryGrid.offsetWidth,
    };
    item.button.setPointerCapture(event.pointerId);
    item.button.classList.add("is-dragging");
    positionItem(dropPreview, item);
    dropPreview.hidden = false;
  }

  function dropTarget(event) {
    return {
      column: drag.item.column + Math.round((event.clientX - drag.x) / drag.cellWidth),
      row: drag.item.row + Math.round((event.clientY - drag.y) / drag.cellHeight),
    };
  }

  function canDrop(event, target) {
    const bounds = inventoryGrid.getBoundingClientRect();
    return itemFits(drag.item, target) && event.clientX >= bounds.left && event.clientX < bounds.right
      && event.clientY >= bounds.top && event.clientY < bounds.bottom;
  }

  function clearDrag() {
    const { item, pointerId } = drag;
    drag = null;
    dropPreview.hidden = true;
    item.button.classList.remove("is-dragging");
    item.button.style.removeProperty("--drag-x");
    item.button.style.removeProperty("--drag-y");
    delete item.button.dataset.valid;
    if (item.button.hasPointerCapture(pointerId)) item.button.releasePointerCapture(pointerId);
  }

  inventoryGrid.addEventListener("pointermove", (event) => {
    if (drag?.pointerId !== event.pointerId) return;
    const { item, x, y, scale } = drag;
    item.button.style.setProperty("--drag-x", `${(event.clientX - x) / scale}px`);
    item.button.style.setProperty("--drag-y", `${(event.clientY - y) / scale}px`);
    const target = dropTarget(event);
    const valid = canDrop(event, target);
    item.button.dataset.valid = String(valid);
    dropPreview.hidden = !valid;
    if (valid) positionItem(dropPreview, { ...item, ...target });
  });

  inventoryGrid.addEventListener("pointerup", (event) => {
    if (drag?.pointerId !== event.pointerId) return;
    const target = dropTarget(event);
    const valid = canDrop(event, target);
    const { item } = drag;
    clearDrag();
    if (valid) placeItem(item, target);
  });

  function cancelPointer(event) {
    if (drag?.pointerId === event.pointerId) clearDrag();
  }
  inventoryGrid.addEventListener("pointercancel", cancelPointer);
  inventoryGrid.addEventListener("lostpointercapture", cancelPointer);

  let focusedCell = inventoryCells[0];
  const cellFlashes = new WeakMap();

  inventoryGrid.addEventListener("focusin", (event) => {
    if (!event.target.matches(".inventory-cell")) return;
    focusedCell.tabIndex = -1;
    focusedCell = event.target;
    focusedCell.tabIndex = 0;
  });

  inventoryGrid.addEventListener("keydown", (event) => {
    const index = inventoryCells.indexOf(event.target);
    if (index < 0 || !Object.hasOwn(inventoryDirections, event.key)) return;
    event.preventDefault();
    const [x, y] = inventoryDirections[event.key];
    const row = Math.floor(index / inventoryColumns) + y;
    const column = index % inventoryColumns + x;
    if (row < 0 || row >= inventoryRows || column < 0 || column >= inventoryColumns) return;
    inventoryCells[row * inventoryColumns + column].focus();
    play?.("hover");
  });

  inventoryGrid.addEventListener("pointerover", (event) => {
    if (event.pointerType !== "touch" && event.target.matches(".inventory-cell")) {
      play?.("hover");
    }
  });

  inventoryGrid.addEventListener("click", (event) => {
    const cell = event.target;
    if (!cell.matches(".inventory-cell") || cell.getAttribute("aria-disabled") === "true") return;
    play?.("click");
    cellFlashes.get(cell)?.cancel();
    cellFlashes.set(cell, cell.animate([
      { backgroundColor: "#e5d4bc55", boxShadow: "inset 0 0 0 1px #e5d4bcc0, inset 0 0 8px #d49b625e" },
      { backgroundColor: "#b0b6bb18", boxShadow: "inset 0 0 0 1px #969fa4a0", offset: .36 },
      {},
    ], { duration: 280, easing: "ease-out" }));
  });

  inventoryCase.addEventListener("pointermove", (event) => {
    if (event.pointerType === "touch") return;
    const bounds = inventoryCase.getBoundingClientRect();
    inventoryCase.style.setProperty("--light-x", `${(event.clientX - bounds.left) / bounds.width * 100}%`);
    inventoryCase.style.setProperty("--light-y", `${(event.clientY - bounds.top) / bounds.height * 100}%`);
  });
  inventoryCase.addEventListener("pointerleave", () => {
    inventoryCase.style.removeProperty("--light-x");
    inventoryCase.style.removeProperty("--light-y");
  });
  return {
    setItems, refresh,
    cancelDrag() { if (drag) clearDrag(); },
    itemAt(target) {
      const button = target?.closest?.(".inventory-item");
      return button && activeItems.find(item => item.quantity > 0 && item.button === button);
    },
  };
}
