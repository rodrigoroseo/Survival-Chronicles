const sprites = import.meta.glob("../src/inv/sprites/*.png", { eager: true, query: "?url", import: "default" });

export const itemSprite = type => sprites[`../src/inv/sprites/${type}.png`];
