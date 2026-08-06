"use client";

import { useEffect } from "react";
import type { Locale } from "@/lib/site";

export function LocaleDocument({ children, locale }: { children: React.ReactNode; locale: Locale }) {
  useEffect(() => {
    document.documentElement.lang = locale;
  }, [locale]);

  return <>{children}</>;
}
