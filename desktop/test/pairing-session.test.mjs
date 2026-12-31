import test, { after, mock } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import os from "node:os";
import { join } from "node:path";
import { Readable } from "node:stream";
import { watchPairingCountdown } from "../src/utils/pairingCountdown.ts";

// The service resolves its store and SSH paths at module load.
const home = mkdtempSync(join(os.tmpdir(), "stark-pairing-"));
after(() => rmSync(home, { recursive: true, force: true }));
const require = createRequire(import.meta.url);
const QRCode = require("qrcode");
const homedir = mock.method(os, "homedir", () => home);
const { ConnectionsService } = require("../electron/connections-service.cjs");
homedir.mock.restore();
const inactive = { ok: false, reason: "inactive" };

function setup(t) {
  t.mock.method(os, "networkInterfaces", () => ({}));
  const service = new ConnectionsService();
  service.httpServer = { close: done => done() };
  service.boundPort = 38420;
  service.startServer = () => assert.fail("a timer must never start a gateway");
  return service;
}

async function pair(service, body) {
  const req = Object.assign(Readable.from([JSON.stringify(body)]), {
    method: "POST", url: "/api/pair", headers: { "user-agent": "iPhone" },
  });
  let reply;
  await service.handleHttpRequest(req, {
    setHeader() {}, writeHead() {}, end(data) { reply = JSON.parse(data); },
  });
  return reply;
}

function pairingWindow(t) {
  t.mock.timers.enable({ apis: ["Date", "setTimeout"], now: 1_000_000 });
  return Object.assign(new EventTarget(), {
    document: Object.assign(new EventTarget(), { hidden: false }),
    setTimeout, clearTimeout,
  });
}

test("the visible countdown refreshes once at expiry and stops on dismissal", t => {
  const host = pairingWindow(t);
  let seconds, renewals = 0;
  const watch = () => watchPairingCountdown(Date.now() + 300_000, n => seconds = n, () => renewals++, host);
  watch();
  assert.equal(seconds, 300);
  t.mock.timers.tick(299_000);
  assert.equal(seconds, 1);
  assert.equal(renewals, 0);
  t.mock.timers.tick(1_000);
  host.dispatchEvent(new Event("focus"));
  assert.equal(renewals, 1);
  const dismiss = watch();
  dismiss();
  t.mock.timers.tick(300_000);
  host.dispatchEvent(new Event("pageshow"));
  assert.equal(renewals, 1);
});

test("a hidden pairing window resumes after two hours without issuing duplicate codes", t => {
  const host = pairingWindow(t);
  let renewals = 0;
  watchPairingCountdown(Date.now() + 300_000, () => {}, () => renewals++, host);
  host.document.hidden = true;
  host.document.dispatchEvent(new Event("visibilitychange"));
  t.mock.timers.tick(7_200_000);
  assert.equal(renewals, 0);
  host.document.hidden = false;
  host.document.dispatchEvent(new Event("visibilitychange"));
  host.dispatchEvent(new Event("focus"));
  host.dispatchEvent(new Event("pageshow"));
  assert.equal(renewals, 1);
});

test("a five-minute QR expires exactly on time and renews after a two-hour sleep", async t => {
  const service = setup(t);
  const start = Date.parse("2026-12-31T12:30:00+08:00");
  let now = start;
  t.mock.method(Date, "now", () => now);
  const changes = [];
  service.on("changed", state => changes.push(state.activePairingId));
  const first = await service.createPairingSession("lan");
  assert.equal(first.expiresAt, start + 300_000);
  assert.equal(service.getState().activePairingId, first.id);
  assert.notEqual(first.id, first.code);
  now = first.expiresAt;
  assert.equal((await pair(service, { code: first.code })).ok, false);
  assert.equal((await pair(service, { pin: first.pin })).ok, false);
  now = start + 7_200_000;
  const next = await service.createPairingSession("lan", first.id);
  assert.equal(next.expiresAt, now + 300_000);
  assert.notEqual(next.id, first.id);
  assert.notEqual(next.pin, first.pin);
  assert.notEqual(next.pairUrl, first.pairUrl);
  assert.notEqual(next.qrSvg, first.qrSvg);
  assert.equal(new URL(next.pairUrl).searchParams.get("code"), next.code);
  assert.equal((await pair(service, { code: first.code })).ok, false);
  assert.equal((await pair(service, { pin: first.pin })).ok, false);
  const result = await pair(service, { code: next.code });
  assert.equal(result.ok, true);
  assert.equal((await pair(service, { pin: next.pin })).ok, false);
  assert.deepEqual(await service.createPairingSession("lan", next.id), inactive);
  assert.deepEqual(changes, [first.id, next.id, null]);
  now += 7_200_000;
  const device = service.authenticateRequest({ headers: { authorization: "Bearer " + result.token } });
  assert.equal(device.id, result.deviceId);
});

test("a PIN consumes both credentials even while a replacement QR is rendering", async t => {
  const service = setup(t);
  const first = await service.createPairingSession("lan");
  let finish;
  t.mock.method(QRCode, "toString", () => new Promise(resolve => { finish = resolve; }));
  const pending = service.createPairingSession("lan", first.id);
  assert.equal((await pair(service, { pin: first.pin })).ok, true);
  finish("<svg/>");
  assert.deepEqual(await pending, inactive);
  assert.equal((await pair(service, { code: first.code })).ok, false);
  assert.equal(service.getState().activePairingId, null);
});

test("manual refresh and shutdown both invalidate stale timer requests", async t => {
  const service = setup(t);
  const first = await service.createPairingSession("lan");
  const pending = service.createPairingSession("lan", first.id);
  const newer = await service.createPairingSession("lan");
  assert.deepEqual(await pending, inactive);
  assert.deepEqual(await service.createPairingSession("lan", first.id), inactive);
  assert.equal(service.getState().activePairingId, newer.id);
  const closing = service.createPairingSession("lan", newer.id);
  await service.stopServer();
  assert.deepEqual(await closing, inactive);
  assert.deepEqual(await service.createPairingSession("lan", newer.id), inactive);
  assert.equal(service.getState().activePairingId, null);
});

test("a failed render leaves the session renewable in the selected network mode", async t => {
  const service = setup(t);
  service.tunnelUrl = "https://example.invalid";
  const first = await service.createPairingSession("tunnel");
  t.mock.method(QRCode, "toString", async () => { throw new Error("render failed"); }, { times: 1 });
  await assert.rejects(service.createPairingSession("tunnel", first.id), /render failed/);
  assert.equal(service.getState().activePairingId, first.id);
  const next = await service.createPairingSession("tunnel", first.id);
  assert.equal(next.baseUrl, service.tunnelUrl);
  assert.notEqual(next.id, first.id);
});
