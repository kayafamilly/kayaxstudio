import { loadEnvConfig } from "@next/env";
import { pruneAnalytics } from "../lib/management/analytics";
loadEnvConfig(process.cwd(), false);
pruneAnalytics();
console.log("Analytics retention applied.");
