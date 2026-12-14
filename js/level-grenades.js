const clamp = (value, low, high) => Math.min(high, Math.max(low, value));

export function planGrenade(origin, cursor, floor, worldWidth, bounds) {
  const left = bounds?.left ?? 14;
  const right = bounds?.right ?? worldWidth - 14;
  const landingX = clamp(cursor.x, Math.max(left, origin.x - 500), Math.min(right, origin.x + 500));
  const distance = Math.abs(landingX - origin.x);
  const arc = clamp(52 + distance * .13 + (origin.y - cursor.y) * .36, 40, 164);
  return { origin, landingX, floor, arc, duration: .52 + distance * .00105 };
}

export function grenadePoint(plan, progress) {
  const { origin, landingX, floor, arc } = plan;
  return {
    x: origin.x + (landingX - origin.x) * progress,
    y: origin.y + (floor - origin.y) * progress - 4 * arc * progress * (1 - progress),
  };
}

const smokeColors = "#686b64";
const grenadeEffects = {
  "frag-grenade": { core: "#ffddad", sparks: "#dd8852", duration: .72, radius: 76 },
  flashbang: { core: "#fff6df", sparks: "#ece2c3", duration: .55, radius: 115 },
  "smoke-grenade": { core: smokeColors, sparks: "#747971", duration: 4.1, radius: 123, smoke: true },
  "incendiary-grenade": { core: "#ffad68", sparks: "#e3733f", duration: 3.3, radius: 84, fire: true },
  molotov: { core: "#ffd18a", sparks: "#ea7945", duration: 3.1, radius: 78, fire: true },
};

export function createLevelGrenades() {
  let grenades = [];

  function throwGrenade(type, image, plan, indoors = false) {
    grenades.push({ type, image, plan, indoors, age: 0 });
  }

  function step(delta) {
    for (const grenade of grenades) grenade.age += delta;
    grenades = grenades.filter(({ type, plan, age }) => age < plan.duration + grenadeEffects[type].duration);
  }

  function draw(ctx, frame) {
    for (const { type, image, plan, age, indoors } of grenades) {
      if (indoors !== (frame.indoors || false)) continue;
      if (age < plan.duration) {
        const point = grenadePoint(plan, age / plan.duration);
        ctx.save();
        ctx.translate(point.x - frame.cameraX, point.y - frame.cameraY);
        ctx.rotate(age * 9);
        const scale = 17 / Math.max(image.width, image.height);
        ctx.drawImage(image, -image.width * scale / 2, -image.height * scale / 2,
          image.width * scale, image.height * scale);
        ctx.restore();
        continue;
      }
      const effect = grenadeEffects[type];
      const life = (age - plan.duration) / effect.duration;
      const radius = effect.radius * (.26 + .74 * Math.sin(life * Math.PI / 2));
      ctx.save();
      ctx.translate(plan.landingX - frame.cameraX, plan.floor - frame.cameraY);
      if (!effect.smoke) {
        const glow = ctx.createRadialGradient(0, -6, 1, 0, -6, radius);
        glow.addColorStop(0, effect.core);
        glow.addColorStop(1, "transparent");
        ctx.globalAlpha = (1 - life) ** (effect.fire ? 2 : 4) * (frame.reduceMotion ? .35 : .72);
        ctx.fillStyle = glow;
        ctx.fillRect(-radius, -radius - 6, radius * 2, radius * 2);
      }
      const count = effect.smoke ? 9 : 13;
      for (let i = 0; i < count; i++) {
        const side = Math.sin(i * 3.67);
        const x = side * radius * (.35 + (i % 4) * .16);
        const y = -Math.sin(life * Math.PI) * (12 + (i % 5) * (effect.smoke ? 13 : 5));
        ctx.globalAlpha = (1 - life) * (effect.smoke ? .31 : .8);
        ctx.fillStyle = effect.sparks;
        ctx.beginPath();
        if (effect.smoke) ctx.ellipse(x, y, radius * .31, radius * .2, side * .7, 0, 2 * Math.PI);
        else ctx.ellipse(x, y, 1.15, effect.fire ? 3 + (i % 4) : .95, side, 0, 2 * Math.PI);
        ctx.fill();
      }
      ctx.restore();
    }
  }

  return { throwGrenade, step, draw, clear: () => { grenades = []; }, get active() { return grenades.length > 0; } };
}

export function drawGrenadePreview(ctx, frame, plan) {
  ctx.save();
  ctx.translate(-frame.cameraX, -frame.cameraY);
  ctx.shadowColor = "#e4a76865";
  ctx.shadowBlur = 6;
  for (let i = 1; i < 23; i++) {
    const progress = i / 23;
    const { x, y } = grenadePoint(plan, progress);
    ctx.fillStyle = `rgba(245,216,165,${.9 - progress * .36})`;
    ctx.beginPath();
    ctx.arc(x, y, 1.3 + (1 - progress) * .6, 0, 2 * Math.PI);
    ctx.fill();
  }
  ctx.strokeStyle = "#edcc95ba";
  ctx.lineWidth = 1.25;
  ctx.beginPath();
  ctx.ellipse(plan.landingX, plan.floor, 11, 4, 0, 0, 2 * Math.PI);
  ctx.stroke();
  ctx.restore();
}
