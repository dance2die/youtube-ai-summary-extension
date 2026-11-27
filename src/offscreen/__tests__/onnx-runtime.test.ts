import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import {
  configureOnnxRuntime,
  ORT_ASSET_FILES,
  type OnnxConfigurableEnv,
} from "../onnx-runtime";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const g = globalThis as any;
let savedChrome: unknown;

beforeEach(() => {
  savedChrome = g.chrome;
  delete g.chrome;
});

afterEach(() => {
  if (savedChrome === undefined) delete g.chrome;
  else g.chrome = savedChrome;
});

describe("configureOnnxRuntime", () => {
  it("points wasmPaths.mjs and wasmPaths.wasm to extension-local URLs and disables useWasmCache", () => {
    g.chrome = {
      runtime: {
        getURL: (path: string) => `chrome-extension://test-ext-id/${path}`,
      },
    };

    const mockEnv: OnnxConfigurableEnv = {
      useWasmCache: true,
      backends: {
        onnx: {
          wasm: {
            wasmPaths: {
              mjs: "https://cdn.jsdelivr.net/npm/onnxruntime-web@1.31.0/dist/ort-wasm-simd-threaded.asyncify.mjs",
              wasm: "https://cdn.jsdelivr.net/npm/onnxruntime-web@1.31.0/dist/ort-wasm-simd-threaded.asyncify.wasm",
            },
            proxy: true,
          },
        },
      },
    };

    const configured = configureOnnxRuntime(mockEnv);

    expect(configured).toBe(true);
    expect(mockEnv.useWasmCache).toBe(false);
    expect(mockEnv.backends.onnx.wasm?.proxy).toBe(false);
    expect(mockEnv.backends.onnx.wasm?.wasmPaths).toEqual({
      mjs: `chrome-extension://test-ext-id/${ORT_ASSET_FILES.mjs}`,
      wasm: `chrome-extension://test-ext-id/${ORT_ASSET_FILES.wasm}`,
    });
  });

  it("supports an explicit URL resolver without requiring global chrome.runtime", () => {
    const mockEnv: OnnxConfigurableEnv = {
      useWasmCache: true,
      backends: {
        onnx: {},
      },
    };

    const configured = configureOnnxRuntime(
      mockEnv,
      (path) => `extension://edge-id/${path}`,
    );

    expect(configured).toBe(true);
    expect(mockEnv.useWasmCache).toBe(false);
    expect(mockEnv.backends.onnx.wasm?.wasmPaths).toEqual({
      mjs: `extension://edge-id/${ORT_ASSET_FILES.mjs}`,
      wasm: `extension://edge-id/${ORT_ASSET_FILES.wasm}`,
    });
  });

  it("returns false and leaves env untouched when chrome.runtime.getURL is unavailable", () => {
    const originalPaths = {
      mjs: "https://cdn.jsdelivr.net/example.mjs",
      wasm: "https://cdn.jsdelivr.net/example.wasm",
    };
    const mockEnv: OnnxConfigurableEnv = {
      useWasmCache: true,
      backends: {
        onnx: {
          wasm: {
            wasmPaths: originalPaths,
          },
        },
      },
    };

    const configured = configureOnnxRuntime(mockEnv);

    expect(configured).toBe(false);
    expect(mockEnv.useWasmCache).toBe(true);
    expect(mockEnv.backends.onnx.wasm?.wasmPaths).toBe(originalPaths);
  });
});
