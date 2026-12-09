import { createStartingItems, startingKits } from "../shared/starting-kit.js";
import { createInventoryCase } from "./inventory-case.js";

const inventoryCase = document.getElementById("inventory-case");
const inventory = createInventoryCase(inventoryCase, { play: kind => window.SCSession.playInventory(kind) });
const loadouts = Object.fromEntries(Object.keys(startingKits).map(id => [id, createStartingItems(id)]));
let selected;

function select(character) {
  if (character === selected) return;
  selected = character;
  inventory.setItems(loadouts[character], character);
}

window.SCLobbyInventory = { select };
select(inventoryCase.dataset.character);
