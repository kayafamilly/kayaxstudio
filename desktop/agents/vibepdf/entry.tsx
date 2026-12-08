import { createRoot } from "react-dom/client";
import { VibePdfApp } from "../../../app_store/vibepdf/VibePdfApp";
import type { FileBridge } from "../../../app_store/vibepdf/FileTools";

declare global {
  interface Window {
    vibePdf: {
      save(name: string, bytes: Uint8Array): Promise<boolean>;
      account?: (code: string) => Promise<void>;
      accountClosed?: (listener: () => void) => () => void;
      files?: FileBridge;
    };
  }
}

const locale = new URLSearchParams(location.search).get("lang") === "en" ? "en" : "fr";
document.documentElement.lang = locale;
// Desktop uses the Store's dark shell; the PDF page itself stays white.
document.documentElement.dataset.app = "anythingfile";
document.documentElement.classList.add("af-dark");
createRoot(document.getElementById("root")!).render(
  <VibePdfApp locale={locale} desktop={{ ...window.vibePdf, chatEnabled: new URLSearchParams(location.search).get("private-chat") === "1" }} />,
);
