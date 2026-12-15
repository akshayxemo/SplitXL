import { defineConfig } from "vite"
import react from "@vitejs/plugin-react"
import tailwindcss from "@tailwindcss/vite"
import { VitePWA } from "vite-plugin-pwa"
import path from "path"

export default defineConfig({
  define: { __APP_BUILD_TIME__: JSON.stringify(new Date().toISOString()) },
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: "prompt",
      includeAssets: ["favicon-v4.svg", "favicon-v4.ico", "favicon-v4-32x32.png", "favicon-v4-16x16.png", "brand-mark.svg", "apple-touch-icon.png", "apple-touch-icon-v2.png", "android-chrome-192x192.png", "android-chrome-512x512.png", "favicon.ico", "favicon-16x16.png", "favicon-32x32.png"],
      manifest: {
        name: "SplitXL",
        short_name: "SplitXL",
        description: "Expense tracker and group expense splitter",
        theme_color: "#5034d5",
        background_color: "#5034d5",
        display: "standalone",
        start_url: "/",
        icons: [
          {
            src: "/app-icon-192.png",
            sizes: "192x192",
            type: "image/png",
            purpose: "any",
          },
          {
            src: "/app-icon-512.png",
            sizes: "512x512",
            type: "image/png",
            purpose: "any",
          },
          { src: "/app-icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
        ],
      },
      workbox: {
        clientsClaim: true,
        skipWaiting: false,
        globPatterns: ["**/*.{js,css,html,ico,png,svg,woff2,ttf}"],
        navigateFallback: "index.html",
        navigateFallbackDenylist: [/^\/api/],
      },
    }),
  ],
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
  server: {proxy:{"/api":{target:process.env.SPLITXL_CLOUD_DEV_API??"http://127.0.0.1:8788",changeOrigin:true}}},
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes("@react-pdf/renderer")) return "pdf"
          if (id.includes("recharts")) return "charts"
          if (id.includes("dexie")) return "db"
          if (
            id.includes("lucide-react") ||
            id.includes("@radix-ui")
          ) return "ui"
          if (
            id.includes("react-router-dom") ||
            id.includes("react-dom") ||
            (id.includes("node_modules/react/") && !id.includes("react-router"))
          ) return "react-vendor"
        },
      },
    },
  },
})
