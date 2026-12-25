import { defineConfig, type Plugin } from "vite";
import { readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import react from "@vitejs/plugin-react";
import process from "node:process";
const host = process.env.TAURI_DEV_HOST;

function slim(): Plugin {
  return {
    name: "mado-slim",
    enforce: "pre",
    async resolveId(source, importer) {
      if (!importer?.includes("/mermaid/") || !/\/elk-\w+\.mjs$/.test(source)) return null;
      const dir = dirname(importer);
      const dagre = readdirSync(dir).find((f) => /^dagre-\w+\.mjs$/.test(f));
      if (!dagre) this.error("Mermaid's Dagre layout has moved: update mado-slim");
      return join(dir, dagre);
    },
    transform(code, id) {
      if (/@fontsource-variable\/.*\.css/.test(id)) {
        return code.replace(/(?:\/\*[^*]*\*\/\s*)?@font-face \{[^}]*-(?:cyrillic|greek|hebrew|math|symbols|extra)(?:-ext)?-wght-[^}]*\}/g, "");
      }
      if (!/katex(\.min)?\.css/.test(id)) return null;
      return code.replace(/,\s*url\([^)]*\.(?:woff|ttf)\)\s*format\([^)]*\)/g, "");
    },
  };
}

export default defineConfig(() => ({
  plugins: [slim(), react()],
  resolve: { dedupe: ["katex"] },

  clearScreen: false,
  server: {
    port: 1420,
    strictPort: true,
    host: host || false,
    hmr: host
      ? {
          protocol: "ws",
          host,
          port: 1421,
        }
      : undefined,
    watch: {
      ignored: ["**/src-tauri/**"],
    },
  },
}));
