/** Preserve the browser-sized toolbar popup while allowing ordinary tabs to shrink. */
export function setToolbarPopupWidth(
  body: HTMLElement,
  currentWindow: Window,
  popupViews: readonly Window[],
): void {
  if (popupViews.includes(currentWindow)) body.style.width = "420px";
}
