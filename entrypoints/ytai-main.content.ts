export default defineContentScript({
  matches: ["*://*.youtube.com/*"],
  world: "MAIN",
  main() {
    (window as unknown as Record<string, unknown>).ytai = {
      open: () =>
        window.postMessage({ source: "YT_AI_CONSOLE_CMD", action: "open" }, "*"),
      queue: () =>
        window.postMessage({ source: "YT_AI_CONSOLE_CMD", action: "queue" }, "*"),
      jump: (index = 1) =>
        window.postMessage({ source: "YT_AI_CONSOLE_CMD", action: "jump", index }, "*"),
      copy: () =>
        window.postMessage({ source: "YT_AI_CONSOLE_CMD", action: "copy" }, "*"),
    };
  },
});
