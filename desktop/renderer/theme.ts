import { defineTheme } from "@astryxdesign/core/theme";
import { neutralTheme } from "@astryxdesign/theme-neutral/built";

export const kayaTheme = defineTheme({
  name: "kaya-studio",
  extends: neutralTheme,
  tokens: {
    "--color-background-body": "#0e0e14",
    "--color-background-surface": "#191921",
    "--color-background-card": "#191921",
    "--color-text-primary": "#f9f5ef",
    "--color-text-secondary": "#bcb8c7",
    "--color-border": "#393542",
    "--color-accent": "#ffe073",
    "--color-on-accent": "#17121b",
    "--font-family-body": "Geist, Segoe UI, sans-serif",
    "--font-family-heading": "Barlow Condensed, Arial Narrow, sans-serif",
  },
});
