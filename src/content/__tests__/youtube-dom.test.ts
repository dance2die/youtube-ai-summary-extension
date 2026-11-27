import { describe, expect, it, mock } from "bun:test";
import {
  extractVideoIdFromUrl,
  extractVideoMetadataFromElement,
  findVideoMetadataById,
  getCachedVideoMetadata,
  setCachedVideoTarget,
} from "../youtube-dom";
import { extractVideoIdFromUrl as sharedExtractVideoIdFromUrl } from "../../shared/youtube-url";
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

  it("re-exports extractVideoIdFromUrl from shared/youtube-url and parses URLs", () => {
    expect(extractVideoIdFromUrl).toBe(sharedExtractVideoIdFromUrl);
    expect(extractVideoIdFromUrl("https://www.youtube.com/watch?v=dQw4w9WgXcQ")).toEqual({
      videoId: "dQw4w9WgXcQ",
      isShorts: false,
      canonicalUrl: "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
    });
    expect(extractVideoIdFromUrl("/shorts/short123")).toEqual({
      videoId: "short123",
      isShorts: true,
      canonicalUrl: "https://www.youtube.com/shorts/short123",
    });
    expect(extractVideoIdFromUrl("https://youtu.be/abc987")).toEqual({
      videoId: "abc987",
      isShorts: false,
      canonicalUrl: "https://www.youtube.com/watch?v=abc987",
    });
  });

  it("caches video metadata via setCachedVideoTarget without a card element", () => {
    const meta = {
      videoId: "vid123",
      title: "Sample Video",
      channelName: "Sample Channel",
      durationText: "5:00",
      viewCountText: "10K views",
      videoUrl: "https://www.youtube.com/watch?v=vid123",
      isShorts: false,
    };

    setCachedVideoTarget(meta);
    expect(getCachedVideoMetadata()).toEqual(meta);
  });

  it("findVideoMetadataById returns cached metadata, else extracts from the matching card, else null", () => {
    const cached = {
      videoId: "cached01",
      title: "Cached Title",
      channelName: "C",
      durationText: "",
      viewCountText: "",
      videoUrl: "https://www.youtube.com/watch?v=cached01",
      isShorts: false,
    };
    setCachedVideoTarget(cached);

    document.body.innerHTML = `
      <ytd-rich-item-renderer>
        <a id="video-title-link" href="/watch?v=other999" title="Other Video"><span id="video-title">Other Video</span></a>
      </ytd-rich-item-renderer>
      <ytd-rich-item-renderer>
        <a id="thumbnail" href="/watch?v=target42&amp;pp=ugUEEgJlbg%3D%3D"></a>
        <a id="video-title-link" href="/watch?v=target42&amp;pp=ugUEEgJlbg%3D%3D" title="Target Video Title"><span id="video-title">Target Video Title</span></a>
      </ytd-rich-item-renderer>
    `;

    expect(findVideoMetadataById("cached01")).toEqual(cached);
    expect(findVideoMetadataById("target42")?.title).toBe("Target Video Title");
    expect(findVideoMetadataById("target42")?.videoId).toBe("target42");
    expect(findVideoMetadataById("missing0")).toBeNull();
    // Rejects malformed ids instead of building an unsafe selector
    expect(findVideoMetadataById("bad\"]id")).toBeNull();
  });
});
