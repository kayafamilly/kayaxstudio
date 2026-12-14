import assert from "node:assert/strict";
import test from "node:test";
import { appVersion, appVersionAllowed, rolloutBucket, testmeFlags, usesGemini4, versionGuard, visibleCategories } from "../app_store/vibetest/flags";

function withEnv(values: Record<string, string | undefined>, run: () => void) {
  const saved = Object.fromEntries(Object.keys(values).map((name) => [name, process.env[name]]));
  for (const [name, value] of Object.entries(values)) {
    if (value === undefined) delete process.env[name];
    else process.env[name] = value;
  }
  try { run(); } finally {
    for (const [name, value] of Object.entries(saved)) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
  }
}

const desktop = (version?: string) => new Headers({ "x-kayax-desktop-device": "a".repeat(64), ...(version ? { "x-kayax-app-version": version } : {}) });

test("defaults keep the current TestMe behaviour", () => {
  withEnv({ TESTME_LIVE_PRIMARY: undefined, TESTME_LIVE_GEMINI4_PERCENT: undefined, TESTME_LANGUAGE_ENABLED: undefined,
    TESTME_SUBJECT_ENABLED: undefined, TESTME_FEATURE_ALLOWLIST: undefined, TESTME_MIN_VERSION: undefined }, () => {
    const flags = testmeFlags();
    assert.equal(flags.livePrimary, "gemini-3.8-live-extended-thinking");
    assert.equal(flags.gemini4Percent, 0);
    assert.equal(usesGemini4("visitor", flags), false);
    assert.deepEqual(visibleCategories("user", flags), { "test-my-language": false, "test-on-my-subject": false });
    assert.equal(appVersionAllowed(desktop(), flags), true);
  });
});

test("rollout percentage and allowlist are read at request time", () => {
  withEnv({ TESTME_LIVE_PRIMARY: "gemini-4-live", TESTME_LIVE_GEMINI4_PERCENT: "100", TESTME_FEATURE_ALLOWLIST: "early, other" }, () => {
    assert.equal(usesGemini4("anyone"), true);
    assert.deepEqual(visibleCategories("early"), { "test-my-language": true, "test-on-my-subject": true });
    assert.deepEqual(visibleCategories(null), { "test-my-language": false, "test-on-my-subject": false });
  });
  withEnv({ TESTME_LIVE_PRIMARY: "gemini-4-live", TESTME_LIVE_GEMINI4_PERCENT: "0" }, () => assert.equal(usesGemini4("anyone"), false));
  withEnv({ TESTME_LIVE_PRIMARY: "gemini-4-live", TESTME_LIVE_GEMINI4_PERCENT: "250" }, () => assert.equal(testmeFlags().gemini4Percent, 100));
  assert.equal(rolloutBucket("same"), rolloutBucket("same"));
  assert.ok(rolloutBucket("same") >= 0 && rolloutBucket("same") < 100);
});

test("outdated Desktop apps receive 426 while the web page is never blocked", async () => {
  withEnv({ TESTME_MIN_VERSION: "1.7.0" }, () => {
    assert.equal(appVersionAllowed(new Headers()), true);
    assert.equal(appVersionAllowed(desktop("1.7.0")), true);
    assert.equal(appVersionAllowed(desktop("1.6.0")), false);
    assert.equal(appVersionAllowed(desktop()), false);
    assert.equal(appVersion(desktop()), "desktop-unversioned");
    assert.equal(appVersion(new Headers()), "web");
  });
  let response: Response | null = null;
  withEnv({ TESTME_MIN_VERSION: "1.7.0" }, () => {
    response = versionGuard(new Request("https://kayaxstudio.test/api/vibetest/access", { headers: desktop("1.6.0") }));
  });
  assert.ok(response);
  assert.equal((response as Response).status, 426);
  assert.deepEqual(await (response as Response).json(), { error: "APP_UPDATE_REQUIRED", minVersion: "1.7.0" });
  withEnv({ TESTME_MIN_VERSION: "not-a-version" }, () => assert.equal(testmeFlags().minVersion, "1.6.0"));
});
