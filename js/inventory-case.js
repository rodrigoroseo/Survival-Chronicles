import { itemSprite } from "./item-sprites.js";
import { inventoryColumns, inventoryRows, inventorySlots, inventoryItemFits, packInventory } from "../shared/inventory-layout.js";

export function createInventoryCase(inventoryCase, {
  play, hotkeyFor = () => null, equipped = () => false, actionsFor = () => [],
} = {}) {
  const inventoryGrid = inventoryCase.querySelector(".inventory-grid");
  const dropPreview = inventoryCase.querySelector(".inventory-drop");
  const sortLatch = inventoryCase.querySelector(".inventory-sort-latch");
  const rotateLatch = inventoryCase.querySelector(".inventory-rotate-latch");
  const inventoryDirections = {
    ArrowUp: [0, -1],
    ArrowDown: [0, 1],
    ArrowLeft: [-1, 0],
    ArrowRight: [1, 0],
  };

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
  let selectedItem = null;
  let drag = null;
  let menuItem = null;
  const menu = document.createElement("div");
  menu.className = "inventory-context";
  menu.setAttribute("role", "menu");
  menu.setAttribute("popover", "manual");
  const submenu = menu.cloneNode();
  submenu.classList.add("inventory-submenu");
  let submenuTrigger = null;
  inventoryCase.append(menu, submenu);

  function positionItem(element, { column, row, width, height }) {
    element.style.setProperty("--item-column", column + 1);
    element.style.setProperty("--item-row", row + 1);
    element.style.setProperty("--item-width", width);
    element.style.setProperty("--item-height", height);
  }

  function orientItem(element, turns = 0) {
    element.style.setProperty("--item-turn", `${turns * 90}deg`);
    element.classList.toggle("is-quarter-turned", turns % 2 !== 0);
  }

  function selectItem(item, audible = false) {
    selectedItem?.button.classList.remove("is-selected");
    selectedItem = item;
    item?.button.classList.add("is-selected");
    rotateLatch.disabled = !item || item.width === item.height;
    if (audible && item) play?.("select");
  }

  function closeMenu(restoreFocus = false) {
    if (!menuItem) return false;
    const item = menuItem;
    menuItem = null;
    closeSubmenu();
    menu.hidePopover();
    if (restoreFocus && item.button.isConnected) item.button.focus({ preventScroll: true });
    return true;
  }

  function closeSubmenu(restoreFocus = false) {
    if (!submenuTrigger) return;
    const button = submenuTrigger;
    submenuTrigger = null;
    button.setAttribute("aria-expanded", "false");
    submenu.hidePopover();
    if (restoreFocus) button.focus({ preventScroll: true });
  }

  function focusMenu(panel) {
    (panel.querySelector("[aria-disabled=false]") ?? panel.firstElementChild)?.focus({ preventScroll: true });
  }

  function actionButton({ label, run, unavailable, children }) {
    const button = document.createElement("button");
    button.type = "button";
    button.setAttribute("role", "menuitem");
    button.setAttribute("aria-disabled", String(Boolean(unavailable)));
    button.textContent = label;
    if (unavailable) button.title = unavailable;
    if (children) {
      button.setAttribute("aria-haspopup", "menu");
      button.setAttribute("aria-expanded", "false");
    }
    button.addEventListener("click", () => {
      if (unavailable) return;
      if (children) {
        if (submenuTrigger === button) { closeSubmenu(true); return; }
        const actions = children();
        if (!actions.length) return;
        submenu.replaceChildren(...actions.map(actionButton));
        submenu.setAttribute("aria-label", label);
        submenuTrigger = button;
        button.setAttribute("aria-expanded", "true");
        submenu.showPopover();
        const main = menu.getBoundingClientRect();
        const row = button.getBoundingClientRect();
        const left = main.right + submenu.offsetWidth < innerWidth - 8 ? main.right - 1 : main.left - submenu.offsetWidth + 1;
        submenu.style.left = `${Math.max(8, left)}px`;
        submenu.style.top = `${Math.max(8, Math.min(row.top - 1, innerHeight - submenu.offsetHeight - 8))}px`;
        focusMenu(submenu);
        return;
      }
      closeMenu(true);
      if (run?.()) play?.("click");
    });
    return button;
  }

  function openMenu(event, item) {
    event.preventDefault();
    event.stopPropagation();
    if (drag) clearDrag();
    closeMenu();
    selectItem(item, true);
    const actions = actionsFor(item);
    if (!actions.length || inventoryCase.inert) return;
    menu.replaceChildren(...actions.map(actionButton));
    menu.setAttribute("aria-label", item.name);
    const bounds = item.button.getBoundingClientRect();
    const pointer = event.type === "contextmenu" && (event.clientX || event.clientY);
    const x = pointer ? event.clientX : bounds.left + bounds.width / 2;
    const y = pointer ? event.clientY : bounds.bottom;
    menuItem = item;
    menu.showPopover();
    const padding = 8;
    menu.style.left = `${Math.max(padding, Math.min(x, innerWidth - menu.offsetWidth - padding))}px`;
    menu.style.top = `${Math.max(padding, Math.min(y, innerHeight - menu.offsetHeight - padding))}px`;
    focusMenu(menu);
  }

  document.addEventListener("pointerdown", event => {
    if (!menu.contains(event.target) && !submenu.contains(event.target)) closeMenu();
  }, true);
  window.addEventListener("blur", () => closeMenu());
  function navigateMenu(event) {
    if (event.key === "ArrowRight" && event.target.getAttribute("aria-haspopup") === "menu") {
      event.preventDefault();
      if (submenuTrigger !== event.target) event.target.click();
      else focusMenu(submenu);
      return;
    }
    if (event.key === "ArrowLeft" && event.currentTarget === submenu) {
      event.preventDefault();
      closeSubmenu(true);
      return;
    }
    const keys = ["ArrowUp", "ArrowDown", "Home", "End"];
    if (!keys.includes(event.key)) return;
    event.preventDefault();
    const buttons = [...event.currentTarget.children];
    const index = buttons.indexOf(document.activeElement);
    const next = event.key === "Home" ? 0 : event.key === "End" ? buttons.length - 1
      : (index + buttons.length + (event.key === "ArrowDown" ? 1 : -1)) % buttons.length;
    buttons[next]?.focus();
  }
  menu.addEventListener("keydown", navigateMenu);
  submenu.addEventListener("keydown", navigateMenu);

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

  function itemFits(item, { column, row, width = item.width, height = item.height }, placedItems = activeItems) {
    return inventoryItemFits(item, { column, row, width, height }, placedItems);
  }

  function updateItem(item) {
    if (item !== drag?.item) {
      positionItem(item.button, item);
      orientItem(item.button, item.turns);
    }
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
    const keys = [item.width !== item.height && "Q E", number].filter(Boolean).join(" ");
    if (keys) item.button.setAttribute("aria-keyshortcuts", keys);
    else item.button.removeAttribute("aria-keyshortcuts");
  }

  function placeItem(item, position) {
    Object.assign(item, position);
    updateItem(item);
    refreshCells();
    play?.("click");
  }

  function rotateItem(direction, item = selectedItem) {
    if (!item || item.quantity <= 0) return;
    const from = drag?.item === item ? drag : item;
    if (from.width === from.height) return;
    const orientation = { width: from.height, height: from.width, turns: ((from.turns ?? 0) + direction + 4) % 4 };
    if (from === drag) {
      const { gripX, gripY, width, height } = drag;
      Object.assign(drag, orientation, direction > 0
        ? { gripX: height - gripY, gripY: gripX }
        : { gripX: gripY, gripY: width - gripX });
      paintDrag();
      play?.("click");
    } else if (itemFits(item, { ...item, ...orientation })) {
      placeItem(item, orientation);
    }
  }

  rotateLatch.addEventListener("click", () => rotateItem(1));

  sortLatch.addEventListener("click", () => {
    if (drag) clearDrag();
    const packed = packInventory(activeItems.filter(item => item.quantity > 0));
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
    button.dataset.item = item.type;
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
    button.addEventListener("focus", () => selectItem(item));
    button.addEventListener("click", (event) => selectItem(item, event.detail === 0));
    button.addEventListener("contextmenu", event => openMenu(event, item));
    button.addEventListener("keydown", (event) => {
      if (event.key === "ContextMenu" || (event.shiftKey && event.key === "F10")) {
        openMenu(event, item);
        return;
      }
      if (drag && event.key === "Escape") {
        event.preventDefault();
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
    if (menuItem?.quantity <= 0) closeMenu();
    if (selectedItem?.quantity <= 0) selectItem(null);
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
    closeMenu();
    if (drag) clearDrag();
    selectItem(null);
    activeItems.forEach(item => item.button?.remove());
    inventoryCase.dataset.character = character;
    activeItems = items;
    if (items.some(item => item.column === undefined)) {
      const packed = packInventory(items.filter(item => item.quantity > 0));
      if (!packed) throw new RangeError("Os itens iniciais não cabem na maleta.");
      for (const { item, column, row } of packed) Object.assign(item, { column, row });
    }
    refresh();
  }

  function startDrag(event, item) {
    if (event.button !== 0 || drag) return;
    selectItem(item, true);
    item.button.focus({ preventScroll: true });
    const first = inventoryCells[0].getBoundingClientRect();
    const diagonal = inventoryCells[inventoryColumns + 1].getBoundingClientRect();
    const cellWidth = diagonal.left - first.left;
    const cellHeight = diagonal.top - first.top;
    drag = {
      item,
      pointerId: event.pointerId,
      x: event.clientX,
      y: event.clientY,
      first,
      cellWidth, cellHeight,
      width: item.width, height: item.height, turns: item.turns ?? 0,
      gripX: (event.clientX - first.left) / cellWidth - item.column,
      gripY: (event.clientY - first.top) / cellHeight - item.row,
      scale: inventoryGrid.getBoundingClientRect().width / inventoryGrid.offsetWidth,
    };
    item.button.setPointerCapture(event.pointerId);
    item.button.classList.add("is-dragging");
    paintDrag();
  }

  function dropTarget() {
    return {
      column: Math.round((drag.x - drag.first.left) / drag.cellWidth - drag.gripX),
      row: Math.round((drag.y - drag.first.top) / drag.cellHeight - drag.gripY),
      width: drag.width, height: drag.height, turns: drag.turns,
    };
  }

  function canDrop(target) {
    const bounds = inventoryGrid.getBoundingClientRect();
    return itemFits(drag.item, target) && drag.x >= bounds.left && drag.x < bounds.right
      && drag.y >= bounds.top && drag.y < bounds.bottom;
  }

  function paintDrag() {
    const { item, x, y, first, cellWidth, cellHeight, gripX, gripY, width, height, scale, turns } = drag;
    const style = item.button.style;
    style.setProperty("--drag-x", `${(x - first.left - gripX * cellWidth) / scale + 1}px`);
    style.setProperty("--drag-y", `${(y - first.top - gripY * cellHeight) / scale + 1}px`);
    style.setProperty("--drag-width", `${width * cellWidth / scale - 2}px`);
    style.setProperty("--drag-height", `${height * cellHeight / scale - 2}px`);
    orientItem(item.button, turns);
    const target = dropTarget();
    const valid = canDrop(target);
    item.button.dataset.valid = String(valid);
    dropPreview.hidden = !valid;
    if (valid) positionItem(dropPreview, target);
  }

  function clearDrag() {
    const { item, pointerId } = drag;
    drag = null;
    dropPreview.hidden = true;
    item.button.classList.remove("is-dragging");
    item.button.style.removeProperty("--drag-x");
    item.button.style.removeProperty("--drag-y");
    item.button.style.removeProperty("--drag-width");
    item.button.style.removeProperty("--drag-height");
    orientItem(item.button, item.turns);
    delete item.button.dataset.valid;
    if (item.button.hasPointerCapture(pointerId)) item.button.releasePointerCapture(pointerId);
  }

  inventoryGrid.addEventListener("pointermove", (event) => {
    if (drag?.pointerId !== event.pointerId) return;
    drag.x = event.clientX;
    drag.y = event.clientY;
    paintDrag();
  });

  inventoryGrid.addEventListener("pointerup", (event) => {
    if (drag?.pointerId !== event.pointerId) return;
    drag.x = event.clientX;
    drag.y = event.clientY;
    const target = dropTarget();
    const valid = canDrop(target);
    const { item } = drag;
    clearDrag();
    if (valid && (item.column !== target.column || item.row !== target.row || (item.turns ?? 0) !== target.turns)) {
      placeItem(item, target);
    }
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
    selectItem(null);
    play?.("click");
    cellFlashes.get(cell)?.cancel();
    cellFlashes.set(cell, cell.animate([
      { backgroundColor: "#e5d4bc55", boxShadow: "inset 0 0 0 1px #e5d4bcc0, inset 0 0 8px #d49b625e" },
      { backgroundColor: "#b0b6bb18", boxShadow: "inset 0 0 0 1px #969fa4a0", offset: .36 },
      {},
    ], { duration: 280, easing: "ease-out" }));
  });

  inventoryCase.addEventListener("click", event => {
    if (!event.target.closest("button, .inventory-context")) selectItem(null);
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
  function inUse(target) {
    return !inventoryCase.hidden && Boolean(drag || menuItem || inventoryCase.matches(":hover")
      || target?.matches?.(":focus-visible") && inventoryCase.contains(target));
  }

  return {
    setItems, refresh,
    inUse,
    rotateKey(event) {
      if ((event.code !== "KeyQ" && event.code !== "KeyE") || !inUse(event.target)
        || event.ctrlKey || event.metaKey || event.altKey || event.isComposing
        || event.target?.closest?.("input, textarea, select, [contenteditable=true]")) return false;
      event.preventDefault();
      if (!event.repeat) rotateItem(event.code === "KeyQ" ? -1 : 1, drag?.item ?? selectedItem);
      return true;
    },
    dismissMenuKey(event) {
      if (!menuItem) return false;
      if (event.key === "Escape" || event.key === "Tab") {
        if (event.key === "Escape" && submenuTrigger) closeSubmenu(true);
        else closeMenu(true);
        event.preventDefault();
        return true;
      }
      return (menu.contains(event.target) || submenu.contains(event.target)) && !["KeyQ", "KeyE"].includes(event.code);
    },
    cancelDrag() { closeMenu(); if (drag) clearDrag(); },
    itemAt(target) {
      const button = target?.closest?.(".inventory-item");
      return button && activeItems.find(item => item.quantity > 0 && item.button === button);
    },
  };
}
