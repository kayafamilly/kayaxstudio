
const endpoint = "https://api.brevo.com/v3";

export async function sendAccountEmail(to: string, subject: string, textContent: string): Promise<void> {
  const apiKey = process.env.BREVO_API_KEY;
  if (!apiKey) throw new Error("BREVO_API_KEY is not configured");
  const response = await fetch(`${endpoint}/smtp/email`, {
    method: "POST",
    headers: { "api-key": apiKey, "content-type": "application/json", accept: "application/json" },
    body: JSON.stringify({
      sender: { name: "kayaXstudio", email: "contact@kayaxstudio.com" },
      to: [{ email: to }], subject, textContent,
      tags: ["kayaxstudio-account"],
    }),
    cache: "no-store",
    signal: AbortSignal.timeout(8_000),
  });
  if (!response.ok) throw new Error(`ACCOUNT_EMAIL_FAILED_${response.status}`);
}

export async function syncNewsletter(email: string, name: string, subscribed: boolean): Promise<void> {
  const apiKey = process.env.BREVO_API_KEY;
  const listId = Number(process.env.BREVO_NEWSLETTER_LIST_ID);
  if (!apiKey || !Number.isSafeInteger(listId) || listId <= 0) throw new Error("NEWSLETTER_NOT_CONFIGURED");
  const url = subscribed ? `${endpoint}/contacts` : `${endpoint}/contacts/${encodeURIComponent(email)}`;
  const response = await fetch(url, {
    method: subscribed ? "POST" : "PUT",
    headers: { "api-key": apiKey, "content-type": "application/json", accept: "application/json" },
    body: JSON.stringify(subscribed
      ? { email, attributes: { FIRSTNAME: name }, listIds: [listId], updateEnabled: true }
      : { unlinkListIds: [listId] }),
    cache: "no-store",
    signal: AbortSignal.timeout(8_000),
  });
  if (!response.ok && !(response.status === 404 && !subscribed)) throw new Error(`NEWSLETTER_SYNC_FAILED_${response.status}`);
}
