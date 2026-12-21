import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    port: 5173,
    // In development the browser talks to Vite only, so the auth cookie is same-origin
    proxy: { "/api": { target: "http://localhost:5000", changeOrigin: true } },
  },
});
