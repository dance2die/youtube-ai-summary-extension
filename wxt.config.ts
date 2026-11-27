import { defineConfig } from "wxt";

export default defineConfig({
  modules: ["@wxt-dev/module-react"],
  manifest: {
    name: "YouTube AI Summaries (Side Panel Queue)",
    description:
      "Queue YouTube videos for on-device AI summaries, key moments, and verdicts in a Chrome/Edge Side Panel",
    version: "1.0.0",
    action: {
      default_title: "YouTube AI Summaries",
    },
    permissions: ["contextMenus", "storage", "offscreen", "sidePanel"],
    host_permissions: ["*://*.youtube.com/*"],
    content_security_policy: {
      extension_pages: "script-src 'self' 'wasm-unsafe-eval'; object-src 'self';",
    },
  },
});
