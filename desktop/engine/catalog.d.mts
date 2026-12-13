import type { KeyLike } from "node:crypto";

export interface SignedDesktopApp {
  id: string;
  version: string;
  minEngineVersion: string;
  kind: "agent" | "app";
  name: Record<"fr" | "en", string>;
  description: Record<"fr" | "en", string>;
  category: Record<"fr" | "en", string>;
  minVersion?: string;
  releaseNotes?: Record<"fr" | "en", string>;
}

export function readSignedCatalog(raw: string | Buffer, publicKey: KeyLike | Buffer): SignedDesktopApp[];
export function compareVersion(a: string, b: string): number;
export function supportsDesktopApp(platform: NodeJS.Platform, id: string): boolean;
