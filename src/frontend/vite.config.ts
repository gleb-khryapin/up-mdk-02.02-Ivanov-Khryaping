import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    // Явный IPv4: «localhost» на части Windows-машин разрешается только в ::1,
    // а браузер ищет localhost по 127.0.0.1 и не открывает страницу.
    host: "127.0.0.1",
    strictPort: true,
  },
});
