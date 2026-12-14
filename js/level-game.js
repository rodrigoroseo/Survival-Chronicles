import Phaser from "phaser";
import { lowPower } from "./render-budget.js";

// The level's existing Canvas layers are painted as a single Phaser Game Object.
// This preserves the order of the parallax, vision mask, lighting and particles.
class LevelLayers extends Phaser.GameObjects.GameObject {
  constructor(scene, paint) {
    super(scene, "LevelLayers");
    this.paint = paint;
  }

  renderCanvas(renderer) {
    this.paint(renderer.currentContext);
  }
}

export function createLevelGame({ canvas, sources, prepare, update, paint, onError }) {
  const keys = new Map([...new Set(sources)].map((source, index) => [source, `level-art-${index}`]));

  class VillageScene extends Phaser.Scene {
    constructor() {
      super("VillageSurvivors");
    }

    preload() {
      this.load.on(Phaser.Loader.Events.FILE_LOAD_ERROR, file => {
        console.error("Não foi possível carregar um recurso da fase.", file.src);
      });
      for (const [source, key] of keys) this.load.image(key, source);
    }

    create() {
      this.add.existing(new LevelLayers(this, paint));
      this.cameras.main.setOrigin(0, 0);
      prepare(this, source => {
        const key = keys.get(source);
        if (!key || !this.textures.exists(key)) throw new Error(`Recurso da fase indisponível: ${source}`);
        return this.textures.get(key).getSourceImage();
      }).catch(onError);
    }

    update() {
      update(performance.now());
    }
  }

  return new Phaser.Game({
    type: Phaser.CANVAS,
    canvas,
    context: canvas.getContext("2d", { alpha: false }),
    parent: null,
    width: 1,
    height: 1,
    transparent: true,
    clearBeforeRender: false,
    autoFocus: false,
    banner: false,
    input: false,
    audio: { noAudio: true },
    fps: { limit: lowPower ? 30 : 60, smoothStep: false },
    loader: { imageLoadType: "HTMLImageElement", maxParallelDownloads: lowPower ? 4 : 8 },
    physics: { default: "arcade", arcade: { customUpdate: true, fixedStep: false, useTree: false } },
    scene: [VillageScene],
  });
}

export function createTravelBody(scene, world, radius) {
  const physics = scene.physics.world;
  physics.setBounds(0, 0, world.width, world.groundY, true, true, false, false);
  const insideBounds = new Phaser.Geom.Rectangle();
  const body = scene.physics.add.body(0, world.groundY, radius * 2, 1);
  body.setCollideWorldBounds(true).setAllowGravity(false);

  return (player, elapsed, room) => {
    if (elapsed === 0) return { x: player.x, blocked: false };
    if (room) insideBounds.setTo(room.bottom.left - radius, 0, room.bottom.right - room.bottom.left + radius * 2, world.groundY);
    body.setBoundsRectangle(room ? insideBounds : physics.bounds);
    body.position.set(player.x - radius, player.y);
    body.setVelocityX(player.speed);
    physics.update(0, elapsed * 1000);
    const blocked = body.blocked.left || body.blocked.right;
    return { x: body.x + radius, blocked };
  };
}
