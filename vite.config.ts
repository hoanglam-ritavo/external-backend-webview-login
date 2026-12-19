import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

export default defineConfig({
  root: "frontend",
  base: "/sso/mobile/ui/",
  publicDir: false,
  plugins: [react(), tailwindcss()],
  build: { outDir: "../dist/frontend", emptyOutDir: true },
  server: { fs: { strict: true, allow: [".", "../node_modules"] } },
});
