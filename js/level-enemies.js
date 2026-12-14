import { damagePlayer } from "./level-abilities.js";
import { interiorId, LEVEL_ENEMY_DAMAGE } from "../shared/level-net.js";
import { assignEnemyPursuits, createEnemyMotion, moveEnemy } from "../shared/level-enemy-motion.js";
import { elevationScale } from "../shared/level-elevation.js";
import { soften } from "./level-aim.js";

export function createLevelEnemies(onHit) {
  const enemies = createEnemyMotion();
  for (const enemy of enemies) Object.assign(enemy, { radius: 18, cooldown: 0, contacts: 0 });

  function draw(ctx, frame, enemy) {
    if (enemy.health <= 0) return;
    const x = enemy.x - frame.cameraX, y = enemy.y - frame.cameraY;
    if (x < -80 || x > frame.width + 80) return;
    const ladder = enemy.style === "ladder";
    const stepping = enemy.style === "step" || enemy.style === "stairs";
    const stride = frame.reduceMotion || !enemy.moving ? 0 : Math.sin(enemy.gait * Math.PI * 2) * 13;
    const lean = Math.abs(stride) * .12;
    const size = elevationScale(enemy.y);
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(enemy.facing * size, size);
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.fillStyle = "#05040792";
    ctx.beginPath();
    ctx.ellipse(0, 0, 24, 5, 0, 0, Math.PI * 2);
    if (enemy.grounded) ctx.fill();
    for (const offset of [-1, 1]) {
      ctx.strokeStyle = offset < 0 ? "#292728" : "#3a3634";
      ctx.lineWidth = 10;
      ctx.beginPath();
      ctx.moveTo(offset * 6, -41);
      const footX = offset * 5 + (ladder ? 0 : stride * offset);
      const lift = ladder ? 8 + stride * offset * .59 : stepping ? Math.max(0, stride * offset) : 0;
      ctx.lineTo(offset * 9 + (ladder ? 0 : stride * offset * .56), -23 - lift * .4);
      ctx.lineTo(footX, -5 - lift);
      ctx.lineTo(footX + (ladder ? 4 : 7), -4 - lift);
      ctx.stroke();
    }
    const body = ctx.createLinearGradient(-17, -70, 20, -39);
    body.addColorStop(0, "#252529");
    body.addColorStop(.7, "#524844");
    body.addColorStop(1, "#241e20");
    ctx.fillStyle = body;
    ctx.beginPath();
    ctx.moveTo(-15, -45); ctx.lineTo(-11, -74 - lean); ctx.quadraticCurveTo(1, -88, 17, -75);
    ctx.lineTo(14, -42); ctx.lineTo(3, -36); ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = "#71605a";
    ctx.lineWidth = 7;
    ctx.beginPath();
    if (ladder) {
      for (const side of [-1, 1]) {
        ctx.moveTo(side * 11, -72);
        ctx.lineTo(side * 22, -81 - side * stride * .45);
        ctx.lineTo(side * 16, -98 - side * stride * .8);
      }
    } else {
      ctx.moveTo(10, -72);
      ctx.lineTo(18, -57 + stride * .22);
      ctx.lineTo(26, -53 + stride * .18);
    }
    ctx.stroke();
    ctx.fillStyle = "#8c7366";
    ctx.beginPath();
    ctx.ellipse(10 + lean, -88, 9, 12, -.35, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#221c22";
    ctx.beginPath();
    ctx.ellipse(6 + lean, -95, 8, 5, -.23, Math.PI, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#bd8274";
    ctx.fillRect(15 + lean, -89, 3, 1.5);
    ctx.restore();
  }

  const actors = enemies.map(enemy => ({ position: enemy, draw: (ctx, frame) => draw(ctx, frame, enemy) }));

  function step(time, elapsed, player, online, doorIsUnlocked) {
    const targets = player ? [player] : [];
    const pursuit = online || !player ? null : assignEnemyPursuits(enemies, targets, doorIsUnlocked);
    for (const enemy of enemies) {
      enemy.cooldown = Math.max(0, enemy.cooldown - elapsed);
      if (enemy.health <= 0) continue;
      if (online) {
        const state = enemy.remote;
        if (!state) continue;
        enemy.x = soften(enemy.x, state.x, 15, elapsed);
        enemy.y = soften(enemy.y, state.y, 15, elapsed);
        enemy.gait = soften(enemy.gait, state.gait, 15, elapsed);
        enemy.facing = state.facing;
        enemy.style = state.style;
        enemy.grounded = state.grounded;
        enemy.moving = state.moving;
      } else moveEnemy(enemy, targets, time, elapsed, pursuit?.get(enemy.id), doorIsUnlocked);
    }
  }

  function setMotion(states, immediate) {
    for (const [id, motion] of states.entries()) {
      const enemy = enemies[id];
      const [x, y, facing, style, gait, grounded, moving, room] = motion;
      const state = { x, y, facing, style, gait, grounded, moving, interior: interiorId(room) };
      if (immediate || enemy.interior !== state.interior) Object.assign(enemy, state);
      enemy.remote = state;
    }
  }

  function collide(player, nextX, radius) {
    if (player.ability?.kind === "roll" || player.condition) return nextX;
    let x = nextX;
    const travel = Math.sign(nextX - player.x);
    for (const enemy of enemies) {
      if (enemy.health <= 0 || enemy.interior !== (player.interior || false) || Math.abs(enemy.y - player.y) > 30) continue;
      const reach = radius + enemy.radius;
      if (!player.climb && !enemy.style && Math.abs(x - enemy.x) < reach) {
        const side = Math.sign(player.x - enemy.x) || -travel || player.facing;
        if (travel !== side) x = enemy.x + reach * side;
      }
      if (Math.abs(x - enemy.x) <= reach + 12 && enemy.cooldown === 0) {
        const grapple = !player.climb && !enemy.style && enemy.contacts % 3 === 1;
        if (damagePlayer(player, grapple ? 14 : 29, grapple, "enemy")) {
          enemy.contacts++;
          enemy.cooldown = grapple ? 3.6 : 1.3;
          if (player.condition) return nextX;
        }
      }
    }
    return x;
  }

  function hitMelee(player, action) {
    const reach = action.melee === "knife" ? 79 : 119;
    const enemy = enemies.filter(target => target.health > 0 && target.interior === (player.interior || false)
      && Math.abs(target.y - player.y) < 48
      && (target.x - player.x) * player.facing >= 0 && Math.abs(target.x - player.x) <= reach)
      .sort((a, b) => Math.abs(a.x - player.x) - Math.abs(b.x - player.x))[0];
    if (enemy) onHit(enemy.id, action.melee === "knife" ? "knife" : "heavy");
  }

  function hitShot(origin, heading, interior = false) {
    const forwardX = Math.cos(heading), forwardY = Math.sin(heading);
    let nearest;
    let nearestDistance = 751;
    for (const enemy of enemies) {
      if (enemy.health <= 0 || enemy.interior !== interior) continue;
      const dx = enemy.x - origin.x;
      const distance = Math.abs(forwardX) > .001 ? dx / forwardX : Infinity;
      const hitY = origin.y + distance * forwardY;
      if (distance < 0 || distance >= nearestDistance || hitY > enemy.y || hitY < enemy.y - 108) continue;
      nearest = enemy;
      nearestDistance = distance;
    }
    if (nearest) onHit(nearest.id, "shot");
  }

  return {
    actors, step, setMotion, collide, hitMelee, hitShot,
    get active() { return enemies.some(enemy => enemy.health > 0); },
    applyHit(id, kind) { enemies[id].health = Math.max(0, enemies[id].health - LEVEL_ENEMY_DAMAGE[kind]); },
    setHealth(id, health) { if (enemies[id]) enemies[id].health = health; },
  };
}
