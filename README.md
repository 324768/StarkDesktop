<div align="center">

<h1>
  <img alt="S.T.A.R.K. logo" src="desktop/assets/logos/02-si-silicon-star/silicon-star-dark.svg" width="96">
  <br>
  S.T.A.R.K. (<code>Stark</code>)
</h1>

**S.T.A.R.K.** (also called **Stark**) is an AI coding agent and desktop engineering environment developed by **Shenzhen Doraemon's Pocket Artificial Intelligence Basic Technology Research Co., Ltd.** It runs both as a native desktop application (**S.T.A.R.K. Desktop**) and as a high-performance Rust agent runtime / terminal TUI (`xai-grok-pager`) that understands your codebase, edits files, executes shell commands, searches the web, and manages multi-step software engineering tasks — interactively, headlessly for scripting/CI, or embedded via the Agent Client Protocol (ACP).

[S.T.A.R.K. Desktop](#stark-desktop) ·
[Building from source](#building-from-source) ·
[Documentation](#documentation) ·
[Repository layout](#repository-layout) ·
[Development](#development) ·
[Contributing](#contributing) ·
[License](#license)

This repository contains the Rust agent runtime (`xai-grok-pager` / ACP backend) and the Electron + React **S.T.A.R.K. Desktop** client (`desktop/`), maintained by **Shenzhen Doraemon's Pocket Artificial Intelligence Basic Technology Research Co., Ltd.**

</div>

---

## S.T.A.R.K. Desktop

**S.T.A.R.K. Desktop** (`desktop/`) provides the native macOS desktop GUI with Grok Build and Codex CLI as local chat engines. The top-left switcher controls **3 primary work modes**.

- **S.T.A.R.K.** — Build, debug, and ship (`构建、调试和发布`): full engineering workspace with project sidebar, interleaved timeline, diff viewer, built-in Chromium browser, side chat, overview card, Git/Worktree, and plugins/MCP.
- **J.A.R.V.I.S.** — Minimalist cursor dialogue (`极简光标对话`): clean sidebar-free cursor dialogue mode with isolated chat history.
- **F.R.I.D.A.Y** — Team, memory, and collaboration (`团队、记忆和协作`): multi-agent bot workspace with shared memory and team workflows.

Companion desktop features include **Freedive** (voice/text desktop computer-use overlay) and **Mini Companion**.

```sh
cargo build -p xai-grok-pager-bin
cd desktop && npm ci && npm start
```

### Choosing a chat engine

Open the **Grok Build** / **Codex CLI** menu next to the plus button in the main composer. The desktop remembers the selection for new chats. Switching from an existing thread opens a new draft in the same project. Reopening the original thread restores its engine. Both processes can run at once. Use separate worktrees if they will edit the same files.

- **Grok Build** uses the existing ACP bridge and model provider settings. Existing conversations, side chats, team bots and mobile sessions continue to use this backend.
- **Codex CLI** uses a local `codex app-server` process over stdio. It reads its own login, models and settings from the CLI environment (`CODEX_HOME`, normally `~/.codex`). For a first login, run `npm --prefix desktop run codex:login` from the repository root and refresh the engine. Codex uses workspace-write with on-request approvals, independent of the Grok approval mode.
- Only Codex threads created by this desktop are listed. Their IDs, working directories and model selections are indexed in `~/.stark/codex-sessions.json`. Codex stores the transcripts. Removing a Codex thread archives it in Codex. Message rewind is currently available on Grok Build only.

The desktop checks `STARK_CODEX_BIN`, then a verified Stark-managed Codex installation, then a release or debug build under `engines/codex/codex-rs/target`, then the project-local optional npm package, then a CLI on `PATH`. The optional npm package and the source submodule are pinned to the same stable version. The Grok binary override remains `STARK_BACKEND_BIN`.

In **Settings → Application → About & Updates** (`设置 → 应用 → 关于与更新`), manage Grok Build and Codex CLI separately. Both default to reviewed team releases when a team key is bundled. Codex can also follow OpenAI’s stable npm channel directly. Changing sources pauses automatic installation until you enable it again. [Update and release instructions](.github/ENGINE.md) cover signing, review, restarts and rollback.

To work on the Codex runtime itself, initialize its separate Rust workspace and build the CLI and code-mode host. Restart the desktop after compiling.

```sh
git submodule update --init --depth 1 -- engines/codex
npm --prefix desktop run build:codex
```

Run `npm --prefix desktop run test:engines` for protocol and routing tests. With both CLIs available and `playwright-core` installed or supplied via `STARK_PLAYWRIGHT_CORE`, run `npm --prefix desktop run build && node desktop/test/dual-engine-electron.smoke.cjs`. The smoke test launches Electron with a temporary profile and serves both model APIs on loopback.

## Building from source

Requirements:

- **Rust** — the toolchain is pinned by [`rust-toolchain.toml`](rust-toolchain.toml);
  `rustup` installs it automatically on first build.
- **[DotSlash](https://dotslash-cli.com)** — required so hermetic tools under
  [`bin/`](bin/) (notably [`bin/protoc`](bin/protoc)) can download and run.
  Install it and ensure `dotslash` is on your `PATH` **before** building:

  ```sh
  cargo install dotslash
  # or: prebuilt packages — https://dotslash-cli.com/docs/installation/
  /usr/bin/env dotslash --help   # sanity check
  ```

- **protoc** — proto codegen resolves [`bin/protoc`](bin/protoc) via DotSlash,
  or falls back to a `protoc` on `PATH` / `$PROTOC`.
- macOS and Linux are supported build hosts; Windows builds are best-effort
  and not currently tested from this tree.

```sh
cargo run -p xai-grok-pager-bin              # build + launch the TUI
cargo build -p xai-grok-pager-bin --release  # release binary: target/release/xai-grok-pager
cargo check -p xai-grok-pager-bin            # fast validation
```

The Rust runtime binary artifact is named `xai-grok-pager` (launched in ACP
stdio mode by **S.T.A.R.K. Desktop**, or directly as a TUI). See the
[authentication guide](crates/codegen/xai-grok-pager/docs/user-guide/02-authentication.md)
for provider and model configuration.

## Documentation

The user guide ships with the pager crate:
[`crates/codegen/xai-grok-pager/docs/user-guide/`](crates/codegen/xai-grok-pager/docs/user-guide/)
— getting started, keyboard shortcuts, slash commands, configuration, theming,
MCP servers, skills, plugins, hooks, headless mode, sandboxing, and more.

## Repository layout

| Path | Contents |
|------|----------|
| `desktop/` | **S.T.A.R.K. Desktop** native GUI application (Electron + React + TypeScript) |
| `engines/codex/` | [OpenAI Codex](https://github.com/openai/codex) source submodule pinned to the corresponding stable release |
| `crates/codegen/xai-grok-pager-bin` | Composition-root package; builds the `xai-grok-pager` backend binary |
| `crates/codegen/xai-grok-pager` | The TUI: scrollback, prompt, modals, rendering |
| `crates/codegen/xai-grok-shell` | Agent runtime + leader/stdio/headless entry points |
| `crates/codegen/xai-grok-tools` | Tool implementations (terminal, file edit, search, ...) |
| `crates/codegen/xai-grok-workspace` | Host filesystem, VCS, execution, checkpoints |
| `crates/codegen/...` | The rest of the CLI crate closure (config, MCP, markdown, sandbox, ...) |
| `crates/common/`, `crates/build/`, `prod/mc/` | Small shared leaf crates pulled in by the closure |
| `third_party/` | Vendored upstream source (Mermaid diagram stack) — see below |

> [!IMPORTANT]
> The root `Cargo.toml` (workspace members, dependency versions, lints,
> profiles) is **generated** — treat it as read-only. Prefer editing per-crate
> `Cargo.toml` files.

## Development

```sh
cargo check -p <crate>        # always target specific crates; full-workspace builds are slow
cargo test -p xai-grok-config # per-crate tests
cargo clippy -p <crate>       # lint config: clippy.toml at the repo root
cargo fmt --all               # rustfmt.toml at the repo root
```

## Contributing

> [!NOTE]
> External contributions are not accepted. See [`CONTRIBUTING.md`](CONTRIBUTING.md).

## License

First-party code in this repository is licensed under the **Apache License,
Version 2.0** — see [`LICENSE`](LICENSE).

Third-party and vendored code remains under its original licenses. See:

- [`THIRD-PARTY-NOTICES`](THIRD-PARTY-NOTICES) — crates.io / git dependencies,
  bundled UI themes, and **in-tree source ports** (including openai/codex and
  sst/opencode tool implementations)
- [`crates/codegen/xai-grok-tools/THIRD_PARTY_NOTICES.md`](crates/codegen/xai-grok-tools/THIRD_PARTY_NOTICES.md)
  — crate-local notice for the codex and opencode ports (license texts +
  Apache §4(b) change notice)
- [`third_party/NOTICE`](third_party/NOTICE) — vendored Mermaid-stack index
