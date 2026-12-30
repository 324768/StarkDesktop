const fs = require("fs");
const os = require("os");
const path = require("path");

const STARK_PETS_DIR = path.join(os.homedir(), ".stark", "pets");
const CODEX_PETS_DIR = path.join(os.homedir(), ".codex", "pets");

const IMAGE_MIME_BY_EXT = {
  ".webp": "image/webp",
  ".png": "image/png",
  ".gif": "image/gif",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".svg": "image/svg+xml",
};

const BUILTIN_COMPANIONS = [
  {
    id: "none",
    displayName: "无",
    description: "轻量级 S.T.A.R.K. 小伙伴",
    kind: "none",
    source: "builtin",
    removable: false,
  },
  {
    id: "stark",
    displayName: "S.T.A.R.K.",
    description: "The original S.T.A.R.K. companion.",
    kind: "builtin-pixel",
    source: "builtin",
    removable: false,
  },
  {
    id: "dewey",
    displayName: "Dewey",
    description: "A calm companion for focused workspace days",
    kind: "builtin-pixel",
    source: "builtin",
    removable: false,
  },
  {
    id: "fireball",
    displayName: "Fireball",
    description: "Hot path energy for fast iteration.",
    kind: "builtin-pixel",
    source: "builtin",
    removable: false,
  },
];

function fileToDataUrl(filePath) {
  try {
    if (!filePath || !fs.existsSync(filePath)) return null;
    const stat = fs.statSync(filePath);
    if (!stat.isFile() || stat.size === 0 || stat.size > 16 * 1024 * 1024) return null;
    const ext = path.extname(filePath).toLowerCase();
    const mime = IMAGE_MIME_BY_EXT[ext] || "image/png";
    const buf = fs.readFileSync(filePath);
    return `data:${mime};base64,${buf.toString("base64")}`;
  } catch {
    return null;
  }
}

function resolveSpriteFile(petDir, manifest) {
  const candidates = [];
  if (manifest?.spritesheetPath) candidates.push(manifest.spritesheetPath);
  if (manifest?.imagePath) candidates.push(manifest.imagePath);
  if (manifest?.avatarPath) candidates.push(manifest.avatarPath);
  candidates.push(
    "spritesheet.webp",
    "spritesheet.png",
    "sprite.webp",
    "sprite.png",
    "avatar.gif",
    "avatar.webp",
    "avatar.png"
  );
  for (const rel of candidates) {
    if (!rel || typeof rel !== "string") continue;
    const full = path.resolve(petDir, rel);
    if (!full.startsWith(path.resolve(petDir))) continue;
    if (fs.existsSync(full) && fs.statSync(full).isFile()) {
      return { full, rel };
    }
  }
  return null;
}

function scanPetsDir(baseDir, source) {
  const results = [];
  try {
    if (!fs.existsSync(baseDir)) return results;
    const entries = fs.readdirSync(baseDir, { withFileTypes: true });
    for (const ent of entries) {
      if (!ent.isDirectory() || ent.name.startsWith(".")) continue;
      const petDir = path.join(baseDir, ent.name);
      const manifestPath = path.join(petDir, "pet.json");
      let manifest = null;
      if (fs.existsSync(manifestPath)) {
        try {
          manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
        } catch {
          manifest = null;
        }
      }
      const foundSprite = resolveSpriteFile(petDir, manifest);
      if (!foundSprite) continue;

      const dataUrl = fileToDataUrl(foundSprite.full);
      if (!dataUrl) continue;

      const isSingleImage =
        manifest?.kind === "image" ||
        manifest?.spriteVersionNumber === 0 ||
        /\.(gif|svg)$/i.test(foundSprite.full);

      const spriteVersion = isSingleImage
        ? 0
        : typeof manifest?.spriteVersionNumber === "number"
          ? manifest.spriteVersionNumber
          : undefined;

      const rawId = String(manifest?.id || ent.name).trim();
      const id = source === "codex" ? `codex:${rawId}` : `stark:${rawId}`;

      results.push({
        id,
        rawId,
        displayName: String(manifest?.displayName || manifest?.name || ent.name),
        description: String(manifest?.description || "自定义开源动态桌宠"),
        kind: isSingleImage ? "image" : "spritesheet",
        spriteVersionNumber: spriteVersion,
        columns: Number(manifest?.columns) || 8,
        rows: Number(manifest?.rows) || (spriteVersion === 1 ? 9 : spriteVersion === 2 ? 11 : undefined),
        cellWidth: Number(manifest?.cellWidth) || 192,
        cellHeight: Number(manifest?.cellHeight) || 208,
        imageDataUrl: dataUrl,
        source,
        folderPath: petDir,
        removable: source === "stark",
      });
    }
  } catch {
    // ignore scan errors
  }
  return results;
}

function listCompanions() {
  const starkPets = scanPetsDir(STARK_PETS_DIR, "stark");
  const codexPets = scanPetsDir(CODEX_PETS_DIR, "codex");

  // Deduplicate by rawId (prefer ~/.stark/pets if user imported/customized it)
  const seenRaw = new Set(starkPets.map((p) => p.rawId.toLowerCase()));
  const mergedExternal = [...starkPets];
  for (const p of codexPets) {
    if (!seenRaw.has(p.rawId.toLowerCase())) {
      mergedExternal.push(p);
    }
  }

  return {
    petsDir: STARK_PETS_DIR,
    codexPetsDir: CODEX_PETS_DIR,
    codexDetectedCount: codexPets.length,
    companions: [
      BUILTIN_COMPANIONS[0], // 无
      ...mergedExternal,
      ...BUILTIN_COMPANIONS.slice(1), // S.T.A.R.K., Dewey, Fireball
    ],
  };
}

function slugify(name) {
  const clean = String(name || "pet")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9\u4e00-\u9fa5_-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);
  return clean || `pet-${Date.now().toString(36)}`;
}

function importPetFolder(srcDir) {
  if (!srcDir || !fs.existsSync(srcDir) || !fs.statSync(srcDir).isDirectory()) {
    return { ok: false, error: "请选择包含 pet.json 或精灵图的文件夹" };
  }
  let manifest = {};
  const manifestPath = path.join(srcDir, "pet.json");
  if (fs.existsSync(manifestPath)) {
    try {
      manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
    } catch {
      return { ok: false, error: "pet.json 解析失败" };
    }
  }
  const foundSprite = resolveSpriteFile(srcDir, manifest);
  if (!foundSprite) {
    return {
      ok: false,
      error: "文件夹中未找到 spritesheet.webp / spritesheet.png / avatar.gif 图片文件",
    };
  }

  const baseId = slugify(manifest.id || path.basename(srcDir));
  const destDir = path.join(STARK_PETS_DIR, baseId);
  fs.mkdirSync(destDir, { recursive: true });

  const spriteBase = path.basename(foundSprite.full);
  fs.copyFileSync(foundSprite.full, path.join(destDir, spriteBase));

  const nextManifest = {
    id: baseId,
    displayName: manifest.displayName || manifest.name || path.basename(srcDir),
    description: manifest.description || "已导入的 Codex 开源智能伙伴",
    spriteVersionNumber:
      typeof manifest.spriteVersionNumber === "number"
        ? manifest.spriteVersionNumber
        : /\.(gif|svg)$/i.test(spriteBase)
          ? 0
          : 2,
    spritesheetPath: spriteBase,
  };
  fs.writeFileSync(path.join(destDir, "pet.json"), JSON.stringify(nextManifest, null, 2), "utf8");

  return {
    ok: true,
    companionId: `stark:${baseId}`,
    ...listCompanions(),
  };
}

function createCustomCompanion(input = {}) {
  const displayName = String(input.displayName || "").trim();
  const description = String(input.description || "").trim() || "自定义桌面动态伙伴";
  const dataUrl = String(input.dataUrl || "");
  const isSpritesheet = Boolean(input.isSpritesheet);
  const spriteVersionNumber = isSpritesheet ? (Number(input.spriteVersionNumber) === 1 ? 1 : 2) : 0;

  if (!displayName) return { ok: false, error: "请填写智能伙伴名称" };

  const m = dataUrl.match(/^data:(image\/[a-zA-Z0-9.+_-]+);base64,([A-Za-z0-9+/=\s]+)$/);
  if (!m) return { ok: false, error: "请选择有效的图片文件（PNG / WebP / GIF / SVG）" };

  const mime = m[1].toLowerCase();
  const extMap = {
    "image/webp": ".webp",
    "image/png": ".png",
    "image/gif": ".gif",
    "image/jpeg": ".jpg",
    "image/svg+xml": ".svg",
  };
  const ext = extMap[mime] || ".png";
  const buf = Buffer.from(m[2].replace(/\s+/g, ""), "base64");
  if (!buf.length || buf.length > 16 * 1024 * 1024) {
    return { ok: false, error: "图片文件为空或超过 16MB 限制" };
  }

  let baseId = slugify(displayName);
  let destDir = path.join(STARK_PETS_DIR, baseId);
  if (fs.existsSync(destDir)) {
    baseId = `${baseId}-${Date.now().toString(36).slice(-4)}`;
    destDir = path.join(STARK_PETS_DIR, baseId);
  }
  fs.mkdirSync(destDir, { recursive: true });

  const fileName = isSpritesheet ? `spritesheet${ext}` : `avatar${ext}`;
  fs.writeFileSync(path.join(destDir, fileName), buf);

  const manifest = {
    id: baseId,
    displayName,
    description,
    kind: isSpritesheet ? "spritesheet" : "image",
    spriteVersionNumber,
    spritesheetPath: fileName,
  };
  fs.writeFileSync(path.join(destDir, "pet.json"), JSON.stringify(manifest, null, 2), "utf8");

  return {
    ok: true,
    companionId: `stark:${baseId}`,
    ...listCompanions(),
  };
}

function deleteCustomCompanion(companionId) {
  const str = String(companionId || "");
  if (!str.startsWith("stark:")) {
    return { ok: false, error: "只能删除保存到 ~/.stark/pets 的自定义伙伴" };
  }
  const rawId = path.basename(str.slice("stark:".length));
  const destDir = path.join(STARK_PETS_DIR, rawId);
  if (fs.existsSync(destDir)) {
    fs.rmSync(destDir, { recursive: true, force: true });
  }
  return { ok: true, ...listCompanions() };
}

module.exports = {
  STARK_PETS_DIR,
  CODEX_PETS_DIR,
  listCompanions,
  importPetFolder,
  createCustomCompanion,
  deleteCustomCompanion,
};
