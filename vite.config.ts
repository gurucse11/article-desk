import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";

// A relative base lets the same build work at any GitHub Pages address.
export default defineConfig({
  base: "./",
  plugins: [react()],
  build: { chunkSizeWarningLimit: 900 },
  test: { include: ["tests/**/*.test.ts"] },
});
