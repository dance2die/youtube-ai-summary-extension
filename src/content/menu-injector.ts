import { classifyVideo } from "../shared/classifier";
import type { VideoMetadata } from "../shared/types";
import { CLOSE_YOUTUBE_DROPDOWN_EVENT } from "./youtube-queue-bridge";

const INJECTED_ITEM_ID = "yt-ai-insight-menu-item";
const MENU_ITEM_STYLE_ID = "yt-ai-menu-item-styles";
const THREE_DOT_BUTTON_SELECTOR =
  'button[aria-label*="Action menu" i], button[aria-label*="More actions" i], button[aria-label*="작업 메뉴" i]';

/**
 * Injects an idempotent stylesheet so our menu item highlights on hover and
 * keyboard focus just like YouTube's native 3-dot menu items (dark & light themes).
 */
function ensureMenuItemStyles(): void {
  if (document.getElementById(MENU_ITEM_STYLE_ID)) return;

  const container = document.head ?? document.documentElement;
  if (!container) return;

  const style = document.createElement("style");
  style.id = MENU_ITEM_STYLE_ID;
  style.textContent = `
    #${INJECTED_ITEM_ID}:hover,
    #${INJECTED_ITEM_ID}:focus-visible {
      background-color: var(--yt-spec-10-percent-layer, rgba(255, 255, 255, 0.1));
    }
  `;
  container.appendChild(style);
}

/**
 * Finds the list container inside either classic ytd-menu-popup-renderer
 * or newer yt-sheet-view-model / yt-list-view-model popups.
 */
function findMenuListContainer(popup: Element): Element | null {
  return (
    popup.querySelector("tp-yt-paper-listbox#items") ||
    popup.querySelector("tp-yt-paper-listbox") ||
    popup.querySelector("yt-list-view-model") ||
    popup.querySelector('[role="menu"]') ||
    popup.querySelector('[role="listbox"]') ||
    (popup.matches("ytd-menu-popup-renderer") ? popup : null)
  );
}

/**
 * Relaxes Polymer's pre-injection max-height/max-width caps on classic
 * ytd-menu-popup-renderer / tp-yt-iron-dropdown popups so appending our item
 * does not trigger unnecessary vertical or horizontal scrollbars.
 */
function relaxPopupSizeConstraints(popup: Element, listbox: Element): void {
  if (popup instanceof HTMLElement) {
    popup.style.maxHeight = "calc(100vh - 24px)";
    popup.style.maxWidth = "none";
    popup.style.height = "auto";
  }

  const dropdown = popup.closest("tp-yt-iron-dropdown") as HTMLElement | null;
  if (dropdown) {
    dropdown.style.maxHeight = "calc(100vh - 24px)";
    dropdown.style.maxWidth = "none";
  }

  if (listbox instanceof HTMLElement) {
    listbox.style.overflowX = "hidden";
  }
}

/**
 * Injects our dynamic AI menu item into YouTube's native 3-dot (⋮) popup menu (REQ-1.5).
 */
export function injectIntoYouTubePopupMenu(
  popup: Element,
  metadata: VideoMetadata,
  onSelect: (video: VideoMetadata) => void,
): boolean {
  const listbox = findMenuListContainer(popup);
  if (!listbox) return false;

  ensureMenuItemStyles();

  const { menuLabel } = classifyVideo(metadata.title, metadata.isShorts);

  // Avoid duplicate injection if already present for the same label
  const existing = listbox.querySelector(`#${INJECTED_ITEM_ID}`);
  if (existing) {
    if (existing.getAttribute("data-video-id") === metadata.videoId) {
      relaxPopupSizeConstraints(popup, listbox);
      return true;
    }
    existing.remove();
  }

  const isModernList = listbox.tagName.toLowerCase() === "yt-list-view-model";
  const item = document.createElement(isModernList ? "yt-list-item-view-model" : "tp-yt-paper-item");
  item.id = INJECTED_ITEM_ID;
  item.setAttribute("data-video-id", metadata.videoId);
  item.setAttribute("role", "menuitem");
  item.setAttribute("tabindex", "0");
  item.style.cssText =
    "display:flex;align-items:center;gap:12px;padding:0 16px;min-height:36px;box-sizing:border-box;white-space:nowrap;cursor:pointer;font-family:Roboto,Arial,sans-serif;font-size:14px;font-weight:500;color:#A8C7FA;";

  const icon = document.createElement("span");
  icon.textContent = "✦";
  icon.style.cssText = "font-size:16px;line-height:1;color:#A8C7FA;";

  const label = document.createElement("span");
  label.textContent = menuLabel;

  item.appendChild(icon);
  item.appendChild(label);

  item.addEventListener("click", (e) => {
    e.preventDefault();
    e.stopPropagation();

    // Properly close YouTube's iron-dropdown without dispatching Escape
    // (a bubbling Escape keydown triggers YouTube's global "Close queue?" dialog)
    const dropdown = popup.closest("tp-yt-iron-dropdown") as
      | (HTMLElement & { close?: () => void })
      | null;

    // Release focus from the injected item (or any element inside the dropdown) before closing
    item.blur();
    if (document.activeElement instanceof HTMLElement && dropdown?.contains(document.activeElement)) {
      document.activeElement.blur();
    }

    if (dropdown) {
      if (typeof dropdown.close === "function") {
        dropdown.close();
      } else {
        const closeEvent = new CustomEvent(CLOSE_YOUTUBE_DROPDOWN_EVENT, {
          bubbles: true,
          composed: true,
          cancelable: true,
        });
        dropdown.dispatchEvent(closeEvent);

        if (!closeEvent.defaultPrevented) {
          const backdrop = document.querySelector(
            "tp-yt-iron-overlay-backdrop[opened]",
          ) as HTMLElement | null;
          if (backdrop) {
            backdrop.click();
            backdrop.removeAttribute("opened");
            backdrop.style.display = "none";
          }
          dropdown.style.display = "none";
          dropdown.removeAttribute("opened");
          dropdown.setAttribute("aria-hidden", "true");
        }
      }
    }

    // Ensure YouTube's overlay scroll-lock is cleared
    document.documentElement.style.removeProperty("overflow");
    document.body.style.removeProperty("overflow");

    // Ensure focus is not trapped on a hidden element or restored onto the 3-dot trigger button
    const activeAfterClose = document.activeElement;
    if (
      activeAfterClose instanceof HTMLElement &&
      activeAfterClose !== document.body &&
      activeAfterClose !== document.documentElement
    ) {
      activeAfterClose.blur();
    }

    queueMicrotask(() => {
      const active = document.activeElement;
      if (
        active instanceof HTMLElement &&
        (Boolean(dropdown?.contains(active)) ||
          Boolean(active.closest("ytd-menu-renderer")) ||
          active.matches(THREE_DOT_BUTTON_SELECTOR))
      ) {
        active.blur();
      }
    });

    onSelect(metadata);
  });

  listbox.appendChild(item);
  relaxPopupSizeConstraints(popup, listbox);
  return true;
}

function injectIntoAllVisibleMenus(
  metadata: VideoMetadata,
  onSelect: (video: VideoMetadata) => void,
): void {
  const candidates = document.querySelectorAll(
    "tp-yt-iron-dropdown:not([aria-hidden='true']) ytd-menu-popup-renderer, tp-yt-iron-dropdown:not([aria-hidden='true']) yt-sheet-view-model, ytd-menu-popup-renderer",
  );

  for (const popup of Array.from(candidates)) {
    const dropdown = popup.closest("tp-yt-iron-dropdown") as HTMLElement | null;
    if (dropdown && dropdown.style.display === "none") continue;
    injectIntoYouTubePopupMenu(popup, metadata, onSelect);
  }
}

/**
 * Observes both 3-dot button clicks and DOM mutations so the AI item is
 * reliably injected regardless of YouTube's async menu rendering timing.
 */
export function observeYouTubeThreeDotMenu(
  getActiveVideo: () => VideoMetadata | null,
  onSelect: (video: VideoMetadata) => void,
): MutationObserver {
  // 1. Trigger injection shortly after any 3-dot (⋮) button click
  document.addEventListener(
    "click",
    (e) => {
      if (!(e.target instanceof Element)) return;
      const isMenuBtn = e.target.closest(
        'ytd-menu-renderer button, button[aria-label*="Action menu" i], button[aria-label*="More actions" i], button[aria-label*="작업 메뉴" i]',
      );
      if (!isMenuBtn) return;

      for (const delay of [30, 100, 250]) {
        setTimeout(() => {
          const activeVideo = getActiveVideo();
          if (activeVideo) injectIntoAllVisibleMenus(activeVideo, onSelect);
        }, delay);
      }
    },
    true,
  );

  // 2. Also watch DOM mutations on dropdowns & menu listboxes
  const observer = new MutationObserver(() => {
    const activeVideo = getActiveVideo();
    if (!activeVideo) return;
    injectIntoAllVisibleMenus(activeVideo, onSelect);
  });

  observer.observe(document.body, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ["opened", "style", "aria-hidden"],
  });

  return observer;
}
