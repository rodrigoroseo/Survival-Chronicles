import { shotTravel } from "./level-aim.js";

const tau = Math.PI * 2;
const flashPower = age => Math.max(0, 1 - Math.max(0, age - .023) / .10) ** 2;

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

  function lights(frame) {
    return shots.flatMap(shot => {
      const power = flashPower(shot.age);
      if (!power || shot.indoors !== (frame.indoors || false)) return [];
      const radius = frame.reduceMotion ? 55 : 120;
      const x = shot.x - frame.cameraX, y = shot.y - frame.cameraY;
      if (x < -radius || x > frame.width + radius || y < -radius || y > frame.height + radius) return [];
      return [{ x, y, radius, intensity: power * (frame.reduceMotion ? .62 : 1.35), kind: "muzzle", layer: "gameplay" }];
    });
  }

  function draw(ctx, frame) {
    for (const { x, y, dx, dy, travel, flashAngle, age, sparks, indoors } of shots) {
      if (indoors !== (frame.indoors || false)) continue;
      const originX = x - frame.cameraX;
      const originY = y - frame.cameraY;
      const angle = Math.atan2(dy, dx);
      ctx.save();
      ctx.translate(originX, originY);
      ctx.rotate(flashAngle);
      if (age < .09) {
        const strength = flashPower(age) * (frame.reduceMotion ? .65 : 1);
        const radius = frame.reduceMotion ? 17 : 29;
        const light = ctx.createRadialGradient(5, 0, 1, 5, 0, radius);
        light.addColorStop(0, `rgba(255,246,222,${strength * .78})`);
        light.addColorStop(.32, `rgba(255,171,89,${strength * .41})`);
        light.addColorStop(1, "transparent");
        ctx.save();
        ctx.globalCompositeOperation = "lighter";
        ctx.fillStyle = light;
        ctx.fillRect(5 - radius, -radius, radius * 2, radius * 2);
        const width = 4 + strength * 4;
        const reach = 9 + strength * (frame.reduceMotion ? 17 : 30);
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(13, -width);
        ctx.lineTo(11, -width * .36);
        ctx.lineTo(reach, -.7);
        ctx.lineTo(14, width * .35);
        ctx.lineTo(18, width * .8);
        ctx.closePath();
        const flame = ctx.createLinearGradient(0, 0, reach, 0);
        flame.addColorStop(0, `rgba(255,252,239,${strength})`);
        flame.addColorStop(.42, `rgba(255,221,153,${strength * .91})`);
        flame.addColorStop(1, `rgba(255,138,63,${strength * .35})`);
        ctx.fillStyle = flame;
        ctx.fill();
        ctx.restore();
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

  return { fire, step, lights, draw, clear: () => { shots = []; }, get active() { return shots.length > 0; } };
}
