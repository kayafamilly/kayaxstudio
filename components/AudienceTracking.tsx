"use client";
import { useEffect } from "react";
import { usePathname } from "next/navigation";
import { telemetry } from "@/lib/management/telemetry-client";
let lastPath = "";
export function AudienceTracking() {
  const path = usePathname();
  useEffect(() => {
    const measure = () => {
      if (path === lastPath || document.visibilityState !== "visible") return;
      lastPath = path;
      telemetry("page_view");
      if (/^\/(fr|en)\/labs\/gmailvibe$/.test(path))
        telemetry("app_open", "GmailVibe");
      if (/^\/(fr|en)\/labs\/vibepdf$/.test(path))
        telemetry("app_open", "VibePDF");
    };
    measure();
    document.addEventListener("visibilitychange", measure);
    return () => document.removeEventListener("visibilitychange", measure);
  }, [path]);
  return null;
}
