/// <reference types="vitest/config" />
import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { VitePWA } from "vite-plugin-pwa";

const VERSION = `${process.env.npm_package_version ?? "0"}${process.env.GITHUB_SHA ? ` · ${process.env.GITHUB_SHA.slice(0, 7)}` : ""}`;

// Où l'app est servie : GitHub Pages (/mijote/) par défaut, ou la racine du sous-domaine o2switch
// avec « --mode o2switch » (voir .env.o2switch).
export default defineConfig(({ command, isPreview, mode }) => {
  const env = loadEnv(mode, process.cwd(), "VITE_");
  const SITE = env.VITE_SITE || "https://pierreribeaucourt.github.io/mijote/";
  return {
    base: command === "build" || isPreview ? new URL(SITE).pathname : "/",
    define: { __APP_VERSION__: JSON.stringify(VERSION) },
    plugins: [
      react(),
      tailwindcss(),
      VitePWA({
        registerType: "prompt",
        injectRegister: false,
        includeAssets: ["favicon.svg", "apple-touch-icon.png"],
        manifest: {
          id: "./",
          name: "Mijote",
          short_name: "Mijote",
          description: "Recettes, liste de courses et repas de la semaine",
          lang: "fr",
          start_url: "./",
          scope: "./",
          display: "standalone",
          background_color: "#f7f1e8",
          theme_color: "#f7f1e8",
          icons: [
            { src: "pwa-192.png", sizes: "192x192", type: "image/png" },
            { src: "pwa-512.png", sizes: "512x512", type: "image/png" },
            {
              src: "maskable-512.png",
              sizes: "512x512",
              type: "image/png",
              purpose: "maskable",
            },
          ],
          // Mijote apparaît dans le menu Partager d'Android : le texte arrive en paramètres d'URL.
          share_target: {
            action: "./",
            method: "GET",
            params: { title: "title", text: "text", url: "url" },
          },
          // Permet à la page ouverte dans Chrome de savoir que l'app est installée.
          related_applications: [
            { platform: "webapp", url: `${SITE}manifest.webmanifest` },
          ],
          shortcuts: [
            { name: "Liste de courses", url: "./#/liste" },
            { name: "Importer une recette", url: "./#/recettes/importer" },
            { name: "Semaine", url: "./#/semaine" },
          ],
        },
        workbox: {
          globPatterns: ["**/*.{js,css,html,svg,png,woff2}"],
          navigateFallback: "index.html",
          cleanupOutdatedCaches: true,
        },
      }),
    ],
    build: { chunkSizeWarningLimit: 900 },
    test: {
      include: ["src/**/*.test.ts"],
    },
  };
});
