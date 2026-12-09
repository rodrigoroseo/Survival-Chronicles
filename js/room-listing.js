import { pingLevel, PLAYER_LIMIT } from "../shared/rooms.js";

const template = document.getElementById("public-room-entry");

export function renderRoomListing(room, row = template.content.firstElementChild.cloneNode(true)) {
  const name = row.querySelector("strong");
  name.textContent = room.name;
  name.title = room.name;
  row.querySelector(".public-room-stage").textContent = room.stage;
  row.querySelector("em").textContent = `${room.count}/${PLAYER_LIMIT}`;
  const status = row.querySelector("u");
  const full = room.count >= PLAYER_LIMIT;
  status.textContent = room.inProgress ? "Em partida" : full ? "Sala cheia" : "Sala de espera";
  status.classList.toggle("room-in-progress", room.inProgress || full);
  row.querySelector("b").textContent = room.password ? "Com senha" : "Sem senha";
  const waitlist = row.querySelector("small");
  waitlist.textContent = "Lista de espera";
  waitlist.hidden = !room.waitlist;
  const signal = row.querySelector(".signal");
  signal.dataset.level = pingLevel(room.ping);
  signal.querySelector("title").textContent = room.ping === null ? "Medindo conexão…" : `Estimativa via servidor: ${room.ping} ms`;
  return row;
}
