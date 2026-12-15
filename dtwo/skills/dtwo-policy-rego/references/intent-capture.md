<!-- © 2026 Dtwo, Inc. -->

# Intent capture: the session intent and the closed pipeline

One behavior worth knowing when explaining the platform intent-capture policies: intent/marker compatibility is **one-directional and set-time only** — the check runs at `set_intent` time; a marker raised *after* an intent is set does not retroactively deny.

### Reading the session intent in a tenant policy

Authoring the intent-*capture* Rego is off-limits (see Intent-capture policies in SKILL.md), but a tenant policy may legitimately **gate a tool on the current session intent** (e.g. "only allow this tool under a `debug` or `explore` intent"). When you do, read the intent **only** through the platform helper library `data.dtwo.lib.intent_match`:

| Helper | Returns |
|---|---|
| `data.dtwo.lib.intent_match.current_intent(input)` | The full intent object (`{category, description, set_at}`); **undefined** when no intent is set. |
| `data.dtwo.lib.intent_match.current_category(input)` | Just the category FQID (e.g. `internal:debug`); undefined when unset. |
| `data.dtwo.lib.intent_match.category_in(input, allowed)` | `true` when the current category is in the `allowed` set of FQIDs; `false` otherwise (including when no intent is set). |
| `data.dtwo.lib.intent_match.is_platform_set_intent(input)` | `true` when the incoming call is the platform `set_intent` tool — the intent server auto-injected in-container when `gateway.intent.enabled` is set; `false` for anything else, including lookalike tools from other MCP servers. `false` when intent capture is off. Available to tenant policies for inspection — see **Closed pipeline** below for which direction(s) the platform bypass is armed in (egress with `intent.enabled: true`; ingress additionally with `intent.required: true`). In an armed direction customer contributions are dropped anyway, so this helper is not needed to defensively skip a gate there; in a non-armed direction (typically ingress under `enabled: true, required: false`) it can be used to observe `set_intent` calls without contradicting the closure. The platform policies use it as an unforgeable anchor. |

**Do not read the intent from `input.context.session.policies` directly**, and do not hand-roll a walk-all-writers read for it. The helper is pinned to the trusted platform intent-capture slot, which tenant policies cannot write; a direct read is spoofable (any policy's own writer slot could supply an intent-shaped value) and couples your policy to internal storage details. Reading intent is the one case where the marker walk-all-writers pattern is the wrong tool.

The category values you compare against are the intent **FQIDs** — the `name` field returned by `dtwo-list-intents` (e.g. `internal:default`, `internal:debug`, `internal:explore`), **not** the short form echoed in the `set_intent` response. Pull the registry to confirm the exact FQIDs rather than guessing.

Example — an ingress policy that permits one tool only under low-risk intents, and passes every other tool through untouched:

```rego
package echo.ingress.intent_gate

import future.keywords.if

default allow := false

# Intent FQIDs (from dtwo-list-intents `name`) permitted to call the gated tool.
_allowed_intents := {"internal:default", "internal:debug", "internal:explore"}

# This policy only gates one tool — everything else passes through.
allow if {
    lower(input.resource.name) != "echo-echo"
}

allow if {
    lower(input.resource.name) == "echo-echo"
    data.dtwo.lib.intent_match.category_in(input, _allowed_intents)
}

reason := "This tool is only permitted under the 'default', 'debug', or 'explore' intents. Declare one with set_intent and retry." if {
    lower(input.resource.name) == "echo-echo"
    not data.dtwo.lib.intent_match.category_in(input, _allowed_intents)
}
```

Notes:

- **Availability — safe to reference on any gateway.** The `dtwo.lib.intent_match` library is shipped into **every** policy bundle unconditionally (independent of the intent flag), so a reference to `data.dtwo.lib.intent_match.*` always resolves and compiles — it will *not* cause an "undefined function" bundle failure when intent capture is off. It only returns real values when intent capture is enabled; with it off there's no captured intent, so `current_intent` is undefined and `category_in` is simply always `false` — meaning a gate like the one above would deny the gated tool on a no-intent gateway. Design the default accordingly (and see the availability gate at the top of this section before surfacing intent behavior at all).
- **Never echo the intent value into a deny `reason` or a `transform`.** Use the intent for the *decision*, never as content the agent reads back: do not interpolate `current_intent(input)` or `current_category(input)` — and above all not the intent `description` — into `decision.reason`, and do not place it in `decision.transforms[]`. Two independent reasons. The `description` is free text the *caller* supplied, so echoing it round-trips unvalidated caller text through your policy's output. And the intent is a governance input: a policy that reflects it back turns it into a channel the agent can read, which is exactly what it is not for. Say which rule denied ("this tool is not permitted under the current session intent"), not what the intent was. Registry text is a different matter — that is authored by your admins and is safe to surface (see Reading the registry in `references/markers.md`).
- **A `default allow := false` gate still risks self-lock** if it fronts the Dtwo MCP server — keep the non-gated-tool passthrough (as above) so `dtwo-*` management calls are unaffected. See the self-lock pitfall in Common Pitfalls.

### Closed pipeline — your policies may not enforce on `set_intent`

The platform `set_intent` tool has a **closed pipeline** in the directions where a platform enforcement policy is present. Customer policies (both ingress and egress) still evaluate on those calls, but their `allow`, `reasons`, `session_writes`, and `transforms` contributions are dropped before the aggregate whenever the closure is armed for that direction. Effect in an armed direction: a default-deny does **not** block `set_intent`, a redaction transform does **not** rewrite the response, and a `session_writes` a customer policy attempted on that call does **not** land.

The closure follows the platform policy per direction — it is only armed when the corresponding platform enforcement is on:

- **Egress closure** — armed when `gateway.intent.enabled: true` (platform `intent_capture` is on egress). Why: `intent_capture` commits an authoritative session-state write, and the substrate applies `session_writes` regardless of the unified decision. Without the closure a customer deny on the response would block the response to the client while the session already committed the intent — client and session state would drift out of sync. The closure keeps them in lockstep.
- **Ingress closure** — armed when `gateway.intent.required: true` (platform `intent_required` is on ingress). Why: `intent_required` allows `set_intent` unconditionally so the agent can bootstrap an intent, but a customer default-deny would AND against that and lock the agent out. The closure keeps `set_intent` reachable under the required gate.
- **Under `enabled: true, required: false`** the ingress closure is NOT armed. No substrate hazard on ingress (writes only happen on egress) and no deadlock hazard (no `intent_required` in the pipeline). Customer ingress policies **can** and **do** govern `set_intent` — authz on scopes, rate-limiting, inspecting the `description` argument for oversized/malformed content. The egress closure remains armed as long as capture is on.

Practical implications for authoring:

- **A "deny by default" gate on the Dtwo MCP server** will still fire on `set_intent` **on ingress** as long as `intent.required: false`. If a tenant is debugging why their default-deny appears to let `set_intent` through, check whether the gateway has `intent.required: true` (ingress closure armed) — that IS the platform closure, not a policy-shape issue.
- **The egress closure is always armed with `enabled: true`.** A tenant redaction transform on `set_intent` responses, or a tenant egress deny on the response body, has no effect on `set_intent` — those calls flow through platform egress alone.
- **No defensive `not is_platform_set_intent(input)` guard is needed** in a tenant policy in the armed direction. The wrapper handles the skip at the aggregation layer; adding the guard yourself is a no-op.
- **The closure is anchored** to the platform intent server auto-injected in-container (when `gateway.intent.enabled` is set) — a lookalike `set_intent` tool from a *different* MCP server does **not** trigger the bypass in either direction, so tenant policies enforce on those calls normally. If a tenant needs to block lookalikes, deny by tool name the same way they would for any other MCP server's tool.
- **`is_platform_set_intent(input)` remains useful for observation.** A non-enforcing egress policy that only writes evidence (say, an audit marker on `set_intent` responses for tenant records) may still identify the call with this helper. The helper is a read, not a lever — in the armed direction, customer enforcement contributions are dropped anyway.
