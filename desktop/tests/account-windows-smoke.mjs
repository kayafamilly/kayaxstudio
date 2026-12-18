import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtemp } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { _electron as electron } from "playwright-core";
import { accountPrompt, parseAccountReturn } from "../engine/account-flow.mjs";

const link = "kayaxstudio://account/verified?locale=fr&app=voiceme";
assert.deepEqual(parseAccountReturn(["electron", link]), { locale: "fr", id: "voiceme" });
for (const invalid of [link + "&token=secret", link + "&app=vibepdf", link + "#x",
  "kayaxstudio://account@external.test/verified?locale=fr", "kayaxstudio://account/verified?locale=fr&app=foreign"]) {
  assert.equal(parseAccountReturn([invalid]), null);
}
assert.deepEqual(accountPrompt("ACCOUNT_REQUIRED", "fr").buttons, ["Se connecter", "Créer un compte gratuit", "Annuler"]);
assert.equal(accountPrompt("API_KEY_REQUIRED", "fr").modes[0], "key");

const shell = resolve(fileURLToPath(new URL("../", import.meta.url)));
const executablePath = process.env.KAYAX_TEST_ELECTRON || join(shell, "node_modules", "electron", "dist", "electron.exe");
const profile = await mkdtemp(join(tmpdir(), "kayax-account-link-"));
const visited = [];
const server = createServer((req, res) => {
  const url = new URL(req.url, "http://localhost");
  if (url.pathname.startsWith("/fr/account")) visited.push(url.pathname);
  if (url.pathname === "/fr/account") {
    assert.equal(url.searchParams.get("from"), "desktop-app");
    assert.equal(url.searchParams.get("app"), "voiceme");
    assert.equal(url.searchParams.get("verified"), "1");
    assert.equal(url.searchParams.get("mode"), "login");
    res.setHeader("Content-Type", "text/html; charset=utf-8");
    return res.end('<h1>Connexion Desktop</h1><a href="/fr/account/desktop-verified">Continuer</a>');
  }
  if (url.pathname === "/fr/account/onboarding") {
    res.setHeader("Content-Type", "text/html; charset=utf-8");
    return res.end('<h1>Configurer votre clé Google AI Studio</h1><a href="/fr/account?desktop=return">Plus tard</a>');
  }
  if (url.pathname === "/fr/account/desktop-verified") return res.end("Verified");
  res.writeHead(404).end();
});
await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
const origin = `http://127.0.0.1:${server.address().port}`;
const env = { ...process.env, KAYAX_DESKTOP_PROFILE: profile, KAYAX_DESKTOP_SOURCE: origin, KAYAX_DESKTOP_FEED: origin + "/" };
const launch = args => electron.launch({ executablePath, env, args: [shell, ...args], timeout: 70_000 });
let desktop;
try {
  desktop = await launch([]);
  const store = await desktop.firstWindow();
  await store.waitForURL("kayax://store/");
  const next = desktop.waitForEvent("window");
  const relaunch = spawn(executablePath, [shell, link], { env, stdio: "ignore", windowsHide: true });
  const exit = new Promise((resolve, reject) => {
    relaunch.once("exit", resolve);
    relaunch.once("error", reject);
  });
  const account = await next;
  await account.getByRole("heading", { name: "Connexion Desktop" }).waitFor();
  assert.equal(await exit, 0);
  await account.getByRole("link", { name: "Continuer" }).click();
  await account.getByRole("heading", { name: "Configurer votre clé Google AI Studio" }).waitFor();
  assert.deepEqual(visited, ["/fr/account", "/fr/account/desktop-verified", "/fr/account/onboarding"]);
  const closed = account.waitForEvent("close");
  await account.getByRole("link", { name: "Plus tard" }).click();
  await closed;
  await desktop.close();
  desktop = undefined;

  desktop = await launch([link]);
  let login = desktop.windows().find(page => page.url().includes("/account?"));
  if (!login) {
    const pages = desktop.windows();
    if (pages.length > 1) login = pages[1];
    else login = await desktop.waitForEvent("window", { timeout: 12000 });
  }
  assert(login, "A cold deep link must open the Desktop login window");
  await login.getByRole("heading", { name: "Connexion Desktop" }).waitFor();
  console.log("PASS Windows account return when Desktop is open and closed, native guide and return.");
} finally {
  await desktop?.close();
  server.close();
}
