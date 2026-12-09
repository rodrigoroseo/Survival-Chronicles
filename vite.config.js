import { defineConfig } from "vite";
import { fileURLToPath } from "node:url";

export default defineConfig({
  appType: "mpa",
  build: {
    rolldownOptions: {
      input: Object.fromEntries(
        ["index", "lobby", "camp", "cutscene"].map((page) => [page, fileURLToPath(new URL(page + ".html", import.meta.url))]),
      ),
    },
  },
});
