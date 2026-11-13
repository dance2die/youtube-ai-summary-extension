import { describe, expect, it, mock } from "bun:test";
import {
  extractVideoMetadataFromElement,
  triggerAddToQueueOnCard,
} from "../youtube-dom";
import { injectIntoYouTubePopupMenu } from "../menu-injector";

describe("YouTube DOM Extraction & 3-Dot Menu Injection (REQ-1.1, REQ-1.5, REQ-5.2)", () => {
  it("extracts metadata from a YouTube video card", () => {
    document.body.innerHTML = `
      <ytd-rich-item-renderer>
        <a id="video-title-link" href="/watch?v=abc123xyz" title='"제로콜라가 치매 부른다?"… 연구 결과에 숨겨진 반전 / KNN'>
          <span id="video-title">"제로콜라가 치매 부른다?"… 연구 결과에 숨겨진 '반전' / KNN</span>
        </a>
        <ytd-channel-name><a>KNN NEWS</a></ytd-channel-name>
        <ytd-thumbnail-overlay-time-status-renderer><span id="text">2:02</span></ytd-thumbnail-overlay-time-status-renderer>
        <div id="metadata-line"><span>419K views</span><span>1mo ago</span></div>
      </ytd-rich-item-renderer>
    `;

    const titleEl = document.querySelector("#video-title")!;
    const extracted = extractVideoMetadataFromElement(titleEl);

    expect(extracted).not.toBeNull();
    expect(extracted?.metadata.videoId).toBe("abc123xyz");
    expect(extracted?.metadata.channelName).toBe("KNN NEWS");
    expect(extracted?.metadata.durationText).toBe("2:02");
    expect(extracted?.metadata.isShorts).toBe(false);
    expect(extracted?.metadata.videoUrl).toBe("https://www.youtube.com/watch?v=abc123xyz");
  });

  it("extracts Shorts metadata and injects 'AI: Why watch?' into 3-dot popup menu", () => {
    document.body.innerHTML = `
      <ytd-reel-item-renderer>
        <a href="/shorts/short999" aria-label="Tobacco Vanille fans, you need to see this...">
          <span id="video-title">Tobacco Vanille fans, you need to see this...</span>
        </a>
        <div id="metadata-line"><span>10K views</span></div>
      </ytd-reel-item-renderer>
      <ytd-menu-popup-renderer>
        <tp-yt-paper-listbox id="items"></tp-yt-paper-listbox>
      </ytd-menu-popup-renderer>
    `;

    const card = document.querySelector("ytd-reel-item-renderer")!;
    const extracted = extractVideoMetadataFromElement(card)!;
    expect(extracted.metadata.isShorts).toBe(true);
    expect(extracted.metadata.videoId).toBe("short999");

    const popup = document.querySelector("ytd-menu-popup-renderer")!;
    const onSelect = mock(() => {});
    const injected = injectIntoYouTubePopupMenu(popup, extracted.metadata, onSelect);

    expect(injected).toBe(true);
    const menuItem = popup.querySelector("#yt-ai-insight-menu-item") as HTMLElement;
    expect(menuItem).not.toBeNull();
    expect(menuItem.textContent).toContain("AI: Why watch?");

    menuItem.click();
    expect(onSelect).toHaveBeenCalledTimes(1);
  });

  it("triggers Add to Queue button on cached video card", async () => {
    const queueClicked = mock(() => {});
    document.body.innerHTML = `
      <ytd-rich-item-renderer>
        <button aria-label="Add to queue">Queue</button>
      </ytd-rich-item-renderer>
    `;
    const card = document.querySelector("ytd-rich-item-renderer") as HTMLElement;
    const btn = card.querySelector("button")!;
    btn.addEventListener("click", queueClicked);

    const ok = await triggerAddToQueueOnCard(card);
    expect(ok).toBe(true);
    expect(queueClicked).toHaveBeenCalledTimes(1);
  });
});
