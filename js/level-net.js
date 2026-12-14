// Camada de rede da fase: entra na partida da sala, envia o estado do jogador local, entrega os
// pacotes dos outros jogadores e mantém um relógio comum (clima, trovões e vento iguais para todos).
// Fora de uma sala (por exemplo, abrindo level-1.html direto), devolve uma versão sem rede.

const clamp = (value, low, high) => Math.min(high, Math.max(low, value));
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const STATE_INTERVAL = 50;
const HEARTBEAT = 250;

// A fase roda dentro de um iframe da página principal, que mantém a conexão com o servidor.
export function openLevelSession() {
  try {
    const embedded = window.parent !== window && new URLSearchParams(location.search).has("embedded");
    const rooms = embedded ? window.parent.SCRooms : window.SCRooms;
    const room = rooms?.room;
    if (!rooms?.connected || !room) return null;
    const slot = room.players.findIndex(player => player.id === rooms.playerId);
    const me = room.players[slot];
    if (!me?.inGame) return null;
    return { rooms, me, slot };
  } catch {
    return null;
  }
}

const offline = {
  online: false,
  begin() {},
  end() {},
  event() {},
  enemyHit() {},
  async help() { return false; },
  async transfer() { return false; },
  world() {},
  seconds: now => now / 1000,
};

export function createLevelNet(session, handlers) {
  if (!session) return offline;
  const { rooms } = session;
  const localWorld = new Set();
  const knownWorld = new Set();
  let begun = false;
  let joined = false;
  let joining = false;
  let offsetMs = 0;
  let timeline = null;
  let timer = null;
  let lastBody = "";
  let lastSentAt = 0;

  const serverNow = () => Date.now() + offsetMs;
  const delayOf = packet => (packet.t ? clamp((serverNow() - packet.t) / 1000, 0, .35) : 0);
  const seconds = now => (timeline ? (timeline.value + now - timeline.at) / 1000 : now / 1000);

  function tick(force = false) {
    if (!joined) return;
    const state = handlers.capture();
    const body = JSON.stringify(state);
    const now = performance.now();
    if (!force && body === lastBody && now - lastSentAt < HEARTBEAT) return;
    lastBody = body;
    lastSentAt = now;
    rooms.sendGame({ k: "s", ...state });
  }

  function receive(packet) {
    if (!joined || packet.id === rooms.playerId) return;
    switch (packet.k) {
      case "join":
        handlers.member({ id: packet.id, name: packet.name, character: packet.character }, true);
        if (packet.state) handlers.state(packet.id, packet.state, 0);
        break;
      case "leave":
        handlers.leave(packet.id);
        break;
      case "s":
        handlers.state(packet.id, packet, delayOf(packet));
        break;
      case "e":
        handlers.event(packet.id, packet, delayOf(packet));
        break;
      case "w":
        knownWorld.add(packet.key);
        handlers.world(packet.key);
        break;
      case "enemy":
        handlers.enemy(packet.enemy, packet.health);
        break;
      case "enemies":
        handlers.enemyMotion(packet.motion, false);
        break;
      case "revive":
        handlers.revive(packet.x);
        break;
      case "inventory":
        handlers.inventory(packet.inventory, packet);
        break;
    }
  }

  const onGame = ({ detail }) => {
    try { receive(detail); } catch (error) { console.error(error); }
  };
  const onAccepted = () => {
    // A conexão caiu e voltou: o servidor tirou este jogador da fase e precisa recebê-lo de novo.
    if (!begun) return;
    joined = false;
    join();
  };

  async function join() {
    if (joining) return;
    joining = true;
    try {
      let snapshot;
      for (let attempt = 0; attempt < 8 && begun; attempt++) {
        try {
          offsetMs = await rooms.clockOffset();
          snapshot = await rooms.action("level-join");
          break;
        } catch {
          await sleep(700 + attempt * 350);
        }
      }
      if (!snapshot || !begun) return;
      // Todos medem o tempo da fase a partir do mesmo instante do servidor.
      timeline = { value: serverNow() - snapshot.startedAt, at: performance.now() };
      handlers.reset();
      knownWorld.clear();
      for (const member of snapshot.members) {
        handlers.member(member);
        if (member.state) handlers.state(member.id, member.state, 0);
      }
      for (const key of Object.keys(snapshot.world)) {
        knownWorld.add(key);
        handlers.world(key);
      }
      snapshot.enemies?.forEach((health, id) => handlers.enemy(id, health));
      if (snapshot.enemyMotion) handlers.enemyMotion(snapshot.enemyMotion, true);
      if (snapshot.inventory) handlers.inventory(snapshot.inventory);
      joined = true;
      // Objetivos que este jogador concluiu enquanto estava fora do ar chegam a todos.
      for (const key of localWorld) {
        if (!knownWorld.has(key)) rooms.sendGame({ k: "w", key, value: true });
      }
      tick(true);
    } finally {
      joining = false;
    }
  }

  return {
    online: true,
    seconds,
    begin() {
      if (begun) return;
      begun = true;
      rooms.events.addEventListener("game", onGame);
      rooms.events.addEventListener("accepted", onAccepted);
      timer = setInterval(() => tick(), STATE_INTERVAL);
      join();
    },
    end() {
      if (!begun) return;
      begun = false;
      clearInterval(timer);
      rooms.events.removeEventListener("game", onGame);
      rooms.events.removeEventListener("accepted", onAccepted);
      if (joined) rooms.action("level-leave").catch(() => {});
      joined = false;
      handlers.reset();
    },
    // Ação pontual (tiro, golpe, granada...). O estado mais recente segue antes, na mesma conexão.
    event(payload) {
      if (!joined) return;
      tick(true);
      rooms.sendGame({ k: "e", ...payload });
    },
    enemyHit(enemy, kind) {
      if (!joined) return;
      tick(true);
      rooms.sendGame({ k: "hit", enemy, kind });
    },
    async help(target) {
      if (!joined) return false;
      tick(true);
      try { return await rooms.action("level-help", { target }); }
      catch { return false; }
    },
    async transfer(target, item, version) {
      if (!joined) return false;
      tick(true);
      return rooms.action("level-transfer", { target, item, version });
    },
    // Estado do mundo que vale para todos: portas destrancadas, objetivos concluídos.
    world(key) {
      localWorld.add(key);
      if (joined) rooms.sendGame({ k: "w", key, value: true });
    },
  };
}
