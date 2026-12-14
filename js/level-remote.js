// Jogadores remotos da fase. Cada um é simulado com as mesmas regras de movimento do jogador local
// (aceleração, derrapagem, giro do corpo, passos) a partir das entradas recebidas, e corrigido
// continuamente pela posição real. Assim a animação fica fiel e suave mesmo com pacotes espaçados.
// Eles são desenhados como "atores" da cena, por isso só aparecem dentro do cone de visão local.

import { aimDrawTime, followBody, followHeading, shotInterval, soften, worldAimHeading } from "./level-aim.js";
import { canAct, movementPace, stancePace, updateTravel, walkStrideLength } from "./level-motion.js";
import { grenadeThrow, meleeActionFor, reloadAction } from "./level-player-art.js";
import { playLevelSound } from "./level-sound.js";
import { doorAcoustics } from "./level-acoustics.js";
import { houseRooms } from "../shared/level-elevation.js";
import { interiorId, LEVEL_HELP_HEIGHT, LEVEL_HELP_RANGE } from "../shared/level-net.js";

const clamp = (value, low, high) => Math.min(high, Math.max(low, value));
// Distância máxima, em unidades da fase, em que cada som ainda é audível.
const hearing = { fire: 2700, knife: 950, soft: 560, heavy: 860, aim: 460, reload: 460 };
// Sons de porta reaproveitam os efeitos existentes: [som, velocidade, força].
const doorSounds = { select: ["aim", 1.25, .55], back: ["aim", .8, .5], open: ["heavy", .7, .55], confirm: ["heavy", .55, .85] };
const staleAfter = 7000;
const fallbackWeapon = "usp-s";
const fixedPoses = new Set(["ladder", "stairs", "stairsDown", "stepUp", "stepDown",
  "rollForward", "rollBackward", "damage", "restrained", "escape",
  "downed", "crawl", "helping", "helped", "dying"]);

export function createRemoteCrew({ playerArt, combat, grenades, groundY, listener }) {
  const members = new Map();
  let lights = [];
  let clock = 0;

  // Volume pela distância, pan pelo lado e abafamento por distância ou por paredes de permeio.
  function hear(kind, strength, rate, x, inside) {
    const me = listener();
    const sameSpace = inside === me.inside;
    const reach = hearing[kind] ?? 600;
    if (!sameSpace) {
      const sourceDoorX = houseRooms.get(inside)?.door.x;
      const { volume, pan, cutoff } = doorAcoustics(x, me.x, sourceDoorX ?? me.doorX, reach, me.doorX ?? sourceDoorX);
      if (volume >= .012) playLevelSound(kind, strength * volume, rate, { pan, cutoff });
      return;
    }
    const distance = Math.abs(x - me.x);
    if (distance >= reach) return;
    const closeness = 1 - distance / reach;
    const volume = closeness ** 1.7;
    if (volume < .012) return;
    playLevelSound(kind, strength * volume, rate, {
      pan: clamp((x - me.x) / 760, -1, 1) * .85,
      cutoff: 1800 + 16000 * closeness ** 1.5,
    });
  }

  function create({ id, name, character }) {
    const player = {
      character, x: 0, y: groundY, facing: 1, direction: 0, grounded: true, running: false, crouched: false,
      aiming: false, flashlight: false, weaponHeading: .14, aimAge: aimDrawTime, lookHeading: .14, lookTilt: .14, headPitch: 0,
      targetFacing: 1, bodyTurn: null, aimSlowdown: 0, crouchSlowdown: 0, movePenalty: 0, gait: .24,
      runBlend: 0, speed: 0, turn: null, attack: null,
      survival: { weapon: fallbackWeapon }, preparingGrenade: null, grenadeRaisedAt: null,
    };
    const remote = {
      id, name, character, inside: false, seen: false, heardAt: performance.now(), player,
      net: { at: 0, x: 0, y: groundY, speed: 0, input: 0, running: false, crouched: false, aiming: false, flashlight: false,
        weaponHeading: .14, lookHeading: .14, lookTilt: .14, targetFacing: 1, grenade: "" },
    };
    remote.actor = { position: player, draw: (ctx, frame) => draw(remote, ctx, frame),
      flashlight: frame => player.flashlight ? playerArt.flashlightBeam(player, frame.time, frame.reduceMotion) : null };
    return remote;
  }

  function draw(remote, ctx, frame) {
    const { player } = remote;
    playerArt.draw(ctx, player, frame, lights);
    const eyes = playerArt.eyes(player, frame.time, frame.reduceMotion);
    ctx.save();
    ctx.font = "13px Georgia, serif";
    ctx.textAlign = "center";
    ctx.lineJoin = "round";
    ctx.lineWidth = 3;
    ctx.strokeStyle = "rgba(6,3,6,.85)";
    ctx.fillStyle = "#e6d3c2";
    ctx.globalAlpha = .88;
    const x = eyes.x - frame.cameraX;
    const y = eyes.y - frame.cameraY - 30;
    ctx.strokeText(remote.name, x, y);
    ctx.fillText(remote.name, x, y);
    ctx.restore();
  }

  function applyState(remote, s, delay) {
    const { net, player } = remote;
    net.at = clock - delay;
    net.x = s.x;
    net.y = s.y ?? groundY;
    net.speed = s.v;
    net.input = s.i;
    net.blocked = s.b;
    net.running = s.r;
    net.crouched = s.c;
    net.aiming = s.a;
    net.flashlight = s.la === true && playerArt.supportsFlashlight(player);
    net.weaponHeading = s.wh;
    net.lookHeading = s.lh;
    net.lookTilt = s.lt;
    net.targetFacing = s.tf;
    net.facing = s.f;
    net.grenade = s.pg;
    const lastTrack = player.specialPose?.track;
    const resumingWalk = !s.pose && (lastTrack === "ladder" || lastTrack === "stepUp" || lastTrack === "stepDown");
    player.specialPose = s.pose ? { track: s.pose[0], progress: s.pose[1] } : null;
    player.grounded = s.g !== false;
    if (resumingWalk && player.grounded) player.speed = net.speed;
    player.condition = s.condition;
    player.bleedout = s.bleedout;
    const inside = interiorId(s.in);
    const changedRoom = inside !== remote.inside;
    remote.inside = inside;
    player.interior = inside;
    remote.inventory = s.inventory;
    remote.heardAt = performance.now();
    if (s.w) player.survival.weapon = s.w;
    if (!remote.seen || changedRoom) {
      remote.seen = true;
      player.x = s.x;
      player.y = net.y;
      player.facing = player.targetFacing = s.f;
      player.lookHeading = s.lh;
      player.lookTilt = s.lt;
      player.headPitch = clamp(s.lt, -.32, .29);
      player.weaponHeading = s.wh;
    }
  }

  function step(remote, delta) {
    const { player: p, net: n } = remote;
    if (fixedPoses.has(p.specialPose?.track)) {
      if (p.condition === "downed" && p.specialPose.track !== "helped") p.bleedout = Math.max(0, p.bleedout - delta);
      p.aiming = p.flashlight = p.running = p.crouched = false;
      p.attack = p.turn = p.bodyTurn = null;
      p.speed = n.speed;
      p.direction = Math.sign(n.speed);
      p.facing = p.targetFacing = n.facing;
      p.x = soften(p.x + n.speed * delta, n.x + n.speed * clamp(clock - n.at, 0, .15), 17, delta);
      p.y = soften(p.y, n.y, 17, delta);
      return;
    }
    const action = p.attack;
    const knife = action?.kind === "knife";
    const throwing = action?.kind === "throw";
    const healing = action?.kind === "heal";
    const reloading = action?.kind === "reload";
    const planted = knife || throwing;
    p.crouched = !planted && !healing && !reloading && n.crouched;
    const grenadeReady = n.grenade && !n.crouched && !action ? n.grenade : null;
    const handsOccupied = planted || healing || reloading || Boolean(grenadeReady);

    if (Boolean(grenadeReady) !== Boolean(p.preparingGrenade)) p.grenadeRaisedAt = grenadeReady ? clock : null;
    p.preparingGrenade = grenadeReady;

    const direction = planted ? 0 : n.input;
    const aimRequested = n.aiming && !p.crouched;
    const flashlightRequested = n.flashlight && !p.crouched && !aimRequested && !action && !grenadeReady;
    const raised = (aimRequested && !planted) || reloading || Boolean(grenadeReady) || flashlightRequested;
    const limit = stancePace(p, raised, p.crouched, delta);
    p.running = Boolean(direction && limit === Infinity && !action && n.running);
    if (!planted) p.targetFacing = n.targetFacing;
    const runPace = direction === p.targetFacing ? movementPace.run : movementPace.backpedal;
    const pace = Math.min(limit, p.running ? runPace : movementPace.walk);
    if (n.blocked) {
      p.speed = p.runBlend = 0;
      p.turn = null;
    } else if (planted && canAct(p)) {
      p.speed = 0;
    } else {
      updateTravel(p, direction, pace, delta);
    }

    // A simulação move o personagem; a posição recebida o puxa de volta para não haver desvio.
    p.x += p.speed * delta;
    const expected = n.x + n.speed * clamp(clock - n.at, 0, .25);
    const error = expected - p.x;
    if (Math.abs(error) > 420) p.x = expected;
    else if (canAct(p)) p.x += error * (1 - Math.exp(-delta * 9));
    p.y = Math.abs(n.y - p.y) > 180 ? n.y : soften(p.y, n.y, 15, delta);

    const distance = Math.abs(p.speed) * delta;
    p.flashlight = flashlightRequested && canAct(p);
    p.direction = p.turn?.motion ?? (distance > .001 ? Math.sign(p.speed) : direction);
    p.runBlend = soften(p.runBlend, Number(p.running), 12, delta);
    const stepLength = p.crouched ? 122 : (p.aiming || p.flashlight) ? 142
      : walkStrideLength + p.runBlend * (p.direction === p.facing ? 50 : 25);
    if (!p.turn && distance > 0) {
      const phase = p.gait + distance / stepLength;
      if (Math.floor(phase * 2) > Math.floor(p.gait * 2)) {
        const heavy = p.running && Math.abs(p.speed) > movementPace.walk * 1.15;
        const strength = p.crouched ? .62 : .74 + .26 * Math.min(1, Math.abs(p.speed) / movementPace.walk);
        hear(heavy ? "heavy" : "soft", strength, Math.floor(phase * 2) % 2 === 0 ? .97 : 1.035, p.x, remote.inside);
      }
      p.gait = phase % 1;
    }

    p.lookHeading = followHeading(p.lookHeading, n.lookHeading, delta);
    p.lookTilt = followHeading(p.lookTilt, n.lookTilt, delta);
    p.headPitch = clamp(p.lookTilt, -.32, .29);
    followBody(p, delta);

    const wantsAim = aimRequested && !handsOccupied && canAct(p);
    if (wantsAim !== p.aiming) {
      if (wantsAim) {
        p.aimAge = 0;
        p.weaponHeading = worldAimHeading(.92, p.facing);
        hear("aim", 1, 1, p.x, remote.inside);
      }
      p.aiming = wantsAim;
    }
    if (p.aiming) {
      const settle = Math.max(0, aimDrawTime - p.aimAge);
      p.aimAge = Math.min(aimDrawTime, p.aimAge + delta);
      if (settle < delta) p.weaponHeading = followHeading(p.weaponHeading, n.weaponHeading, delta - settle);
    } else if (p.flashlight) p.weaponHeading = followHeading(p.weaponHeading, n.weaponHeading, delta);

    if (action) {
      const previous = action.age;
      action.age += delta;
      if (knife && previous < action.cue && action.age >= action.cue) hear("knife", 1, 1, p.x, remote.inside);
      if (throwing && previous < action.cue && action.age >= action.cue) {
        grenades.throwGrenade(action.type, playerArt.itemImage(action.type), action.plan, action.indoors);
      }
      if (reloading) {
        if (previous < .26 && action.age >= .26) hear("reload", .74, .84, p.x, remote.inside);
        if (previous < .68 && action.age >= .68) hear("reload", 1, 1.16, p.x, remote.inside);
        if (previous < .84 && action.age >= .84) hear("reload", .64, 1.4, p.x, remote.inside);
      }
      if (action.age >= action.duration) p.attack = null;
    }
  }

  function event(id, e, delay) {
    const remote = members.get(id);
    if (!remote?.seen) return;
    const p = remote.player;
    switch (e.e) {
      case "fire": {
        const inside = interiorId(e.in ?? remote.inside);
        combat.fire({ x: e.ox, y: e.oy }, e.dir, inside ? p.y : groundY, e.hd, inside);
        p.attack = { kind: "fire", age: 0, duration: shotInterval, heading: e.hd };
        hear("fire", 1, 1, e.ox, inside);
        break;
      }
      case "knife": {
        if (e.melee) p.survival.melee = e.melee;
        if (canAct(p)) {
          p.targetFacing = p.facing = e.f;
          p.bodyTurn = null;
          p.speed = 0;
        }
        const ground = e.ground === true && playerArt.supportsGroundMelee(p);
        const meleeAction = meleeActionFor(p.survival.melee, ground);
        p.attack = { kind: "knife", age: Math.min(delay, meleeAction.cue - .001), melee: p.survival.melee,
          ground, ...meleeAction };
        break;
      }
      case "reload":
        if (remote.net.crouched) break;
        p.attack = { kind: "reload", age: 0, ...reloadAction };
        break;
      case "heal":
        p.attack = { kind: "heal", age: 0, duration: 1.08, cue: .66, item: { type: e.item } };
        break;
      case "throw":
        if (remote.net.crouched || e.cr) break;
        if (canAct(p)) {
          p.targetFacing = p.facing = e.f;
          p.bodyTurn = null;
        }
        p.preparingGrenade = null;
        p.attack = {
          kind: "throw", age: Math.min(delay, grenadeThrow.cue - .001), ...grenadeThrow,
          raisedFor: e.rf, travel: e.tr, type: e.gt, indoors: interiorId(e.in ?? remote.inside),
          plan: { origin: { x: e.plan.ox, y: e.plan.oy }, landingX: e.plan.lx, floor: e.plan.fl, arc: e.plan.arc, duration: e.plan.du },
        };
        break;
      case "door": {
        const [kind, rate, strength] = doorSounds[e.s] ?? doorSounds.back;
        hear(kind, strength, rate, e.x, false);
        break;
      }
    }
  }

  return {
    add(info) {
      if (!info?.id) return;
      members.set(info.id, create({ id: info.id, name: info.name || "Aliado", character: info.character ?? "dante" }));
    },
    remove(id) {
      const name = members.get(id)?.name;
      members.delete(id);
      return name;
    },
    clear() { members.clear(); },
    nameOf: id => members.get(id)?.name,
    state(id, s, delay) {
      const remote = members.get(id);
      if (remote) applyState(remote, s, delay);
    },
    event,
    update(delta, time) {
      clock = time;
      for (const remote of members.values()) if (remote.seen) step(remote, delta);
    },
    setLights(next) { lights = next; },
    // Atores visíveis para quem está no mesmo ambiente (fora ou dentro do prédio).
    visible(inside) {
      const limit = performance.now() - staleAfter;
      return [...members.values()].filter(remote => remote.seen && remote.inside === inside && remote.heardAt > limit)
        .map(remote => remote.actor);
    },
    voiceTargets() {
      // A conexão de voz é independente dos pacotes de posição e da visibilidade do ator.
      return [...members.values()].filter(remote => remote.seen)
        .map(remote => ({ id: remote.id, name: remote.name, character: remote.character, x: remote.player.x,
          inside: remote.inside, doorX: houseRooms.get(remote.inside)?.door.x }));
    },
    inventoryTargets() {
      const limit = performance.now() - staleAfter;
      return [...members.values()].filter(remote => remote.heardAt > limit)
        .map(({ id, name, inventory }) => ({ id, name, inventory }));
    },
    nearestDowned(player, inside) {
      let nearest = null;
      let distance = LEVEL_HELP_RANGE;
      const limit = performance.now() - staleAfter;
      for (const remote of members.values()) {
        const ally = remote.player;
        if (!remote.seen || remote.inside !== inside || remote.heardAt <= limit || ally.condition !== "downed"
          || !ally.bleedout || ally.specialPose?.track === "helped" || Math.abs(ally.y - player.y) > LEVEL_HELP_HEIGHT) continue;
        const gap = Math.abs(ally.x - player.x);
        if (gap > distance) continue;
        nearest = remote;
        distance = gap;
      }
      return nearest;
    },
    get active() { return members.size > 0; },
  };
}
