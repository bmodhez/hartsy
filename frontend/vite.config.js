import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  server: {
    proxy: {
      "/api": {
        target: "https://www.hartsy.me",
        changeOrigin: true,
        secure: true,
      },
    },
  },
});
