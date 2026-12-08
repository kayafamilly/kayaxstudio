import type { KeyLike } from "node:crypto";

interface DownloadTarget {
  platform: "macOS" | "Linux";
  arch: "x64" | "arm64";
  format: "dmg" | "deb" | "rpm";
  version: string;
}

export interface DesktopDownload extends DownloadTarget {
  bytes: number;
  sha256: string;
  name: string;
}

export const downloadsFormat: string;
export const downloadsManifest: string;
export function parseDownloadName(name: string): DownloadTarget | null;
export function readDownloadsManifest(raw: string, publicKey: KeyLike | Buffer): DesktopDownload[];
