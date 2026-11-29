import { registerYouTubeQueueBridge } from "../src/content/youtube-queue-bridge";

export default defineContentScript({
  matches: ["*://*.youtube.com/*"],
  world: "MAIN",
  runAt: "document_idle",
  main() {
    registerYouTubeQueueBridge();
  },
});
