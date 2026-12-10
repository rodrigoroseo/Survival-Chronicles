import express from "express";
import { createServer } from "node:http";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { attachRooms } from "./server/rooms.js";

const directory = (path) => fileURLToPath(new URL(path, import.meta.url));
const dev = process.argv.includes("--dev");
const host = process.env.HOST || "0.0.0.0";
const port = Number(process.env.PORT || (dev ? 5173 : 4173));
const app = express();
app.disable("x-powered-by");
app.get("/health", (_request, response) => response.set("Cache-Control", "no-store").status(204).end());
const server = createServer(app);

if (dev) {
  const { createServer: createVite } = await import("vite");
  const vite = await createVite({ server: { middlewareMode: true, ws: { server } } });
  app.use(vite.middlewares);
} else {
  if (!existsSync(directory("./dist/index.html"))) {
    console.error("Execute npm run build antes de iniciar o servidor.");
    process.exit(1);
  }
  app.use(express.static(directory("./dist")));
  // Mídia escolhida durante o jogo continua acessível pelos caminhos dos arquivos originais.
  app.use("/src", express.static(directory("./src"), { index: false, maxAge: "1h" }));
  app.use("/assets", express.static(directory("./assets"), { index: false, maxAge: "1h" }));
}

attachRooms(server);
server.listen(port, host, () => {
  const localHost = host === "0.0.0.0" ? "localhost" : host;
  console.log(`Survival Chronicles em http://${localHost}:${server.address().port}`);
});
