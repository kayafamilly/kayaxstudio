import { headers } from "next/headers";
import { administrator } from "@/lib/management/auth";
import { ManagementDashboard } from "@/components/ManagementDashboard";
export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export default async function ManagementPage() {
  const session = await administrator(await headers());
  return <ManagementDashboard authenticated={Boolean(session)} />;
}
