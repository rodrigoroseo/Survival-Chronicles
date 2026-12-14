import { createCipheriv, createDecipheriv, createHmac, randomBytes, randomInt, randomUUID, timingSafeEqual } from "node:crypto";
import { performance } from "node:perf_hooks";
import { WebSocket, WebSocketServer } from "ws";
import { ROOM_ALPHABET, normalizeRoomCode, PLAYER_LIMIT, FIRST_STAGE } from "../shared/rooms.js";
import { doorUnlockKey, interiorId, LEVEL_BASE_Y, LEVEL_ENEMY_COUNT, LEVEL_ENEMY_DAMAGE, LEVEL_POSES,
  LEVEL_WORLD_KEYS } from "../shared/level-net.js";
import { LEVEL_BLEEDOUT_SECONDS, LEVEL_HELP_HEIGHT, LEVEL_HELP_RANGE, LEVEL_HELP_SECONDS } from "../shared/level-net.js";
import { assignEnemyPursuits, createEnemyMotion, enemyMotionSnapshot, moveEnemy } from "../shared/level-enemy-motion.js";
import { inventoryCatalog, isUsableItem } from "../shared/starting-kit.js";
import { openingMapSeconds, perspectiveSeconds, skipMajority, videoSeconds } from "../shared/cinematic.js";
import { createLevelInventory, transferInventory, updateLevelInventory } from "./level-inventory.js";

const FIREARMS = new Set(Object.keys(inventoryCatalog).filter(id => inventoryCatalog[id].firearm));
const HEALING_ITEMS = new Set(Object.keys(inventoryCatalog).filter(id => isUsableItem(inventoryCatalog[id])));
const MELEE = new Set(Object.keys(inventoryCatalog).filter(id => inventoryCatalog[id].slot === "melee"));
const GRENADES = new Set(Object.keys(inventoryCatalog).filter(id => inventoryCatalog[id].slot === "grenade"));
const DOOR_SOUNDS = new Set(["back", "open", "confirm", "select"]);
const GAME_BUCKET = { capacity: 120, refill: 90 };
const VOICE_BUCKET = { capacity: 160, refill: 80 };
const VOICE_SIGNALS = new Set(["offer", "answer", "ice"]);

const number = (value, min, max, fallback = 0) =>
  typeof value === "number" && Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : fallback;
const side = (value) => (typeof value === "number" && value < 0 ? -1 : 1);

// O servidor nunca confia no formato recebido: cada campo é limitado antes de ser repassado.
function cleanState(data) {
  const crouched = data.c === true;
  return {
    x: number(data.x, -400, 60000), v: number(data.v, -900, 900), i: Math.sign(number(data.i, -1, 1)),
    y: number(data.y, 0, LEVEL_BASE_Y, LEVEL_BASE_Y), g: data.g !== false, b: data.b === true,
    r: data.r === true, c: crouched, a: data.a === true, la: !crouched && data.a !== true && data.la === true,
    wh: number(data.wh, -7, 7), lh: number(data.lh, -7, 7), lt: number(data.lt, -7, 7),
    tf: side(data.tf), f: side(data.f), in: interiorId(data.in),
    pg: !crouched && GRENADES.has(data.pg) ? data.pg : "", w: FIREARMS.has(data.w) ? data.w : "usp-s",
    pose: LEVEL_POSES.has(data.pose?.[0]) ? [data.pose[0], number(data.pose[1], 0, 1)] : null,
    condition: ["downed", "dying", "dead"].includes(data.condition) ? data.condition : null,
    bleedout: number(data.bleedout, 0, LEVEL_BLEEDOUT_SECONDS),
  };
}

function cleanEvent(data, lastState) {
  const f = side(data.f);
  const indoors = interiorId(data.in ?? lastState?.in);
  switch (data.e) {
    case "fire":
      return { e: "fire", f, ox: number(data.ox, -400, 60000), oy: number(data.oy, -2000, 4000),
        dir: number(data.dir, -7, 7), hd: number(data.hd, -7, 7), in: indoors };
    case "knife":
      return { e: "knife", f, melee: MELEE.has(data.melee) ? data.melee : undefined, ground: data.ground === true };
    case "reload":
      return lastState?.c ? null : { e: data.e, f };
    case "heal":
      return { e: "heal", f, item: HEALING_ITEMS.has(data.item) ? data.item : "green-herb" };
    case "throw": {
      if (lastState?.c || data.cr === true) return null;
      const plan = data.plan && typeof data.plan === "object" ? data.plan : {};
      return { e: "throw", f, gt: GRENADES.has(data.gt) ? data.gt : "frag-grenade",
        rf: number(data.rf, 0, 4), tr: number(data.tr, -900, 900), in: indoors,
        plan: { ox: number(plan.ox, -400, 60000), oy: number(plan.oy, -2000, 4000), lx: number(plan.lx, -400, 60000),
          fl: number(plan.fl, -2000, 4000), arc: number(plan.arc, 0, 400), du: number(plan.du, .1, 4, 1) } };
    }
    case "door":
      return DOOR_SOUNDS.has(data.s) ? { e: "door", s: data.s, x: number(data.x, -400, 60000) } : null;
    default:
      return null;
  }
}

const RECONNECT_WINDOW = 30_000;
const PING_INTERVAL = 4_000;
const GAME_CHARACTERS = ["dante", "elisa", "marcos", "julia"];
const QUEUE_WINDOW = 120_000;
const CINEMATIC_LOAD_WINDOW = 180_000;
const CINEMATIC_LEAD = 2600;
const SKIP_LEAD = 1100;
const VOTE_OPEN_MS = openingMapSeconds * 1000;
const VOTE_CLOSE_MS = (openingMapSeconds + videoSeconds * 2 + perspectiveSeconds) * 1000;
const DEFERRED = Symbol("waiting for admission");
const BROWSER_COOKIE = "sc_room_browser";

class RoomError extends Error {
  constructor(code, message) {
    super(message);
    this.code = code;
  }
}

function text(value, max, field) {
  const cleaned = typeof value === "string" && value.length <= max * 4
    ? value.normalize("NFC").replace(/\s+/gu, " ").trim()
    : "";
  if (!cleaned || cleaned.length > max || /[\p{Cc}\u202A-\u202E\u2066-\u2069]/u.test(cleaned)) {
    throw new RoomError("INVALID", `Preencha ${field} com até ${max} caracteres.`);
  }
  return cleaned;
}

function send(socket, packet) {
  if (socket?.readyState === WebSocket.OPEN) socket.send(JSON.stringify(packet));
}

function roster(room) {
  return [...room.players.values()].map(({ id, name, character, ready, ping, socket, inGame, voice }) => ({
    id, name, character, ready, ping, online: Boolean(socket), inGame,
    voice: voice ?? { speaking: false, radio: false },
  }));
}

function inProgress(room) {
  return [...room.players.values()].some((player) => player.inGame);
}

function roomState(room, player) {
  const round = room.cinematic;
  const players = roster(room);
  const total = players.filter(member => member.inGame).length;
  return {
    code: room.code, name: room.name, host: room.host, players, inProgress: total > 0,
    cinematic: round ? {
      id: round.id, startAt: round.startAt, loaded: round.ready.size,
      total,
      vote: { count: round.votes.size, required: skipMajority(total), mine: round.votes.has(player.id), passed: round.skip,
        ready: round.levelReady.size, levelAt: round.levelAt },
    } : null,
    settings: { public: room.public, password: Boolean(room.password), waitlist: room.waitlist },
    queue: room.host === player.id ? [...room.queue.values()].map(({ id, name, socket }) => ({ id, name, ping: socket.rtt })) : [],
  };
}

function broadcast(room, packet, except) {
  for (const { socket } of room.players.values()) {
    if (socket !== except) send(socket, packet);
  }
}

export function attachRooms(server) {
  const rooms = new Map();
  const wss = new WebSocketServer({ noServer: true, maxPayload: 65536 });
  const secret = randomBytes(32);
  const passwordKey = randomBytes(32);
  const sign = (type, value) => createHmac("sha256", secret).update(type + ":" + value).digest("hex");
  let directoryTimer;

  function encryptRoomPassword(code, value, hash) {
    const iv = randomBytes(12);
    const cipher = createCipheriv("aes-256-gcm", passwordKey, iv);
    cipher.setAAD(Buffer.from(code));
    const encrypted = Buffer.concat([cipher.update(value, "utf8"), cipher.final()]);
    return { hash, iv, encrypted, tag: cipher.getAuthTag() };
  }

  function readRoomPassword(room) {
    if (!room.password) return "";
    const { iv, encrypted, tag } = room.password;
    const decipher = createDecipheriv("aes-256-gcm", passwordKey, iv);
    decipher.setAAD(Buffer.from(room.code));
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(encrypted), decipher.final()]).toString("utf8");
  }

  wss.on("headers", (headers, request) => {
    if (request.roomBrowserCookie) {
      headers.push(`Set-Cookie: ${BROWSER_COOKIE}=${request.roomBrowserCookie}; Path=/; HttpOnly; SameSite=Strict; Max-Age=31536000`);
    }
  });

  server.on("upgrade", (request, socket, head) => {
    if (request.url?.split("?")[0] !== "/ws/rooms") return;
    socket.on("error", () => socket.destroy());
    const header = request.headers.origin || "";
    const origin = URL.canParse(header) ? new URL(header) : null;
    if (!origin || !["http:", "https:"].includes(origin.protocol) || origin.host.toLowerCase() !== request.headers.host?.toLowerCase()) {
      socket.end("HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n");
      return;
    }
    const cookie = request.headers.cookie?.split(";").map((part) => part.trim())
      .find((part) => part.startsWith(BROWSER_COOKIE + "="))?.slice(BROWSER_COOKIE.length + 1);
    const match = /^([0-9a-f-]{36})\.([0-9a-f]{64})$/.exec(cookie || "");
    const valid = match && timingSafeEqual(Buffer.from(match[2]), Buffer.from(sign("browser", match[1])));
    const browserId = valid ? match[1] : randomUUID();
    if (!valid) request.roomBrowserCookie = browserId + "." + sign("browser", browserId);
    wss.handleUpgrade(request, socket, head, (peer) => {
      peer.browserId = browserId;
      wss.emit("connection", peer);
    });
  });

  function newRoom(name) {
    let code;
    do {
      const raw = Array.from({ length: 8 }, () => ROOM_ALPHABET[randomInt(ROOM_ALPHABET.length)]).join("");
      code = normalizeRoomCode(raw);
    } while (rooms.has(code));
    const room = {
      code, name, host: null, players: new Map(), chat: [], nextMessage: 0,
      public: false, password: null, waitlist: false, queue: new Map(), banned: new Set(),
    };
    rooms.set(code, room);
    return room;
  }

  function lookup(code) {
    const room = rooms.get(normalizeRoomCode(code));
    if (!room) throw new RoomError("ROOM_MISSING", "Sala não encontrada. Confira o código.");
    return room;
  }

  function publish(room, except) {
    for (const player of room.players.values()) {
      if (player.socket !== except) send(player.socket, { type: "room", room: roomState(room, player) });
    }
    if (room.public) scheduleDirectory();
  }

  function cancelCinematic(room) {
    const round = room.cinematic;
    if (!round || round.startAt) return;
    clearTimeout(round.deadline);
    room.cinematic = null;
    room.game = null;
    for (const member of room.players.values()) member.inGame = false;
    broadcast(room, { type: "notice", message: "O carregamento de uma das cutscenes expirou. A sala pode tentar novamente." });
    publish(room);
  }

  function reconcileCinematic(room) {
    const round = room.cinematic;
    if (!round) return;
    const members = [...room.players.values()].filter(member => member.inGame);
    if (!members.length) {
      clearTimeout(round.deadline);
      room.cinematic = null;
      return;
    }
    if (!round.startAt && members.every(member => member.socket && round.ready.has(member.id))) {
      clearTimeout(round.deadline);
      round.startAt = Date.now() + CINEMATIC_LEAD;
    }
    if (voteIsOpen(round) && round.votes.size >= skipMajority(members.length)) round.skip = true;
    if (round.skip && !round.levelAt && members.every(member => member.socket && round.levelReady.has(member.id))) {
      round.levelAt = Date.now() + SKIP_LEAD;
    }
  }

  function voteIsOpen(round) {
    if (!round.startAt || round.skip) return false;
    const elapsed = Date.now() - round.startAt;
    return elapsed >= VOTE_OPEN_MS && elapsed < VOTE_CLOSE_MS;
  }

  function removeCinematicMember(room, id) {
    const round = room.cinematic;
    round?.ready.delete(id);
    round?.votes.delete(id);
    round?.levelReady.delete(id);
    reconcileCinematic(room);
  }

  function roomListing(room, socket) {
    const hostPing = room.players.get(room.host)?.ping;
    return {
      name: room.name, stage: FIRST_STAGE, count: room.players.size, inProgress: inProgress(room),
      password: Boolean(room.password), waitlist: room.waitlist,
      ping: hostPing == null || socket.rtt === null ? null : hostPing + socket.rtt,
    };
  }

  function directoryFor(socket) {
    const entries = [...rooms.values()].filter((room) => room.public)
      .map((room) => ({ code: room.code, ...roomListing(room, socket) }));
    send(socket, { type: "directory", rooms: entries });
  }

  function scheduleDirectory() {
    if (directoryTimer) return;
    directoryTimer = setTimeout(() => {
      directoryTimer = null;
      for (const socket of wss.clients) if (socket.watching) directoryFor(socket);
    }, 120);
  }

  function replyError(socket, id, error) {
    send(socket, { type: "reply", id, error: { code: error.code, message: error.message } });
  }

  function unqueue(candidate) {
    clearTimeout(candidate.expiry);
    candidate.room.queue.delete(candidate.id);
    candidate.socket.candidate = null;
  }

  function rejectCandidate(candidate, code, message) {
    unqueue(candidate);
    replyError(candidate.socket, candidate.requestId, new RoomError(code, message));
  }

  function promote(room, player) {
    room.host = player.id;
    send(player.socket, { type: "notice", message: "Você agora é o líder da sala." });
  }

  function remove(room, player) {
    clearTimeout(player.expiry);
    leaveGame(room, player);
    room.players.delete(player.id);
    settleGame(room);
    removeCinematicMember(room, player.id);
    if (!room.players.size) {
      rooms.delete(room.code);
      for (const candidate of room.queue.values()) rejectCandidate(candidate, "ROOM_MISSING", "A sala foi encerrada.");
      if (room.public) scheduleDirectory();
      return;
    }
    if (player.id === room.host) {
      const remaining = [...room.players.values()];
      promote(room, remaining.find((member) => member.socket) || remaining[0]);
    }
    publish(room);
  }

  function ping(socket) {
    socket.probeAt = performance.now();
    socket.ping();
  }

  /* ---------- Partida em andamento (fase compartilhada) ---------- */
  // room.game existe enquanto a sala estiver em partida. Guarda o relógio da fase, quem está dentro
  // dela e o estado de mundo (portas, objetivos), para quem entrar ou reconectar depois.
  function gamecast(room, packet, exceptId) {
    const game = room.game;
    if (!game) return;
    const text = JSON.stringify(packet);
    for (const id of game.members.keys()) {
      if (id === exceptId) continue;
      const peer = room.players.get(id)?.socket;
      if (peer?.readyState === WebSocket.OPEN) peer.send(text);
    }
  }

  function leaveGame(room, player) {
    if (!room.game?.members.delete(player.id)) return;
    gamecast(room, { type: "game", k: "leave", id: player.id });
  }

  function settleGame(room) {
    if (!inProgress(room)) room.game = null;
  }

  function relayGame(socket, data) {
    const membership = socket.membership;
    if (!membership) return;
    const { room, player } = membership;
    const game = room.game;
    if (!game || !player.inGame || !game.members.has(player.id)) return;
    const now = performance.now();
    const bucket = (socket.gameBucket ??= { tokens: GAME_BUCKET.capacity, at: now });
    bucket.tokens = Math.min(GAME_BUCKET.capacity, bucket.tokens + (now - bucket.at) / 1000 * GAME_BUCKET.refill);
    bucket.at = now;
    if (bucket.tokens < 1) return;
    bucket.tokens--;
    switch (data.k) {
      case "s": {
        const state = cleanState(data);
        const member = game.members.get(player.id);
        updateLevelInventory(member.inventory, data.inventory, data.iv);
        state.inventory = member.inventory.items.map(({ type, column, row, width, height }) => ({ type, column, row, width, height }));
        member.state = state;
        member.seenAt = now;
        gamecast(room, { type: "game", k: "s", id: player.id, t: Date.now(), ...state }, player.id);
        break;
      }
      case "e": {
        const event = cleanEvent(data, game.members.get(player.id).state);
        if (event) gamecast(room, { type: "game", k: "e", id: player.id, t: Date.now(), ...event }, player.id);
        break;
      }
      case "w":
        if (!LEVEL_WORLD_KEYS.has(data.key) || data.value !== true || game.world[data.key]) break;
        game.world[data.key] = true;
        gamecast(room, { type: "game", k: "w", key: data.key, value: true, id: player.id }, player.id);
        break;
      case "hit": {
        const state = game.members.get(player.id).state;
        if (!state || !Number.isInteger(data.enemy) || data.enemy < 0 || data.enemy >= LEVEL_ENEMY_COUNT
          || !Object.hasOwn(LEVEL_ENEMY_DAMAGE, data.kind)) break;
        const enemy = game.enemyMotion[data.enemy];
        if (enemy.health <= 0 || enemy.interior !== state.in) break;
        enemy.health = Math.max(0, enemy.health - LEVEL_ENEMY_DAMAGE[data.kind]);
        gamecast(room, { type: "game", k: "enemy", enemy: data.enemy, health: enemy.health });
        break;
      }
    }
  }

  function relayVoice(socket, data) {
    const membership = socket.membership;
    if (!membership) return;
    const { room, player } = membership;
    const now = performance.now();
    const bucket = (socket.voiceBucket ??= { tokens: VOICE_BUCKET.capacity, at: now });
    bucket.tokens = Math.min(VOICE_BUCKET.capacity, bucket.tokens + (now - bucket.at) / 1000 * VOICE_BUCKET.refill);
    bucket.at = now;
    if (bucket.tokens < 1) return;
    bucket.tokens--;
    if (data.k === "sig") {
      if (!VOICE_SIGNALS.has(data.kind) || typeof data.to !== "string") return;
      const target = room.players.get(data.to);
      if (!target || target === player || target.socket?.readyState !== WebSocket.OPEN) return;
      if (data.payload !== null && typeof data.payload !== "object") return;
      const encoded = JSON.stringify({ type: "voice", k: "sig", from: player.id, kind: data.kind, payload: data.payload });
      if (encoded.length <= 32768) target.socket.send(encoded);
      return;
    }
    if (data.k === "tx") {
      const speaking = data.speaking === true;
      const radio = data.radio === true;
      player.voice = { speaking, radio };
      broadcast(room, { type: "voice", k: "tx", id: player.id, speaking, radio }, socket);
    }
  }

  function bind(socket, room, player) {
    clearTimeout(player.expiry);
    player.socket = socket;
    player.ping = socket.rtt;
    socket.membership = { room, player };
    reconcileCinematic(room);
    if (socket.probeAt === undefined) ping(socket);
    publish(room, socket);
    return { playerId: player.id, token: player.token, room: roomState(room, player), chat: room.chat };
  }

  function checkAdmission(socket, room) {
    if (room.banned.has(socket.browserId)) throw new RoomError("BANNED", "Você foi banido desta sala.");
    if (room.players.size >= PLAYER_LIMIT) throw new RoomError("ROOM_FULL", "A sala já tem quatro jogadores.");
    if (inProgress(room)) throw new RoomError("ROOM_STARTED", "A partida já começou.");
  }

  function reserved(room, player, character) {
    return [...room.players.values()].some((other) => other !== player && other.ready && other.character === character);
  }

  function add(socket, room, name) {
    checkAdmission(socket, room);
    const player = {
      id: randomUUID(), token: randomUUID(), browserId: socket.browserId, name,
      character: GAME_CHARACTERS.find((id) => !reserved(room, null, id)),
      ready: false, inGame: false, lastChat: -Infinity, voice: { speaking: false, radio: false },
    };
    room.players.set(player.id, player);
    room.host ??= player.id;
    return bind(socket, room, player);
  }

  function dispatch(socket, { action, data, id }) {
    const membership = socket.membership;
    const fields = data && typeof data === "object" ? data : {};
    if (action === "clock") return { serverTime: Date.now() };
    if (action === "watch-public") {
      socket.watching = true;
      directoryFor(socket);
      return;
    }
    if (action === "preview-room") return roomListing(lookup(fields.code), socket);
    if (action === "cancel-join") {
      const candidate = socket.candidate;
      if (candidate) {
        rejectCandidate(candidate, "CANCELED", "Pedido cancelado.");
        publish(candidate.room);
      }
      return;
    }
    if (["create", "join", "resume"].includes(action)) {
      if (membership) throw new RoomError("ALREADY_JOINED", "Saia da sala atual antes de entrar em outra.");
      if (socket.candidate) throw new RoomError("ALREADY_QUEUED", "Você já está na lista de espera.");
      if (action === "resume") {
        const room = lookup(fields.code);
        const player = room.players.get(fields.playerId);
        if (!player || player.token !== fields.token) throw new RoomError("ROOM_MISSING", "Sua sessão nessa sala expirou.");
        if (player.socket) throw new RoomError("SESSION_ACTIVE", "Esta sessão está em uso em outra aba.");
        return bind(socket, room, player);
      }
      const name = text(fields.playerName, 24, "o nome do jogador");
      const room = action === "create" ? newRoom(text(fields.roomName, 40, "o nome da sala")) : lookup(fields.code);
      checkAdmission(socket, room);
      if (room.password) {
        if (typeof fields.password !== "string" || fields.password.length > 64 || !fields.password) {
          throw new RoomError("PASSWORD_REQUIRED", "Esta sala exige uma senha.");
        }
        const hash = sign(room.code, fields.password);
        if (!timingSafeEqual(Buffer.from(hash), Buffer.from(room.password.hash))) {
          throw new RoomError("WRONG_PASSWORD", "Senha incorreta. Tente novamente.");
        }
      }
      if (room.waitlist) {
        if (room.queue.size >= 24) throw new RoomError("QUEUE_FULL", "A lista de espera está cheia.");
        const candidate = { id: randomUUID(), name, socket, room, requestId: id };
        candidate.expiry = setTimeout(() => {
          rejectCandidate(candidate, "QUEUE_TIMEOUT", "O líder não respondeu ao pedido a tempo.");
          publish(room);
        }, QUEUE_WINDOW);
        room.queue.set(candidate.id, candidate);
        socket.candidate = candidate;
        send(socket, { type: "waiting", id });
        publish(room);
        return DEFERRED;
      }
      return add(socket, room, name);
    }
    if (!membership) throw new RoomError("NOT_JOINED", "Entre em uma sala primeiro.");
    const { room, player } = membership;
    if (["settings", "room-secret", "moderate", "admission", "start"].includes(action) && room.host !== player.id) {
      throw new RoomError("HOST_ONLY", "Apenas o líder pode executar esta ação.");
    }

    switch (action) {
      case "leave":
        socket.membership = null;
        remove(room, player);
        break;
      case "character":
        if (!GAME_CHARACTERS.includes(fields.character)) throw new RoomError("INVALID", "Personagem inválido.");
        if (player.character === fields.character) break;
        if (inProgress(room)) throw new RoomError("ROOM_STARTED", "A partida já começou.");
        if (reserved(room, player, fields.character)) throw new RoomError("CHARACTER_TAKEN", "Este personagem já foi selecionado por outro jogador.");
        player.character = fields.character;
        player.ready = false;
        publish(room);
        break;
      case "ready":
        if (inProgress(room)) throw new RoomError("ROOM_STARTED", "A partida já começou.");
        if (typeof fields.ready !== "boolean") throw new RoomError("INVALID", "Estado de prontidão inválido.");
        if (fields.ready && reserved(room, player, player.character)) {
          throw new RoomError("CHARACTER_TAKEN", "Este personagem já foi selecionado por outro jogador.");
        }
        player.ready = fields.ready;
        publish(room);
        break;
      case "chat": {
        const message = text(fields.message, 250, "a mensagem");
        const now = performance.now();
        if (now - player.lastChat < 350) throw new RoomError("RATE_LIMIT", "Aguarde um momento para enviar outra mensagem.");
        player.lastChat = now;
        const entry = { id: ++room.nextMessage, playerId: player.id, name: player.name, message };
        room.chat.push(entry);
        if (room.chat.length > 60) room.chat.shift();
        broadcast(room, { type: "chat", entry });
        break;
      }
      case "room-secret":
        return { password: readRoomPassword(room) };
      case "settings": {
        if (fields.readPassword === true) return { password: readRoomPassword(room) };
        if ([fields.public, fields.waitlist, fields.locked].some((value) => typeof value !== "boolean")) {
          throw new RoomError("INVALID", "Configurações inválidas.");
        }
        let password = fields.locked ? room.password : null;
        if (fields.locked && (fields.password || !password)) {
          if (typeof fields.password !== "string" || !fields.password.trim() || fields.password.length > 64) {
            throw new RoomError("PASSWORD_REQUIRED", "Digite uma senha de até 64 caracteres.");
          }
          const hash = sign(room.code, fields.password);
          if (hash !== password?.hash) password = encryptRoomPassword(room.code, fields.password, hash);
        }
        if (password !== room.password) {
          for (const candidate of room.queue.values()) rejectCandidate(candidate, "PASSWORD_CHANGED", "A senha da sala mudou. Envie um novo pedido.");
        }
        room.password = password;
        room.public = fields.public;
        room.waitlist = fields.waitlist;
        publish(room);
        scheduleDirectory();
        break;
      }
      case "moderate": {
        const target = room.players.get(fields.playerId);
        if (!target || target === player) throw new RoomError("INVALID", "Jogador indisponível para esta ação.");
        if (fields.operation === "promote") {
          if (!target.socket) throw new RoomError("INVALID", "O jogador precisa estar conectado para assumir a liderança.");
          promote(room, target);
          publish(room);
          break;
        }
        const ban = fields.operation === "ban";
        if (!ban && fields.operation !== "kick") throw new RoomError("INVALID", "Ação inválida.");
        if (ban) {
          room.banned.add(target.browserId);
          for (const candidate of room.queue.values()) {
            if (candidate.socket.browserId === target.browserId) rejectCandidate(candidate, "BANNED", "Você foi banido desta sala.");
          }
        }
        if (target.socket) {
          target.socket.membership = null;
          send(target.socket, { type: "removed", message: ban ? "Você foi banido desta sala." : "Você foi removido da sala pelo líder." });
        }
        remove(room, target);
        break;
      }
      case "admission": {
        const candidate = room.queue.get(fields.candidateId);
        if (!candidate || candidate.socket.readyState !== WebSocket.OPEN) throw new RoomError("INVALID", "O pedido já saiu da lista.");
        if (fields.accept === true) {
          checkAdmission(candidate.socket, room);
          unqueue(candidate);
          send(candidate.socket, { type: "reply", id: candidate.requestId, data: add(candidate.socket, room, candidate.name) });
        } else if (fields.accept === false) {
          rejectCandidate(candidate, "DECLINED", "O líder recusou seu pedido de entrada.");
          publish(room);
        }
        break;
      }
      case "return":
        if (player.inGame) {
          player.inGame = false;
          leaveGame(room, player);
          settleGame(room);
          removeCinematicMember(room, player.id);
          publish(room);
        }
        break;
      case "cinematic-ready":
      case "cinematic-level-ready":
      case "cinematic-vote": {
        const round = room.cinematic;
        if (!round || fields.roundId !== round.id || !player.inGame) {
          throw new RoomError("INVALID_ROUND", "Este carregamento não pertence à partida atual.");
        }
        if (action === "cinematic-vote") {
          if (!voteIsOpen(round) || typeof fields.vote !== "boolean") {
            throw new RoomError("VOTE_CLOSED", "A votação para pular a cutscene não está aberta.");
          }
          if (round.votes.has(player.id) === fields.vote) break;
          if (fields.vote) round.votes.add(player.id);
          else round.votes.delete(player.id);
        } else {
          const ready = action === "cinematic-ready" ? round.ready : round.levelReady;
          if (ready.has(player.id)) break;
          ready.add(player.id);
        }
        reconcileCinematic(room);
        publish(room);
        break;
      }
      case "level-join": {
        if (!player.inGame) throw new RoomError("INVALID", "A partida ainda não começou para você.");
        const round = room.cinematic;
        if (round?.skip && (!round.levelAt || Date.now() < round.levelAt)) {
          throw new RoomError("LEVEL_WAITING", "Aguarde o carregamento dos outros jogadores.");
        }
        const game = (room.game ??= { startedAt: round?.levelAt ?? Date.now(), members: new Map(), world: {},
          enemyMotion: createEnemyMotion(), inventories: new Map() });
        const state = game.members.get(player.id)?.state ?? null;
        const inventory = game.inventories.get(player.id) ?? createLevelInventory(player.character);
        game.inventories.set(player.id, inventory);
        game.members.set(player.id, { state, inventory, seenAt: performance.now() });
        gamecast(room, { type: "game", k: "join", id: player.id, name: player.name, character: player.character,
          t: Date.now(), state }, player.id);
        return {
          startedAt: game.startedAt, serverNow: Date.now(), world: game.world, inventory,
          enemies: game.enemyMotion.map(enemy => enemy.health),
          enemyMotion: enemyMotionSnapshot(game.enemyMotion),
          members: [...game.members].filter(([id]) => id !== player.id).map(([id, member]) => {
            const other = room.players.get(id);
            return { id, name: other?.name ?? "", character: other?.character, state: member.state };
          }),
        };
      }
      case "level-leave":
        leaveGame(room, player);
        break;
      case "level-transfer": {
        const from = room.game?.members.get(player.id);
        const to = room.game?.members.get(fields.target);
        const target = room.players.get(fields.target);
        if (!player.inGame || !from || !to || from === to || target?.socket?.readyState !== WebSocket.OPEN) {
          throw new RoomError("TRANSFER_UNAVAILABLE", "O aliado não está mais disponível.");
        }
        if (from.inventory.version !== fields.version) throw new RoomError("TRANSFER_CHANGED", "A maleta mudou. Tente novamente.");
        const { error, refundedRounds } = transferInventory(from.inventory, to.inventory, fields.item);
        if (error) throw new RoomError("TRANSFER_UNAVAILABLE", error === "full"
          ? "A maleta do aliado está sem espaço para esse item." : "Esse item não está mais na sua maleta.");
        send(socket, { type: "game", k: "inventory", inventory: from.inventory, item: fields.item, delta: -1, refundedRounds, name: target.name });
        send(target.socket, { type: "game", k: "inventory", inventory: to.inventory, item: fields.item, delta: 1, name: player.name });
        return true;
      }
      case "level-help": {
        const game = room.game;
        const helper = game?.members.get(player.id);
        const target = game?.members.get(fields.target);
        const targetSocket = room.players.get(fields.target)?.socket;
        const a = helper?.state, b = target?.state;
        const now = Date.now();
        if (!player.inGame || !a || !b || a.condition || !a.g || b.condition !== "downed" || b.bleedout <= 0
          || a.in !== b.in || Math.abs(a.x - b.x) > LEVEL_HELP_RANGE || Math.abs(a.y - b.y) > LEVEL_HELP_HEIGHT
          || (target.helpUntil ?? 0) > now || (helper.helpUntil ?? 0) > now || targetSocket?.readyState !== WebSocket.OPEN) {
          throw new RoomError("HELP_UNAVAILABLE", "O aliado não está mais disponível para resgate.");
        }
        target.helpUntil = helper.helpUntil = now + LEVEL_HELP_SECONDS * 1000;
        send(targetSocket, { type: "game", k: "revive", id: player.id, x: a.x });
        return true;
      }
      case "start": {
        if (inProgress(room)) throw new RoomError("ROOM_STARTED", "A partida já começou.");
        const guests = [...room.players.values()].filter((member) => member !== player);
        if (guests.some((member) => !member.ready || !member.socket)) {
          throw new RoomError("WAITING", "Aguarde os outros jogadores ficarem prontos.");
        }
        const characters = [...room.players.values()].map((member) => member.character);
        if (new Set(characters).size !== characters.length) throw new RoomError("CHARACTER_TAKEN", "Escolham personagens diferentes antes de iniciar.");
        for (const candidate of room.queue.values()) rejectCandidate(candidate, "ROOM_STARTED", "A partida começou antes da aprovação.");
        room.cinematic = { id: randomUUID(), startAt: null, ready: new Set(), votes: new Set(),
          levelReady: new Set(), skip: false, levelAt: null,
          deadline: setTimeout(() => cancelCinematic(room), CINEMATIC_LOAD_WINDOW) };
        room.game = null;
        room.cinematic.deadline.unref();
        for (const member of room.players.values()) {
          member.ready = false;
          member.inGame = true;
        }
        publish(room);
        break;
      }
      default:
        throw new RoomError("INVALID", "Ação inválida.");
    }
  }

  wss.on("connection", (socket) => {
    socket.rtt = null;
    socket.on("error", () => socket.terminate());
    socket.on("pong", () => {
      if (socket.probeAt === undefined) return;
      const rtt = Math.round(performance.now() - socket.probeAt);
      const changed = socket.rtt !== rtt;
      socket.rtt = rtt;
      socket.probeAt = undefined;
      const membership = socket.membership;
      if (membership && membership.player.ping !== rtt) {
        membership.player.ping = rtt;
        publish(membership.room);
      }
      if (changed && socket.candidate) publish(socket.candidate.room);
      if (changed && socket.watching) directoryFor(socket);
    });
    let rateWindow = performance.now();
    let count = 0;
    socket.on("message", (raw, binary) => {
      if (binary) return;
      let request;
      try { request = JSON.parse(raw); } catch { request = null; }
      // Tráfego da fase (estado e eventos dos jogadores) tem limite próprio, bem mais alto.
      if (request && typeof request === "object" && request.id === undefined && request.g && typeof request.g === "object") {
        relayGame(socket, request.g);
        return;
      }
      if (request && typeof request === "object" && request.id === undefined && request.v && typeof request.v === "object") {
        relayVoice(socket, request.v);
        return;
      }
      const now = performance.now();
      if (now - rateWindow >= 10_000) {
        rateWindow = now;
        count = 0;
      }
      if (++count > 80) {
        socket.close(1008, "Muitas mensagens");
        return;
      }
      if (!Number.isSafeInteger(request?.id)) return;
      try {
        const data = dispatch(socket, request);
        if (data !== DEFERRED) send(socket, { type: "reply", id: request.id, data });
      } catch (error) {
        if (!(error instanceof RoomError)) console.error(error);
        const response = error instanceof RoomError ? { code: error.code, message: error.message }
          : { code: "SERVER", message: "O servidor não conseguiu concluir a ação." };
        send(socket, { type: "reply", id: request.id, error: response });
      }
    });
    socket.on("close", () => {
      if (socket.candidate) {
        const candidate = socket.candidate;
        unqueue(candidate);
        publish(candidate.room);
      }
      if (!socket.membership) return;
      const { room, player } = socket.membership;
      player.socket = null;
      player.ping = null;
      player.ready = false;
      if (player.voice?.speaking || player.voice?.radio) {
        player.voice = { speaking: false, radio: false };
        broadcast(room, { type: "voice", k: "tx", id: player.id, speaking: false, radio: false }, socket);
      }
      leaveGame(room, player);
      const round = room.cinematic;
      if (round && !round.startAt) round.ready.delete(player.id);
      if (round && !round.levelAt) round.levelReady.delete(player.id);
      player.expiry = setTimeout(() => remove(room, player), RECONNECT_WINDOW);
      publish(room);
    });
    ping(socket);
  });

  let previousEnemyTick = performance.now();
  const enemyUpdates = setInterval(() => {
    const now = performance.now();
    const elapsed = Math.min(.15, (now - previousEnemyTick) / 1000);
    previousEnemyTick = now;
    for (const room of rooms.values()) {
      const game = room.game;
      if (!game?.members.size || !game.enemyMotion.some(enemy => enemy.health > 0)) continue;
      const targets = [...game.members.values()].filter(({ state, seenAt }) => state && now - seenAt < 2000)
        .map(({ state }) => ({ ...state, grounded: state.g, interior: state.in }));
      const doorIsUnlocked = id => game.world[doorUnlockKey(id)] === true;
      const pursuit = assignEnemyPursuits(game.enemyMotion, targets, doorIsUnlocked);
      const time = (Date.now() - game.startedAt) / 1000;
      for (const enemy of game.enemyMotion) {
        if (enemy.health > 0) moveEnemy(enemy, targets, time, elapsed, pursuit.get(enemy.id), doorIsUnlocked);
      }
      gamecast(room, { type: "game", k: "enemies", motion: enemyMotionSnapshot(game.enemyMotion) });
    }
  }, 85);
  enemyUpdates.unref();
  const heartbeat = setInterval(() => {
    for (const socket of wss.clients) {
      if (socket.readyState !== WebSocket.OPEN) continue;
      if (socket.probeAt === undefined) ping(socket);
      else if (performance.now() - socket.probeAt > PING_INTERVAL * 2) socket.terminate();
    }
  }, PING_INTERVAL);
  heartbeat.unref();
  wss.once("close", () => {
    clearInterval(heartbeat);
    clearInterval(enemyUpdates);
  });
  return wss;
}
