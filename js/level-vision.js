const clamp = (value, min = 0, max = 1) => Math.min(max, Math.max(min, value));
const mix = (a, b, t) => a + (b - a) * t;

function smooth(a, b, value) {
  const t = clamp((value - a) / (b - a));
  return t * t * (3 - 2 * t);
}

export function sampleExposure(x, y, lights, ambient) {
  let darkness = 1 - ambient;
  for (const light of lights) {
    if (light.layer === "near") continue;
    const range = light.radius * 1.75;
    const distance = Math.hypot(light.x - x, (light.y - y) * .86);
    const falloff = 1 - smooth(range * .18, range, distance);
    const strength = light.layer === "foreground" ? .45 : .68;
    darkness *= 1 - falloff * strength * Math.min(1, light.intensity);
  }
  return 1 - darkness;
}

export function visionCone(x, y, heading, light, flashlight = false) {
  const reach = mix(360, 1125, light) + (flashlight ? 275 : 0);
  return {
    x, y, forwardX: Math.cos(heading), forwardY: Math.sin(heading),
    reach, reachSquared: reach ** 2, innerRangeSquared: (reach * .78) ** 2,
    opening: 16, slope: mix(.49, 1.06, light) + (flashlight ? .18 : 0), shadow: mix(.65, .50, light),
  };
}

// Forward and lateral distances are in the cone's local space. The near opening is wide
// enough for the head, independent of the reach of the cone.
export function visionCoverage(cone, forward, lateral) {
  if (forward < -11 || forward >= cone.reach) return 0;
  const width = cone.opening + Math.max(0, forward) * cone.slope;
  const edge = Math.abs(lateral);
  if (edge >= width) return 0;
  const distanceSquared = forward ** 2 + lateral ** 2 * .76;
  return smooth(-11, 5, forward) * (1 - smooth(width * .73, width, edge))
    * (1 - smooth(cone.innerRangeSquared, cone.reachSquared, distanceSquared));
}

export function visionLight(cone, forward, lateral, coverage = visionCoverage(cone, forward, lateral)) {
  if (coverage === 0) return 0;
  const distance = Math.sqrt(forward ** 2 + lateral ** 2 * .76);
  return coverage * (1 - .88 * clamp(distance / cone.reach));
}

export function createLevelVision() {
  const shade = document.createElement("canvas");
  const view = document.createElement("canvas");
  const gameplay = document.createElement("canvas");
  const actorLayer = document.createElement("canvas");
  const shadePaint = shade.getContext("2d");
  const viewPaint = view.getContext("2d");
  const gameplayPaint = gameplay.getContext("2d");
  const actorPaint = actorLayer.getContext("2d");
  let tint;
  let mask;

  function prepare(frame, cone, playerX, playerY, hasActors) {
    const width = Math.max(1, Math.ceil(frame.width / 4.5));
    const height = Math.max(1, Math.ceil(frame.height / 4.5));
    if (shade.width !== width || shade.height !== height || !tint) {
      shade.width = view.width = width;
      shade.height = view.height = height;
      tint = shadePaint.createImageData(width, height);
      mask = viewPaint.createImageData(width, height);
      for (let i = 0; i < tint.data.length; i += 4) {
        tint.data[i] = 3;
        tint.data[i + 1] = 5;
        tint.data[i + 2] = 10;
      }
    }
    const scaleX = frame.width / width;
    const scaleY = frame.height / height;
    const advance = scaleX * cone.forwardX;
    const cross = -scaleX * cone.forwardY;
    const start = scaleX * .5 - cone.x;
    const shadow = 255 * cone.shadow;
    const tintPixels = tint.data;
    const visiblePixels = mask.data;
    // Keep the player readable in deep shade. This local relief never reveals actors.
    for (let row = 0; row < height; row++) {
      const y = (row + .5) * scaleY;
      const dy = y - cone.y;
      const nearY = ((y - playerY) / 99) ** 2;
      let forward = start * cone.forwardX + dy * cone.forwardY;
      let lateral = -start * cone.forwardY + dy * cone.forwardX;
      for (let col = 0, pixel = (row * width) * 4 + 3; col < width; col++, pixel += 4) {
        const exposed = visionCoverage(cone, forward, lateral);
        const nearX = ((scaleX * (col + .5) - playerX) / 73) ** 2;
        const relief = .32 * (1 - smooth(.12, 1, nearX + nearY));
        const baseShade = shadow * (1 - visionLight(cone, forward, lateral, exposed));
        const peripheralShade = (255 - baseShade) * .48 * (1 - exposed);
        tintPixels[pixel] = (baseShade + peripheralShade) * (1 - relief);
        if (hasActors) visiblePixels[pixel] = 255 * smooth(.02, .70, exposed);
        forward += advance;
        lateral += cross;
      }
    }
    shadePaint.putImageData(tint, 0, 0);
    if (hasActors) viewPaint.putImageData(mask, 0, 0);
  }

  function drawActors(ctx, frame, actors, occlude) {
    if (!actors.length) return;
    const { width, height, pixelScale } = frame;
    if (actorLayer.width !== ctx.canvas.width || actorLayer.height !== ctx.canvas.height) {
      actorLayer.width = ctx.canvas.width;
      actorLayer.height = ctx.canvas.height;
    }
    actorPaint.setTransform(pixelScale, 0, 0, pixelScale, 0, 0);
    actorPaint.clearRect(0, 0, width, height);
    for (const actor of actors) {
      actorPaint.save();
      if (actor.position) occlude?.(actorPaint, frame, actor.position);
      actor.draw(actorPaint, frame);
      actorPaint.restore();
    }
    actorPaint.globalCompositeOperation = "destination-in";
    actorPaint.drawImage(view, 0, 0, width, height);
    actorPaint.globalCompositeOperation = "source-over";
    ctx.drawImage(actorLayer, 0, 0, width, height);
  }

  function beginGameplay(ctx, { width, height, pixelScale }) {
    if (gameplay.width !== ctx.canvas.width || gameplay.height !== ctx.canvas.height) {
      gameplay.width = ctx.canvas.width;
      gameplay.height = ctx.canvas.height;
    }
    gameplayPaint.setTransform(pixelScale, 0, 0, pixelScale, 0, 0);
    gameplayPaint.clearRect(0, 0, width, height);
    return gameplayPaint;
  }

  function drawGameplay(ctx, { width, height }) {
    gameplayPaint.globalCompositeOperation = "source-atop";
    gameplayPaint.drawImage(shade, 0, 0, width, height);
    gameplayPaint.globalCompositeOperation = "source-over";
    ctx.drawImage(gameplay, 0, 0, width, height);
  }

  return { prepare, beginGameplay, drawActors, drawGameplay };
}
