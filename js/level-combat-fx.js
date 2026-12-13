import { shotTravel } from "./level-aim.js";

const tau = Math.PI * 2;

export function createLevelCombatFX() {
  let shots = [];

  function fire(origin, direction, floor, weaponAngle = direction, indoors = false) {
    const dx = Math.cos(direction);
    const dy = Math.sin(direction);
    const travel = shotTravel(origin.y, direction, floor);
    const sparks = Array.from({ length: 7 }, () => ({
      speed: 27 + Math.random() * 94,
      angle: -Math.random() * Math.PI,
    }));
    shots.push({ ...origin, dx, dy, travel, flashAngle: weaponAngle, sparks, age: 0, indoors });
  }

  function step(delta) {
    shots = shots.filter(shot => shot.age < .46);
    for (const shot of shots) shot.age += delta;
  }

  function draw(ctx, frame) {
    for (const { x, y, dx, dy, travel, flashAngle, age, sparks, indoors } of shots) {
      if (indoors !== Boolean(frame.indoors)) continue;
      const originX = x - frame.cameraX;
      const originY = y - frame.cameraY;
      const angle = Math.atan2(dy, dx);
      ctx.save();
      ctx.translate(originX, originY);
      ctx.rotate(flashAngle);
      if (age < .105) {
        const strength = 1 - age / .105;
        const radius = frame.reduceMotion ? 21 : 46;
        const light = ctx.createRadialGradient(0, 0, 1, 0, 0, radius);
        light.addColorStop(0, `rgba(255,237,201,${strength * .61})`);
        light.addColorStop(.28, `rgba(253,159,78,${strength * .27})`);
        light.addColorStop(1, "transparent");
        ctx.fillStyle = light;
        ctx.fillRect(-radius, -radius, radius * 2, radius * 2);
        ctx.beginPath();
        ctx.moveTo(-3, 0);
        ctx.lineTo(12, -6 * strength);
        ctx.lineTo(9, -2);
        ctx.lineTo(33 * strength + 5, 0);
        ctx.lineTo(8, 2);
        ctx.lineTo(13, 5 * strength);
        ctx.closePath();
        ctx.fillStyle = `rgba(255,221,170,${.95 * strength})`;
        ctx.fill();
      }
      if (age < .07 && !frame.reduceMotion) {
        ctx.save();
        ctx.rotate(angle - flashAngle);
        const tip = Math.min(travel, 13 + age * 6700);
        const start = Math.max(0, tip - 125);
        const trail = ctx.createLinearGradient(start, 0, tip, 0);
        trail.addColorStop(0, "transparent");
        trail.addColorStop(1, `rgba(255,218,171,${.48 * (1 - age / .07)})`);
        ctx.fillStyle = trail;
        ctx.fillRect(start, -.45, tip - start, .9);
        ctx.restore();
      }
      if (age < .45 && !frame.reduceMotion) {
        ctx.fillStyle = `rgba(161,161,171,${(1 - age / .45) * .18})`;
        for (let i = 0; i < 4; i++) {
          ctx.beginPath();
          ctx.ellipse(8 + age * (53 + 9 * i), -age * (12 + i * 7) + i - 1,
            2 + age * (18 + i), 1 + age * (13 + i), .3 * i, 0, tau);
          ctx.fill();
        }
      }
      ctx.restore();

      if (travel < 750 && age > .025 && age < .2 && !frame.reduceMotion) {
        ctx.save();
        ctx.translate(originX + dx * travel, originY + dy * travel);
        ctx.lineWidth = 1;
        ctx.strokeStyle = `rgba(255,184,120,${(1 - age / .2) * .75})`;
        ctx.beginPath();
        for (const { speed, angle: spray } of sparks) {
          const sx = Math.cos(spray) * speed;
          const sy = Math.sin(spray) * speed;
          ctx.moveTo(sx * age, sy * age + 130 * age ** 2);
          ctx.lineTo(sx * (age + .022), sy * (age + .022) + 150 * age ** 2);
        }
        ctx.stroke();
        ctx.restore();
      }
    }
  }

  return { fire, step, draw, clear: () => { shots = []; }, get active() { return shots.length > 0; } };
}
