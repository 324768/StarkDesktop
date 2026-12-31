// The running ACP agent owns the profile and opens the system browser. A
// separate "grok login" process would leave this agent's cached state stale.
function createAccountAuth(bridge) {
  let active;
  let sequence = 0;

  async function info() {
    const result = await bridge.request("_x.ai/auth/info", {}, 10000);
    const profile = result?.result ?? result;
    if (!profile || profile.error) throw new Error("无法读取账号状态，请重试。");
    // An API method or a lingering methodId after logout is not a user profile.
    const hasAccount = Boolean(profile.email || profile.principalId || profile.firstName || profile.lastName);
    return { ...profile, hasAccount };
  }

  async function stopBackend(attempt) {
    if (attempt.sent) {
      await bridge.request("_x.ai/auth/cancel", { request_seq: attempt.id }, 5000).catch(() => {});
    }
  }

  async function cancel() {
    const attempt = active;
    if (!attempt || attempt.cancelled) return;
    attempt.cancelled = true;
    await stopBackend(attempt);
    attempt.dismiss({ cancelled: true });
  }

  async function authenticate(attempt) {
    const init = await bridge.ensureStarted();
    if (attempt.cancelled) return { cancelled: true };
    const method = init?.authMethods?.find(m => m.id === "grok.com" || m.id === "oidc");
    if (!method) throw new Error("当前引擎不支持浏览器登录，请检查账号配置或使用模型提供商。");
    attempt.sent = true;
    try {
      await bridge.request("authenticate", {
        methodId: method.id,
        _meta: { use_oauth: true, force_interactive: true, request_seq: attempt.id },
      }, 300000);
    } catch (error) {
      if (attempt.cancelled) return { cancelled: true };
      if (/timeout|timed out/i.test(error.message)) {
        await stopBackend(attempt);
        throw new Error("登录超时，请重新登录。");
      }
      throw new Error("登录未完成，请检查网络和默认浏览器后重试。");
    }
    if (attempt.cancelled) return { cancelled: true };
    const result = await info();
    if (!result.hasAccount) throw new Error("尚未确认登录，请完成浏览器授权后刷新。");
    return result;
  }

  function signIn() {
    if (active) return active.promise;
    const attempt = { id: ++sequence };
    active = attempt;
    // Some older implementations acknowledge cancel but never complete
    // authenticate. Don't keep the settings page blocked for the full timeout.
    const dismissed = new Promise(resolve => { attempt.dismiss = resolve; });
    attempt.promise = Promise.race([authenticate(attempt), dismissed]).finally(() => { active = null; });
    return attempt.promise;
  }

  async function logout() {
    if (active || !(await info()).hasAccount) throw new Error("请先刷新账号状态。");
    await bridge.request("_x.ai/auth/logout", {}, 15000);
    const result = await info();
    if (result.hasAccount) throw new Error("未能退出登录，请刷新后重试。");
    return result;
  }
  return { info, signIn, cancel, logout };
}

module.exports = { createAccountAuth };
