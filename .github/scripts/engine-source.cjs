"use strict";

const { execFileSync } = require("node:child_process");
const fs = require("node:fs");
const official = "https://github.com/xai-org/grok-build.git";

function run(program, ...args) {
  return execFileSync(program, args, { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
}

function git(...args) {
  return run("git", ...args);
}

function sha(value) {
  if (!/^[a-f0-9]{40}$/.test(value)) throw new Error("Expected a full Git commit ID");
  return value;
}

function output(fields) {
  for (const [name, value] of Object.entries(fields)) {
    fs.appendFileSync(process.env.GITHUB_OUTPUT, name + "=" + value + "\n");
  }
}

// Construct the merge in Git's object database. Never check upstream files out
// in the job permitted to push, and never select a conflict resolution for the user.
function mergeTree(base, upstream) {
  let tree;
  try {
    tree = git("merge-tree", "--write-tree", base, upstream);
  } catch (err) {
    if (err.status !== 1) throw err;
    const paths = String(err.stdout).split("\n").filter(line => line.startsWith("CONFLICT")).slice(0, 20);
    throw new Error(["Grok Build merge conflict. Resolve on a separate branch and open a PR to dev.", ...paths].join("\n"));
  }
  sha(tree);
  if (git("diff", "--name-only", base, tree, "--", ".github")) {
    throw new Error("Upstream changed .github; review workflow changes manually.");
  }
  return tree;
}

function prepare({ base, upstream, common }) {
  if (common === upstream) {
    console.log("dev already contains Grok Build " + upstream);
    return;
  }
  const branch = "sync/grok-build-" + upstream;
  const existing = run("gh", "pr", "list", "--repo", process.env.GITHUB_REPOSITORY,
    "--base", "dev", "--head", branch, "--state", "open", "--json", "url", "--jq", ".[0].url // empty");
  if (existing) {
    console.log("Awaiting review: " + existing);
    return;
  }
  let pending;
  try {
    pending = run("gh", "api", "--paginate", "repos/" + process.env.GITHUB_REPOSITORY + "/issues?state=open&per_page=100",
      "--jq", '.[] | select(.user.login == "github-actions[bot]" and .pull_request == null and .title == "[Stark engine] Review Grok Build ' + upstream + '") | .html_url');
  } catch {
    // A repository with Issues disabled can still prepare and review a PR.
    console.warn("::warning::Issues unavailable. Check workflow logs for manual review links.");
  }
  if (pending) {
    console.log("Awaiting manual PR: " + pending);
    return;
  }
  const tree = mergeTree(base, upstream);
  const previous = git("ls-remote", "--heads", "origin", "refs/heads/" + branch).split("\t")[0];
  let candidate;
  if (previous) {
    // An earlier test or PR creation may have failed. Reuse the exact same
    // merge only. Never replace a teammate's changes or force-push a retry.
    sha(previous);
    git("fetch", "--no-tags", "origin", "refs/heads/" + branch);
    if (git("show", "-s", "--format=%T %P", previous) !== [tree, base, upstream].join(" ")) {
      throw new Error("The existing sync branch differs from this merge. Review " + branch + " before retrying.");
    }
    candidate = previous;
  } else {
    candidate = sha(git("-c", "user.name=github-actions[bot]", "-c", "user.email=41898282+github-actions[bot]@users.noreply.github.com",
      "commit-tree", tree, "-p", base, "-p", upstream, "-m", "Merge Grok Build " + upstream + " into Stark dev"));
    git("-c", "credential.helper=", "-c", "credential.helper=!gh auth git-credential",
      "push", "origin", candidate + ":refs/heads/" + branch);
  }
  output({ candidate, branch, upstream });
}

function inspect(mode) {
  const base = sha(git("rev-parse", "HEAD"));
  if (base !== sha(process.env.GITHUB_SHA)) throw new Error("Unexpected checkout");
  if (git("ls-remote", "--heads", "origin", "refs/heads/dev").split("\t")[0] !== base) {
    throw new Error("dev moved since this run began. Relaunch on current dev.");
  }
  git("fetch", "--no-tags", official, "refs/heads/main");
  const upstream = sha(git("rev-parse", "FETCH_HEAD"));
  const common = sha(git("merge-base", "--all", base, upstream));
  // SOURCE_REV is the monorepo marker, NOT the public Git commit ID.
  if (sha(git("show", base + ":SOURCE_REV")) !== sha(git("show", common + ":SOURCE_REV"))) {
    throw new Error("SOURCE_REV and Git ancestry disagree. Check for a squash merge or rewritten official history.");
  }
  if (mode === "sync") return prepare({ base, upstream, common });
  if (mode !== "release") throw new Error("Unknown workflow mode");
  // Use the actually integrated revision, even if upstream has moved since review.
  output({ upstream: common });
  console.log("Building Stark " + base + " with Grok Build " + common);
}

if (require.main === module) inspect(process.argv[2]);
module.exports = { sha };
