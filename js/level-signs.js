const entranceSigns = [
  {
    x: 335, y: 507, width: 145, material: "wood", tilt: -.017,
    instructions: [
      { keys: ["A", "D"], text: "Mover" },
      { keys: ["Shift"], text: "Correr" },
      { keys: ["Ctrl"], text: "Agachar" },
      { keys: ["Tab"], text: "Maleta" },
      { keys: ["0–9"], text: "Armas" },
    ],
  },
  {
    x: 1154, y: 566, width: 230, material: "metal", tilt: -.012,
    instructions: [
      { keys: ["E"], text: "Toque: trocar erva", hint: "Segure: curar" },
      { keys: ["Q"], text: "Toque: trocar granada", hint: "Segure: preparar" },
      { mouse: "left", text: "Com Q: arremessar", hint: "Solte Q para cancelar" },
    ],
  },
  {
    x: 782, y: 543, width: 143, material: "metal", tilt: .016,
    instructions: [
      { mouse: "right", text: "Mirar" },
      { mouse: "left", text: "Atirar / Golpear" },
      { keys: ["R"], text: "Recarregar" },
    ],
  },
  {
    x: 1509, y: 558, width: 134, material: "metal", tilt: -.025,
    instructions: [{ keys: ["E"], text: "Entrar em interiores", hint: "Aproxime-se da porta" }],
  },
];

function grain(seed) {
  const value = Math.sin(seed * 137.419 + 4.19) * 10000;
  return value - Math.floor(value);
}

function keyStamp(ctx, label, x, y) {
  ctx.font = "700 11px system-ui, sans-serif";
  const width = Math.max(17, ctx.measureText(label).width + 9);
  ctx.strokeStyle = "#b7a17ea3";
  ctx.lineWidth = 1;
  ctx.strokeRect(x + .5, y - 8.5, width, 17);
  ctx.fillStyle = "#f1d7a8";
  ctx.textAlign = "center";
  ctx.fillText(label, x + width / 2, y);
  ctx.textAlign = "left";
  return width + 5;
}

function mouseStamp(ctx, button, x, y) {
  const shape = new Path2D();
  shape.roundRect(x + 2, y - 10, 14, 20, 5);
  ctx.save();
  ctx.clip(shape);
  ctx.fillStyle = "#ead0a1";
  ctx.fillRect(x + (button === "left" ? 2 : 9), y - 10, 7, 8);
  ctx.restore();
  ctx.strokeStyle = "#c8ac84";
  ctx.lineWidth = 1.05;
  ctx.stroke(shape);
  ctx.beginPath();
  ctx.moveTo(x + 2, y - 2);
  ctx.lineTo(x + 16, y - 2);
  ctx.moveTo(x + 9, y - 10);
  ctx.lineTo(x + 9, y - 2);
  ctx.stroke();
}

function paintSign({ width, material, instructions }) {
  const wood = material === "wood";
  const rowHeight = wood ? 25 : instructions.some(row => row.hint) ? 36 : 29;
  const height = rowHeight * instructions.length + 14;
  const board = document.createElement("canvas");
  board.width = width * 2;
  board.height = height * 2;
  const ctx = board.getContext("2d");
  ctx.scale(2, 2);

  const face = new Path2D();
  face.moveTo(7, 5);
  face.lineTo(width - 10, 3);
  face.lineTo(width - 4, 9);
  face.lineTo(width - 5, height - 8);
  face.lineTo(width - 12, height - 4);
  face.lineTo(10, height - 5);
  face.lineTo(4, height - 11);
  face.lineTo(4, 10);
  face.closePath();

  ctx.save();
  ctx.shadowColor = "#08060bee";
  ctx.shadowBlur = 6;
  ctx.shadowOffsetY = 3;
  const surface = ctx.createLinearGradient(0, 0, width * .58, height);
  surface.addColorStop(0, wood ? "#73523a" : "#56504a");
  surface.addColorStop(.52, wood ? "#4d372b" : "#38322f");
  surface.addColorStop(1, wood ? "#2a201c" : "#211e20");
  ctx.fillStyle = surface;
  ctx.fill(face);
  ctx.restore();

  ctx.save();
  ctx.clip(face);
  for (let i = 0; i < 190; i++) {
    const x = grain(i * 3) * width;
    const y = grain(i * 3 + 1) * height;
    ctx.fillStyle = i % 4 ? "#120f1360" : "#b8a08152";
    ctx.fillRect(x, y, 1 + grain(i * 3 + 2) * (wood ? 37 : 5), i % 5 === 0 ? .85 : .35);
  }

  ctx.textBaseline = "middle";
  for (const [index, { keys, mouse, text, hint }] of instructions.entries()) {
    const y = 8 + rowHeight * (index + .5);
    if (index > 0) {
      ctx.fillStyle = wood ? "#1c1514ba" : "#100e126e";
      ctx.fillRect(7, y - rowHeight / 2, width - 12, 1);
      ctx.fillStyle = "#b79a741f";
      ctx.fillRect(7, y - rowHeight / 2 + 1, width - 12, 1);
    }
    let x = 16;
    for (const key of keys ?? []) x += keyStamp(ctx, key, x, y);
    if (mouse) mouseStamp(ctx, mouse, x, y);
    ctx.font = wood ? "700 17px Georgia, serif" : "700 14px Georgia, serif";
    ctx.fillStyle = "#eed7ad";
    const textX = wood ? 64 : 45;
    ctx.fillText(text, textX, hint ? y - 6 : y, width - textX - 9);
    if (hint) {
      ctx.font = "600 11px system-ui, sans-serif";
      ctx.fillStyle = "#dbbc90";
      ctx.fillText(hint, textX, y + 8, width - textX - 9);
    }
  }
  ctx.restore();

  ctx.strokeStyle = wood ? "#a17b496b" : "#b3997a72";
  ctx.lineWidth = 1.1;
  ctx.stroke(face);
  for (const x of [11, width - 11]) {
    for (const y of [10, height - 11]) {
      ctx.beginPath();
      ctx.arc(x, y, 1.65, 0, Math.PI * 2);
      ctx.fillStyle = "#211a18";
      ctx.fill();
      ctx.strokeStyle = "#b89c7466";
      ctx.lineWidth = .65;
      ctx.stroke();
    }
  }
  return { board, width, height };
}

export function createLevelSigns(part) {
  return entranceSigns.map(sign => {
    const { board, width, height } = paintSign(sign);
    return {
      board, x: part.x + sign.x * part.scale, y: part.y + sign.y * part.scale,
      width: width * part.scale, height: height * part.scale, tilt: sign.tilt,
    };
  });
}

export function drawLevelSigns(ctx, signs, frame) {
  for (const { board, x, y, width, height, tilt } of signs) {
    if (x + width < frame.cameraX || x > frame.cameraX + frame.width) continue;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(tilt);
    ctx.drawImage(board, 0, 0, width, height);
    ctx.restore();
  }
}
