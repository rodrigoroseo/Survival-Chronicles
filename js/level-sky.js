export function createLevelSky(art) {
  const reflection = document.createElement("canvas");
  reflection.width = art.width;
  reflection.height = art.height;
  const mirror = reflection.getContext("2d");
  mirror.drawImage(art, 0, 0);

  // The panorama repeats at the right edge. Patch only the duplicate moon with nearby clouds.
  const patch = document.createElement("canvas");
  patch.width = 200;
  patch.height = 180;
  const patchContext = patch.getContext("2d");
  patchContext.drawImage(art, 1962, 33, 200, 180, 0, 0, 200, 180);
  patchContext.globalCompositeOperation = "destination-in";
  const edge = patchContext.createRadialGradient(100, 90, 41, 100, 90, 89);
  edge.addColorStop(0, "black");
  edge.addColorStop(1, "transparent");
  patchContext.fillStyle = edge;
  patchContext.fillRect(0, 0, 200, 180);
  mirror.drawImage(patch, 1751, 27);

  const cloud = document.createElement("canvas");
  cloud.width = 360;
  cloud.height = 112;
  const paint = cloud.getContext("2d");
  paint.save();
  paint.scale(1, .33);
  for (const [x, y, radius] of [[66, 193, 62], [124, 158, 87], [181, 189, 96], [246, 144, 85], [304, 178, 55]]) {
    const dust = paint.createRadialGradient(x, y, 0, x, y, radius);
    dust.addColorStop(0, "#4c4c5a38");
    dust.addColorStop(.45, "#292e4427");
    dust.addColorStop(1, "#10162200");
    paint.fillStyle = dust;
    paint.fillRect(x - radius, y - radius, radius * 2, radius * 2);
  }
  paint.restore();

  let vignette;
  let vignetteWidth = 0;
  let vignetteHeight = 0;
  return {
    reflection,
    clouds(ctx, { width, height, time, cameraX, reduceMotion }) {
      const drift = reduceMotion ? 0 : time;
      ctx.save();
      for (let i = 0; i < 5; i++) {
        const period = width + 690;
        const driftX = i * period / 5 + drift * (9 + i * 1.8) - cameraX * .16;
        const x = ((driftX % period) + period) % period - 630;
        ctx.globalAlpha = .71 + .18 * Math.sin(i * 3.7 + drift * .43);
        ctx.drawImage(cloud, x, height * (.025 + .047 * i), 570 + i * 26, 78 + i * 9);
      }
      const flight = (time + 17) % 29;
      if (!reduceMotion && flight < 6.5) {
        ctx.globalAlpha = Math.min(.64, flight, (6.5 - flight) * .6);
        ctx.fillStyle = "#0b0a10";
        for (let i = 0; i < 5; i++) {
          const x = width * 1.05 - flight * width * .21 + i * 31 - cameraX * .018;
          const y = height * .15 - flight * 3 + Math.sin(flight * 2.7 + i) * 10 + (i % 3) * 10;
          const flap = Math.sin(flight * 21 + i * 2) * (3.2 + i * .35);
          ctx.beginPath();
          ctx.moveTo(x - 8, y + flap);
          ctx.quadraticCurveTo(x - 4, y - 3, x, y);
          ctx.quadraticCurveTo(x + 4, y - 3, x + 8, y + flap * .82);
          ctx.quadraticCurveTo(x + 3, y + 1, x, y + 2.7);
          ctx.quadraticCurveTo(x - 3, y + 1, x - 8, y + flap);
          ctx.fill();
        }
      }
      ctx.restore();
    },
    vignette(ctx, { width, height }) {
      if (width !== vignetteWidth || height !== vignetteHeight) {
        const cx = width * .5;
        const cy = height * .48;
        const radius = Math.hypot(cx, height * .55);
        vignette = ctx.createRadialGradient(cx, cy, radius * .39, cx, cy, radius);
        vignette.addColorStop(0, "#08070d00");
        vignette.addColorStop(.67, "#0b0a1714");
        vignette.addColorStop(1, "#08060e6b");
        vignetteWidth = width;
        vignetteHeight = height;
      }
      ctx.save();
      ctx.fillStyle = vignette;
      ctx.fillRect(0, 0, width, height);
      ctx.restore();
    },
  };
}
