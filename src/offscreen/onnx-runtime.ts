export const ORT_ASSET_FILES = {
  mjs: "ort/ort-wasm-simd-threaded.asyncify.mjs",
  wasm: "ort/ort-wasm-simd-threaded.asyncify.wasm",
} as const;

export interface OnnxConfigurableEnv {
  useWasmCache: boolean;
  backends: {
    onnx: {
      wasm?: {
        wasmPaths?: string | { mjs?: string | URL; wasm?: string | URL };
        proxy?: boolean;
      };
    };
  };
}

type AssetUrlResolver = (path: string) => string;

export function hasExtensionUrlResolver(): boolean {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return typeof (globalThis as any)?.chrome?.runtime?.getURL === "function";
}

function resolveExtensionUrl(getAssetUrl?: AssetUrlResolver): AssetUrlResolver | null {
  if (getAssetUrl) return getAssetUrl;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const runtime = (globalThis as any)?.chrome?.runtime;
  if (typeof runtime?.getURL === "function") {
    return (path: string) => runtime.getURL(path);
  }
  return null;
}

/**
 * Configures @huggingface/transformers' ONNX Runtime Web backend to load its
 * WASM/MJS runtime from extension-local assets instead of jsDelivr CDN.
 *
 * Also disables Transformers.js's WASM Cache API wrapper so it does not
 * convert the local .mjs factory into a `blob:` URL (which MV3 CSP blocks).
 */
export function configureOnnxRuntime(
  env: OnnxConfigurableEnv,
  getAssetUrl?: AssetUrlResolver,
): boolean {
  const resolveUrl = resolveExtensionUrl(getAssetUrl);
  if (!resolveUrl) return false;

  env.useWasmCache = false;
  if (!env.backends.onnx.wasm) {
    env.backends.onnx.wasm = {};
  }
  env.backends.onnx.wasm.wasmPaths = {
    mjs: resolveUrl(ORT_ASSET_FILES.mjs),
    wasm: resolveUrl(ORT_ASSET_FILES.wasm),
  };
  env.backends.onnx.wasm.proxy = false;
  return true;
}
