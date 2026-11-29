import { afterEach, describe, expect, it } from "bun:test";
import {
  TOAST_HOST_ID,
  dismissQueueToast,
  getToastMessage,
  showQueueToast,
} from "../toast";
import type { EnqueueStatus } from "../../shared/types";

describe("In-page Shadow-DOM Queue Toast", () => {
  afterEach(() => {
    dismissQueueToast();
    document.body.innerHTML = "";
  });

  it("maps each EnqueueStatus to its exact message", () => {
    expect(getToastMessage("queued")).toBe("Queued for AI summary");
    expect(getToastMessage("duplicate-queued")).toBe("Already in AI summary queue");
    expect(getToastMessage("duplicate-ready")).toBe("Summary already ready");
  });

  const cases: Array<{ status: EnqueueStatus; expectedText: string }> = [
    { status: "queued", expectedText: "Queued for AI summary" },
    { status: "duplicate-queued", expectedText: "Already in AI summary queue" },
    { status: "duplicate-ready", expectedText: "Summary already ready" },
  ];

  for (const { status, expectedText } of cases) {
    it(`renders Shadow-DOM toast for status "${status}"`, () => {
      showQueueToast(status, "Test Video Title");

      const host = document.getElementById(TOAST_HOST_ID);
      expect(host).not.toBeNull();
      expect(host?.style.pointerEvents).toBe("none");
      expect(host?.style.position).toBe("fixed");
      expect(host?.shadowRoot).not.toBeNull();

      const text = host?.shadowRoot?.textContent ?? "";
      expect(text).toContain(expectedText);
      expect(text).toContain("Test Video Title");
    });
  }

  it("replaces existing toast on rapid calls without stacking host elements", () => {
    showQueueToast("queued", "First Video");
    showQueueToast("duplicate-queued", "Second Video");
    showQueueToast("duplicate-ready", "Third Video");

    const hosts = document.querySelectorAll(`#${TOAST_HOST_ID}`);
    expect(hosts.length).toBe(1);

    const text = hosts[0]?.shadowRoot?.textContent ?? "";
    expect(text).toContain("Summary already ready");
    expect(text).toContain("Third Video");
    expect(text).not.toContain("First Video");
  });

  it("auto-dismisses after the configured duration", async () => {
    showQueueToast("queued", "Auto-dismiss Video", 30);

    expect(document.getElementById(TOAST_HOST_ID)).not.toBeNull();

    await new Promise((resolve) => setTimeout(resolve, 60));

    expect(document.getElementById(TOAST_HOST_ID)).toBeNull();
  });

  it("includes entrance animation keyframes and reduced-motion media query in Shadow DOM styles", () => {
    showQueueToast("queued", "Animated Video");

    const host = document.getElementById(TOAST_HOST_ID);
    const styleEl = host?.shadowRoot?.querySelector("style");
    const css = styleEl?.textContent ?? "";

    expect(css).toContain("@keyframes ytai-toast-in");
    expect(css).toContain("animation:");
    expect(css).toContain("prefers-reduced-motion: reduce");
  });
});
