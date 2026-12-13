import { damagePlayer } from "./level-abilities.js";
import { LEVEL_ENEMY_DAMAGE } from "../shared/level-net.js";

export function createLevelEnemies(groundY, onHit) {
  const enemies = [
    { origin: 1025, span: 94, phase: 0 },
    { origin: 2030, span: 145, phase: 2 },
    { origin: 2950, span: 116, phase: 4 },
    { origin: 4520, span: 105, phase: 1 },
  ].map((enemy, id) => ({ ...enemy, id, x: enemy.origin, y: groundY, radius: 18, facing: 1, health: 100, cooldown: 0, contacts: 0 }));

  function draw(ctx, frame, enemy) {
    if (enemy.health <= 0) return;
    const x = enemy.x - frame.cameraX, y = enemy.y - frame.cameraY;
    if (x < -80 || x > frame.width + 80) return;
    const stride = frame.reduceMotion ? 0 : Math.sin(frame.time * 5 + enemy.phase) * 13;
    const lean = Math.abs(stride) * .12;
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(enemy.facing, 1);
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.fillStyle = "#05040792";
    ctx.beginPath();
    ctx.ellipse(0, 0, 24, 5, 0, 0, Math.PI * 2);
    ctx.fill();
    for (const offset of [-1, 1]) {
      ctx.strokeStyle = offset < 0 ? "#292728" : "#3a3634";
      ctx.lineWidth = 10;
      ctx.beginPath();
      ctx.moveTo(offset * 6, -41);
      ctx.lineTo(offset * 9 + stride * offset * .56, -23);
      ctx.lineTo(offset * 5 + stride * offset, -5);
      ctx.lineTo(offset * 5 + stride * offset + 7, -4);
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
    ctx.moveTo(10, -72); ctx.lineTo(18, -57 + stride * .22); ctx.lineTo(26, -53 + stride * .18);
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

  const actors = enemies.map(enemy => ({ draw: (ctx, frame) => draw(ctx, frame, enemy) }));

  function step(time, elapsed) {
    for (const enemy of enemies) {
      enemy.x = enemy.origin + Math.sin(time * .34 + enemy.phase) * enemy.span;
      enemy.facing = Math.cos(time * .34 + enemy.phase) >= 0 ? 1 : -1;
      enemy.cooldown = Math.max(0, enemy.cooldown - elapsed);
    }
  }

  function collide(player, nextX, radius) {
    if (player.ability?.kind === "roll" || player.condition === "dead") return nextX;
    let x = nextX;
    const travel = Math.sign(nextX - player.x);
    for (const enemy of enemies) {
      if (enemy.health <= 0 || Math.abs(enemy.y - player.y) > 49) continue;
      const reach = radius + enemy.radius;
      if (Math.abs(x - enemy.x) < reach) {
        const side = Math.sign(player.x - enemy.x) || -travel || player.facing;
        if (travel !== side) x = enemy.x + reach * side;
      }
      if (Math.abs(x - enemy.x) <= reach + 12 && enemy.cooldown === 0) {
        const grapple = enemy.contacts % 3 === 1;
        if (damagePlayer(player, grapple ? 14 : 29, grapple)) {
          enemy.contacts++;
          enemy.cooldown = grapple ? 3.6 : 1.3;
        }
      }
    }
    return x;
  }

  function hitMelee(player, action) {
    const reach = action.melee === "knife" ? 79 : 119;
    const enemy = enemies.filter(target => target.health > 0 && Math.abs(target.y - player.y) < 48
      && (target.x - player.x) * player.facing >= 0 && Math.abs(target.x - player.x) <= reach)
      .sort((a, b) => Math.abs(a.x - player.x) - Math.abs(b.x - player.x))[0];
    if (enemy) onHit(enemy.id, action.melee === "knife" ? "knife" : "heavy");
  }

  function hitShot(origin, heading) {
    const forwardX = Math.cos(heading), forwardY = Math.sin(heading);
    let nearest;
    let nearestDistance = 751;
    for (const enemy of enemies) {
      if (enemy.health <= 0) continue;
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
    actors, step, collide, hitMelee, hitShot,
    get active() { return enemies.some(enemy => enemy.health > 0); },
    applyHit(id, kind) { enemies[id].health = Math.max(0, enemies[id].health - LEVEL_ENEMY_DAMAGE[kind]); },
    setHealth(id, health) { if (enemies[id]) enemies[id].health = health; },
  };
}
