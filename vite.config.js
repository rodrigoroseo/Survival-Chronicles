import { defineConfig } from "vite";
import { fileURLToPath } from "node:url";

export default defineConfig({
  appType: "mpa",
  build: {
    rolldownOptions: {
      input: Object.fromEntries(
        ["index", "lobby", "camp", "cutscene", "level-1"].map((page) => [page, fileURLToPath(new URL(page + ".html", import.meta.url))]),
      ),
      output: {
        codeSplitting: {
          groups: [{ name: "phaser", test: /[\\/]node_modules[\\/]phaser[\\/]/ }],
        },
      },
    },
  },
});
