import { afterEach, describe, expect, it, mock } from "bun:test";
import type { VideoMetadata } from "../../shared/types";
import { injectIntoYouTubePopupMenu } from "../menu-injector";

function makeVideo(id: string, title = `Video ${id}`, isShorts = false): VideoMetadata {
  return {
    videoId: id,
    title,
    channelName: "Test Channel",
    durationText: "6:12",
    viewCountText: "42K views",
    videoUrl: isShorts
      ? `https://www.youtube.com/shorts/${id}`
      : `https://www.youtube.com/watch?v=${id}`,
    isShorts,
  };
}

function createClassicDropdown(): { dropdown: HTMLElement; popup: HTMLElement; listbox: HTMLElement } {
  const dropdown = document.createElement("tp-yt-iron-dropdown");
  dropdown.setAttribute("opened", "");
  dropdown.style.display = "block";

  const popup = document.createElement("ytd-menu-popup-renderer");
  const listbox = document.createElement("tp-yt-paper-listbox");
  listbox.id = "items";

  popup.appendChild(listbox);
  dropdown.appendChild(popup);
  document.body.appendChild(dropdown);

  return { dropdown, popup, listbox };
}

function createModernDropdown(): { dropdown: HTMLElement; popup: HTMLElement; list: HTMLElement } {
  const dropdown = document.createElement("tp-yt-iron-dropdown");
  dropdown.setAttribute("opened", "");
  dropdown.style.display = "block";

  const popup = document.createElement("yt-sheet-view-model");
  const list = document.createElement("yt-list-view-model");

  popup.appendChild(list);
  dropdown.appendChild(popup);
  document.body.appendChild(dropdown);

  return { dropdown, popup, list };
}

describe("src/content/menu-injector.ts", () => {
  afterEach(() => {
    document.body.innerHTML = "";
    document.getElementById("yt-ai-menu-item-styles")?.remove();
    document.documentElement.style.removeProperty("overflow");
    document.body.style.removeProperty("overflow");
  });

  it("injects plain menuLabel (without &W mnemonic) into classic tp-yt-paper-listbox popup", () => {
    const { popup, listbox } = createClassicDropdown();
    const video = makeVideo("v-classic", "Did it actually work?");
    const onSelect = mock(() => {});

    const injected = injectIntoYouTubePopupMenu(popup, video, onSelect);
    expect(injected).toBe(true);

    const item = listbox.querySelector("#yt-ai-insight-menu-item");
    expect(item).not.toBeNull();
    expect(item?.tagName.toLowerCase()).toBe("tp-yt-paper-item");
    expect(item?.textContent).toContain("AI: Answer this");
    expect(item?.textContent).not.toContain("&W");
    expect(item?.textContent).not.toContain("&");
  });

  it("injects plain menuLabel (without &W mnemonic) into modern yt-list-view-model popup", () => {
    const { popup, list } = createModernDropdown();
    const video = makeVideo("v-modern", "Regular TypeScript tutorial");
    const onSelect = mock(() => {});

    const injected = injectIntoYouTubePopupMenu(popup, video, onSelect);
    expect(injected).toBe(true);

    const item = list.querySelector("#yt-ai-insight-menu-item");
    expect(item).not.toBeNull();
    expect(item?.tagName.toLowerCase()).toBe("yt-list-item-view-model");
    expect(item?.textContent).toContain("AI: Summary");
    expect(item?.textContent).not.toContain("&W");
    expect(item?.textContent).not.toContain("&");
  });

  it("dismisses dropdown cleanly without dispatching Escape when dropdown.close is unavailable (Isolated World)", () => {
    const { dropdown, popup, listbox } = createClassicDropdown();
    document.documentElement.style.overflow = "hidden";
    document.body.style.overflow = "hidden";

    const backdrop = document.createElement("tp-yt-iron-overlay-backdrop");
    backdrop.setAttribute("opened", "");
    backdrop.style.display = "block";
    let backdropClicked = false;
    backdrop.addEventListener("click", () => {
      backdropClicked = true;
    });
    document.body.appendChild(backdrop);

    const escapeEvents: string[] = [];
    const onDropdownKeydown = (e: Event) => {
      if ((e as KeyboardEvent).key === "Escape") escapeEvents.push("dropdown");
    };
    const onDocumentKeydown = (e: Event) => {
      if ((e as KeyboardEvent).key === "Escape") escapeEvents.push("document");
    };
    const onWindowKeydown = (e: Event) => {
      if ((e as KeyboardEvent).key === "Escape") escapeEvents.push("window");
    };

    dropdown.addEventListener("keydown", onDropdownKeydown);
    document.addEventListener("keydown", onDocumentKeydown);
    window.addEventListener("keydown", onWindowKeydown);

    try {
      const video = makeVideo("v-queue-bug", "Test Video in Queue");
      const onSelect = mock((_v: VideoMetadata) => {});

      injectIntoYouTubePopupMenu(popup, video, onSelect);
      const item = listbox.querySelector("#yt-ai-insight-menu-item") as HTMLElement;
      expect(item).not.toBeNull();

      item.click();

      expect(onSelect).toHaveBeenCalledTimes(1);
      expect(onSelect).toHaveBeenCalledWith(video);

      // Must NEVER dispatch Escape keydown anywhere
      expect(escapeEvents).toEqual([]);

      // Dropdown must be hidden cleanly
      expect(dropdown.style.display).toBe("none");
      expect(dropdown.hasAttribute("opened")).toBe(false);
      expect(dropdown.getAttribute("aria-hidden")).toBe("true");

      // Scroll-lock must be cleared
      expect(document.documentElement.style.overflow).toBe("");
      expect(document.body.style.overflow).toBe("");

      // Backdrop must be dismissed
      expect(backdropClicked).toBe(true);
      expect(backdrop.hasAttribute("opened")).toBe(false);
    } finally {
      dropdown.removeEventListener("keydown", onDropdownKeydown);
      document.removeEventListener("keydown", onDocumentKeydown);
      window.removeEventListener("keydown", onWindowKeydown);
    }
  });

  it("calls dropdown.close() when available and still invokes onSelect without Escape", () => {
    const { dropdown, popup, listbox } = createClassicDropdown();
    const closeSpy = mock(() => {});
    (dropdown as HTMLElement & { close?: () => void }).close = closeSpy;

    let escapeSeen = false;
    const onDocKeydown = (e: Event) => {
      if ((e as KeyboardEvent).key === "Escape") escapeSeen = true;
    };
    document.addEventListener("keydown", onDocKeydown);

    try {
      const video = makeVideo("v-close-fn", "Another Video");
      const onSelect = mock((_v: VideoMetadata) => {});

      injectIntoYouTubePopupMenu(popup, video, onSelect);
      const item = listbox.querySelector("#yt-ai-insight-menu-item") as HTMLElement;
      item.click();

      expect(closeSpy).toHaveBeenCalledTimes(1);
      expect(onSelect).toHaveBeenCalledTimes(1);
      expect(onSelect).toHaveBeenCalledWith(video);
      expect(escapeSeen).toBe(false);
    } finally {
      document.removeEventListener("keydown", onDocKeydown);
    }
  });

  it("deduplicates for the same videoId and replaces item when videoId changes", () => {
    const { popup, listbox } = createClassicDropdown();
    const video1 = makeVideo("vid-1", "Regular video");
    const video2 = makeVideo("vid-2", "Did it actually work?");
    const onSelect = mock(() => {});

    expect(injectIntoYouTubePopupMenu(popup, video1, onSelect)).toBe(true);
    expect(injectIntoYouTubePopupMenu(popup, video1, onSelect)).toBe(true);

    const itemsSameVideo = listbox.querySelectorAll("#yt-ai-insight-menu-item");
    expect(itemsSameVideo.length).toBe(1);
    expect(itemsSameVideo[0]?.getAttribute("data-video-id")).toBe("vid-1");
    expect(itemsSameVideo[0]?.textContent).toContain("AI: Summary");

    expect(injectIntoYouTubePopupMenu(popup, video2, onSelect)).toBe(true);
    const itemsChangedVideo = listbox.querySelectorAll("#yt-ai-insight-menu-item");
    expect(itemsChangedVideo.length).toBe(1);
    expect(itemsChangedVideo[0]?.getAttribute("data-video-id")).toBe("vid-2");
    expect(itemsChangedVideo[0]?.textContent).toContain("AI: Answer this");
  });

  it("relaxes Polymer-pinned maxHeight/maxWidth on classic ytd-menu-popup-renderer so the injected item does not cause scrollbars", () => {
    const { dropdown, popup, listbox } = createClassicDropdown();
    dropdown.style.maxHeight = "240px";
    dropdown.style.maxWidth = "216px";
    popup.style.maxHeight = "240px";
    popup.style.maxWidth = "216px";
    popup.style.height = "240px";

    const video = makeVideo("v-scroll", "Regular video");
    const onSelect = mock(() => {});

    expect(injectIntoYouTubePopupMenu(popup, video, onSelect)).toBe(true);

    expect(popup.style.maxHeight).toBe("calc(100vh - 24px)");
    expect(popup.style.maxWidth).toBe("none");
    expect(popup.style.height).toBe("auto");
    expect(dropdown.style.maxHeight).toBe("calc(100vh - 24px)");
    expect(dropdown.style.maxWidth).toBe("none");
    expect(listbox.style.overflowX).toBe("hidden");
  });

  it("dispatches bubbling, composed, cancelable yt-ai:close-youtube-dropdown and skips manual fallback when canceled", () => {
    const { dropdown, popup, listbox } = createClassicDropdown();
    document.documentElement.style.overflow = "hidden";
    document.body.style.overflow = "hidden";

    const backdrop = document.createElement("tp-yt-iron-overlay-backdrop");
    backdrop.setAttribute("opened", "");
    backdrop.style.display = "block";
    let backdropClicked = false;
    backdrop.addEventListener("click", () => {
      backdropClicked = true;
    });
    document.body.appendChild(backdrop);

    const receivedEvents: CustomEvent[] = [];
    const onCloseDropdown = (e: Event) => {
      receivedEvents.push(e as CustomEvent);
      e.preventDefault();
    };
    document.addEventListener("yt-ai:close-youtube-dropdown", onCloseDropdown);

    let escapeSeen = false;
    const onKeydown = (e: Event) => {
      if ((e as KeyboardEvent).key === "Escape") escapeSeen = true;
    };
    document.addEventListener("keydown", onKeydown);

    try {
      const video = makeVideo("v-main-bridge", "Main World Bridge Video");
      const onSelect = mock((_v: VideoMetadata) => {});

      injectIntoYouTubePopupMenu(popup, video, onSelect);
      const item = listbox.querySelector("#yt-ai-insight-menu-item") as HTMLElement;
      item.click();

      expect(receivedEvents).toHaveLength(1);
      const evt = receivedEvents[0]!;
      expect(evt.target === dropdown).toBe(true);
      expect(evt.bubbles).toBe(true);
      expect(evt.composed).toBe(true);
      expect(evt.cancelable).toBe(true);
      expect(evt.defaultPrevented).toBe(true);

      // Manual DOM fallback must be skipped when MAIN-world bridge handles closing
      expect(dropdown.style.display).toBe("block");
      expect(dropdown.hasAttribute("opened")).toBe(true);
      expect(dropdown.getAttribute("aria-hidden")).toBeNull();
      expect(backdropClicked).toBe(false);
      expect(backdrop.hasAttribute("opened")).toBe(true);

      // Scroll-lock is still cleared, onSelect is still called, and Escape is never dispatched
      expect(document.documentElement.style.overflow).toBe("");
      expect(document.body.style.overflow).toBe("");
      expect(onSelect).toHaveBeenCalledTimes(1);
      expect(onSelect).toHaveBeenCalledWith(video);
      expect(escapeSeen).toBe(false);
    } finally {
      document.removeEventListener("yt-ai:close-youtube-dropdown", onCloseDropdown);
      document.removeEventListener("keydown", onKeydown);
    }
  });

  it("falls back to manual DOM close and clears scroll-lock when yt-ai:close-youtube-dropdown is not canceled", () => {
    const { dropdown, popup, listbox } = createClassicDropdown();
    document.documentElement.style.overflow = "hidden";
    document.body.style.overflow = "hidden";

    const backdrop = document.createElement("tp-yt-iron-overlay-backdrop");
    backdrop.setAttribute("opened", "");
    backdrop.style.display = "block";
    let backdropClicked = false;
    backdrop.addEventListener("click", () => {
      backdropClicked = true;
    });
    document.body.appendChild(backdrop);

    let closeEventSeen = false;
    const onCloseDropdown = () => {
      closeEventSeen = true;
    };
    document.addEventListener("yt-ai:close-youtube-dropdown", onCloseDropdown);

    try {
      const video = makeVideo("v-fallback", "Fallback Video");
      const onSelect = mock((_v: VideoMetadata) => {});

      injectIntoYouTubePopupMenu(popup, video, onSelect);
      const item = listbox.querySelector("#yt-ai-insight-menu-item") as HTMLElement;
      item.click();

      expect(closeEventSeen).toBe(true);
      expect(dropdown.style.display).toBe("none");
      expect(dropdown.hasAttribute("opened")).toBe(false);
      expect(dropdown.getAttribute("aria-hidden")).toBe("true");
      expect(backdropClicked).toBe(true);
      expect(backdrop.hasAttribute("opened")).toBe(false);
      expect(document.documentElement.style.overflow).toBe("");
      expect(document.body.style.overflow).toBe("");
      expect(onSelect).toHaveBeenCalledTimes(1);
    } finally {
      document.removeEventListener("yt-ai:close-youtube-dropdown", onCloseDropdown);
    }
  });

  it("blurs focused injected menu item on click so focus is not trapped inside hidden dropdown", () => {
    const { dropdown, popup, listbox } = createClassicDropdown();
    const video = makeVideo("v-focus-item", "Focused Item Video");
    const onSelect = mock(() => {});

    injectIntoYouTubePopupMenu(popup, video, onSelect);
    const item = listbox.querySelector("#yt-ai-insight-menu-item") as HTMLElement;
    item.focus();
    expect(document.activeElement === item).toBe(true);

    item.click();

    expect(document.activeElement === item).toBe(false);
    expect(dropdown.contains(document.activeElement)).toBe(false);
  });

  it("blurs 3-dot trigger button when dropdown.close() restores focus synchronously", () => {
    const { dropdown, popup, listbox } = createClassicDropdown();
    const menuRenderer = document.createElement("ytd-menu-renderer");
    const triggerBtn = document.createElement("button");
    triggerBtn.setAttribute("aria-label", "Action menu");
    menuRenderer.appendChild(triggerBtn);
    document.body.appendChild(menuRenderer);

    (dropdown as HTMLElement & { close?: () => void }).close = () => {
      triggerBtn.focus();
    };

    const video = makeVideo("v-focus-sync", "Sync Focus Restore Video");
    const onSelect = mock(() => {});

    injectIntoYouTubePopupMenu(popup, video, onSelect);
    const item = listbox.querySelector("#yt-ai-insight-menu-item") as HTMLElement;
    item.click();

    expect(document.activeElement === triggerBtn).toBe(false);
  });

  it("blurs 3-dot trigger button when dropdown.close() restores focus in a microtask", async () => {
    const { dropdown, popup, listbox } = createClassicDropdown();
    const triggerBtn = document.createElement("button");
    triggerBtn.setAttribute("aria-label", "More actions");
    document.body.appendChild(triggerBtn);

    (dropdown as HTMLElement & { close?: () => void }).close = () => {
      queueMicrotask(() => {
        triggerBtn.focus();
      });
    };

    const video = makeVideo("v-focus-microtask", "Microtask Focus Restore Video");
    const onSelect = mock(() => {});

    injectIntoYouTubePopupMenu(popup, video, onSelect);
    const item = listbox.querySelector("#yt-ai-insight-menu-item") as HTMLElement;
    item.click();

    await Promise.resolve();
    await Promise.resolve();

    expect(document.activeElement === triggerBtn).toBe(false);
  });

  it("injects idempotent hover and focus-visible highlight styles for the menu item", () => {
    const { popup } = createClassicDropdown();
    const video1 = makeVideo("v-hover-1", "First Video");
    const video2 = makeVideo("v-hover-2", "Second Video");
    const onSelect = mock(() => {});

    injectIntoYouTubePopupMenu(popup, video1, onSelect);
    injectIntoYouTubePopupMenu(popup, video2, onSelect);

    const styleNodes = document.querySelectorAll("#yt-ai-menu-item-styles");
    expect(styleNodes.length).toBe(1);

    const css = styleNodes[0]?.textContent ?? "";
    expect(css).toContain("#yt-ai-insight-menu-item:hover");
    expect(css).toContain("#yt-ai-insight-menu-item:focus-visible");
    expect(css).toContain("var(--yt-spec-10-percent-layer");
  });
});
