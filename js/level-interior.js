import smallOne from "../src/levels/interiors/house-small-one-floor.png";
import smallTwo from "../src/levels/interiors/house-small-two-floor.png";
import largeTwo from "../src/levels/interiors/house-large-two-floor.png";
import largeOne from "../src/levels/interiors/house-large-one-floor.png";

const sources = {
  "house-small-one-floor": smallOne,
  "house-small-two-floor": smallTwo,
  "house-large-two-floor": largeTwo,
  "house-large-one-floor": largeOne,
};
export const interiorImageSources = Object.values(sources);

export function createInteriorArt(loadImage) {
  const images = Object.fromEntries(Object.entries(sources).map(([id, source]) => [id, loadImage(source)]));

  function draw(ctx, frame, room) {
    const { cameraX, cameraY, width, height, time, reduceMotion } = frame;
    const image = images[room.art];
    ctx.fillStyle = "#100d11";
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(image, room.left - cameraX, room.top - cameraY, image.width * room.scale, image.height * room.scale);
    return room.lights.map(([px, py], index) => {
      const x = room.x(px) - cameraX, y = room.y(py) - cameraY;
      const glow = reduceMotion ? 1 : .96 + .04 * Math.sin(time * 9 + index * 3);
      const radius = 96;
      const bloom = ctx.createRadialGradient(x, y, 0, x, y, radius);
      bloom.addColorStop(0, `rgba(249,168,83,${.14 * glow})`);
      bloom.addColorStop(1, "transparent");
      ctx.fillStyle = bloom;
      ctx.fillRect(x - radius, y - radius, radius * 2, radius * 2);
      return { x, y, radius: 168, intensity: .56 * glow, layer: "gameplay" };
    });
  }

  function drawRails(ctx, frame, room) {
    if (!room.rails) return;
    const image = images[room.art];
    const rails = new Path2D();
    for (const polygon of room.rails) {
      const [[x, y], ...vertices] = polygon;
      rails.moveTo(room.x(x) - frame.cameraX, room.y(y) - frame.cameraY);
      for (const [px, py] of vertices) rails.lineTo(room.x(px) - frame.cameraX, room.y(py) - frame.cameraY);
      rails.closePath();
    }
    ctx.save();
    ctx.clip(rails);
    ctx.drawImage(image, room.left - frame.cameraX, room.top - frame.cameraY, image.width * room.scale, image.height * room.scale);
    ctx.restore();
  }

  return { draw, drawRails };
}
