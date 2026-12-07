import { defineConfig } from "vite";
import { gui } from "@opencode/plugin/gui/vite";

export default defineConfig({
  plugins: [gui()],
  build: { commonjsOptions: { include: [/node_modules/, /before-after\/catalog\.js$/] } },
});
