import { PLAYER_LIMIT, pingLevel } from "../shared/rooms.js";
import { addRoomOptions } from "./lobby-room-options.js";
import { rememberLobbyCaseSize } from "./inventory-size.js";
import "./cutscene-scenes.js";
import "./lobby-inventory.js";

const rooms = window.parent !== window ? window.parent.SCRooms : null;
if (rooms) initializeLobby();
else location.replace("index.html#lobby");

function initializeLobby() {
  const screen = document.getElementById("lobby-screen");
  const inventory = document.getElementById("inventory-case");
  const reservedNotice = document.getElementById("character-reserved");
  const bodyArt = document.getElementById("character-body");
  const characterName = document.getElementById("character-name");
  const characterRole = document.getElementById("character-role");
  const portraits = [...document.querySelectorAll(".portrait")];
  const previous = document.getElementById("previous-character");
  const next = document.getElementById("next-character");
  const characters = window.SCCutscene;
  const start = document.getElementById("start-game");
  const ready = document.getElementById("ready");
  const roomName = document.getElementById("lobby-room-name");
  const roomStatus = document.getElementById("room-status");
  const roomCode = document.getElementById("room-code");
  const copy = document.getElementById("copy-code");
  const revealCode = document.getElementById("reveal-code");
  const codeFeedback = document.getElementById("code-feedback");
  const players = document.getElementById("room-players");
  const playersHeading = document.getElementById("players-heading");
  const playerTemplate = document.getElementById("room-player");
  const vacancyTemplate = document.getElementById("room-vacancy");
  const rows = new Map();
  const waitlist = document.getElementById("lobby-waitlist");
  const queue = document.getElementById("waitlist-entries");
  const queueCount = document.getElementById("waitlist-count");
  const queueRows = new Map();
  const moderation = document.getElementById("moderation-dialog");
  const chat = document.getElementById("messages");
  const chatForm = document.getElementById("chat-form");
  const messageField = document.getElementById("chat-message");
  const sendButton = chatForm.querySelector("button");
  let selected;
  let histories;
  let blockedCharacters = new Set();
  let moderationChoice;
  let lastActionError = "";
  let submittingChat = false;
  let currentCode;
  let codeVisible = false;

  function fitLobby() {
    const viewport = document.documentElement;
    const scale = Math.min(1, viewport.clientWidth / screen.scrollWidth, viewport.clientHeight / screen.scrollHeight);
    screen.style.setProperty("--lobby-scale", scale);
    if (!window.frameElement?.hidden) rememberLobbyCaseSize(inventory, scale);
  }

  function displayCharacter(id) {
    if (selected === id) return;
    selected = id;
    const character = characters[id];
    bodyArt.src = `src/lobby/${id}-body.png`;
    bodyArt.alt = character.name + " de corpo inteiro";
    characterName.textContent = character.name;
    characterRole.textContent = character.role;
    inventory.dataset.character = id;
    window.SCLobbyInventory.select(id);
    for (const portrait of portraits) portrait.setAttribute("aria-pressed", String(portrait.dataset.character === id));
  }

  function renderPlayers(room, isHost) {
    const roster = room?.players || [];
    const ids = new Set(roster.map((player) => player.id));
    for (const [id, row] of rows) {
      if (ids.has(id)) continue;
      row.remove();
      rows.delete(id);
    }
    for (const player of roster) {
      let row = rows.get(player.id);
      if (!row) {
        row = playerTemplate.content.firstElementChild.cloneNode(true);
        row.dataset.playerId = player.id;
        rows.set(player.id, row);
        players.insertBefore(row, players.querySelector(".empty-slot"));
      }
      const image = row.querySelector("img");
      const src = `src/lobby/${player.character}-face.png`;
      if (image.getAttribute("src") !== src) image.src = src;
      const label = row.querySelector("strong");
      label.textContent = player.name;
      label.title = player.name;
      const taken = !player.ready && !room.inProgress && roster.some((member) => member.ready && member.character === player.character);
      row.querySelector(".player-label > span").textContent = !player.online ? "Reconectando…"
        : characters[player.character].name + (player.ready ? " · Pronto" : taken ? " · Ocupado" : "");
      row.classList.toggle("player-ready", player.ready);
      row.classList.toggle("player-character-conflict", taken);
      row.classList.toggle("player-offline", !player.online);
      row.querySelector(".host-badge").hidden = room.host !== player.id;
      row.querySelector(".player-moderation").hidden = player.id === rooms.playerId;
      for (const button of row.querySelectorAll("[data-moderation]")) {
        button.disabled = !isHost || !rooms.connected || (button.dataset.moderation === "promote" && !player.online);
      }
      const gauge = row.querySelector(".player-ping");
      const ping = player.ping;
      const latency = ping === null ? (player.online ? "Medindo ping…" : "Sem conexão") : `${ping} ms`;
      gauge.dataset.level = pingLevel(ping);
      gauge.setAttribute("aria-label", player.name + " · " + latency);
      gauge.querySelector(".ping-tooltip").textContent = latency;
    }
    const count = players.querySelectorAll(".empty-slot").length;
    const vacancies = PLAYER_LIMIT - roster.length;
    for (let i = count; i < vacancies; i++) players.append(vacancyTemplate.content.cloneNode(true));
    for (let i = count; i > vacancies; i--) players.lastElementChild.remove();
    playersHeading.textContent = `Jogadores na sala (${roster.length}/${PLAYER_LIMIT})`;
  }

  function renderQueue(room, isHost) {
    const entries = room?.queue || [];
    waitlist.hidden = !isHost || (!room.settings.waitlist && !entries.length);
    queueCount.textContent = entries.length || "";
    const ids = new Set(entries.map(({ id }) => id));
    for (const [id, row] of queueRows) {
      if (ids.has(id)) continue;
      row.remove();
      queueRows.delete(id);
    }
    for (const { id, name, ping } of entries) {
      let row = queueRows.get(id);
      if (!row) {
        row = document.createElement("li");
        row.dataset.candidateId = id;
        row.innerHTML = '<strong></strong><span class="waitlist-ping"></span><button type="button" data-admit="yes" aria-label="Aceitar pedido" title="Aceitar pedido">✓</button><button type="button" data-admit="no" aria-label="Recusar pedido" title="Recusar pedido">×</button>';
        row.querySelector("strong").textContent = name;
        row.querySelector("strong").title = name;
        queueRows.set(id, row);
        queue.append(row);
      }
      row.querySelector(".waitlist-ping").textContent = ping === null ? "…" : `${ping} ms`;
      row.querySelector('[data-admit="yes"]').disabled = !rooms.connected || room.players.length >= PLAYER_LIMIT || room.inProgress;
    }
    queue.classList.toggle("waitlist-empty", !entries.length);
  }

  function updateStatus() {
    const status = !rooms.connected ? "Reconectando à sala…"
      : lastActionError || (rooms.room?.inProgress ? "Aguardando o retorno dos jogadores à sala…" : "Aguardando os jogadores se prepararem…");
    if (roomStatus.textContent !== status) roomStatus.textContent = status;
  }

  function renderRoomCode(code) {
    if (code !== currentCode) {
      currentCode = code;
      codeVisible = false;
      codeFeedback.textContent = "";
    }
    roomCode.textContent = code ? (codeVisible ? code : "••••-••••") : "—";
    copy.disabled = revealCode.disabled = !code;
    revealCode.setAttribute("aria-pressed", String(codeVisible));
    revealCode.title = codeVisible ? "Ocultar código da sala" : "Mostrar código da sala";
  }

  function render() {
    const room = rooms.room;
    const self = room?.players.find((player) => player.id === rooms.playerId);
    const isHost = room?.host === rooms.playerId && Boolean(self);
    const waiting = room?.players.some((player) => player !== self && (!player.ready || !player.online));
    const inProgress = Boolean(room?.inProgress);
    const active = rooms.connected && !inProgress;
    blockedCharacters = new Set(room?.players.filter((player) => player !== self && player.ready).map((player) => player.character));
    roomName.textContent = room?.name || "Sala de espera";
    roomName.title = room?.name || "";
    renderRoomCode(room?.code);
    displayCharacter(self?.character || "dante");
    const blocked = blockedCharacters.has(selected);
    bodyArt.classList.toggle("unavailable-character", blocked);
    inventory.classList.toggle("unavailable-character", blocked);
    inventory.inert = blocked;
    reservedNotice.hidden = !blocked;
    for (const portrait of portraits) {
      const taken = blockedCharacters.has(portrait.dataset.character);
      portrait.disabled = !active || taken;
      portrait.classList.toggle("unavailable-character", taken);
      portrait.title = taken ? "Selecionado por outro jogador" : "";
    }
    previous.disabled = next.disabled = !active;
    ready.disabled = !active || (blocked && !self?.ready);
    ready.title = blocked ? "Escolha outro personagem." : isHost ? "Reserve seu personagem para a partida." : "";
    messageField.disabled = !rooms.connected;
    sendButton.disabled = submittingChat || !rooms.connected;
    start.disabled = !active || !isHost || Boolean(waiting) || blocked;
    start.title = !isHost ? "O líder inicia o jogo." : inProgress ? "A partida está em andamento."
      : blocked ? "Escolha um personagem disponível." : waiting ? "Aguarde os outros jogadores ficarem prontos." : "";
    ready.setAttribute("aria-pressed", String(Boolean(self?.ready)));
    updateStatus();
    renderPlayers(room, isHost);
    renderQueue(room, isHost);
    if (histories !== rooms.chat) {
      histories = rooms.chat;
      renderMessages();
    }
  }

  async function action(type, data) {
    lastActionError = "";
    updateStatus();
    try {
      await rooms.action(type, data);
      return true;
    } catch (error) {
      lastActionError = error.message;
      updateStatus();
      return false;
    }
  }

  function stepCharacter(delta) {
    const index = portraits.findIndex((portrait) => portrait.dataset.character === selected);
    const options = portraits.map((_, offset) => portraits[(index + delta * (offset + 1) + portraits.length) % portraits.length]);
    const nextPortrait = options.find((portrait) => !blockedCharacters.has(portrait.dataset.character));
    if (nextPortrait) action("character", { character: nextPortrait.dataset.character });
  }

  for (const portrait of portraits) {
    portrait.addEventListener("click", () => action("character", { character: portrait.dataset.character }));
  }
  previous.addEventListener("click", () => stepCharacter(-1));
  next.addEventListener("click", () => stepCharacter(1));
  ready.addEventListener("click", () => action("ready", { ready: ready.getAttribute("aria-pressed") !== "true" }));
  start.addEventListener("click", () => action("start"));

  players.addEventListener("click", (event) => {
    const button = event.target.closest("[data-moderation]");
    if (!button || button.disabled) return;
    const playerId = button.closest("[data-player-id]").dataset.playerId;
    const target = rooms.room?.players.find((player) => player.id === playerId);
    if (!target) return;
    const operation = button.dataset.moderation;
    moderationChoice = { operation, playerId };
    document.getElementById("moderation-heading").textContent = button.getAttribute("aria-label");
    document.getElementById("moderation-message").textContent = {
      promote: `${target.name} vai assumir os controles da sala.`,
      kick: `${target.name} vai voltar à tela inicial.`,
      ban: `${target.name} será removido e terá a entrada bloqueada nesta sala.`,
    }[operation];
    moderation.returnValue = "";
    moderation.showModal();
  });
  moderation.addEventListener("close", () => {
    if (moderation.returnValue === "confirm" && moderationChoice) action("moderate", moderationChoice);
    moderationChoice = null;
  });
  queue.addEventListener("click", (event) => {
    const button = event.target.closest("[data-admit]");
    if (!button || button.disabled) return;
    action("admission", { candidateId: button.closest("[data-candidate-id]").dataset.candidateId, accept: button.dataset.admit === "yes" });
  });

  revealCode.addEventListener("click", () => {
    codeVisible = !codeVisible;
    renderRoomCode(currentCode);
  });

  copy.addEventListener("click", async () => {
    const code = currentCode;
    if (!code) return;
    try {
      await navigator.clipboard.writeText(code);
    } catch {
      // Clipboard API may be unavailable over HTTP on another device in the LAN.
      const scratch = document.createElement("textarea");
      scratch.className = "room-code-clipboard";
      scratch.value = code;
      scratch.readOnly = true;
      scratch.tabIndex = -1;
      document.body.append(scratch);
      let copied = false;
      try {
        scratch.focus({ preventScroll: true });
        scratch.select();
        copied = document.execCommand("copy");
      } catch {
        copied = false;
      } finally {
        scratch.remove();
        copy.focus({ preventScroll: true });
      }
      if (!copied) {
        codeFeedback.textContent = "Revele o código para copiá-lo manualmente.";
        return;
      }
    }
    if (code === currentCode) codeFeedback.textContent = "Código copiado.";
  });

  function messageLine(entry) {
    const line = document.createElement("li");
    const name = document.createElement("strong");
    name.textContent = entry.name;
    line.append(name, ": " + entry.message);
    return line;
  }

  function renderMessages() {
    chat.replaceChildren(...rooms.chat.map(messageLine));
    chat.scrollTop = chat.scrollHeight;
  }

  function appendMessage({ detail }) {
    const follow = detail.playerId === rooms.playerId || chat.scrollHeight - chat.scrollTop - chat.clientHeight < 24;
    chat.append(messageLine(detail));
    if (chat.childElementCount > rooms.chat.length) chat.firstElementChild.remove();
    if (follow) chat.scrollTop = chat.scrollHeight;
  }

  messageField.addEventListener("pointerdown", () => messageField.classList.add("chat-pointer-focus"));
  messageField.addEventListener("blur", () => messageField.classList.remove("chat-pointer-focus"));
  chatForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    const draft = messageField.value;
    if (!draft.trim() || submittingChat) return;
    submittingChat = true;
    sendButton.disabled = true;
    const sent = await action("chat", { message: draft });
    if (sent && messageField.value === draft) messageField.value = "";
    submittingChat = false;
    sendButton.disabled = !rooms.connected;
  });

  const details = document.getElementById("lobby-dialog");
  document.getElementById("stage-details").addEventListener("click", () => {
    document.getElementById("dialog-title").textContent = "Fase 1: Village Survivors";
    document.getElementById("dialog-description").textContent = "A pequena vila foi tomada por criaturas. Sobreviva até o helicóptero chegar e encontre um caminho seguro para o ponto de extração.";
    details.showModal();
  });
  const leave = document.getElementById("leave-lobby-dialog");
  document.getElementById("back-to-title").addEventListener("click", () => {
    if (leave.open) return;
    leave.returnValue = "";
    leave.showModal();
  });
  leave.addEventListener("close", () => {
    if (leave.returnValue === "exit") window.SCSession.goBack();
  });

  const listeners = new AbortController();
  addRoomOptions(rooms, listeners.signal);
  window.SCVoice?.ensureMicPermission();
  rooms.events.addEventListener("change", render, { signal: listeners.signal });
  rooms.events.addEventListener("chat", appendMessage, { signal: listeners.signal });
  window.addEventListener("pagehide", () => listeners.abort(), { once: true });
  window.addEventListener("resize", fitLobby);
  new ResizeObserver(fitLobby).observe(screen);
  render();
  fitLobby();
  Promise.allSettled([...screen.querySelectorAll("img")].map(image => image.decode()))
    .then(() => {
      fitLobby();
      window.SCSession.stageReady("lobby");
    });
}
