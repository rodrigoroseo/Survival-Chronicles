import { PLAYER_LIMIT } from "../shared/rooms.js";
import { renderRoomListing } from "./room-listing.js";
import { openJoin } from "./title-rooms.js";

const rooms = window.SCRooms;
const dialog = document.getElementById("public-rooms-dialog");
const preview = document.getElementById("public-room-preview");
const directory = document.getElementById("public-room-directory");
const previous = document.getElementById("public-previous");
const next = document.getElementById("public-next");
const pagination = document.getElementById("public-pagination");
const indicator = document.getElementById("public-page");
const pageSize = 6;
let page = 0;

function score(room) {
  return (room.ping ?? 250) + (room.waitlist ? 55 : 0) - (PLAYER_LIMIT - room.count) * 24;
}

function renderList(list, entries) {
  const rows = new Map([...list.children].map((row) => [row.dataset.roomCode, row]));
  entries.forEach((room, index) => {
    const row = renderRoomListing(room, rows.get(room.code));
    rows.delete(room.code);
    row.dataset.roomCode = room.code;
    const full = room.count >= PLAYER_LIMIT;
    const button = row.querySelector("button");
    button.disabled = full || room.inProgress;
    button.firstElementChild.textContent = full ? "Cheia" : "Entrar";
    button.setAttribute("aria-label", full ? `${room.name}, sala cheia` : `Entrar em ${room.name}`);
    if (list.children[index] !== row) list.insertBefore(row, list.children[index] || null);
  });
  for (const row of rows.values()) row.remove();
}

function render() {
  const entries = [...rooms.directory].sort((a, b) =>
    Number(a.count >= PLAYER_LIMIT) - Number(b.count >= PLAYER_LIMIT)
    || Number(a.inProgress) - Number(b.inProgress)
    || score(a) - score(b) || a.code.localeCompare(b.code));
  const pages = Math.ceil(entries.length / pageSize);
  page = Math.min(page, Math.max(0, pages - 1));
  renderList(preview, entries.slice(0, 3));
  renderList(directory, entries.slice(page * pageSize, (page + 1) * pageSize));
  document.getElementById("public-preview-empty").hidden = entries.length > 0;
  document.getElementById("public-directory-empty").hidden = entries.length > 0;
  pagination.hidden = pages <= 1;
  previous.disabled = page === 0;
  next.disabled = page >= pages - 1;
  indicator.textContent = pages ? `Página ${page + 1} de ${pages}` : "";
}

for (const trigger of document.querySelectorAll("#btn-public, .see-all")) {
  trigger.addEventListener("click", () => {
    page = 0;
    render();
    dialog.showModal();
  });
}
previous.addEventListener("click", () => { page--; render(); });
next.addEventListener("click", () => { page++; render(); });
for (const list of [preview, directory]) {
  list.addEventListener("click", (event) => {
    const button = event.target.closest(".join");
    if (!button || button.disabled) return;
    const room = rooms.directory.find((item) => item.code === button.closest("li").dataset.roomCode);
    if (!room) return;
    if (dialog.open) dialog.close();
    openJoin(room);
  });
}
rooms.events.addEventListener("directory", render);
rooms.watchPublic();
