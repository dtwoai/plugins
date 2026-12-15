# CLAUDE.md

Guidance for Claude Code (and other agents) working in this repo. See [`README.md`](README.md) for the full maintainer walkthrough and [`dtwo/README.md`](dtwo/README.md) for end-user install docs.

## What this repo is

A **Claude Code plugin marketplace**. It ships one plugin today — `dtwo` — which bundles the Dtwo MCP server connection and the gateway/policy/Rego skills. Customers add the marketplace with `/plugin marketplace add dtwoai/plugins` and install with `/plugin install dtwo@dtwo`.

Layout: `.claude-plugin/marketplace.json` (marketplace manifest) at the root; the plugin lives under `dtwo/` (`.claude-plugin/plugin.json`, `.mcp.json`, `skills/<name>/SKILL.md`). The Cursor package lives in `cursor/` (`.cursor-plugin/plugin.json`, `mcp.json` with Cursor's static OAuth client ID), outside `dtwo/` because Anthropic's plugin directory refuses a submitted folder that holds another tool's MCP configuration with OAuth fields. Its `skills/` and `assets/logo.svg` are copies generated from `dtwo/` by `node scripts/sync-cursor-plugin.mjs`: edit only `dtwo/`, then run the script (`--check` fails when the copy is stale). The same skills are reused in place by the Codex manifest (`dtwo/.codex-plugin/plugin.json`, which also holds the OpenAI directory listing copy; its logos and icons are in `dtwo/assets/`) and the Antigravity manifest (`dtwo/.antigravity-plugin/plugin.json` with `mcp_config.json`, which must keep the same server URL as `.mcp.json` and no `oauth.clientId`, so Antigravity signs in through CIMD). `node scripts/build-openai-plugin.mjs` validates the Codex manifest and builds the OpenAI directory ZIP into `dist/` (`--check` validates only). `skill-harness/` holds tests/fixtures; `scripts/` holds generators and the build script.

## Bump the `plugin.json` version on every distributed-content change

Installs are **version-gated**: if the version doesn't change, `/plugin update` and fresh installs will **not** pick up the new content, even though the files changed. So any PR that changes distributed plugin content (a `SKILL.md`, a file under a skill's `references/`, `.mcp.json`, `cursor/mcp.json`, `mcp_config.json`, `assets/`, or anything else customers install) MUST bump `"version"` in all four manifests: `dtwo/.claude-plugin/plugin.json`, `cursor/.cursor-plugin/plugin.json`, `dtwo/.codex-plugin/plugin.json`, and `dtwo/.antigravity-plugin/plugin.json`. The `skill-harness` tests fail if the Cursor, Codex or Antigravity version differs from the Claude one.

The version lives **only** in those `plugin.json` files. Do not add a `version` to the plugin's entry in `.claude-plugin/marketplace.json`: Claude Code resolves the version as `plugin.json` → marketplace entry → git SHA, and the official docs warn that setting both lets a stale value silently mask the real one (`plugin.json` always wins without warning).

**When NOT to bump:** changes that touch only non-distributed paths — `skill-harness/`, `scripts/`, `README.md`, this file, CI config — do not ship to customers, so they don't need a version bump (see #19, a skill-harness dependency patch that correctly skipped it). The rule is: *bump when the installed plugin's content changes.*

If you add a second plugin to the marketplace later, the same rule applies: version in that plugin's own `plugin.json` only.

## Keep `SKILL.md` short and point to `references/`

Every client we ship to (Claude Code and Cowork, Codex, Cursor (now Grok Build), Antigravity) loads a skill's `SKILL.md` when the skill is used, and reads files in its `references/` folder only when `SKILL.md` tells it to. Keep the core steps in `SKILL.md` and move detail into `references/`.

- Keep each `SKILL.md` body under 24,000 bytes, Antigravity's limit, and each reference file under 800 lines and 45 KB, the most Antigravity reads at once. `antigravityPlugin.test.ts` checks both.
- Link each reference file by its path relative to the skill folder, with a line that says when to read it, for example "Before writing a marker policy, read [`references/markers.md`](references/markers.md)." No client reads a reference file unless a line like that sends it there.
- Link reference files only from `SKILL.md`, never from another reference file. `skillReferences.test.ts` checks that every reference file is linked from its `SKILL.md` and that no reference file links another.

The `dtwo-gateway-config` skill's schema digest (between `<!-- BEGIN SCHEMA DIGEST -->` / `<!-- END SCHEMA DIGEST -->` in `references/schema-digest.md`) is **generated** from `dtwo/skills/dtwo-gateway-config/schema-reference.json` — do not hand-edit it. Regenerate with `node scripts/generate-schema-digest.mjs`; `--check` fails if it's stale, and the `skill-harness` suite runs exactly that. CI enforces it too: the workflow runs `--check` as its first step, then the suite. The vendored schema is a verbatim copy of the artifact the product repo's schema generator emits; refresh it by copying, never by editing in place.

## CI runs the `skill-harness` suite

`.github/workflows/test.yml` runs on every PR and push to `main`: the schema-digest `--check`, the Cursor copy `--check`, a frozen-lockfile install plus a lockfile-stability guard, then `pnpm test`, `pnpm biome:check`, and `pnpm typecheck` in `skill-harness/`. Run them locally before pushing. The pnpm and Node versions come from `skill-harness/package.json` (`packageManager`, `engines.node`), and dependabot keeps the action pins and harness dependencies current. Adding or renaming a skill means updating the expected skill lists in `skill-harness/src/__tests__/codexPlugin.test.ts` and `cursorPlugin.test.ts`; that is deliberate, so a skill never ships to the Codex or Cursor package unnoticed. Run `agy plugin validate dtwo` too when the Antigravity CLI is installed: it should report no errors and only the expected warning that `.mcp.json` is never loaded.

## Test locally before pushing

```
/plugin marketplace add /absolute/path/to/plugins
/plugin install dtwo@dtwo
# after edits:
/plugin update dtwo@dtwo && /reload-plugins
```

Clean up when done: `/plugin uninstall dtwo@dtwo` then `/plugin marketplace remove dtwo`.

## This repo is public (MIT)

The scaffold and skill prose are open source. Don't reference internal-only repos, ADR numbers, build tags, or infrastructure in committed content — keep it to what a customer or external contributor should see.
