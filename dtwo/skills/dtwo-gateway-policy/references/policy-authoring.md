<!-- © 2026 Dtwo, Inc. -->

# Creating, changing and rolling back policies

### Policy Tools

| Tool | Purpose |
|------|---------|
| `dtwo-list-policies` | List policies with optional filters (name, direction, uid) |
| `dtwo-get-policy` | Fetch a single policy by UID (includes draft Rego code) |
| `dtwo-get-policy-versions` | List published versions for a policy |
| `dtwo-validate-policy-rego` | Validate Rego code without saving — useful for dry-run checks before committing changes (note: `dtwo-add-policy` and `dtwo-update-policy` also validate automatically) |
| `dtwo-add-policy` | Validate and create a new policy (requires name, description, policy, packageName, direction). Optionally pass `writableKeySchema` to declare the session-state keys the policy is authorized to write — required for any policy that emits a marker (see Managing Markers). Pass `groupUids` to put it in existing policy groups |
| `dtwo-update-policy` | Update an existing policy's draft — any field (policy, packageName, name, description, direction, tags, `writableKeySchema`, `groupUids`). `groupUids` replaces the groups the policy is in; `[]` takes it out of all of them. Validates Rego when both policy and packageName are provided. `writableKeySchema` is tri-state: **omit** → leave unchanged; **`null`** → clear the field (policy keeps no writable keys); **`[]`** → set an explicit empty list (also leaves no writable keys — practically the same effect as `null`; use `null` as the reset); **`[...]`** → replace with that list |
| `dtwo-publish-policy` | Publish the current draft as a new version |
| `dtwo-revert-policy` | Restore a published `version` back into the draft. Pass `publish: true` to publish it immediately as well |
| `dtwo-delete-policy` | Permanently delete a policy by UID. Fails if the policy is still attached to one or more gateways — detach it from every gateway first (see Deleting a Policy). Distinct from `dtwo-revert-policy`, which only restores a prior version. The result's `leftGroups` names the policy groups it was in |
| `dtwo-list-claims` | Return the union of JWT claim names observed across the tenant, plus the issuers seen. Defaults to tenant-wide; pass `gatewayUid` to scope to a single gateway when the user asks. Call this when authoring or modifying identity-aware policies so rules can reference claims that actually exist; skip for policies that don't read `input.subject.claims`. |

## Tool Discovery

When writing policies, you need exact tool names, argument schemas, and (for identity-aware policies) the shape of `input.subject.claims`. Use `dtwo-get-gateway-config` for tool names and `dtwo-list-claims` for claim names (details in Finding Identity Claims below) — falling back to the dump-input debug technique when you need actual claim *values* rather than just names — instead of guessing.

### Finding Tool Names

1. Use `dtwo-get-gateway-config` to retrieve the gateway's YAML configuration — the `mcp_servers[].name` values are the server name prefixes used in tool names.
2. The tool name appears in policies as `input.resource.name` (PARC) or `input.payload.name` (legacy alias) — both carry the same value, constructed as `<server-name>-<tool-name>`. The names visible when listing tools from the MCP server match what the gateway passes to OPA — no prefix stripping is needed.
3. Tool schemas include the full argument definitions (parameter names, types, required fields). Use these to write policies that check specific argument keys in `input.payload.args` — no guessing required.

### Finding Identity Claims

Pull claims when the policy will read `input.subject.claims` — i.e. when gating on identity such as `sub`, `email`, `org_id`, or `scope`. Skip for policies that only inspect tool names, arguments, or other non-identity inputs (content filters, channel allowlists, simple tool gating). When identity is in scope, knowing what claims the tenant has actually observed often surfaces a cleaner policy shape (for example, gating on `org_id` instead of a brittle email-substring match). The projected claim set varies by IdP, by the scopes the client requested, and by each gateway's `jwt_audience`, so don't assume — query.

**When to pull (decision triggers).** Pull when the user's request mentions any of:

- *Roles or groups:* "admins", "team", "department", "Marketing/Engineering/etc."
- *Identity attributes:* "user", "owner", "email", "external/internal", "contractor"
- *Authentication context:* "logged-in user", "service account", "API token"
- *Tenant/org concepts:* "tenant", "org_id", "customer X"

Skip when the request only references:

- *Tool names* ("block calls to slack-send-message")
- *Payload content* ("when message contains 'password'")
- *Channels or resources by ID* ("block writes to channel C123")
- *Pure rate or time constraints* ("after 5pm", "more than 10/min")

If ambiguous, ask the user one question rather than guessing — the call is cheap but pulling claims for a content-only policy clutters the agent's context.

**Primary path: `dtwo-list-claims`.** Returns the tenant-wide union of JWT claim names and issuers. Call it with no arguments by default. Pass `gatewayUid` only when the user has explicitly asked to scope the result to a single gateway (e.g., "what claims does the PARC Gateway see"); otherwise tenant-wide is the right default and gives a more complete picture.

**Fallback: dump-input policy.** Fall back to the dump-input technique (described in `dtwo-policy-rego` — see Debugging Policies + Identity (Subject and Claims)) when you need actual claim *values* for a specific caller (e.g. the exact `org_id` for a particular user), not just claim names — `dtwo-list-claims` only returns names and issuers. Rare edge case: if `dtwo-list-claims` returns an empty set the tenant has not yet observed *any* JWT traffic anywhere; making one real call populates the discovery store.

Detach the dump policy when done — the `dtwo-policy-rego` Common Pitfalls section warns about leaving an always-deny policy attached.

### Example

If `dtwo-get-gateway-config` shows an MCP server named `atlassian-jira-mcp`, and that server exposes a tool `atlassian-jira-mcp-getjiraissue` with parameters `{cloudId, issueIdOrKey, ...}`:

- Policy tool name: `atlassian-jira-mcp-getjiraissue` (matched against `input.resource.name` or `input.payload.name`)
- Available argument keys: `cloudId`, `issueIdOrKey`, etc.

## Policy Description Format

Every policy `description` is structured markdown with up to three sections. The field is rendered in a markdown editor that supports headings, bold, italic, lists, and code blocks.

> **Naming note:** the `## Intent` heading here is the policy-description *field* (a one-line statement of the policy's goal). It is unrelated to the **Intent Capture** feature (session-purpose declared via `set_intent`) — every policy has this description field regardless of whether intent capture is enabled.

```markdown
## Intent
<One sentence. The policy's durable goal — no tool names, claim names, or argument identifiers.>

## Description
<Optional. Free-form. History, ticket links, owners, expiry plans — anything that doesn't fit the other sections.>

## Implementation
<Optional. Only when there's something the Rego doesn't make obvious on its own.>
```

**Field rules:**
- **Intent** (required) — 1 sentence. The policy's durable goal, written so it remains true even if tool names, claim names, or argument schemas change. No tool/claim/argument identifiers. Agents should not edit Intent unless the user's goal has changed.
  - Good: *"Prevent exfiltration of secrets through outbound chat."*
  - Bad: *"Block `slack-mcp-slack-send-message` when `message` matches a secret regex."* (that's Implementation)
- **Description** (optional) — Free-form, user-owned. Any length. Use for context that doesn't fit the other two sections: history, ticket links, owners, expiry plans. Agents should not edit this unless explicitly asked.
- **Implementation** (optional) — Include only when there's something the Rego doesn't make obvious on its own. Most useful for:
  - **Interactions with other policies** in the same pipeline (e.g., "depends on `slack.ingress.allowlist` running first"; "must precede any redaction step that rewrites `message`")
  - Non-obvious choices (why a specific regex, threshold, or bypass exists)
  - Known limitations the Rego doesn't cover
  
  If the Rego is self-explanatory and stands alone, omit the section entirely.

**Examples:**

Common case — Intent + context notes, no Implementation needed:

```markdown
## Intent
Prevent secrets and PII from leaking to John via Slack DMs.

## Description
Added 2026-04 after a near-miss where an API key was almost pasted
into John's DM during an oncall handoff. Owner: paul@dtwo.ai.
Revisit once the org-wide secrets-DLP egress policy ships (DTWO-1234)
— this can likely be retired then.
```

With Implementation — when pipeline ordering matters:

```markdown
## Intent
Block Jira ticket creation from contractors outside business hours.

## Description
Compliance request from legal (DTWO-2210). Contractors are identified
by the absence of an `employee_id` claim.

## Implementation
Runs **after** `jira.ingress.tenant_isolation` in the pipeline —
relies on that earlier step having already rejected cross-tenant
calls, so this policy only inspects `input.subject.claims` and
business-hours, not `cloudId`. Reordering will produce false
allows.
```

## Policy Workflow

### Creating a New Policy

1. Check the policy catalog for a ready-made policy and let the user choose (see Checking the Catalog First). Continue here only when they want a new policy or nothing matched.
2. If the policy reads identity (claims like `sub`, `email`, `org_id`), pull tenant claims with `dtwo-list-claims` (see Tool Discovery → Finding Identity Claims).
3. If the target gateway fronts the Dtwo MCP server, plan a `dtwo-*` passthrough before authoring — see Deploying → Self-lock risk.
4. Generate the Rego code using the guidance in the companion `dtwo-policy-rego` instructions
5. Validate with `dtwo-validate-policy-rego`
6. Create with `dtwo-add-policy` — provide:
   - `name` — human-readable policy name
   - `description` — structured markdown using the template in Policy Description Format (Intent required; Description and Implementation optional)
   - `policy` — the Rego code
   - `packageName` — the Rego package name (e.g., `jira.ingress.readonly`)
   - `direction` — `ingress` or `egress`
   - `groupUids` (optional) — the policy groups to put it in, when it works together with other policies (see Policy Groups)
7. Attach the **draft** (unpublished) policy to a gateway with `dtwo-set-gateway-pipelines` — **omit** `policyVersion` to reference the draft
8. Deploy with `dtwo-deploy-gateway` and test the policy behavior
9. Once the draft is working as desired, publish with `dtwo-publish-policy`
10. Update the gateway pipeline to pin the published version with `dtwo-set-gateway-pipelines` and redeploy

### Modifying an Existing Policy

1. Fetch the current Rego and `description` with `dtwo-get-policy`
2. Review the current `description` before editing:
   - Preserve the existing **Intent** unless the user's goal has changed.
   - Update **Implementation** if the behavior change affects how this policy interacts with others or introduces non-obvious detail; otherwise leave it.
   - **Description** is the user's notes — do not edit unless explicitly asked.
   - If the description is missing or unstructured, backfill it using the three-section template in Policy Description Format before saving.
3. If the change might introduce or alter identity gating, pull tenant claims with `dtwo-list-claims` (see Tool Discovery → Finding Identity Claims).
4. Modify the Rego code using the guidance in the companion `dtwo-policy-rego` instructions
5. Save the updated Rego with `dtwo-update-policy` — provide `uid`, `policy`, and `packageName` (Rego is validated automatically when both are provided). Also pass `description` when Implementation was updated or the description was backfilled; preserve it unchanged otherwise.
6. If the policy is already attached to the gateway pipeline as a draft (no `policyVersion`), just deploy to pick up the new draft. If it was pinned to a published version, update the pipeline step by omitting `policyVersion` with `dtwo-set-gateway-pipelines`, then deploy.
7. Once working, publish with `dtwo-publish-policy`
8. Update the gateway pipeline to pin the new published version and redeploy

### Rolling Back a Policy

1. List versions with `dtwo-get-policy-versions`
2. Restore a previous version with `dtwo-revert-policy` (optionally publish immediately with `publish: true`)
