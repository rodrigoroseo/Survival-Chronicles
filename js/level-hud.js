import dante from "../src/lobby/dante-face.png";
import elisa from "../src/lobby/elisa-face.png";
import marcos from "../src/lobby/marcos-face.png";
import julia from "../src/lobby/julia-face.png";
import { inventoryCatalog } from "../shared/starting-kit.js";
import { itemSprite } from "./item-sprites.js";
import { equippedConsumable } from "./level-survival.js";

const portraits = { dante, elisa, marcos, julia };

export function createLevelHud(element) {
  const find = key => element.querySelector(`[data-hud-${key}]`);
  const meters = [...element.querySelectorAll("[data-vital]")].map(node => ({
    node, key: node.dataset.vital, number: node.querySelector("b"), value: null,
  }));
  const slots = Object.fromEntries([...element.querySelectorAll("[data-slot]")].map(node => [node.dataset.slot, node]));
  const portrait = find("portrait");
  const role = find("role");
  const name = find("name");
  const weapon = find("weapon");
  const weaponArt = find("weapon-art");
  const rounds = find("rounds");
  const reserve = find("reserve");
  const reloadState = find("reload-state");
  const ammo = rounds.parentElement;
  let previousAmmo;

  function setSlot(slot, type, quantity, additional = 0) {
    const node = slots[slot];
    node.hidden = slot === "extra" && !type;
    node.classList.toggle("is-empty", !type);
    const image = node.querySelector("img");
    const count = node.querySelector("b");
    if (!type) {
      image.removeAttribute("src");
      image.alt = "";
      if (count) count.textContent = "0";
      node.title = "";
      return;
    }
    const item = inventoryCatalog[type];
    image.src = itemSprite(type);
    image.alt = slot === "melee" ? "" : item.name;
    if (slot === "melee") node.querySelector("span").textContent = item.name;
    if (count) count.textContent = additional ? `${quantity}+${additional}` : String(quantity);
    node.title = additional ? `${item.name} equipada, mais ${additional} granadas na reserva` : item.name;
  }

  function update(state, reloading) {
    for (const meter of meters) {
      const raw = Math.min(100, Math.max(0, state[meter.key]));
      const value = meter.key === "infection" ? Math.ceil(raw) : Math.floor(raw);
      if (value === meter.value) continue;
      meter.value = value;
      meter.node.style.setProperty("--fill", `${value}%`);
      meter.node.setAttribute("aria-valuenow", value);
      meter.node.setAttribute("aria-valuetext", `${value}%`);
      meter.node.dataset.alert = meter.key === "infection" ? value >= 40 : value <= 24;
      meter.number.textContent = meter.key === "infection" ? `${value}%` : String(value);
    }

    const signature = `${state.weapon}/${state.loaded}/${state.reserve}/${reloading}`;
    if (signature === previousAmmo) return;
    previousAmmo = signature;
    rounds.textContent = state.loaded;
    reserve.textContent = state.reserve;
    ammo.setAttribute("aria-label", `Munição: ${state.loaded} no carregador, ${state.reserve} em reserva`);
    ammo.dataset.low = state.loaded <= 3;
    reloadState.hidden = !state.weapon || (!reloading && state.loaded !== 0);
    reloadState.textContent = reloading ? "Recarregando…" : state.reserve > 0 ? "Carregador vazio" : "Sem munição";
    element.classList.toggle("is-reloading", reloading);
  }

  function updateEquipment(state) {
    const { kit } = state;
    const grenade = equippedConsumable(state, "grenade");
    const herb = equippedConsumable(state, "herb");
    const extra = state.inventory.find(item => item.type === kit.extra && item.quantity > 0);
    const grenadesInReserve = state.inventory.reduce((total, item) => total
      + (item.slot === "grenade" && item.type !== grenade?.type ? item.quantity : 0), 0);
    weapon.textContent = inventoryCatalog[state.weapon]?.name ?? "Sem arma";
    weaponArt.hidden = !state.weapon;
    if (state.weapon) weaponArt.src = itemSprite(state.weapon);
    else weaponArt.removeAttribute("src");
    setSlot("grenade", grenade?.type, grenade?.quantity ?? 0, grenadesInReserve);
    setSlot("herb", herb?.type, herb?.quantity ?? 0);
    setSlot("melee", state.melee, 1);
    setSlot("extra", extra?.type, extra?.quantity ?? 0);
  }

  function setCharacter(character, state) {
    const { id, name: fullName, role: specialty } = character;
    element.dataset.character = id;
    portrait.src = portraits[id];
    name.textContent = fullName;
    role.textContent = specialty;
    updateEquipment(state);
    update(state, false);
    element.hidden = false;
  }

  return { setCharacter, update, updateEquipment };
}
