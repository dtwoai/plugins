<!-- © 2026 Dtwo, Inc. -->

# Intent capture and the intent registry

### Intent Registry Tools (conditional — feature-gated)

> **Availability gate — read this before surfacing anything about intents.** The intent tools below are only registered when the Dtwo MCP server is deployed with `enable_intent_tools: true`. **Marker tools are always available; intent tools are not.** Before mentioning intent capture, intent registries, transitions, or intent/marker compatibility to the user, confirm the relevant `dtwo-*-intent*` tools are actually present in your available tool list. **If they are absent, the server is not configured for intent capture — do not present intent capture, the intent registry, transitions, or compatibility to the user, and do not attempt to call these tools.** Treat this subsection and the "Intent Capture" section below as inert in that case. Markers work fully without intent capture, so continue to use them normally.

When present, these tools manage the intent vocabulary and the rules that govern it. See the Intent Capture section for the workflow.

> **Customer-created intents are not customer-available yet.** Session intent is declared through the platform `set_intent` tool, which the gateway **auto-injects in-container** when `gateway.intent.enabled` is set — it is **not** a Dtwo MCP tool (and these registry-management tools do not include it). Intent capture is not yet enabled for customer use (pending product-management usability verification), so an intent you create with `dtwo-create-intent` (and any transitions or compatibility rows referencing it) should be treated as **inert for gating** for now. Only manage customer-tier intents when the user explicitly wants to pre-build that vocabulary; don't present it as immediately usable for gating.

| Tool | Purpose |
|------|---------|
| `dtwo-list-intents` | List intents in the registry (platform `system=true` entries are read-only; customer-tier entries are tenant-scoped) |
| `dtwo-get-intent` | Fetch a single intent by UID |
| `dtwo-create-intent` / `dtwo-update-intent` / `dtwo-delete-intent` | Manage customer-tier intents in the registry vocabulary |
| `dtwo-list-intent-transitions` / `dtwo-set-intent-transition-mode` / `dtwo-add-intent-transition` / `dtwo-delete-intent-transition` | Govern which intent→intent moves are allowed |
| `dtwo-list-intent-compatibility` / `dtwo-create-intent-compatibility` / `dtwo-delete-intent-compatibility` | Govern which markers block which intents at `set_intent` time. `dtwo-create-intent-compatibility` takes `intentUid` + `excludedMarkerUid` |

## Intent Capture (conditional — feature-gated)

> **Availability gate — read this first.** Everything in this section depends on the intent surface being enabled: the registry-management `dtwo-*-intent*` tools are registered only when the Dtwo MCP server is deployed with `enable_intent_tools: true`, and the `set_intent` tool is auto-injected in-container only when the gateway sets `gateway.intent.enabled`. **Before presenting any of this to the user, confirm the relevant tools are actually available. If they are not, do not surface intent capture, the intent registry, transitions, or intent/marker compatibility — the deployment is not configured for it. Say only that intent capture is not enabled if the user asks; do not walk them through a workflow they cannot run.** Markers (see Managing Markers) are unaffected and remain fully usable.

Intent capture lets the agent declare *what it's trying to do* (via the in-container `set_intent` tool), captures that into session state via an egress policy, and lets ingress policies gate downstream tools on the current intent. It builds on the same session-state mechanism as markers.

**Status.** Intent capture is **not customer-available yet** — it stays gated pending product-management usability verification. The registry-management tools stay behind `enable_intent_tools` (a Dtwo MCP server flag), and `set_intent` now runs as a platform tool **auto-injected in-container** (via `gateway.intent.enabled`), not as a Dtwo MCP tool. The enforcement policies themselves are **platform-managed** (see below). Do not present intent capture as generally available until product sign-off.

### The enforcement policies are platform-managed

Two policies do the enforcement:

- **Egress capture** — captures the declared intent into session state when `set_intent` is invoked, validates it against the registry, normalizes the category, denies disallowed transitions, and denies when a currently-active marker is registered incompatible with the proposed intent (`intent_marker_incompatible`).
- **Intent-required gate** — optional: denies every tool call until an intent has been set (`set_intent` itself is always allowed so the agent can declare).

  > **Management lockout (same shape as the deny-policy self-lock).** When the intent-required gate is on **and the Dtwo MCP server is behind this gateway with your client routing `dtwo-*` through it**, your management calls are themselves denied with `intent_required` until you `set_intent` — you'll see it the moment you try to inspect or change the gateway. Declaring an intent clears it (`set_intent` is never gated). This only bites for Dtwo-behind-the-gateway setups; if your Dtwo MCP server runs *outside* this gateway, management traffic bypasses the gate and this does not apply. The intent can also lapse mid-session (TTL/clear), so you may need to re-declare — do so explicitly, don't auto-fire `set_intent` as a silent recovery.

**These are platform-managed policies — end users do not author, attach, copy, or modify them, and you should not offer to.** They are **automatically injected** when intent capture is enabled (`gateway.intent.enabled`); the platform owns their bodies and wiring (the auto-injected in-container intent server, internal UIDs), and their Rego may not be visible to users. If a user asks to write or change intent-capture Rego, decline and point them at the platform-managed feature rather than reconstructing it. The only intent surface users drive is the **registry** — the intent vocabulary, transitions, and marker compatibility (below), when the tools are enabled.

**Gating a tenant policy on the current intent** is allowed, though — a user policy may *read* the captured intent to decide access (e.g. "only allow this tool under the `internal:debug`/`internal:explore` intents" — compare against the full FQIDs, not the short form). When it does, it must read intent **only** through the platform helper `data.dtwo.lib.intent_match.*`, never via a direct `input.context.session.policies` read (a raw read is spoofable and couples to internals). The category values to compare against are the intent FQIDs from `dtwo-list-intents`. And it may **decide** on the intent but must **never return it** — do not interpolate the intent, or its caller-supplied `description`, into a deny `reason` or a transform; name the rule that fired instead. The Rego belongs to the companion `dtwo-policy-rego` skill — see its Intent-capture policies → Reading the session intent.

### Intent transitions (discoverability)

Moving between intents is itself governed, and a `set_intent` can be **denied for two independent reasons** — in both cases the current intent stays unchanged. This surprises authors mid-test:

- **`intent_change_disallowed` — transition rules.** The registry forbids that from→to move. Each entry carries `transitionsFromMode` (`ALL` / `RESTRICTED` / `NONE`) and, when `RESTRICTED`, an `allowedTransitionsFrom` list of the intents you may arrive *from*. Inspect it with `dtwo-list-intents` (or `dtwo-list-intent-transitions` when present). To reach a restricted target you may need an intermediate hop (e.g. `explore → debug → deploy` when `deploy` only allows arrival from `debug`/`review`/`incident_response`).
- **`intent_marker_incompatible` — an active marker blocks the target.** If a currently-set marker is registered incompatible with the intent you're switching *to*, the capture policy denies the `set_intent` (see Intent/marker compatibility below). So a marker stamped earlier in the session can make an otherwise-legal transition fail. If a `set_intent` fails and the transition rules allow it, check for an active incompatible marker: the way out is to clear that marker (**Clearing a marker** under Managing Markers) or wait for it to expire — the transition stays blocked until one of the two happens.

Both are distinct from any tenant gate you author on the intent value.

### Verifying an intent gate

An intent-gating tenant policy is verified behaviorally (there's no tool that reports the live intent). Mirror the marker verification flow, and mind the ordering traps:

1. **Confirm the deploy + attachment** as for any policy — poll `dtwo-get-deployment` to `completed`, then `dtwo-get-gateway-pipelines`.
2. **No-intent case → deny.** With no intent set, call the gated tool; a well-formed gate denies (the helper returns false when no intent is set). Proves the gate is live.
3. **Permitted-intent case → allow.** `set_intent` to one of the policy's allowed categories, then call the gated tool; expect success. (Confirm before calling `set_intent` — treat it as a state change, not an automatic step.)
4. **Disallowed-intent case → deny.** Move to an intent *outside* the allow-set and confirm the tool denies again — but remember step (3)'s intent may restrict which target you can transition to (see Intent transitions), so pick a reachable one.

Watch for:

- **Reachability, not policy, may block a test.** A `set_intent` can fail for reasons unrelated to your gate: `intent_change_disallowed` (transition rules) or `intent_marker_incompatible` (an active marker blocks the target intent — see Intent transitions). Don't chase either as a policy bug; resolve the transition/marker first, then test the gate.
- **Intent can lapse.** TTL/clear can drop the intent between steps; if a previously-allowed call starts denying, re-check the current intent before suspecting the policy.
- **Compare against FQIDs.** The gate matches `internal:debug` etc. (registry `name`), not the short form echoed by `set_intent` — an allow-set of short forms silently never matches.
- **Fail-closed when intent is disabled.** If the gate is deployed to a gateway where intent capture is *not* enabled, the helper is always false and the gated tool denies for everyone — verify against a gateway with the feature on.

### Intent/marker compatibility

If a marker should block switching into a given intent, register a compatibility row so the egress capture denies `set_intent` while that marker is active:

```
dtwo-create-intent-compatibility(
  intentUid = <uid of the intent to protect>,
  excludedMarkerUid = <uid of marker:acme:no_slack_after_pii>
)
```

Example: once `marker:acme:no_slack_after_pii` is set, a `set_intent` to `incident_response` is blocked — the session already touched sensitive data.

**Set-time enforcement only.** The check runs at `set_intent` time. A marker raised *after* an intent is set does **not** retroactively invalidate the current intent. Markers accumulate; intents are validated at the decision point. Tell users this plainly so they don't design around a symmetric re-check that doesn't exist.
