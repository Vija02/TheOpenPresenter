import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig, externalizeDepsPlugin } from "electron-vite";
import { resolve } from "path";

const analyticsDefines = {
  __TOP_ANALYTICS_KEY__: JSON.stringify(process.env.TOP_ANALYTICS_KEY ?? ""),
  __TOP_ANALYTICS_HOST__: JSON.stringify(process.env.TOP_ANALYTICS_HOST ?? ""),
};

export default defineConfig({
  main: {
    plugins: [externalizeDepsPlugin({ include: ["grandiose"] })],
    define: analyticsDefines,
  },
  preload: {
    plugins: [externalizeDepsPlugin()],
  },
  renderer: {
    plugins: [react(), tailwindcss()],
    build: {
      rollupOptions: {
        input: {
          onboarding: resolve(__dirname, "src/renderer/onboarding.html"),
          panel: resolve(__dirname, "src/renderer/panel.html"),
          loading: resolve(__dirname, "src/renderer/loading.html"),
          unreachable: resolve(__dirname, "src/renderer/unreachable.html"),
          update: resolve(__dirname, "src/renderer/update.html"),
          setupbar: resolve(__dirname, "src/renderer/setupbar.html"),
          disconnected: resolve(__dirname, "src/renderer/disconnected.html"),
          screens: resolve(__dirname, "src/renderer/screens.html"),
          screenstatus: resolve(__dirname, "src/renderer/screenstatus.html"),
          ndiaudio: resolve(__dirname, "src/renderer/ndiaudio.html"),
        },
      },
    },
  },
});
