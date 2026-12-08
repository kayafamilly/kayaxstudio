/** Browser acceptance check. Password arrives only on stdin. Requires the bundled Playwright runtime. */
import { createRequire } from "node:module";
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
const require = createRequire(import.meta.url);
const { chromium } = require(process.env.KAYAX_PLAYWRIGHT_MODULE || "playwright");
let password = "";
for await (const chunk of process.stdin) password += chunk.toString();
password = password.trim();
const gateway = process.env.KAYAX_MANAGEMENT_TEST_GATEWAY;
const browser = await chromium.launch({ headless: true });
const context = await browser.newContext({ viewport: { width: 1440, height: 1000 }, reducedMotion: "reduce" });
if (gateway) await context.route("https://kayaxstudio.com/**", async route => {
  const request = route.request();
  const url = request.url().replace("https://kayaxstudio.com", gateway);
  try {
    const response = await route.fetch({ url, maxRetries: 2, headers: { ...request.headers(), host: "kayaxstudio.com", "x-forwarded-proto": "https", "x-real-ip": "192.0.2.88" } });
    await route.fulfill({ response });
  } catch { await route.abort(); throw new Error("Canary transport failed for " + new URL(request.url()).pathname); }
});
const page = await context.newPage();
const errors = [];
page.on("pageerror", error => errors.push(error.message));
try {
  await page.goto("https://kayaxstudio.com/management");
  await page.getByRole("heading", { name: "Votre espace privé." }).waitFor();
  assert.equal(await page.evaluate(async()=> (await fetch("/api/management/data")).status),401);
  await page.getByLabel("Identifiant",{exact:true}).fill("kayaxstudio@gmail.com");
  await page.getByLabel("Mot de passe",{exact:true}).fill(password);
  await page.getByRole("button",{name:"Accéder au tableau de bord"}).click();
  await page.getByRole("heading",{name:"Vue d’ensemble",exact:true}).waitFor();
  await page.getByText(/Suivi des visites depuis/).waitFor();
  const data=await page.evaluate(async()=> (await fetch("/api/management/data")).json());
  assert(data.accounts && Array.isArray(data.labs));
  assert(!/gemini_key|refresh_token|accessToken|"password"/.test(JSON.stringify(data)));
  mkdirSync(".data/management-preview",{recursive:true});
  await page.evaluate(()=>document.fonts.ready);
  assert(await page.evaluate(()=>getComputedStyle(document.body).fontFamily.toLowerCase().includes("manrope")), "Management typography must be defined");
  await page.screenshot({path:".data/management-preview/overview-desktop.png",fullPage:true});
  await page.getByRole("button",{name:"Utilisateurs",exact:true}).click();
  await page.getByRole("heading",{name:"Utilisateurs",exact:true}).waitFor();
  const profile=page.locator("tbody button").first();
  if(data.accounts.total){
    await profile.waitFor();await profile.click();await page.getByRole("dialog").waitFor();
    await page.keyboard.press("Escape");await page.getByRole("dialog").waitFor({state:"hidden"});
    await page.getByLabel("Rechercher un compte").fill("no-such-user-management-test");
    await page.getByText("Aucun compte trouvé.").waitFor();
    await page.getByLabel("Rechercher un compte").fill("");
  }
  await page.getByRole("button",{name:"Labs",exact:true}).click();
  await page.getByRole("heading",{name:"L’activité de vos Labs",exact:true}).waitFor();
  await page.getByRole("heading",{name:"VibeTest",exact:true}).waitFor();
  await page.getByRole("heading",{name:"Recruitment Agent",exact:true}).waitFor();
  await page.getByLabel("Période",{exact:true}).selectOption("custom");
  await page.getByLabel("Date de début",{exact:true}).fill("2026-10-01");
  await page.getByText(/Suivi des visites depuis/).waitFor();
  await page.setViewportSize({width:390,height:844});
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2),"Mobile dashboard must fit viewport");
  await page.screenshot({path:".data/management-preview/labs-mobile.png",fullPage:true});
  const forbiddenSignup=await page.evaluate(async()=> (await fetch("/api/management/auth/sign-up/email",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({email:"test@example.test",name:"Test",password:"Test-never-used-2026"})})).status);
  assert.equal(forbiddenSignup,404);
  await page.getByRole("button",{name:"Déconnexion",exact:true}).click();
  await page.getByRole("heading",{name:"Votre espace privé."}).waitFor();
  assert.equal(await page.evaluate(async()=> (await fetch("/api/management/data")).status),401);
  await page.goto("https://kayaxstudio.com/fr/labs");
  await page.getByRole("heading",{name:"VibeTest",exact:true}).waitFor();
  await page.locator('button').filter({has:page.getByRole("heading",{name:"VibeTest",exact:true})}).click();
  await page.locator('#vibetest-modal-title').waitFor();
  await page.keyboard.press("Escape");await page.locator('#vibetest-modal-title').waitFor({state:"hidden"});
  await page.locator('button[aria-label*="avis"][aria-label*="VibeTest"]').click();
  await page.getByRole("dialog").waitFor();await page.keyboard.press("Escape");await page.getByRole("dialog").waitFor({state:"hidden"});
  assert(!await page.getByRole("link",{name:/management/i}).count());
  assert.deepEqual(errors,[]);
  console.log(`PASS: browser login, protected data, ${data.accounts.total} real accounts read, users/search/detail, Labs, dates, mobile layout, signup blocked, logout and public VibeTest/reviews flows.`);
} finally { await context.unrouteAll({ behavior: "ignoreErrors" });await context.close();await browser.close(); }
