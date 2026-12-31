const test = require("node:test");
const assert = require("node:assert/strict");
const { createAccountAuth } = require("../electron/account-auth.cjs");

function fixture(methods = ["xai.api_key", "grok.com"]) {
  const calls = [];
  const challenge = Promise.withResolvers();
  let profile = { methodId: "xai.api_key" };
  const bridge = {
    async ensureStarted() { return { authMethods: methods.map(id => ({ id })) }; },
    async request(method, args) {
      calls.push({ method, args });
      if (method === "authenticate") return challenge.promise;
      if (method === "_x.ai/auth/info") return profile;
      if (method === "_x.ai/auth/cancel") challenge.reject(new Error("cancelled"));
      if (method === "_x.ai/auth/logout") profile = { methodId: "grok.com" };
      return { ok: true };
    },
  };
  const auth = createAccountAuth(bridge);
  return { auth, calls, challenge, update: p => { profile = p; } };
}

test("API credentials alone do not sign in a browser account or allow logout", async () => {
  const { auth, calls } = fixture();
  assert.equal((await auth.info()).hasAccount, false);
  await assert.rejects(auth.logout());
  assert.ok(!calls.some(c => c.method === "_x.ai/auth/logout"));
});

test("account sign-in uses the current agent, deduplicates and verifies the profile on completion", async () => {
  const { auth, calls, challenge, update } = fixture();
  const first = auth.signIn();
  const second = auth.signIn();
  await new Promise(resolve => setImmediate(resolve));
  const logins = calls.filter(c => c.method === "authenticate");
  assert.equal(logins.length, 1);
  assert.equal(logins[0].args.methodId, "grok.com");
  assert.equal(logins[0].args._meta.use_oauth, true);
  assert.equal(logins[0].args._meta.reauth, undefined);
  update({ email: "test@example.invalid", firstName: null });
  challenge.resolve({});
  assert.equal((await first).email, "test@example.invalid");
  assert.equal((await second).hasAccount, true);
  assert.equal((await auth.logout()).hasAccount, false);
});

test("account cancellation targets the pending attempt and never reports success", async () => {
  const { auth, calls } = fixture();
  const login = auth.signIn();
  await new Promise(resolve => setImmediate(resolve));
  await auth.cancel();
  assert.equal((await login).cancelled, true);
  assert.equal(calls[0].args._meta.request_seq, calls[1].args.request_seq);
});

test("unsupported methods, missing profile and backend errors stay distinguishable", async () => {
  await assert.rejects(fixture(["xai.api_key"]).auth.signIn(), /不支持/);
  const missing = fixture();
  missing.challenge.resolve({});
  await assert.rejects(missing.auth.signIn(), /确认/);
  const failed = fixture();
  const login = failed.auth.signIn();
  failed.challenge.reject(new Error("network failed secret=never-show"));
  await assert.rejects(login, error => !error.message.includes("never-show"));
});

test("cancellation unlocks the UI even if an older agent leaves authenticate pending", async () => {
  const auth = createAccountAuth({
    async ensureStarted() { return { authMethods: [{ id: "grok.com" }] }; },
    async request(method) {
      if (method === "authenticate") return new Promise(() => {});
      return { cancelled: true };
    },
  });
  const pending = auth.signIn();
  await new Promise(resolve => setImmediate(resolve));
  await auth.cancel();
  assert.deepEqual(await pending, { cancelled: true });
});

test("a timeout cancels the backend login without claiming user cancellation", async () => {
  const { auth, calls, challenge } = fixture();
  const login = auth.signIn();
  challenge.reject(new Error("RPC timeout for authenticate"));
  await assert.rejects(login, /超时/);
  assert.equal(calls.at(-1).method, "_x.ai/auth/cancel");
});
