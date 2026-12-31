"use strict";

const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
const { sha } = require("./engine-source.cjs");

const assetNames = ["stark-engine-darwin-arm64", "stark-engine-win32-x64.exe"];

function manifest(directory, upstream, commit) {
  const assets = assetNames.map(name => {
    const file = path.join(directory, name);
    const stat = fs.lstatSync(file);
    if (!stat.isFile() || !stat.size || stat.size > 512 * 1024 * 1024) throw new Error("Missing or invalid engine asset " + name);
    const sha256 = crypto.createHash("sha256").update(fs.readFileSync(file)).digest("hex");
    return { name, sha256, size: stat.size };
  });
  return Buffer.from(JSON.stringify({ schema: 1, upstream: sha(upstream), commit: sha(commit), assets }) + "\n");
}

function sign(data, privatePem, publicPem) {
  if (!privatePem) throw new Error("STARK_ENGINE_SIGNING_KEY is missing. Builds passed but publication is blocked.");
  if (!publicPem) throw new Error("Missing desktop/electron/engine-signing-public.pem or STARK_ENGINE_PUBLIC_KEY");
  const privateKey = crypto.createPrivateKey(privatePem);
  const publicKey = crypto.createPublicKey(publicPem);
  if (privateKey.asymmetricKeyType !== "ed25519" || publicKey.asymmetricKeyType !== "ed25519") {
    throw new Error("Expected Ed25519 signing keys");
  }
  const signature = crypto.sign(null, data, privateKey);
  if (!crypto.verify(null, data, publicKey, signature)) throw new Error("Signing key does not match the desktop public key");
  return signature.toString("base64") + "\n";
}

if (require.main === module) {
  const { STARK_ENGINE_SIGNING_KEY: secret, STARK_ENGINE_PUBLIC_KEY: configured, GITHUB_SHA, UPSTREAM } = process.env;
  const keyFile = "desktop/electron/engine-signing-public.pem";
  const data = manifest("dist", UPSTREAM, GITHUB_SHA);
  const signature = sign(data, secret, configured?.trim() || (fs.existsSync(keyFile) && fs.readFileSync(keyFile)));
  fs.writeFileSync("dist/stark-engine.json", data, { flag: "wx" });
  fs.writeFileSync("dist/stark-engine.json.sig", signature, { flag: "wx" });
}

module.exports = { assetNames, manifest, sign };
