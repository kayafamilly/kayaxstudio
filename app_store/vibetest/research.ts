import "server-only";
import { lookup } from "node:dns/promises";
import { request as httpsRequest } from "node:https";
import { BlockList } from "node:net";

export const MAX_JOB_TEXT = 20_000;
export const MAX_JOB_URL = 2_048;
export const MAX_COMPANY_NAME = 120;
export type JobPosting = { title: string; employer: string; text: string };

export function publicHttpsUrl(input: string): string | null {
  if (!input || input.length > MAX_JOB_URL) return null;
  try {
    const url = new URL(input);
    const host = url.hostname.toLowerCase();
    if (url.protocol !== "https:" || url.username || url.password || (url.port && url.port !== "443") || !host.includes(".") ||
      host === "localhost" || host.endsWith(".localhost") || host.endsWith(".local") ||
      host.endsWith(".internal") || /^\d+\.\d+\.\d+\.\d+$/.test(host) || host.includes(":")) return null;
    url.hash = "";
    return url.toString();
  } catch {
    return null;
  }
}

const blocked = new BlockList();
for (const [address, prefix] of [
  ["0.0.0.0", 8], ["10.0.0.0", 8], ["100.64.0.0", 10], ["127.0.0.0", 8],
  ["169.254.0.0", 16], ["172.16.0.0", 12], ["192.0.0.0", 24], ["192.0.2.0", 24],
  ["192.168.0.0", 16], ["198.18.0.0", 15], ["198.51.100.0", 24], ["203.0.113.0", 24],
  ["224.0.0.0", 4], ["240.0.0.0", 4],
] as const) blocked.addSubnet(address, prefix, "ipv4");
for (const [address, prefix] of [
  ["::", 128], ["::1", 128], ["64:ff9b::", 96],
  ["2001::", 32], ["2001:db8::", 32], ["2002::", 16], ["fc00::", 7],
  ["fe80::", 10], ["ff00::", 8],
] as const) blocked.addSubnet(address, prefix, "ipv6");

function publicAddress(address: string, family: number): boolean {
  if (family === 4) return !blocked.check(address, "ipv4");
  if (family === 6) {
    const first = Number.parseInt(address.split(":")[0], 16);
    return first >= 0x2000 && first < 0x4000 && !blocked.check(address, "ipv6");
  }
  return false;
}

async function publicPage(input: string, redirects = 0): Promise<string | null> {
  const safeUrl = publicHttpsUrl(input);
  if (!safeUrl || redirects > 2) return null;
  const url = new URL(safeUrl);
  try {
    const addresses = await lookup(url.hostname, { all: true });
    if (!addresses.length || addresses.some((entry) => !publicAddress(entry.address, entry.family))) return null;
    const address = addresses[0];
    return await new Promise<string | null>((resolve, reject) => {
      const req = httpsRequest(url, {
        headers: { "User-Agent": "Mozilla/5.0 (compatible; VibeTest/1.0; +https://kayaxstudio.com)", Accept: "text/html" },
        lookup: (_hostname, options, callback) => {
          if (options.all) callback(null, [address]);
          else callback(null, address.address, address.family);
        },
        timeout: 6_000,
      }, (response) => {
        const location = response.headers.location;
        if (location && response.statusCode && [301, 302, 303, 307, 308].includes(response.statusCode)) {
          response.resume();
          try {
            void publicPage(new URL(location, url).toString(), redirects + 1).then(resolve, reject);
          } catch {
            resolve(null);
          }
          return;
        }
        if (response.statusCode === 403 || response.statusCode === 429) {
          response.resume(); reject(new Error("JOB_SOURCE_BLOCKED")); return;
        }
        if (response.statusCode !== 200 || !/^text\/html\b/i.test(response.headers["content-type"] || "")) {
          response.resume(); resolve(null); return;
        }
        const chunks: Buffer[] = [];
        let size = 0;
        response.on("data", (chunk: Buffer) => {
          size += chunk.length;
          if (size > 600_000) { req.destroy(); resolve(null); return; }
          chunks.push(chunk);
        });
        response.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
        response.on("error", () => resolve(null));
      });
      req.on("timeout", () => req.destroy());
      req.on("error", () => resolve(null));
      req.end();
    });
  } catch (error) {
    if (error instanceof Error && error.message === "JOB_SOURCE_BLOCKED") throw error;
    return null;
  }
}

function htmlText(value: unknown): string {
  if (typeof value !== "string") return "";
  return value.replace(/<br\s*\/?\s*>|<\/(p|li|div)>/gi, "\n").replace(/<[^>]+>/g, " ")
    .replace(/&(?:nbsp|amp|lt|gt|quot|apos|#39);/gi, (match) => ({ "&nbsp;": " ", "&amp;": "&", "&lt;": "<", "&gt;": ">", "&quot;": "\"", "&apos;": "'", "&#39;": "'" })[match.toLowerCase()] || " ")
    .replace(/&#(\d+);/g, (match, number: string) => {
      const point = Number(number);
      return point > 0 && point <= 0x10ffff ? String.fromCodePoint(point) : match;
    })
    .replace(/[\t ]+/g, " ").replace(/\n\s+/g, "\n").trim();
}

function microdataValue(html: string, property: string): string {
  const opening = new RegExp(`<([a-z][\\w:-]*)\\b(?=[^>]*\\bitemprop=["']${property}["'])[^>]*>`, "i").exec(html);
  if (!opening) return "";
  const content = /\bcontent=["']([^"']*)["']/i.exec(opening[0]);
  if (content) return htmlText(content[1]);
  const tags = new RegExp(`<\\/?${opening[1]}\\b[^>]*>`, "gi");
  tags.lastIndex = opening.index + opening[0].length;
  let depth = 1;
  const start = tags.lastIndex;
  for (const tag of html.matchAll(tags)) {
    depth += /^<\//.test(tag[0]) ? -1 : 1;
    if (depth === 0) return htmlText(html.slice(start, tag.index));
  }
  return "";
}

function elementText(html: string, tagName: string, className: string): string {
  const opening = new RegExp(`<${tagName}\\b(?=[^>]*\\bclass=["'][^"']*\\b${className}\\b[^"']*["'])[^>]*>`, "i").exec(html);
  if (!opening) return "";
  const tags = new RegExp(`<\\/?${tagName}\\b[^>]*>`, "gi");
  tags.lastIndex = opening.index + opening[0].length;
  const start = tags.lastIndex;
  let depth = 1;
  for (const tag of html.matchAll(tags)) {
    depth += /^<\//.test(tag[0]) ? -1 : 1;
    if (depth === 0) return htmlText(html.slice(start, tag.index));
  }
  return "";
}

function linkedInJobUrl(input: string): string | null {
  try {
    const url = new URL(input);
    if (url.hostname !== "linkedin.com" && !url.hostname.endsWith(".linkedin.com")) return null;
    const jobId = /^\/jobs\/view\/(?:[^/]*-)?(\d{6,})\/?$/.exec(url.pathname)?.[1];
    return jobId ? `https://www.linkedin.com/jobs-guest/jobs/api/jobPosting/${jobId}` : null;
  } catch { return null; }
}

function linkedInPosting(html: string): JobPosting | null {
  const title = elementText(html, "h2", "top-card-layout__title");
  const employer = elementText(html, "a", "topcard__org-name-link");
  const description = elementText(html, "div", "show-more-less-html__markup");
  if (!title || description.length < 80) return null;
  return { title, employer, text: [title, employer ? `Listing organization: ${employer}` : "", description].filter(Boolean).join("\n").slice(0, 15_000) };
}

export async function jobPostingData(url: string): Promise<JobPosting | null> {
  const linkedInGuestUrl = linkedInJobUrl(url);
  const html = await (linkedInGuestUrl ? publicPage(linkedInGuestUrl) : publicPage(url));
  if (!html) return null;
  if (linkedInGuestUrl) return linkedInPosting(html);
  return postingFromHtml(html, url);
}

function samePostingUrl(postingUrl: string, requestedUrl: string): boolean {
  try {
    const posting = new URL(postingUrl, requestedUrl);
    const requested = new URL(requestedUrl);
    if (posting.origin !== requested.origin || posting.pathname.replace(/\/+$/, "") !== requested.pathname.replace(/\/+$/, "")) return false;
    const significantQuery = (url: URL) => [...url.searchParams].filter(([key]) => !/^(utm_|gclid$|fbclid$|trk$|trackingId$|alternateChannel$|eBP$)/i.test(key))
      .sort(([a, av], [b, bv]) => a.localeCompare(b) || av.localeCompare(bv));
    return JSON.stringify(significantQuery(posting)) === JSON.stringify(significantQuery(requested));
  } catch { return false; }
}

export function postingFromHtml(html: string, requestedUrl: string): JobPosting | null {
  const postings: Array<JobPosting & { url: string }> = [];
  for (const match of html.matchAll(/<script\b[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)) {
    try {
      const root: unknown = JSON.parse(match[1]);
      const queue: unknown[] = [root];
      while (queue.length) {
        const value = queue.shift();
        if (Array.isArray(value)) { queue.push(...value); continue; }
        if (!value || typeof value !== "object") continue;
        const record = value as Record<string, unknown>;
        const types = Array.isArray(record["@type"]) ? record["@type"] : [record["@type"]];
        if (types.some((type) => typeof type === "string" && type.endsWith("JobPosting"))) {
          const title = htmlText(record.title);
          const employer = record.hiringOrganization && typeof record.hiringOrganization === "object"
            ? htmlText((record.hiringOrganization as Record<string, unknown>).name) : "";
          const employmentType = (Array.isArray(record.employmentType) ? record.employmentType : [record.employmentType]).map(htmlText).filter(Boolean).join(", ");
          const body = [record.description, record.responsibilities, record.qualifications, record.skills].map(htmlText).filter(Boolean);
          if (title && body.join("\n").length >= 80) {
            postings.push({ title, employer, url: typeof record.url === "string" ? record.url : "", text: [title, employer ? `Employer: ${employer}` : "", employmentType ? `Employment type in the posting metadata: ${employmentType}` : "", ...body].filter(Boolean).join("\n").slice(0, 15_000) });
          }
        }
        if (record["@graph"]) queue.push(record["@graph"]);
      }
    } catch { /* Invalid structured data is ignored. */ }
  }
  const matching = postings.find((posting) => posting.url && samePostingUrl(posting.url, requestedUrl));
  if (matching) return matching;
  if (postings.length === 1 && !postings[0].url) return postings[0];
  if (postings.length) return null;
  const jobType = /\bitemtype=["']https?:\/\/schema\.org\/JobPosting["']/i.exec(html);
  if (jobType) {
    const jobSection = html.slice(jobType.index);
    const title = microdataValue(jobSection, "title");
    const description = microdataValue(jobSection, "description");
    const employmentType = microdataValue(jobSection, "employmentType");
    const organization = /<([a-z][\w:-]*)\b(?=[^>]*\bitemprop=["']hiringOrganization["'])[^>]*>([\s\S]*?)<\/\1>/i.exec(jobSection);
    const employer = organization ? microdataValue(organization[2], "name") : "";
    if (title && description) return { title, employer, text: [title, employer ? `Employer: ${employer}` : "", employmentType ? `Employment type in the posting metadata: ${employmentType}` : "", description].filter(Boolean).join("\n").slice(0, 15_000) };
  }
  return null;
}

type WikidataSearch = { search?: Array<{ id: string; label?: string; description?: string }> };
type WikidataEntity = { entities?: Record<string, { claims?: Record<string, Array<{ mainsnak?: { datavalue?: { value?: unknown } } }>> }> };

function normalized(value: string): string {
  return value.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

export async function companySource(name: string): Promise<{ name: string; description: string; website: string; wikidataUrl: string } | null> {
  if (!name) return null;
  try {
    const query = new URL("https://www.wikidata.org/w/api.php");
    query.search = new URLSearchParams({ action: "wbsearchentities", search: name, language: "fr", uselang: "fr", format: "json", limit: "8" }).toString();
    const headers = { "User-Agent": "kayaXstudio-VibeTest/1.0 (contact@kayaxstudio.com)" };
    const searchResponse = await fetch(query, { headers, cache: "no-store", signal: AbortSignal.timeout(4_000) });
    if (!searchResponse.ok) return null;
    const candidates = (await searchResponse.json() as WikidataSearch).search || [];
    const matches = candidates.filter((item) => item.label && normalized(item.label) === normalized(name) &&
      /company|business|corporation|organization|organisation|enterprise|entreprise|société|groupe|startup|bank|banque|firm|manufacturer|éditeur|publisher/i.test(item.description || ""));
    if (!matches.length || matches.length > 4) return null;
    const details = new URL("https://www.wikidata.org/w/api.php");
    details.search = new URLSearchParams({ action: "wbgetentities", ids: matches.map((item) => item.id).join("|"), props: "claims", format: "json" }).toString();
    const detailResponse = await fetch(details, { headers, cache: "no-store", signal: AbortSignal.timeout(4_000) });
    if (!detailResponse.ok) return null;
    const data = await detailResponse.json() as WikidataEntity;
    const withWebsite = matches.flatMap((entity) => {
      const websites = data.entities?.[entity.id]?.claims?.P856 || [];
      const website = websites.map((claim) => claim.mainsnak?.datavalue?.value).find((value) => typeof value === "string" && publicHttpsUrl(value)) as string | undefined;
      return website ? [{ entity, website: publicHttpsUrl(website)! }] : [];
    });
    if (withWebsite.length !== 1) return null;
    const { entity, website } = withWebsite[0];
    return { name: entity.label || name, description: entity.description || "", website, wikidataUrl: `https://www.wikidata.org/wiki/${entity.id}` };
  } catch {
    return null;
  }
}
