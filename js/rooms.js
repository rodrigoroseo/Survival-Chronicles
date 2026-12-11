import { normalizeRoomCode } from "../shared/rooms.js";

const sessionKey = "sc_room_session";
const events = new EventTarget();
const waiting = new Map();
let socket;
let opening;
let nextId = 0;
let credentials;
let room = null;
let chat = [];
let connected = false;
let recovering = false;
let watchingPublic = false;
let directory = [];

try {
  const saved = JSON.parse(sessionStorage.getItem(sessionKey));
  if (normalizeRoomCode(saved?.code) && typeof saved.playerId === "string" && typeof saved.token === "string") credentials = saved;
} catch {}

const change = () => events.dispatchEvent(new Event("change"));
const connectionError = () => new Error("Não foi possível falar com o servidor. Tente novamente.");

function save(next) {
  credentials = next;
  try {
    if (next) sessionStorage.setItem(sessionKey, JSON.stringify(next));
    else sessionStorage.removeItem(sessionKey);
  } catch {}
}

function receive(event) {
  const packet = JSON.parse(event.data);
  switch (packet.type) {
    case "waiting": {
      const pending = waiting.get(packet.id);
      if (pending) {
        clearTimeout(pending.timer);
        pending.onWaiting?.();
      }
      break;
    }
    case "reply": {
      const pending = waiting.get(packet.id);
      if (!pending) return;
      clearTimeout(pending.timer);
      waiting.delete(packet.id);
      if (packet.error) pending.reject(Object.assign(new Error(packet.error.message), { code: packet.error.code }));
      else pending.resolve(packet.data);
      break;
    }
    case "room":
      if (credentials?.code === packet.room.code) {
        room = packet.room;
        change();
      }
      break;
    case "chat":
      if (!connected) return;
      chat.push(packet.entry);
      if (chat.length > 60) chat.shift();
      events.dispatchEvent(new CustomEvent("chat", { detail: packet.entry }));
      break;
    case "notice":
      events.dispatchEvent(new CustomEvent("notice", { detail: packet.message }));
      break;
    case "removed":
      clearMembership();
      events.dispatchEvent(new CustomEvent("lost", { detail: packet.message }));
      break;
    case "directory":
      directory = packet.rooms;
      events.dispatchEvent(new Event("directory"));
      break;
    case "game":
      events.dispatchEvent(new CustomEvent("game", { detail: packet }));
      break;
    case "voice":
      events.dispatchEvent(new CustomEvent("voice", { detail: packet }));
      break;
  }
}

function subscribe(peer) {
  peer.send(JSON.stringify({ id: ++nextId, action: "watch-public" }));
}

function open() {
  if (socket?.readyState === WebSocket.OPEN) return Promise.resolve(socket);
  if (opening) return opening;
  if (socket?.readyState === WebSocket.CLOSING) return Promise.reject(connectionError());
  const url = new URL("/ws/rooms", location.href);
  url.protocol = url.protocol === "https:" ? "wss:" : "ws:";
  const peer = new WebSocket(url);
  socket = peer;
  opening = new Promise((resolve, reject) => {
    const timer = setTimeout(() => peer.close(), 6500);
    peer.addEventListener("open", () => {
      clearTimeout(timer);
      opening = null;
      if (watchingPublic) subscribe(peer);
      resolve(peer);
    }, { once: true });
    peer.addEventListener("close", () => {
      clearTimeout(timer);
      opening = null;
      socket = null;
      reject(connectionError());
      for (const pending of waiting.values()) {
        clearTimeout(pending.timer);
        pending.reject(connectionError());
      }
      waiting.clear();
      if (watchingPublic) {
        directory = [];
        events.dispatchEvent(new Event("directory"));
        setTimeout(() => open().catch(() => {}), 2500);
      }
      if (!credentials) return;
      connected = false;
      change();
      restore();
    }, { once: true });
    peer.addEventListener("message", receive);
  });
  return opening;
}

async function request(action, data, onWaiting) {
  const peer = await open();
  if (peer.readyState !== WebSocket.OPEN) throw connectionError();
  const id = ++nextId;
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      waiting.delete(id);
      reject(connectionError());
      // Uma ação pode ter chegado ao servidor mesmo sem resposta. A queda libera ou permite retomar a vaga.
      if (action !== "preview-room") peer.close();
    }, 6500);
    waiting.set(id, { resolve, reject, timer, onWaiting });
    peer.send(JSON.stringify({ id, action, data }));
  });
}

function accept(state) {
  save({ code: state.room.code, playerId: state.playerId, token: state.token });
  room = state.room;
  chat = state.chat;
  connected = true;
  change();
  // A fase usa este aviso para se reapresentar ao servidor depois de uma reconexão.
  events.dispatchEvent(new Event("accepted"));
}

async function restore() {
  if (!credentials || recovering) return;
  const session = credentials;
  recovering = true;
  let detail = "A conexão caiu e a vaga na sala expirou.";
  try {
    const deadline = Date.now() + 25_000;
    do {
      try {
        const state = await request("resume", session);
        if (credentials === session) accept(state);
        return;
      } catch (error) {
        if (credentials !== session) return;
        if (error.code === "ROOM_MISSING") {
          detail = error.message;
          break;
        }
        if (error.code === "SESSION_ACTIVE") detail = error.message;
      }
      await new Promise((resolve) => setTimeout(resolve, 850));
    } while (credentials === session && Date.now() < deadline);
    if (credentials === session) {
      clearMembership();
      events.dispatchEvent(new CustomEvent("lost", { detail }));
    }
  } finally {
    recovering = false;
  }
}

function clearMembership() {
  save();
  room = null;
  chat = [];
  connected = false;
  change();
}

async function leave() {
  const hadSession = Boolean(credentials);
  clearMembership();
  if (hadSession && socket?.readyState === WebSocket.OPEN) {
    try { await request("leave"); } catch {}
  }
}

window.SCRooms = {
  events,
  get hasSession() { return Boolean(credentials); },
  get playerId() { return credentials?.playerId; },
  get connected() { return connected; },
  get room() { return room; },
  get chat() { return chat; },
  get directory() { return directory; },
  restore,
  leave,
  preview(code) { return request("preview-room", { code }); },
  async clockOffset() {
    let best;
    for (let sample = 0; sample < 3; sample++) {
      const sent = Date.now();
      const { serverTime } = await request("clock");
      const received = Date.now();
      const trip = received - sent;
      if (!best || trip < best.trip) best = { trip, offset: serverTime - (sent + received) / 2 };
    }
    return best.offset;
  },
  async enter(action, data, onWaiting) {
    accept(await request(action, data, onWaiting));
  },
  cancelJoin() {
    if (socket?.readyState === WebSocket.OPEN) request("cancel-join").catch(() => {});
  },
  watchPublic() {
    watchingPublic = true;
    if (socket?.readyState === WebSocket.OPEN) subscribe(socket);
    else open().catch(() => {});
  },
  action(action, data) {
    if (!connected) return Promise.reject(connectionError());
    return request(action, data);
  },
  // Tráfego da fase: sem resposta e sem fila. Retorna falso se a conexão não estiver aberta.
  sendGame(payload) {
    if (!connected || socket?.readyState !== WebSocket.OPEN) return false;
    socket.send(JSON.stringify({ g: payload }));
    return true;
  },
  // Sinalização WebRTC e estado de transmissão de voz (PTT / rádio).
  sendVoice(payload) {
    if (!connected || socket?.readyState !== WebSocket.OPEN) return false;
    socket.send(JSON.stringify({ v: payload }));
    return true;
  },
};
