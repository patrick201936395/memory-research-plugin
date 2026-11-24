import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwind from "@tailwindcss/vite";
export default defineConfig({
  base: "./",
  plugins: [react(), tailwind()],
  build: {
    chunkSizeWarningLimit: 900,
    rollupOptions: { input: "sidepanel.html" },
  },
});
