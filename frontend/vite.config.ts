import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

// Dev-проксі: браузер звертається до /api на порту Vite, той пересилає на backend.
// У проді адреса API задається через VITE_API_URL.
export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: { "/api": "http://localhost:8000" },
  },
});
