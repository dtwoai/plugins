# plugins

This repo is a **Claude Code and Cursor plugin marketplace**, and also packages its plugin for Codex and Antigravity. Today it ships one plugin — `dtwo` — which bundles the Dtwo MCP server connection and the gateway/policy/Rego skills for managing Dtwo gateways.

If you're a customer looking to install or use the plugin, jump to [`dtwo/README.md`](dtwo/README.md). The rest of this README documents the **layout and conventions** of the repo for maintainers and anyone adding another plugin to the marketplace.

## What's in here

```
plugins/
├── .claude-plugin/
│   └── marketplace.json     # marketplace manifest — lists every plugin in this repo
├── dtwo/                     # the dtwo plugin
│   ├── .claude-plugin/
│   │   └── plugin.json       # plugin manifest (name, version, metadata)
│   ├── .codex-plugin/
│   │   └── plugin.json       # Codex manifest and OpenAI directory listing copy
│   ├── .antigravity-plugin/
│   │   └── plugin.json       # Antigravity manifest and Marketplace listing fields
│   ├── .mcp.json             # MCP servers this plugin contributes (dtwo, HTTP + OAuth)
│   ├── mcp_config.json       # Antigravity's MCP connection (signs in with CIMD)
│   ├── assets/               # logos and icons for the OpenAI directory and Antigravity Marketplace listings
│   ├── skills/               # auto-discovered skills: each dir has a SKILL.md and a references/ folder
│   │   ├── setup/
│   │   ├── dtwo-end-user-guide/
│   │   ├── dtwo-gateway-config/
│   │   ├── dtwo-gateway-policy/
│   │   └── dtwo-policy-rego/
│   └── README.md             # end-user plugin docs
├── cursor/                   # the Cursor package of the dtwo plugin
│   ├── .cursor-plugin/
│   │   └── plugin.json       # Cursor manifest
│   ├── mcp.json              # Cursor's MCP connection (static OAuth client ID)
│   ├── assets/logo.svg       # generated copy of dtwo/assets/logo.svg
│   └── skills/               # generated copy of dtwo/skills (do not edit)
└── README.md                 # this file
```

## How a Claude Code plugin marketplace is structured

A **marketplace** is a git repo whose root contains `.claude-plugin/marketplace.json`. The manifest lists one or more **plugins**, each pointing at a subdirectory of the same repo (or a remote source). Customers add the marketplace once with:

```
/plugin marketplace add <owner>/<repo>
```

…then install individual plugins from it with:

```
/plugin install <plugin>@<marketplace>
```

Each plugin in turn is a directory laid out like this:

| Path                                  | Required | What it does                                                            |
| ------------------------------------- | -------- | ----------------------------------------------------------------------- |
| `.claude-plugin/plugin.json`          | yes      | Plugin manifest (`name`, `version`, metadata).                          |
| `.mcp.json`                           | optional | MCP servers the plugin registers when enabled.                          |
| `skills/<name>/SKILL.md`              | optional | Auto-discovered skills. One directory per skill, file must be `SKILL.md`. |
| `commands/*.md`                       | optional | Auto-discovered slash commands.                                         |
| `agents/*.md`                         | optional | Auto-discovered subagents.                                              |
| `hooks/hooks.json`                    | optional | Event hooks (`PreToolUse`, `Stop`, etc.).                               |

Auto-discovery scans these default paths automatically. Custom paths can be set in `plugin.json` but aren't needed for the standard layout.

The `dtwo` plugin uses only `skills/` and `.mcp.json` — the other optional paths (`commands/`, `agents/`, `hooks/`) are omitted.

## Adding another plugin to this marketplace

1. Create a new directory at the repo root, e.g. `dtwo-foo/`.
2. Add `dtwo-foo/.claude-plugin/plugin.json` with at minimum a `name` field.
3. Add the plugin's components (skills, `.mcp.json`, etc.) under that directory.
4. Add an entry to `.claude-plugin/marketplace.json`:

   ```json
   {
     "name": "dtwo-foo",
     "source": "./dtwo-foo",
     "description": "..."
   }
   ```

   The `source` string must start with `./` and point at a subdirectory — bare `"."` is rejected by the schema. Leave `version` out of the marketplace entry; it belongs in the plugin's own `plugin.json` (see [Releases](#releases)).

Customers will then install it alongside the existing plugin with `/plugin install dtwo-foo@dtwo`.

## Maintaining the schema digest (dtwo-gateway-config)

The `dtwo-gateway-config` skill's SKILL.md carries a `### Schema Digest` subsection between sentinel markers (`<!-- BEGIN SCHEMA DIGEST -->` / `<!-- END SCHEMA DIGEST -->`) that is **generated from `schema-reference.json`** — do not edit it by hand.

Why inline: production Claude Code does not auto-load a skill's `references/` directory; only `SKILL.md` is in the cached system prompt. To get field-level schema grounding to real users, the digest must live inline in SKILL.md.

To regenerate after a schema bump (or to confirm the digest is in sync):

```bash
# Copy the generated schema artifact from the product repo over the vendored
# copy, then regenerate
cp <path-to-generated-schema-reference.json> dtwo/skills/dtwo-gateway-config/schema-reference.json
node scripts/generate-schema-digest.mjs
git diff dtwo/skills/dtwo-gateway-config/SKILL.md

# Guardrail — exits 1 if SKILL.md is stale relative to the vendored schema.
# `skill-harness` runs this as a test, so `pnpm test` covers it too, and CI
# (.github/workflows/test.yml) runs it on every PR.
node scripts/generate-schema-digest.mjs --check
```

Custom paths work too: `node scripts/generate-schema-digest.mjs --schema=PATH --skill=PATH`.

The generator refuses to write a digest that omits any user-audience field's
`target`, any cross-field constraint, or any `targetKind` the artifact emits —
so a schema refresh that introduces a field no renderer covers fails loudly
instead of silently dropping it. Add a renderer or an override-map entry.

**On every re-vendor**, also re-verify the three `GATEWAY_OWNED_SAFE_DEFAULTS`
entries in `skill-harness/src/safeDefaults.ts` against the corresponding
`rationale` strings in the refreshed artifact. Since artifact 1.1.0 those
fields declare their boot-time value as `gatewayDefault`, and
`buildSafeDefaults` throws when a hand-written entry disagrees with it — so a
refresh that flips one of these values fails loudly. The rationale re-read
still matters for what the machine check cannot see: whether the upstream
*guidance* about when to override the default has changed.

The generator is dependency-free (Node ESM, single file) so it runs anywhere
Node 17+ is available.

## Releases

Installs are **version-gated**: `/plugin update` and fresh installs only pick up changes when the version number changes. So **any change to distributed plugin content (a `SKILL.md`, `.mcp.json`, etc.) must bump the `version`** in the plugin manifests (`<plugin>/.claude-plugin/plugin.json`, plus `cursor/.cursor-plugin/plugin.json`, `dtwo/.codex-plugin/plugin.json` and `dtwo/.antigravity-plugin/plugin.json`; the `skill-harness` tests fail if they differ). The version lives only there — don't add one to the marketplace entry, since Claude Code always prefers the `plugin.json` value and a stale marketplace copy would silently mask it. Changes to non-distributed paths only (`skill-harness/`, `scripts/`, docs, CI) don't need a bump. Tag the release commit (e.g. `dtwo-v0.2.0`) so customers can pin to a specific version when needed. See [`CLAUDE.md`](CLAUDE.md) for the agent-facing version of this rule.

## Local development

To test changes without pushing:

```
/plugin marketplace add /absolute/path/to/plugins
/plugin install dtwo@dtwo
/reload-plugins
```

After edits, run `/plugin update dtwo@dtwo` followed by `/reload-plugins` to pick up changes.

When you're done, `/plugin uninstall dtwo@dtwo` and `/plugin marketplace remove dtwo` cleans up so the published GitHub install is unambiguous.

## License

[MIT](LICENSE). The plugin scaffold and skill prose are open source.

## Cursor packaging and validation

`.cursor-plugin/marketplace.json` points to the `cursor/` folder. Cursor's MCP connection carries a static OAuth client ID, and Anthropic's plugin directory refuses a submitted plugin folder that holds another tool's MCP configuration with OAuth fields, so the Cursor package lives outside `dtwo/`. Its skills and logo are a copy of `dtwo/skills` and `dtwo/assets/logo.svg`: edit only the `dtwo/` files, then run `node scripts/sync-cursor-plugin.mjs`. CI runs it with `--check` and fails when the copy is out of date. Keep the Claude, Cursor, Codex, and Antigravity manifest versions in sync when distributed content changes.

Run `pnpm test` from `skill-harness/` to validate packaging and the offline skill checks. Follow the [desktop installation steps](dtwo/README.md#cursor-desktop) for runtime validation. A public marketplace listing requires review through [Cursor's submission page](https://cursor.com/marketplace/publish); adding a manifest does not publish it.

Before release, record the tested Cursor version and verify local installation, discovery of all four skills, management sign-in and a successful tool call, two distinct gateway connections, and sign-in again after disconnecting and restarting. Confirm the redirect remains `http://localhost:8787/callback`. No Cursor runtime version has been verified for this adapter yet; web/Agents support is not claimed.

## OpenAI / Codex directory package

OpenAI's plugin directory takes a ZIP in the Codex plugin format. Its manifest is `dtwo/.codex-plugin/plugin.json`. It reuses the shared `skills/` directory and the Claude `.mcp.json`, and it holds the listing copy (display name, descriptions, capabilities, default prompts, brand colors, and the website, support, privacy, and terms URLs). The logos and composer icons it references live in `dtwo/assets/`.

Build the ZIP from the repo root:

```bash
# Validate the manifest and the packaged files, then write dist/dtwo-openai-<version>.zip
node scripts/build-openai-plugin.mjs

# Validate only
node scripts/build-openai-plugin.mjs --check
```

The script checks OpenAI's field limits, that the URLs use `https://`, that the assets exist and are square, and that `name`, `version`, and `description` match the Claude manifest. It also scans the package for internal hostnames. The ZIP contains `.codex-plugin/plugin.json`, `.mcp.json`, `skills/`, and `assets/`, and nothing else. Two builds of the same tree are byte-identical; the script prints the SHA-256 so you can compare. It needs the `zip` command, and `dist/` is gitignored. The `skill-harness` suite runs `--check` and a double build, so `pnpm test` covers both.

The review test cases, the demo video link, and the publication settings (countries, release notes) live in the manifest under `extensions.com.openai`, because OpenAI reads test cases only from the package. The script checks there are exactly five positive and three negative cases with their required fields.

## Antigravity package

Antigravity reads `dtwo/.antigravity-plugin/plugin.json`, which takes precedence over any root `plugin.json`, and loads MCP servers only from `dtwo/mcp_config.json`. It ignores `.mcp.json`, so the `dtwo` server is declared in both files with the same URL. `mcp_config.json` has no `oauth.clientId`: Antigravity would use a declared client ID before CIMD, and the management MCP signs Antigravity in through Google's client ID metadata document. Antigravity's Remote Agents don't use CIMD and aren't supported.

Antigravity loads only the first 24,000 bytes of a `SKILL.md` body and reads files in pieces of 800 lines or 45 KiB, so each skill keeps its core steps in `SKILL.md` and the detail in `references/`. The `skill-harness` suite checks those limits.

Validate the package with the Antigravity CLI from the repo root:

```bash
agy plugin validate dtwo
```

It should report no errors, and only one warning: `.mcp.json` is never loaded, because that file is Claude's. `--strict` turns that warning into a failure, so don't use it here. The manifest carries the fields the Antigravity Marketplace requires (`name`, `displayName`, `description`, `version`, `logo`, `author` and up to three `suggestedPrompts`). A Marketplace listing goes through Google's partner intake form; adding the manifest does not publish it.
