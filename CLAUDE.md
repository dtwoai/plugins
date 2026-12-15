# CLAUDE.md

Guidance for Claude Code (and other agents) working in this repo. See [`README.md`](README.md) for the full maintainer walkthrough and [`dtwo/README.md`](dtwo/README.md) for end-user install docs.

## What this repo is

A **Claude Code plugin marketplace**. It ships one plugin today — `dtwo` — which bundles the Dtwo MCP server connection and the gateway/policy/Rego skills. Customers add the marketplace with `/plugin marketplace add dtwoai/plugins` and install with `/plugin install dtwo@dtwo`.

Layout: `.claude-plugin/marketplace.json` (marketplace manifest) at the root; the plugin lives under `dtwo/` (`.claude-plugin/plugin.json`, `.mcp.json`, `skills/<name>/SKILL.md`). The Cursor package lives in `cursor/` (`.cursor-plugin/plugin.json`, `mcp.json` with Cursor's static OAuth client ID), outside `dtwo/` because Anthropic's plugin directory refuses a submitted folder that holds another tool's MCP configuration with OAuth fields. Its `skills/` and `assets/logo.svg` are copies generated from `dtwo/` by `node scripts/sync-cursor-plugin.mjs`: edit only `dtwo/`, then run the script (`--check` fails when the copy is stale). The same skills are reused in place by the Codex manifest (`dtwo/.codex-plugin/plugin.json`, which also holds the OpenAI directory listing copy; its logos and icons are in `dtwo/assets/`). `node scripts/build-openai-plugin.mjs` validates the Codex manifest and builds the OpenAI directory ZIP into `dist/` (`--check` validates only). `skill-harness/` holds tests/fixtures; `scripts/` holds generators and the build script.

## Bump the `plugin.json` version on every distributed-content change

Installs are **version-gated**: if the version doesn't change, `/plugin update` and fresh installs will **not** pick up the new content, even though the files changed. So any PR that changes distributed plugin content (a `SKILL.md`, `.mcp.json`, `cursor/mcp.json`, `assets/`, or anything else customers install) MUST bump `"version"` in all three manifests: `dtwo/.claude-plugin/plugin.json`, `cursor/.cursor-plugin/plugin.json`, and `dtwo/.codex-plugin/plugin.json`. The `skill-harness` tests fail if the Cursor or Codex version differs from the Claude one.

The version lives **only** in those `plugin.json` files. Do not add a `version` to the plugin's entry in `.claude-plugin/marketplace.json`: Claude Code resolves the version as `plugin.json` → marketplace entry → git SHA, and the official docs warn that setting both lets a stale value silently mask the real one (`plugin.json` always wins without warning).

**When NOT to bump:** changes that touch only non-distributed paths — `skill-harness/`, `scripts/`, `README.md`, this file, CI config — do not ship to customers, so they don't need a version bump (see #19, a skill-harness dependency patch that correctly skipped it). The rule is: *bump when the installed plugin's content changes.*

If you add a second plugin to the marketplace later, the same rule applies: version in that plugin's own `plugin.json` only.

## Skills load `SKILL.md` only — keep grounding inline

Production Claude Code caches only each skill's `SKILL.md` in the system prompt; a skill's `references/` directory is **not** auto-loaded for real users. Anything a policy/skill author needs at authoring time must live inline in `SKILL.md`, not in a sidecar file.

The `dtwo-gateway-config` skill's `### Schema Digest` (between `<!-- BEGIN SCHEMA DIGEST -->` / `<!-- END SCHEMA DIGEST -->`) is **generated** from `dtwo/skills/dtwo-gateway-config/schema-reference.json` — do not hand-edit it. Regenerate with `node scripts/generate-schema-digest.mjs`; `--check` fails if it's stale, and the `skill-harness` suite runs exactly that. CI enforces it too: the workflow runs `--check` as its first step, then the suite. The vendored schema is a verbatim copy of the artifact the product repo's schema generator emits; refresh it by copying, never by editing in place.

## CI runs the `skill-harness` suite

`.github/workflows/test.yml` runs on every PR and push to `main`: the schema-digest `--check`, the Cursor copy `--check`, a frozen-lockfile install plus a lockfile-stability guard, then `pnpm test`, `pnpm biome:check`, and `pnpm typecheck` in `skill-harness/`. Run them locally before pushing. The pnpm and Node versions come from `skill-harness/package.json` (`packageManager`, `engines.node`), and dependabot keeps the action pins and harness dependencies current. Adding or renaming a skill means updating the expected skill lists in `skill-harness/src/__tests__/codexPlugin.test.ts` and `cursorPlugin.test.ts`; that is deliberate, so a skill never ships to the Codex or Cursor package unnoticed.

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
