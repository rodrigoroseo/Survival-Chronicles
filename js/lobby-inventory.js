(function () {
  "use strict";

  const inventoryCase = document.getElementById("inventory-case");
  const inventoryGrid = document.getElementById("inventory-grid");
  const dropPreview = document.getElementById("inventory-drop");
  const sortLatch = document.getElementById("inventory-sort");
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
  const catalog = {
    "glock-18": { name: "Glock-18", width: 3, height: 2 },
    "usp-s": { name: "USP-S", width: 4, height: 2 },
    p2000: { name: "P2000", width: 3, height: 2 },
    "pistol-ammo": { name: "Munição de pistola", width: 1, height: 1 },
    knife: { name: "Faca", width: 2, height: 2 },
    crowbar: { name: "Pé de cabra", width: 3, height: 2 },
    shovel: { name: "Pá", width: 3, height: 2 },
    "green-herb": { name: "Erva verde", width: 2, height: 2 },
    "mixed-herbs": { name: "Mistura de ervas (VE + VR + AM)", width: 2, height: 2 },
    "frag-grenade": { name: "Granada de fragmentação", width: 1, height: 2 },
    "smoke-grenade": { name: "Granada de fumaça", width: 1, height: 2 },
    flashbang: { name: "Granada flashbang", width: 1, height: 2 },
    "incendiary-grenade": { name: "Granada incendiária", width: 1, height: 2 },
    molotov: { name: "Molotov", width: 1, height: 2 },
    "antiviral-serum": { name: "Soro antiviral", width: 1, height: 2 },
  };
  const startingAmmo = 15;
  const loadouts = {
    dante: makeLoadout("usp-s", startingAmmo * 2, "green-herb", ["frag-grenade"]),
    elisa: makeLoadout("p2000", startingAmmo, "mixed-herbs", ["molotov"], { melee: "crowbar" }),
    marcos: makeLoadout("glock-18", startingAmmo, "green-herb",
      ["frag-grenade", "flashbang", "incendiary-grenade", "smoke-grenade"]),
    julia: makeLoadout("p2000", startingAmmo, "green-herb", ["flashbang"], { melee: "shovel", extra: "antiviral-serum" }),
  };

  function makeLoadout(pistol, ammo, herb, grenades, { melee = "knife", extra } = {}) {
    const loadout = [
      makeItem(pistol),
      makeItem("pistol-ammo", ammo),
      makeItem(melee),
      makeItem(herb),
      ...grenades.map((type) => makeItem(type)),
    ];
    if (extra) loadout.push(makeItem(extra));
    const packed = packItems(loadout);
    if (!packed) throw new RangeError("Os itens iniciais não cabem na maleta.");
    for (const { item, column, row } of packed) Object.assign(item, { column, row });
    return loadout;
  }

  function makeItem(type, quantity = 1) {
    return { type, quantity, ...catalog[type] };
  }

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
  let selectedCharacter;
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
      const item = activeItems.find((entry) => containsCell(entry, column, row));
      cell.setAttribute("aria-disabled", String(Boolean(item)));
      cell.setAttribute("aria-label",
        `Célula ${item ? "ocupada por " + item.name : "vazia"}, linha ${row + 1}, coluna ${column + 1}`);
    });
  }

  function itemFits(item, { column, row }, placedItems = activeItems) {
    const right = column + item.width;
    const bottom = row + item.height;
    return column >= 0 && right <= inventoryColumns && row >= 0 && bottom <= inventoryRows
      && !placedItems.some((other) => other !== item
        && column < other.column + other.width && right > other.column
        && row < other.row + other.height && bottom > other.row);
  }

  function updateItem(item) {
    positionItem(item.button, item);
    const quantity = item.quantity > 1 ? `, ${item.quantity} unidades` : "";
    item.button.setAttribute("aria-label",
      `${item.name}${quantity}, ${item.width} por ${item.height} células, linha ${item.row + 1}, coluna ${item.column + 1}`);
  }

  function placeItem(item, { column, row }) {
    item.column = column;
    item.row = row;
    updateItem(item);
    refreshCells();
    window.SCSession.playInventory("click");
  }

  sortLatch.addEventListener("click", () => {
    if (drag) clearDrag();
    const packed = packItems(activeItems);
    if (!packed) return;
    for (const { item, column, row } of packed) {
      Object.assign(item, { column, row });
      updateItem(item);
    }
    refreshCells();
    window.SCSession.playInventory("click");
  });

  function renderItem(item) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "inventory-item";
    button.title = item.quantity > 1 ? `${item.name} ×${item.quantity}` : item.name;
    const image = document.createElement("img");
    image.src = `src/inv/sprites/${item.type}.png`;
    image.alt = "";
    image.draggable = false;
    button.append(image);
    if (item.quantity > 1) {
      const badge = document.createElement("span");
      badge.className = "inventory-quantity";
      badge.textContent = item.quantity;
      badge.setAttribute("aria-hidden", "true");
      button.append(badge);
    }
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

  function select(character) {
    if (selectedCharacter === character) return;
    if (drag) clearDrag();
    activeItems.forEach((item) => item.button.remove());
    selectedCharacter = character;
    activeItems = loadouts[character];
    inventoryGrid.append(...activeItems.map(renderItem));
    refreshCells();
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
    window.SCSession.playInventory("hover");
  });

  inventoryGrid.addEventListener("pointerover", (event) => {
    if (event.pointerType !== "touch" && event.target.matches(".inventory-cell")) {
      window.SCSession.playInventory("hover");
    }
  });

  inventoryGrid.addEventListener("click", (event) => {
    const cell = event.target;
    if (!cell.matches(".inventory-cell") || cell.getAttribute("aria-disabled") === "true") return;
    window.SCSession.playInventory("click");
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
  window.SCLobbyInventory = { select };
  select(inventoryCase.dataset.character);
})();
