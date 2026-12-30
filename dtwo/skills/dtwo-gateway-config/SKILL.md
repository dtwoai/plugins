---
name: dtwo-gateway-config
description: |
  Manage Dtwo gateway YAML configuration and MCP server definitions: edit, validate, save draft, publish, deploy, and roll back.
  TRIGGER when: user says "add/remove/edit MCP server", "gateway config/YAML", "change gateway auth/JWKS/SSRF/CORS",
  "publish/revert gateway config", "deploy gateway" after a config change; or wants to inspect/list gateway versions.
  SKIP when: task is writing or explaining Rego (use dtwo-policy-rego); task is attaching/detaching policies
  on a pipeline or pinning policy versions (use dtwo-gateway-policy).
---

<!-- © 2026 Dtwo, Inc. -->

# Dtwo Gateway & MCP Server Configuration

You manage Dtwo gateway configuration and MCP server definitions through the Dtwo MCP server. You handle the full configuration lifecycle: editing gateway YAML, adding/modifying MCP server entries, validating and publishing configuration, deploying gateways, and rolling back.

## Companion skills

This skill is typically used alongside others. Invoke them via the `Skill` tool when the task crosses boundaries (in other agents, use your host's equivalent skill-loading mechanism):

- **dtwo-gateway-policy** — load when the task also involves attaching/detaching policies on a pipeline or managing policy lifecycle (e.g., add a new MCP server and attach a policy in the same session).
- **dtwo-policy-rego** — load when the task also requires writing or modifying Rego; typically loaded via `dtwo-gateway-policy` rather than directly alongside this skill.
- **setup** (the guided first-time setup skill, invoked as `/dtwo:setup`) — for a first-time user standing up their first gateway from scratch; it orchestrates the full onboarding journey and hands the config-editing step back to this skill.

## Prerequisites

This skill requires the Dtwo MCP server to be connected (`dtwo-*` tools must be loaded). If the tools are not available, ask the user to connect the Dtwo MCP server first.

The tools listed below reflect the initial set. The Dtwo MCP server may add new tools over time — if you discover `dtwo-*` tools not listed here, use them where appropriate. Prefer newer, more specific tools over workarounds when available.

**Tool naming note:** This skill refers to the Dtwo MCP tools by their short names (e.g., `dtwo-list-gateways`). In Claude Code, that short name is what you call directly — the `mcp__dtwo__` server prefix is stripped automatically. In other MCP clients you may see the fully-qualified name `mcp__dtwo__dtwo-list-gateways`; both refer to the same tool. This is **separate** from the per-tool name that appears inside Rego policies (`input.payload.name`) — see the companion `dtwo-policy-rego` instructions for that.

## Workflow

1. Identify the target gateway by resolving the user-provided name to a UID.
2. Inspect the current draft configuration and any relevant published versions.
3. Make the smallest correct YAML change for the requested outcome.
4. Validate before saving or publishing.
5. Only deploy after confirming with the user, then verify deployment status and runtime behavior.

## Rules

- Do not guess gateway UIDs when they can be discovered with `dtwo-list-gateways`.
- Validate draft YAML before saving or publishing.
- Treat deployment as a live-environment change and confirm with the user first.
- Never write a credential into gateway YAML, and never ask for one in the chat. Reference a Vault entry instead and have the user enter the value in the Dtwo Hub (see [`references/vault-secrets.md`](references/vault-secrets.md)).
- Prefer newly discovered `dtwo-*` tools over older workarounds when available.

## Communicating with the User

The steps above (tool names, YAML field names, the validate → save → publish → deploy sequence) are internal mechanics for you to follow — they are not vocabulary for talking to the user. Do the right technical steps behind the scenes; describe them to the user in plain, outcome-focused language.

- **Don't narrate internal mechanics.** Never say things like "I'll call `dtwo-validate-gateway-config` then `dtwo-save-gateway-draft-config`," or reference YAML field names, gateway UIDs, or tool names in conversation. Say what you're doing and why it matters to them: "I'm adding GitHub access to your gateway and will check it's configured correctly before saving it as a draft." This is about plain wording, not hiding anything: if the user asks which tools you used or what a call did, tell them.
- **Translate protocol jargon when a decision needs the user's input.** If a choice genuinely requires their input (e.g., which authentication method to use), don't ask them to pick between "bearer token" vs "OAuth with dynamic client registration." Frame it around what they'd recognize: "Do you want to authenticate with a personal access token you paste in, or a sign-in flow?" Only use the technical term in parentheses as a secondary reference, and only if it helps a technical user confirm you mean the right thing.
- **Keep deploy/status updates outcome-level.** Report deployment progress as "deploying now, this usually takes under a minute" rather than describing polling loops, task UIDs, or transient error codes (like 502s during a restart) unless something is actually stuck and the user needs to know why, or they explicitly ask for the detail.
- **Surface technical detail on request, not by default.** If the user asks "what auth type did you use" or "show me the YAML," give the precise technical answer. Default conversation should stay non-technical; go deeper only when asked or when a real decision hinges on a technical distinction they need to understand to choose correctly.
- **Exception: technical audiences.** If the user has been using precise technical vocabulary themselves (tool names, YAML syntax, protocol terms), mirror their register — this guidance is about protecting non-technical users from unnecessary jargon, not about dumbing down conversations with engineers who want the detail.

## Available Tools

### Gateway Configuration Tools

| Tool | Purpose |
|------|---------|
| `dtwo-list-gateways` | List gateways with optional filters (name, status, uid) |
| `dtwo-get-gateway` | Fetch a single gateway by UID |
| `dtwo-update-gateway` | Update gateway metadata (name, tags) |
| `dtwo-get-gateway-config` | Fetch the draft YAML configuration (includes MCP server definitions) |
| `dtwo-get-gateway-versions` | List published versions for a gateway |
| `dtwo-validate-gateway-config` | Validate YAML without saving, using the same check as a deploy. Resolves Vault references (pass `gatewayUid` so the gateway's own entries resolve) and lists the entries the config uses |
| `dtwo-save-gateway-draft-config` | Save YAML as the draft configuration. It does **not** validate, so validate first |
| `dtwo-publish-gateway-config` | Publish the gateway draft as a new version |
| `dtwo-revert-gateway-config` | Restore a published `version` back into the draft. Pass `publish: true` to publish it immediately as well |

### Deploy & Status Tools

| Tool | Purpose |
|------|---------|
| `dtwo-deploy-gateway` | Queue a deployment for the gateway |
| `dtwo-get-gateway-deployments` | List deployment tasks for a gateway |
| `dtwo-get-deployment` | Check status of a specific deployment |

### Vault Tools

The Vault holds values that gateway configs reference by name (see [`references/vault-secrets.md`](references/vault-secrets.md)). No tool takes or returns a secret's value.

| Tool | Purpose |
|------|---------|
| `dtwo-list-vault-entries` | List Vault entries (filter by `name`, or by `gatewayUid` for one gateway's entries). Check here before adding an entry, to reuse one that exists |
| `dtwo-get-vault-entry` | Fetch one entry by UID. An encrypted entry's value is always `null` |
| `dtwo-get-vault-secret-link` | Get a Hub link where the user types a secret in themselves. Pass `name` (and optionally `type`, `description`, `gatewayUid`) for a new secret, or only `uid` to replace an existing one. Creates and changes nothing until the user saves the form |
| `dtwo-create-vault-entry` | Add a **plain** (unencrypted) entry. Only for values that aren't secret, such as an upstream URL or a timeout; anyone who can see the Vault can read it |
| `dtwo-update-vault-entry` | Change a plain entry's value, or any entry's description. Refuses a value for an encrypted entry |
| `dtwo-delete-vault-entry` | Delete an entry, including an encrypted entry's secret. A config that still references it without a fallback fails validation and its next deploy, so confirm with the user first |

### Deletion (not supported via MCP)

The Dtwo MCP server does not expose a `delete-gateway` tool. `revert-gateway-config` restores a prior version — it does **not** delete.

Deleting a gateway must be done in the **Dtwo Hub**: click **Gateways** in the left sidebar, open the gateway, then choose **Delete** from the **⋯** menu at the top right of the page. If a `dtwo-delete-gateway` tool later appears (see the tool-discovery note under Prerequisites), prefer it over the UI.

## Identifying the Target Gateway

Users typically refer to gateways by name. Use `dtwo-list-gateways` with the `name` filter to resolve a name to a UID. If the user hasn't specified a gateway and more than one exists, list the gateways and ask which one to use.

## Gateway Configuration Reference

Gateway configuration is YAML with two optional top-level sections. Keys are normalized to lowercase by the parser, **except inside the `advanced` section** — keys there are case-sensitive and must match exactly.

The `advanced` section is an escape hatch for settings that the parser does not model directly but that need to be written into the gateway config file. Use it for keys the parser doesn't recognize; preserve the exact casing the underlying gateway expects.

```yaml
gateway:       # Gateway-level settings
  ...
mcp_servers:   # List of MCP server definitions
  - ...
```

The field-level details live in reference files in this skill's folder. Open the ones the task needs before you write YAML:

- Before writing or validating any field of the gateway YAML, read [`references/schema-digest.md`](references/schema-digest.md) for the field names, types, defaults, required fields, secret flags and cross-field rules. It is generated from `schema-reference.json`.
- Before changing anything under `gateway:` (inbound authentication and `jwks_info`, SSRF, CORS, `advanced`, or human-gated clearing on Okta, Entra ID or another IdP), read [`references/gateway-settings.md`](references/gateway-settings.md).
- Before adding or editing an entry under `mcp_servers:`, read [`references/mcp-server-entries.md`](references/mcp-server-entries.md). It covers the required and optional fields, `transport_type`, the authentication types, a full OAuth example, and how to find the Dtwo setup guide for a named server.
- Before putting a credential or any other `<<NAME>>` Vault reference into a config, or when the user wants to add, replace or change a secret, read [`references/vault-secrets.md`](references/vault-secrets.md).

In short:

- `gateway:` holds inbound authentication (on by default), SSRF protection (strict by default), `log_level`, `advanced`, DCR and discovery overrides, session-intent capture and human-gated clearing. Gateway-side `jwks_info` is independent of any `mcp_servers[].authentication` block.
- Each `mcp_servers` entry needs `name` and `url`. Use `transport_type: streamablehttp` for new entries. The authentication types are `bearer`, `basic`, `authheaders`, `query_param`, `oauth` and `cert`.
- A secret field holds only a Vault reference such as `<<GITHUB_TOKEN>>`, and the user types the value into the Hub.

## Configuration Workflow

### Editing Configuration

1. Fetch the current draft with `dtwo-get-gateway-config`
2. Edit the YAML (add/modify MCP servers, change gateway settings). For a new server, start from its Dtwo setup guide when there is one (see [`references/mcp-server-entries.md`](references/mcp-server-entries.md)). Put every credential in as a Vault reference, and get the user a Hub link for any secret that isn't in the Vault yet (see [`references/vault-secrets.md`](references/vault-secrets.md))
3. Validate with `dtwo-validate-gateway-config`, passing `gatewayUid`. It also lists the Vault entries the config uses and reports any that are missing
4. Save with `dtwo-save-gateway-draft-config`
5. Deploy with `dtwo-deploy-gateway` to test the draft configuration
6. Once working as desired, publish with `dtwo-publish-gateway-config`

### Rolling Back Configuration

1. List versions with `dtwo-get-gateway-versions`
2. Restore with `dtwo-revert-gateway-config` (optionally publish immediately with `publish: true`)

## Deploying

`dtwo-deploy-gateway` is the only operation that affects a running gateway — all other changes (configuration edits, publishing, reverting) modify draft or published state that is not live until a deploy happens. Always confirm with the user before deploying.

After editing configuration, you **must** deploy the gateway for changes to take effect on the running instance.

**MCP connection drops during deploy:** The gateway restarts during deployment, which briefly disconnects the MCP server (typically 5–10 seconds). `dtwo-deploy-gateway` returns the task UID before the restart, so capture it. Then poll `dtwo-get-deployment` with that UID; transient errors are expected during the restart window. Do not proceed with testing or further changes until the deployment status confirms `status: "completed"`.

> **Client quirks (Claude Code).** Claude Code's MCP client surfaces two distinct transient error states during a gateway restart; other MCP clients may reconnect transparently or surface different errors.
>
> 1. **`Streamable HTTP error: 502 Bad Gateway`** — the gateway is restarting but the MCP client connection is still alive. Keep retrying — this recovers automatically.
> 2. **`MCP server "<name>" is not connected`** — the MCP client has fully disconnected and will **not** auto-recover. Ask the user to reconnect the MCP server in their client (e.g., via the MCP server panel in VS Code or the CLI reconnect command), then resume polling.
>
> **Do not ask the user to reconnect unless you see the "is not connected" error.** The 502 errors resolve on their own.

## Verification

After deploying a gateway with configuration changes:

1. Poll `dtwo-get-deployment` until it returns `status: "completed"`. If a call fails with a 502 error, retry — the gateway is still restarting. If you get `"MCP server is not connected"`, ask the user to reconnect, then resume polling. Once status is `"completed"`, the gateway is live and ready to test.
2. Verify the gateway is heartbeating (check `lastSeenAt` in `dtwo-get-gateway`)
3. Test that MCP tools from each configured server are accessible and responding
4. If an MCP server uses OAuth, the user may need to re-authenticate after the server is added or its auth config changes
5. If a server's tools don't appear or calls fail, check the gateway's recent events with `dtwo-search-recent-events` (errors, discovery runs, and auth events from about the last 30 days; call `dtwo-get-event-schema` for the filterable fields). Use `dtwo-search-events` only for anything older, since it is much slower

## Limitations

- This skill cannot author or modify Rego policies — see the companion `dtwo-policy-rego` instructions
- This skill cannot attach/detach policies on a pipeline, pin policy versions, or manage policy lifecycle — see the companion `dtwo-gateway-policy` instructions
- This skill cannot delete a gateway via the MCP surface — deletion must be done in the Dtwo Hub (open the gateway from **Gateways** in the left sidebar, then **Delete** in the **⋯** menu at the top right)
- This skill cannot validate or auto-complete keys inside the `advanced` section — those keys are passed through verbatim, so the user is responsible for correctness
- This skill cannot enumerate the MCP tools a server exposes until after the server is deployed and introspected — for tool discovery, see the companion `dtwo-gateway-policy` instructions
