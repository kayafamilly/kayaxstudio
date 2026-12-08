export type FileParameters = Record<string, string | number | boolean | number[]>;
export type FileStep = { operation: string; inputs: string[]; options: FileParameters };
export type FileRule = {
  type: "enum" | "integer" | "number" | "string" | "boolean" | "pages" | "box";
  values?: (string | number)[];
  min?: number;
  max?: number;
};
export type FileTool = {
  input: string | string[];
  module: string;
  fr: string;
  en: string;
  options: Record<string, FileRule>;
  required?: string[];
  output: string | string[];
  group?: boolean;
  secret?: string;
};
export const MAX_FILE_BATCH: number;
export const MAX_FILE_PLAN_BYTES: number;
export const formats: Readonly<Record<string, string[]>>;
export const operations: Readonly<Record<string, FileTool>>;
export function fileExtension(name: string): string;
export function knownExtension(name: string): boolean;
export function accepts(tool: FileTool, name: string): boolean;
export function validatePlan(value: unknown): FileStep[];
