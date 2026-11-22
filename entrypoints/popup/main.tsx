import { createRoot } from "react-dom/client";
import { SettingsPanel } from "../../src/options/SettingsPanel";
import { setToolbarPopupWidth } from "../../src/options/popup-layout";

const popupViews = typeof chrome !== "undefined" ? chrome.extension?.getViews?.({ type: "popup" }) ?? [] : [];
setToolbarPopupWidth(document.body, window, popupViews);
createRoot(document.getElementById("root")!).render(<SettingsPanel />);
