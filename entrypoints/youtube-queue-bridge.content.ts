import { registerYouTubeQueueBridge } from "../src/content/youtube-queue-bridge";

export default defineContentScript({
  matches: ["*://www.youtube.com/*", "*://youtube.com/*"],
  world: "MAIN",
  runAt: "document_idle",
  main() {
    registerYouTubeQueueBridge();
  },
});
