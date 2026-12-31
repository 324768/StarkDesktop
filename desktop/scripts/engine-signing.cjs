#!/usr/bin/env node
// One-time maintainer command. The private PEM must never enter the repository.
const { generateKeyPairSync, createPublicKey } = require("node:crypto");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

function setup(directory, destination) {
  fs.mkdirSync(directory, { mode: 0o700, recursive: true });
  const secret = path.join(directory, "engine-private.pem");
  if (fs.existsSync(destination)) throw new Error("已有团队公钥，未进行任何替换。");
  if (!fs.existsSync(secret)) {
    const keys = generateKeyPairSync("ed25519");
    fs.writeFileSync(secret, keys.privateKey.export({ type: "pkcs8", format: "pem" }),
      { mode: 0o600, flag: "wx" });
  }
  const key = createPublicKey(fs.readFileSync(secret));
  if (key.asymmetricKeyType !== "ed25519") throw new Error("签名密钥格式无效");
  fs.writeFileSync(destination, key.export({ type: "spki", format: "pem" }), { flag: "wx" });
  return secret;
}

if (require.main === module) {
  const secret = setup(path.join(os.homedir(), ".stark", "signing"),
    path.resolve(__dirname, "../electron/engine-signing-public.pem"));
  console.log("请提交 desktop/electron/engine-signing-public.pem。");
  console.log("仅将以下文件的完整内容保存到 GitHub Actions secret STARK_ENGINE_SIGNING_KEY，勿提交私钥。");
  console.log(secret);
}
module.exports = { setup };
