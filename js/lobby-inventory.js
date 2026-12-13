import { createStartingItems, equipmentSlot, isUsableItem, startingKits } from "../shared/starting-kit.js";
import { createInventoryCase } from "./inventory-case.js";
import { saveStartingEquipment, startingEquipment } from "./level-survival.js";

const inventoryCase = document.getElementById("inventory-case");
let equipment;
let selected;
let roomCode;
const inventory = createInventoryCase(inventoryCase, {
  play: kind => window.SCSession.playInventory(kind),
  equipped: item => equipment?.[equipmentSlot(item)] === item.type,
  actionsFor(item) {
    const slot = equipmentSlot(item);
    const actions = [];
    if (slot) actions.push({ label: "Equipar", run() {
      if (inventoryCase.inert) return false;
      equipment[slot] = item.type;
      saveStartingEquipment(roomCode, selected, equipment);
      inventory.refresh();
      return true;
    } });
    if (isUsableItem(item)) actions.push({ label: "Usar", unavailable: "Disponível durante a fase." });
    return actions;
  },
});
window.addEventListener("keydown", event => {
  if (!event.defaultPrevented && !document.querySelector("dialog[open]")
    && !inventory.dismissMenuKey(event)) inventory.rotateKey(event);
}, true);
const loadouts = Object.fromEntries(Object.keys(startingKits).map(id => [id, createStartingItems(id)]));

function select(character) {
  const code = (window.parent !== window ? window.parent.SCRooms : window.SCRooms)?.room?.code;
  if (character === selected && code === roomCode) return;
  roomCode = code;
  selected = character;
  equipment = startingEquipment(character, code);
  inventory.setItems(loadouts[character], character);
}

window.SCLobbyInventory = { select };
select(inventoryCase.dataset.character);
