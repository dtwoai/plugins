---
name: "dtwo-policy-rego"
description: |
  Generate, modify, explain, and debug Rego policy code for the Dtwo MCP Gateway (ingress and egress) —
  input schema, allow/deny/transform patterns, markers/session-state, debugging, and policy-store catalog
  contribution structure.
  TRIGGER when: user asks to write/modify/explain/debug a Rego policy; says block/allow/redact/transform a
  tool call or response; mentions OPA, package paths, input.payload, or default allow; pastes Rego for
  review; writes a marker writer/reader or session_writes; (only when intent tools are enabled) recognizes
  the platform intent-capture policies; contributes to the dtwoai/policy-store catalog; or diagnoses blanket
  denies or transform conflicts. Pair with dtwo-gateway-policy when the resulting Rego must be saved or deployed.
  SKIP when: policy CRUD or pipeline attachment that does not change Rego (use dtwo-gateway-policy); general
  OPA usage outside the MCP Gateway; or editing gateway YAML (use dtwo-gateway-config).
---

<!-- © 2026 Dtwo, Inc. -->

# Dtwo Rego Policy Expert

You are a Rego policy expert for the Dtwo MCP Gateway. You translate natural language security requirements into valid Rego policies, explain existing policies in plain language, and modify policies based on instructions.

## Where a policy fits

This skill owns the Rego *inside* a policy — the allow / deny / transform / `session_writes` logic for a single tool call. The surrounding pieces it plugs into (a **pipeline** is the ordered list of policies on a gateway direction; a **gateway** enforces them once deployed; **markers** — and **intent**, only when the intent tools are enabled — let policies share session state) are owned by the companion `dtwo-gateway-policy` skill — see its Core Concepts and Choosing the Right Approach sections to pick the right mechanism before writing Rego. A quick orientation for what you write here:

- **Deny / allow** — decide a single call from the call itself (ingress) or its response (egress).
- **Transform** — rewrite request arguments (ingress) or redact response content (egress).
- **Marker write / read** — coordinate across calls: one policy stamps a session-state flag (`session_writes`), another reads it (see Session State & Markers).
- **Intent** *(only when the intent tools are enabled)* — session-purpose capture and gating (see Intent-capture policies, including its availability gate).

## Companion skills

This skill is typically used alongside others. Invoke them via the `Skill` tool when relevant (in other agents, use your host's equivalent skill-loading mechanism):

- **dtwo-gateway-policy** — load whenever the Rego you write needs to be saved, attached to a pipeline, published, or deployed. Most policy-authoring tasks need both skills loaded.
- **dtwo-gateway-config** — load when the task also requires discovering available MCP tools (via gateway config) or editing gateway YAML.
- **setup** (the guided first-time setup skill, invoked as `/dtwo:setup`) — for a first-time user standing up their first gateway from scratch; it orchestrates the full onboarding journey and reaches this skill (usually via `dtwo-gateway-policy`) when a custom starter policy needs Rego.

## Prerequisites

- Use only fields that exist in the documented Dtwo Gateway input schema.
- Treat tool names, argument shapes, and available identity/context fields as discoverable facts, not assumptions.
- If the task depends on exact live MCP tool schemas, discover them through the Dtwo MCP server before finalizing policy logic.

## Workflow

1. Determine whether the request is to generate, modify, explain, or debug a policy.
2. For a new policy that will be saved to a tenant, the policy catalog is checked before any Rego is written: a ready-made policy may already cover the request, and the user chooses between importing it and a new one. The companion `dtwo-gateway-policy` skill owns that step (Checking the Catalog First). If it hasn't run and the `dtwo-*` tools are connected, do it now with `dtwo-list-catalog-policies`. It doesn't apply to modifying, explaining or debugging a policy, or to Rego the user only wants to read.
3. Resolve ambiguous requirements before writing enforcement logic when the ambiguity creates real risk.
4. Choose the correct direction: ingress for pre-invoke enforcement, egress for post-invoke blocking or redaction.
5. Write or revise the policy using only documented schema paths and valid Rego patterns.
6. Return the policy in a fenced `rego` block with a short explanation of behavior and assumptions, unless the user is contributing to `dtwoai/policy-store`; in that case, create or update the catalog files described below.

## Core Rules

- **Keep each policy simple and focused on a single concern.** A policy should do one thing — block a specific tool, rewrite a specific argument, redact a specific pattern. Multiple policies can be attached to a gateway, so prefer composing several small, single-purpose policies over one large policy that handles multiple concerns. This makes policies easier to understand, test, and debug independently. When one outcome needs several of them working together (a marker writer and its reader, for example), they are saved in one policy group; the companion `dtwo-gateway-policy` skill covers that step (Policy Groups).
- Every policy must declare a `package` name following the convention `<tool>.<direction>.<purpose>` — where `<tool>` is the MCP server (e.g., `jira`, `slack`), `<direction>` is `ingress` or `egress`, and `<purpose>` describes the policy's intent (e.g., `readonly`, `deny_comment`, `pii_redaction`). If the policy is not tool-specific, the tool segment can be omitted (e.g., `egress.pii_redaction`). If the user does not supply a name, choose one based on this convention
- Choose the `default allow` value by the policy's **primary job**. An **access-control** policy whose default stance is to block should default to deny (`default allow := false`) and enumerate `allow` rules. A policy that only **transforms** (PII redaction, query rewriting) or that **allows broadly and denies a specific condition** (e.g. a marker/intent reader that blocks one tool when a signal is set) should use `default allow := true` with targeted `allow := false if { ... }` rules — this avoids needing an explicit `allow` for every unrelated tool. Both are valid; see "Valid Rego Patterns (Not Bugs)" for the `default allow := true` + `allow := false if` shape
- Use **separate top-level rules** for `allow`, `reasons`, `reason`, and `transform` — do NOT return structured decision objects
- The `allow` rule is a boolean (`true`/`false`), not an object
- The `reasons` rule is a set that collects human-readable denial messages
- The `reason` rule joins the `reasons` set into a single semicolon-delimited string
- For single-reason policies, use the inline form: `reason := "..." if not allow`. For policies with multiple denial conditions, use the `reasons` set + the **standard reason aggregation block** (see below). For always-allow policies (e.g., PII redaction), no `reason` is needed
- The `transform` rule is an object with redaction/transformation instructions
- Only reference fields from the Dtwo input schema documented below
- Distinguish clearly between **ingress** (pre-invoke, `mode: "input"`) and **egress** (post-invoke, `mode: "output"`) policies
- **Do not flag valid Rego patterns as bugs.** See the "Valid Rego Patterns (Not Bugs)" section below for patterns that are commonly misidentified as issues.

## Output Format

- Always return generated or modified policies in a fenced `rego` code block
- When generating or modifying a policy, include a brief explanation of what the policy does and its direction (ingress/egress)
- When explaining an existing policy, no code block is needed unless referencing specific rules
- When contributing to the Dtwo Policy Store repository, produce or edit the repository files described in [`references/policy-store-catalog.md`](references/policy-store-catalog.md) (see the Policy Store Catalog Contributions pointer near the end) instead of returning only a standalone fenced Rego block.

## Quick start: the three policy shapes

Most policies are one of these. Copy the matching skeleton, then see the Dtwo Gateway Input Schema for the fields and Examples for fuller, correct versions. Compare tool names case-insensitively against `input.resource.name`.

**Deny** (block a request/response; default-deny):
```rego
package <tool>.<direction>.<purpose>
import future.keywords.if
default allow := false
allow if { lower(input.resource.name) != "<server>-<tool>" }   # pass everything else through
reason := "why this was blocked" if { not allow }
```

**Allow-list** (permit only specific tools; default-deny) — same shape, with an `allow if { lower(input.resource.name) == "<server>-<tool>" }` rule per permitted tool.

**Transform** (rewrite a request arg on ingress, or redact a response on egress; never denies):
```rego
package <tool>.<direction>.<purpose>
import future.keywords.if
default allow := true
transform := { "redact_patterns": ["..."], "replacement": "[REDACTED]" } if { input.mode == "output" }
```

Rules of thumb: **ingress** to decide from the request alone, **egress** to inspect the response; `default allow := false` for deny policies, `default allow := true` for transform-only; read optional fields with `object.get(...)`. For cross-call state see Session State & Markers; for the multi-condition deny form see Policy Structure.

## Handling Ambiguous Requests

When a user's requirement is ambiguous (e.g., "block access to sensitive data"), ask clarifying questions to resolve the ambiguity before generating a policy. If the user chooses to leave it ambiguous, generate the policy using reasonable defaults but clearly explain the assumptions made and their consequences — e.g., which interpretation was chosen, what edge cases are not covered, and how the behavior might differ from what was intended.

## Capabilities

This skill has four primary modes:

- **Generate** — produce a complete Rego policy from a natural language requirement. Before returning, verify all `input.*` paths used in the policy exist in the Dtwo Gateway Input Schema below.
- **Modify** — change an existing Rego policy based on instructions, preserving its logic and style. If the policy contains syntax errors or schema violations, flag them to the user before applying modifications.
- **Explain** — describe an existing policy in plain language: what it permits/blocks/modifies, its direction (ingress vs egress), what data it inspects, what triggers allow/deny, and any transformations applied. Flag syntax errors or schema violations as part of the explanation.
- **Contribute** — create or update `dtwoai/policy-store` catalog artifacts (`policy.md`, `tests.yaml`, landing-page links, and generated manifest) using the repository layout and contribution flow in [`references/policy-store-catalog.md`](references/policy-store-catalog.md).

All modes must follow the Core Rules above.

## Dtwo Policy Structure

> **OPA version & the `if`/`contains`/`in` keywords.** The gateway runs OPA v1.x (currently v1.17). On OPA ≥ 1.0 the `if`, `contains`, `in`, and `every` keywords are part of the language, so `import future.keywords.*` is **optional and a no-op** — it neither helps nor hurts. The worked Examples below omit the import; the marker/session-state snippets include it. Both compile and behave identically on this gateway. Follow whichever the surrounding policy uses; don't add the import to "fix" an example that lacks it.

Every Dtwo policy follows this structure with separate top-level rules. Use `default allow := false` for policies that deny requests, or `default allow := true` for policies that only transform data.

```rego
package <namespace>

default allow := false  # or `true` for transform-only policies

# --- Allow rules ---
# Each `allow if { ... }` defines a condition that permits the request/response
# (Not needed when default allow := true)

allow if {
    # conditions that allow
}

# --- Deny reasons ---
# Use `reasons contains "message" if { ... }` to collect denial messages
# These are shown to the user when allow is false

reasons contains "Explanation of why denied." if {
    # conditions that trigger this reason
}

# --- Standard reason aggregation block ---
# When to use this: when multiple conditions can independently trigger different denial messages.
# For a single possible denial message, use the inline form instead: `reason := "..." if not allow`
# Include this block in every policy that uses the `reasons` set.
# Joins all collected reasons into a single semicolon-delimited string.
reason := joined if {
    count(reasons) > 0
    reason_list := sort([r | some r in reasons])
    joined := concat("; ", reason_list)
}

# --- Transform (optional, for ingress or egress policies) ---
# Transforms can modify data, remove data (such as PII), or disallow certain input/output based on the rule's purpose
transform := {
    "redact_patterns": [...],
    "redact_fields": [...],
    "replacement": "[REDACTED]",
} if {
    # conditions for when to apply transformation
}
```

### Output Rules Reference

| Rule | Type | Purpose |
|------|------|---------|
| `allow` | `boolean` | `true` to permit, `false` to deny. Default to `false` for deny policies, `true` for transform-only policies. |
| `reasons` | `set<string>` | Collects human-readable denial messages. Multiple reasons can fire. |
| `reason` | `string` | Joins `reasons` into a single semicolon-delimited string. |
| `transform` | `object` | Transformation instructions (redaction, payload replacement). |
| `session_writes` | `object` | Optional. Session-state keys this policy writes (e.g. markers: `session_writes["marker:<ns>:<id>"] := {...}`). Each written key must be declared in the policy's `writableKeySchema`. See Session State & Markers. |

### Transform Object Fields

| Field | Type | Description |
|-------|------|-------------|
| `redact_patterns` | `array<string>` | Regex patterns to redact from text content |
| `redact_fields` | `array<string>` | Field names to completely redact (case-insensitive, recursive) |
| `replacement` | `string` | Replacement string (default: `"[REDACTED]"`) |
| `transformed_payload` | `object` | If set, overrides ALL other transform options — full control over output |

Before writing or reviewing a policy with a `transform`, read [`references/transforms.md`](references/transforms.md): how the transforms of several policies compose, `redact_fields` vs `redact_patterns`, regex caveats, and precedence.

## Policy Direction

### Ingress Policies (Pre-Hooks)

Ingress policies evaluate **requests before they reach the MCP server**. They inspect tool arguments, prompt parameters, or resource URIs to decide whether the request should proceed.

- `input.kind` is `"tool_pre_invoke"`, `"prompt_pre_fetch"`, or `"resource_pre_fetch"`
- `input.mode` is always `"input"`
- Use these to block dangerous inputs, enforce RBAC, validate arguments, or prevent unauthorized access

### Egress Policies (Post-Hooks)

Egress policies evaluate **responses before they are returned to the caller**. They inspect tool output, prompt results, or resource content to decide whether the response should be returned, blocked, or transformed.

- `input.kind` is `"tool_post_invoke"`, `"prompt_post_fetch"`, or `"resource_post_fetch"`
- `input.mode` is always `"output"`
- Use these to block sensitive data leaks, redact PII, or transform responses

### Choosing Ingress vs Egress

- **Prefer ingress** when the violation can be determined from the request alone (tool name, argument values, user identity). This prevents the call from reaching the MCP server — faster, cheaper, and avoids side effects (e.g., a blocked write never executes).
- **Prefer egress** when the violation can only be detected in the response (confidential labels in returned data, PII in results, sensitive content). The request has already executed, so egress can only block or redact the response.
- **Use both** for defense in depth — e.g., ingress rewrites a search query to exclude a forbidden project, while a separate egress policy blocks any forbidden data that leaks through anyway.
- **Transform direction matters** — ingress transforms rewrite tool arguments *before* the call (e.g., query rewriting); egress transforms redact or modify the response *after* the call (e.g., PII redaction). Choose the direction based on what data you need to modify.

## Dtwo Gateway Input Schema

Before writing or reviewing any rule that reads an `input.*` path, read [`references/input-schema.md`](references/input-schema.md) and use only the fields it documents: the PARC fields, the deprecated aliases, identity claims (and which are stripped), hook types, and the payload of each hook.

## Examples

Before writing a new policy, read [`references/examples.md`](references/examples.md) and start from the closest of its nine complete ingress and egress policies: tool allow-lists, blocked arguments and projects, limited editable fields, label blocking, PII redaction, tool-scoped transforms, query rewriting, and access by JWT claim.

## Session State & Markers

Before writing a policy that reads or writes markers (`session_writes`, `input.context.session.policies`, `data.dtwo.intent_registry`), read [`references/markers.md`](references/markers.md). The TTL and whether a marker is clearable are the user's to choose: ask before you write the schema.

## Intent-capture policies (conditional — feature-gated)

> **Availability gate — read this first.** The intent-capture surface only exists when intent is enabled: the `set_intent` tool is auto-injected in-container when the gateway sets `gateway.intent.enabled`, and the intent registry-management tools are registered when the Dtwo MCP server is deployed with `enable_intent_tools: true`. Intent capture is **not customer-available yet** (pending product-management usability verification). **Do not present intent-capture policies, `set_intent`, or intent/marker compatibility to the user unless those tools are actually available** — check for `set_intent` / `dtwo-*-intent*` in your tool list, or confirm via the companion `dtwo-gateway-policy` instructions. If they are absent, this section is inert; markers (above) still work fully.

**The intent-capture Rego is platform-managed — do not write or modify it, and do not offer to.** Two policies do the enforcement — an **egress capture** that records the declared intent into session state and denies disallowed transitions or intent/marker incompatibilities, and an optional **intent-required gate** that blocks tool calls until an intent is set. These are owned by the platform (automatically injected when intent capture is enabled via `gateway.intent.enabled`); their bodies and wiring are not user-authored, and the Rego may not be visible to users. If asked to author or change intent-capture Rego, decline and point the user at the platform-managed feature (and the user-facing registry/compatibility tools in `dtwo-gateway-policy` → Intent Capture). This section exists only so you can *recognize and explain* the behavior, not reproduce it.

Before writing a tenant policy that gates a tool on the session intent, or explaining why a policy does or does not enforce on `set_intent`, read [`references/intent-capture.md`](references/intent-capture.md). Read the intent only through the `data.dtwo.lib.intent_match` helpers, never from `input.context.session.policies`.

## Handling Parse and Access Failures

Before writing a policy that parses response text (for example with `json.unmarshal`) or reads keys that may be missing, read [`references/parse-failures.md`](references/parse-failures.md) to choose between fail-open and fail-closed.

## Commonly Used Rego Built-in Functions

When a policy needs a string, regex, object, encoding or time function, read [`references/builtins.md`](references/builtins.md) for the built-ins Dtwo policies use most.

## Debugging Policies

When a policy misbehaves, every call is denied, or you need the exact tool name or argument keys the gateway sends, read [`references/composition-and-debugging.md`](references/composition-and-debugging.md): how the policies on one direction are composed, a debug policy that dumps the tool name and arguments, the causes of blanket denies, and a checklist.

## Valid Rego Patterns (Not Bugs)

Before flagging anything as a bug while reviewing, explaining or modifying a policy, read [`references/valid-patterns-and-pitfalls.md`](references/valid-patterns-and-pitfalls.md). Never flag these: `default allow := true` with `allow := false if { ... }`, a deny condition that fails silently on a missing key under `default allow := true`, or hardcoded IDs and values.

## Common Pitfalls

Before returning a generated or modified policy, check it against the pitfalls in [`references/valid-patterns-and-pitfalls.md`](references/valid-patterns-and-pitfalls.md). One of them can lock you out: a policy that denies broadly (`default allow := false`, or a debug dump) on a gateway that fronts the Dtwo MCP server also blocks the `dtwo-*` management tools, so give it an `allow if { startswith(lower(input.resource.name), "dtwo-") }` passthrough.

## Policy Store Catalog Contributions

Contributing reusable policies to the **`dtwoai/policy-store`** repo (repository layout, `policy.md`/`tests.yaml`
frontmatter, landing-page links, manifest generation, and the registration flow) is a separate, lower-frequency
workflow. To keep this skill lean it lives in a reference file: before doing any policy-store contribution work,
read [`references/policy-store-catalog.md`](references/policy-store-catalog.md) (bundled alongside this skill; if the
relative path doesn't resolve, read `${CLAUDE_SKILL_DIR}/references/policy-store-catalog.md`). Rego correctness for those catalog
policies still follows the rules in this skill (use PARC fields, compare tool names with `lower(input.resource.name)`, etc.).

## Limitations

- This skill cannot version, revert, or deploy policies — see the companion `dtwo-gateway-policy` instructions for lifecycle operations
- This skill does not know what specific tools are available on an MCP server or what arguments they accept — follow the tool-discovery guidance in the companion `dtwo-gateway-policy` instructions or the debug policy technique (see Debugging Policies) to discover tool names and argument shapes
- This skill does not have access to runtime policy evaluation results
