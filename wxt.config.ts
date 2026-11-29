import { existsSync } from "node:fs";
import path from "node:path";
import { defineConfig } from "wxt";

const ORT_DIST_FILES = [
  "ort-wasm-simd-threaded.asyncify.mjs",
  "ort-wasm-simd-threaded.asyncify.wasm",
] as const;

function resolveOnnxRuntimeDistDir(rootDir: string): string {
  const candidates = [
    path.join(
      rootDir,
      "node_modules",
      "@huggingface",
      "transformers",
      "node_modules",
      "onnxruntime-web",
      "dist",
    ),
    path.join(rootDir, "node_modules", "onnxruntime-web", "dist"),
  ];

  for (const dir of candidates) {
    if (ORT_DIST_FILES.every((file) => existsSync(path.join(dir, file)))) {
      return dir;
    }
  }

  throw new Error(
    `Could not locate ONNX Runtime Web assets (${ORT_DIST_FILES.join(", ")}) in node_modules.`,
  );
}

export default defineConfig({
  modules: ["@wxt-dev/module-react"],
  hooks: {
    "build:publicAssets": (wxt, assets) => {
      const ortDistDir = resolveOnnxRuntimeDistDir(wxt.config.root);
      for (const file of ORT_DIST_FILES) {
        assets.push({
          absoluteSrc: path.join(ortDistDir, file),
          relativeDest: `ort/${file}`,
        });
      }
    },
  },
  manifest: {
    name: "Local AI Summaries for YouTube",
    description:
      "Queue YouTube videos for on-device AI summaries, key moments, and verdicts in a Chrome/Edge Side Panel",
    version: "1.0.0",
    icons: {
      16: "icon/16.png",
      32: "icon/32.png",
      48: "icon/48.png",
      128: "icon/128.png",
    },
    action: {
      default_title: "Local AI Summaries for YouTube",
      default_icon: {
        16: "icon/16.png",
        32: "icon/32.png",
        48: "icon/48.png",
        128: "icon/128.png",
      },
    },
    permissions: [
      "contextMenus",
      "storage",
      "offscreen",
      "sidePanel",
      "declarativeNetRequestWithHostAccess",
    ],
    host_permissions: ["*://*.youtube.com/*"],
    content_security_policy: {
      extension_pages: "script-src 'self' 'wasm-unsafe-eval'; object-src 'self';",
    },
  },
});
