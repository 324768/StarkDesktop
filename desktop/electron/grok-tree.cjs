"use strict";

// The official repository keeps Rust at its root. Merge *only* the runtime
// trees, then replace that subtree in the exact Stark tree we started from.
// No index, working tree, refs, submodules or upstream programs are touched.
const dirs = new Set([".cargo", "bin", "crates", "prod", "third_party"]);
const files = new Set(["Cargo.lock", "Cargo.toml", "SOURCE_REV", "clippy.toml", "rust-toolchain.toml", "rustfmt.toml"]);
const docs = new Set([".gitignore", "CONTRIBUTING.md", "LICENSE", "README.md", "SECURITY.md", "THIRD-PARTY-NOTICES"]);

function sha(value) {
  if (typeof value !== "string" || !/^[a-f0-9]{40}$/.test(value)) throw Error("Grok Build 历史或源码树无效。");
  return value;
}

async function mergeGrokTree(git, { base, upstream, common }) {
  const make = async entries => sha(await git(["mktree", "-z"], entries.join("\0") + "\0"));
  const entries = async ref => {
    const raw = await git(["ls-tree", "-z", ref]);
    if (!raw.endsWith("\0")) throw Error("无法完整读取 Grok Build 源码树。");
    return raw.slice(0, -1).split("\0");
  };
  const name = entry => entry.slice(entry.indexOf("\t") + 1);
  const project = async ref => {
    const selected = (await entries(ref)).filter(entry => {
      const key = name(entry);
      if (key === ".github" && entry.startsWith("040000 tree ")) return false;
      if (dirs.has(key) && entry.startsWith("040000 tree ")) return true;
      if (files.has(key) && entry.startsWith("100644 blob ")) return true;
      if (docs.has(key) && entry.startsWith("100644 blob ")) return false;
      throw Error("Grok Build 官方仓库目录结构已变化，请手动审核。");
    });
    if (!["Cargo.toml", "SOURCE_REV"].every(key => selected.some(e => name(e) === key))) {
      throw Error("Grok Build 缺少 Cargo.toml 或 SOURCE_REV。");
    }
    return make(selected);
  };
  const replace = async (ref, key, subtree) => {
    const old = await entries(ref);
    if (!old.some(e => name(e) === key && e.startsWith("040000 tree "))) throw Error("Stark 缺少 Grok Build 目录。");
    return make(old.map(e => name(e) === key ? "040000 tree " + sha(subtree) + "\t" + key : e));
  };
  const temporary = async (tree, parent) => sha(await git([
    "-c", "user.name=Stark", "-c", "user.email=build@stark.invalid", "commit-tree",
    sha(tree), ...(parent ? ["-p", sha(parent)] : []), "-m", "Compare Grok Build runtime trees",
  ]));

  if (await git(["diff", "--name-only", "--no-renames", sha(common), sha(upstream), "--", ".github"])) {
    throw Error("Upstream changed .github; review workflow changes manually.");
  }
  const marker = sha(await git(["show", upstream + ":SOURCE_REV"]));

  // The temporary commits provide an explicit three-way base even on Git
  // versions without merge-tree --merge-base. Only the resulting tree survives.
  const ancestor = await temporary(await project(common));
  const ours = await temporary(await git(["rev-parse", sha(base) + ":engines/grok"]), ancestor);
  const theirs = await temporary(await project(upstream), ancestor);
  let merged;
  try {
    merged = sha(await git(["merge-tree", "--write-tree", ours, theirs]));
  } catch (err) {
    const conflicts = String(err.stdout || "").split("\n").filter(line => line.startsWith("CONFLICT")).slice(0, 20);
    throw Error(["Grok Build merge conflict. 官方更新与 Stark 源码合并失败，请手动检查冲突。", ...conflicts].join("\n"));
  }
  if (await git(["show", merged + ":SOURCE_REV"]) !== marker) throw Error("Grok Build 更新后的版本标记不一致。");
  const engines = await replace(base + ":engines", "grok", merged);
  const tree = await replace(base, "engines", engines);
  // Fail closed if a truncated listing, encoding issue or path change would
  // affect the desktop, the Codex gitlink or any other Stark file.
  await git(["diff", "--quiet", "--no-ext-diff", base, tree, "--", ".", ":(exclude)engines/grok"]);
  return tree;
}

module.exports = { mergeGrokTree };
