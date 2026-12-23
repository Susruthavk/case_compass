import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// In production nginx serves the built files and forwards /api to the backend (see nginx.conf).
// In dev, Vite does the same forwarding, so the app always calls the same address: /api/...
export default defineConfig({
  plugins: [react()],
  server: { proxy: { "/api": process.env.API_URL ?? "http://localhost:3001" } },
  test: { environment: "node" },
});
