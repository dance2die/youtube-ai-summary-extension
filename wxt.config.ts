import { defineConfig } from "wxt";

export default defineConfig({
  modules: ["@wxt-dev/module-react"],
  manifest: {
    name: "YouTube AI Insight (Text.js + Desert Ant)",
    description:
      "Context-aware AI Direct Answers, Why-Watch Spoilers, and Summaries rendered in DevTools Console via Text.js",
    version: "1.0.0",
    permissions: ["contextMenus", "storage", "offscreen", "scripting"],
    host_permissions: ["*://*.youtube.com/*"],
    content_security_policy: {
      extension_pages: "script-src 'self' 'wasm-unsafe-eval'; object-src 'self';",
    },
  },
});
