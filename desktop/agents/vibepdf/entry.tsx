import { createRoot } from "react-dom/client";
import { VibePdfApp } from "../../../app_store/vibepdf/VibePdfApp";

declare global {
  interface Window {
    vibePdf: { save(name: string, bytes: Uint8Array): Promise<boolean> };
  }
}

const locale = new URLSearchParams(location.search).get("lang") === "en" ? "en" : "fr";
document.documentElement.lang = locale;
createRoot(document.getElementById("root")!).render(
  <VibePdfApp locale={locale} desktop={{ save: window.vibePdf.save, chatEnabled: window.location.search.includes("private-chat=1") }} />,
);
