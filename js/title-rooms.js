import { normalizeRoomCode } from "../shared/rooms.js";
import { renderRoomListing } from "./room-listing.js";
import "./rooms.js";

const rooms = window.SCRooms;
const create = document.getElementById("create-room-dialog");
const join = document.getElementById("join-room-dialog");
const createForm = create.querySelector("form");
const saveFields = document.getElementById("saved-campaign");
const newAction = document.getElementById("new-campaign-action");
const savedAction = document.getElementById("saved-campaign-action");
const modes = [...create.querySelectorAll("[data-campaign-mode]")];
const joinForm = join.querySelector("form");
const codeField = joinForm.elements.code;
const revealCode = document.getElementById("join-code-reveal");
const roomPreview = document.getElementById("join-room-preview");
const previewStatus = join.querySelector(".join-room-preview-status");
const passwordField = document.getElementById("join-password-field");
const nameKey = "sc_player_name";
let activeRequest = null;
let previewVersion = 0;
let previewTimer;
let previewCode;
const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");

function show(dialog) {
  const name = dialog.querySelector("[name=playerName]");
  if (!name.value) {
    try { name.value = localStorage.getItem(nameKey) || ""; } catch {}
  }
  dialog.querySelector(".room-form-status").textContent = "";
  dialog.showModal();
}

document.getElementById("btn-create").addEventListener("click", () => show(create));
document.getElementById("btn-join").addEventListener("click", () => openJoin());

function requirePassword(required) {
  passwordField.hidden = !required;
  joinForm.elements.password.disabled = !required;
  joinForm.elements.password.required = required;
  if (!required) joinForm.elements.password.value = "";
}

export function openJoin(room) {
  codeField.value = room?.code || "";
  setCodeVisible(false);
  joinForm.elements.password.value = "";
  requirePassword(false);
  show(join);
  refreshPreview(room);
  if (room) (room.password ? joinForm.elements.password : joinForm.elements.playerName).focus();
}

function setCodeVisible(visible) {
  codeField.type = visible ? "text" : "password";
  revealCode.setAttribute("aria-pressed", String(visible));
  revealCode.title = visible ? "Ocultar código da sala" : "Mostrar código da sala";
}

function showPreview(room) {
  const existing = roomPreview.firstElementChild;
  const row = renderRoomListing(room, existing ?? undefined);
  if (!existing) {
    row.querySelector(".join").remove();
    roomPreview.append(row);
  }
  roomPreview.hidden = false;
  previewStatus.hidden = true;
  requirePassword(room.password);
}

function refreshPreview(suggestedRoom) {
  clearTimeout(previewTimer);
  const version = ++previewVersion;
  const code = normalizeRoomCode(codeField.value);
  if (code !== previewCode) {
    roomPreview.replaceChildren();
    roomPreview.hidden = true;
    requirePassword(false);
  }
  previewCode = code;
  previewStatus.hidden = true;
  if (!code) return;

  const cached = suggestedRoom ?? rooms.directory.find((entry) => entry.code === code);
  if (cached) showPreview(cached);
  else {
    previewStatus.textContent = "Buscando sala…";
    previewStatus.hidden = false;
  }
  previewTimer = setTimeout(async () => {
    try {
      const room = await rooms.preview(code);
      if (version === previewVersion && join.open && !activeRequest) showPreview(room);
    } catch (error) {
      if (version !== previewVersion || !join.open || activeRequest) return;
      if (cached && error.code !== "ROOM_MISSING") return;
      roomPreview.hidden = true;
      requirePassword(false);
      previewStatus.textContent = error.message;
      previewStatus.hidden = false;
    }
  }, 180);
}

revealCode.addEventListener("click", () => setCodeVisible(codeField.type === "password"));
codeField.addEventListener("input", () => refreshPreview());
join.addEventListener("close", () => {
  ++previewVersion;
  clearTimeout(previewTimer);
  previewCode = undefined;
  roomPreview.replaceChildren();
  roomPreview.hidden = true;
  setCodeVisible(false);
});

for (const button of modes) {
  button.addEventListener("click", () => {
    const saved = button.dataset.campaignMode === "saved";
    for (const mode of modes) mode.setAttribute("aria-pressed", String(mode === button));
    saveFields.hidden = !saved;
    newAction.hidden = saved;
    savedAction.hidden = !saved;
    create.querySelector(".room-form-status").textContent = "";
  });
}

for (const dialog of [create, join]) {
  const form = dialog.querySelector("form");
  const fields = form.querySelector("fieldset");
  const status = form.querySelector(".room-form-status");
  dialog.querySelector("[data-close-room]").addEventListener("click", () => dialog.close());
  dialog.addEventListener("close", () => {
    if (activeRequest?.dialog !== dialog) return;
    activeRequest.abandoned = true;
    if (dialog === join) rooms.cancelJoin();
  });
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (activeRequest || (form === createForm && !saveFields.hidden)) return;
    const data = Object.fromEntries(new FormData(form));
    if (dialog === join) {
      data.code = normalizeRoomCode(data.code);
      if (!data.code) {
        status.textContent = "Digite os oito caracteres do código da sala.";
        form.elements.code.focus();
        return;
      }
    }
    const operation = { dialog, abandoned: false };
    if (dialog === join) previewStatus.hidden = true;
    activeRequest = operation;
    fields.disabled = true;
    dialog.dataset.connection = "pending";
    status.textContent = dialog === create ? "Criando a sala…" : "Estabelecendo conexão…";
    try {
      await rooms.enter(dialog === create ? "create" : "join", data, () => {
        if (operation.abandoned) rooms.cancelJoin();
        else status.textContent = "Pedido enviado. Aguardando a aprovação do líder…";
      });
      if (!operation.abandoned && dialog.open) {
        dialog.dataset.connection = "linked";
        status.textContent = "Conexão estabelecida.";
        window.SCSession.playUI("confirm");
        if (!reducedMotion.matches) await new Promise((resolve) => setTimeout(resolve, 540));
      }
      if (operation.abandoned || !dialog.open || !rooms.hasSession) {
        await rooms.leave();
        return;
      }
      try { localStorage.setItem(nameKey, data.playerName.trim()); } catch {}
      dialog.close();
      window.SCSession.enterLobby();
    } catch (error) {
      if (!operation.abandoned) {
        status.textContent = error.message;
        if (dialog === join && ["PASSWORD_REQUIRED", "WRONG_PASSWORD"].includes(error.code)) {
          fields.disabled = false;
          requirePassword(true);
          joinForm.elements.password.focus();
        }
      }
    } finally {
      activeRequest = null;
      fields.disabled = false;
      delete dialog.dataset.connection;
    }
  });
}
