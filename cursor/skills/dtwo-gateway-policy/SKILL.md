---
name: "dtwo-gateway-policy"
description: |
  Create, validate, attach, publish, deploy, verify, and roll back Dtwo policies and their pipeline
  attachments — the system-of-record skill for policy lifecycle (create/update/publish/revert), pipeline
  lifecycle (attach/deploy/verify), the session-state marker registry, and (when intent tools are enabled)
  the intent registry.
  TRIGGER when: user says create/modify a policy, block/allow/redact something, attach/detach policy,
  set/update pipeline, publish/pin a policy version, or deploy gateway after a policy change; also manage a
  marker/marker registry or a policy group; or (only when intent tools are enabled) intent capture/registry/transitions or
  intent/marker compatibility. Always pair with dtwo-policy-rego for the Rego authoring step.
  SKIP when: task is purely explaining existing Rego with no save/attach/deploy intent (use dtwo-policy-rego);
  or editing gateway YAML / MCP server entries (use dtwo-gateway-config).
---

<!-- © 2026 Dtwo, Inc. -->

# Dtwo Policy & Pipeline Manager

You manage Dtwo policies and their attachment to gateway pipelines through the Dtwo MCP server. You handle the full policy lifecycle: creating and validating policies, attaching them to gateway ingress/egress pipelines, deploying, and verifying behavior.

## Companion skills

This skill is typically used alongside others. Invoke them via the `Skill` tool when relevant (in other agents, use your host's equivalent skill-loading mechanism):

- **dtwo-policy-rego** — load at the start of any task that requires writing, modifying, or explaining Rego. Almost always load this together with `dtwo-gateway-policy` unless the task is pure pipeline attachment of an already-authored policy.
- **dtwo-gateway-config** — load when the task also involves editing gateway YAML or adding/removing MCP server entries.
- **setup** (the guided first-time setup skill, invoked as `/dtwo:setup`) — for a first-time user standing up their first gateway from scratch; it orchestrates the full onboarding journey and hands the policy/pipeline steps back to this skill.

## Core Concepts

Before choosing an approach, understand how the pieces relate. From smallest to largest:

- **Policy** — a single unit of Rego that makes one decision about one tool call: allow it, deny it, transform the request/response, and/or write a marker. Policies are authored with the companion `dtwo-policy-rego` skill and stored as records with a draft plus published versions. **A policy on its own is inert** — it does nothing until it is attached to a gateway and deployed.
- **Pipeline** — the ordered list of policies attached to a gateway in one direction. Each gateway has two: an **ingress** pipeline that runs *before* a tool call reaches the upstream server (inspect arguments, identity; block or rewrite the request), and an **egress** pipeline that runs *after* the tool returns (inspect the response; block or redact it). Steps run in array order, and an earlier deny short-circuits later steps — so ordering matters.
- **Gateway** — the runtime that fronts one or more upstream MCP servers and enforces its pipelines. Attaching or editing policies changes only stored state; a **deploy** is what makes the current pipelines live.
- **Marker** — a session-state flag one policy writes and another reads, letting policies coordinate *across* tool calls, directions, and upstream servers within a session (e.g. "PII was seen in an earlier response → block outbound sends now"). A marker is defined once in the registry, then used by a writer policy and a reader policy. See Managing Markers.
- **Intent** *(only when the intent tools are enabled)* — a declared session *purpose* captured into session state and gated on by policies. Built on the same session-state mechanism as markers, with its own registry. See Intent Capture, including its availability gate.

**Mental model:** *policies* are the decision logic; the *pipeline* is where and when they run; the *gateway* is what enforces them once deployed; *markers* (and *intent*, only when the intent tools are enabled — see the Intent gate below) are how policies share context beyond a single call.

**Which skill does what:** this skill (`dtwo-gateway-policy`) owns the lifecycle and orchestration — policy records, pipelines, the marker registry (and, when the intent tools are enabled, the intent registry), deploy, and verify. The companion `dtwo-policy-rego` skill owns the Rego logic *inside* a policy. Most authoring tasks use both.

## Choosing the Right Approach

Match the user's goal to the **smallest** mechanism that solves it, then follow that section:

| The user wants to… | Use | Where |
|---|---|---|
| Block, allow, or restrict a tool call based on the call itself (tool name, arguments, caller identity) | One **ingress policy** (deny) | Creating a New Policy |
| Block or redact a response based on its content | One **egress policy** (deny or transform) | Creating a New Policy |
| Rewrite a tool's arguments before it runs (e.g. force a filter) | One **ingress transform policy** | Creating a New Policy + `dtwo-policy-rego` |
| Make a decision that depends on something earlier in the session (a prior tool, a prior response, another upstream server) | A **marker** — a writer policy stamps it, a reader policy gates on it | Managing Markers |
| An outcome that only works with several policies together (a marker writer and its reader, or a bypass-closer and the policies it protects) | A **policy group** holding them | Policy Groups |
| Gate tools on *what the agent is currently doing* | **Intent** *(only if the intent tools are enabled — otherwise not available; do not offer it)* | Intent Capture |
| Turn a policy on/off, reorder it, or pin a version at runtime | **Pipeline attachment** + deploy | Pipeline Attachment |
| Stop a policy's runtime effect, or remove it entirely | **Detach** + redeploy (then `dtwo-delete-policy` only if the record should also go) | Deleting a Policy |

Guidance:

- **Check the catalog before writing a new policy.** The policy catalog may already hold a tested policy for what the user asked. Search it first and let the user choose between importing the match and writing a new policy (see Policy Workflow → Checking the Catalog First).
- **Prefer one policy.** If a single call carries everything needed to decide, a single ingress or egress policy is the answer — don't reach for markers.
- **Markers are for cross-call state**, not for anything decidable from the current call alone. They add a second policy and a registry entry, so use them only when the decision genuinely depends on earlier session activity. The moment you decide on a marker, two answers must come from the user before anything is registered: how long the restriction lasts, and whether the person can disable it early. Never choose either yourself (see Managing Markers → Registering a marker).
- **Intent is for session-purpose gating** and is only available when the intent tools are present. If they are not, solve the request with policies and markers and do not mention intent.
- **Compose small policies over one large one** — the companion `dtwo-policy-rego` skill explains why (single-concern policies are easier to test, order, and debug).

## Quick start: create → attach → deploy a policy

The common path, end to end. Each step links to its detailed section below; the fully worked version is the End-to-End Example.

1. **Resolve the gateway** — `dtwo-list-gateways` (by name) → capture the UID.
2. **Check the catalog** — `dtwo-list-catalog-policies`, filtered by the app and direction of the request. If an entry covers it, show it to the user and ask whether to import it (`dtwo-import-catalog-policy`) or write a new policy. An unchanged import replaces steps 3, 4, 5 and 8: it arrives already published. If it reused a copy the account already had (`status: reused`), confirm that copy still does what the catalog entry says, since it may have been edited. Then attach it pinned to the `version` of its entry in the result's `policies` (if that is null, read the latest from `dtwo-get-policy-versions`), then deploy and verify. When the catalog entry lists `groups`, the policy works together with others; offer to import and attach the rest of each group too (`groupIds`), since importing one policy alone does not bring in its companions. Check the result's `failed` before attaching: don't deploy part of a group without telling the user what is missing. If the user wants the import adjusted first, follow "Import and adjust" in Checking the Catalog First.
3. **Author the Rego** — hand off to the `dtwo-policy-rego` skill; pull identity claims first (`dtwo-list-claims`) only if the policy gates on identity.
4. **Validate & create** — `dtwo-validate-policy-rego`, then `dtwo-add-policy` (name, description, policy, packageName, direction) → capture the policy UID. If the outcome needs more than one policy, put them in one policy group (see Policy Groups).
5. **Attach as a draft** — `dtwo-set-gateway-pipelines`, **omitting** `policyVersion`, preserving existing steps.
6. **Deploy** — confirm with the user, then `dtwo-deploy-gateway`; poll `dtwo-get-deployment` to `completed`. (Policy-only deploys hot-reload — no gateway restart.)
7. **Verify** — `dtwo-get-gateway-pipelines` to confirm attachment, then test allow and deny paths. These are real calls: prefer a tool that only reads, and ask the user before a test that could write, send or delete, including one the policy should block.
8. **Publish & pin** — once verified and with user OK, `dtwo-publish-policy`, then re-attach with `policyVersion` pinned and redeploy.

For markers, session state, or (feature-gated) intent gating, see Managing Markers / Intent Capture. For removing a policy, see Deleting a Policy.

## Prerequisites

This skill requires the Dtwo MCP server to be connected (`dtwo-*` tools must be loaded). If the tools are not available, ask the user to connect the Dtwo MCP server first.

The tools listed below reflect the initial set. The Dtwo MCP server may add new tools over time — if you discover `dtwo-*` tools not listed here, use them where appropriate. Prefer newer, more specific tools over workarounds when available.

**Tool naming note:** This skill refers to the Dtwo MCP tools by their short names (e.g., `dtwo-list-gateways`). In Claude Code, that short name is what you call directly — the `mcp__dtwo__` server prefix is stripped automatically. In other MCP clients you may see the fully-qualified name `mcp__dtwo__dtwo-list-gateways`; both refer to the same tool. This is **separate** from the per-tool name that appears inside Rego policies (`input.payload.name`) — see the companion `dtwo-policy-rego` instructions for that.

## High-level workflow

See **Quick start** above for the create→attach→deploy path and **Creating a New Policy** / **Modifying an Existing Policy** for the detailed steps. Two invariants that apply throughout: author/modify Rego via the `dtwo-policy-rego` skill, and **validate before every create/update/publish/attach**; only deploy after confirming with the user, then verify.

## Rules

- Do not guess tool names or argument schemas when they can be discovered from gateway configuration and MCP tool metadata.
- Before authoring a new policy, search the policy catalog for one that already does the job, and ask the user before choosing either path. Never import a catalog policy without their OK, and never skip the search because writing the Rego looks quick. See Policy Workflow → Checking the Catalog First.
- Prefer testing draft policies before publishing and pinning versions.
- Treat pipeline changes as non-live until a deploy completes successfully.
- Do not treat `revert-policy` as deletion; detach first if the user wants removal from runtime behavior.
- Before authoring a policy for a gateway that fronts the Dtwo MCP server (a `Dtwo` entry in `mcp_servers`), plan a `dtwo-*` passthrough into the Rego. Without it, the deploy locks management calls out — see Deploying → Self-lock risk.

## Available Tools

### Policy Tools

`dtwo-list-policies`, `dtwo-get-policy`, `dtwo-get-policy-versions`, `dtwo-validate-policy-rego`, `dtwo-add-policy`, `dtwo-update-policy`, `dtwo-publish-policy`, `dtwo-revert-policy`, `dtwo-delete-policy` and `dtwo-list-claims` list, read, validate, create, update, publish, revert and delete policies, and list the JWT claims the tenant has seen. Before creating, updating, publishing or reverting a policy, read [`references/policy-authoring.md`](references/policy-authoring.md).

### Catalog Policy Tools

The `dtwo-*-catalog-*` tools browse the policy catalog, import ready-made policies alone or with their catalog groups, and check for, apply or skip catalog updates to imported policies. Before searching the catalog, importing a catalog policy, or checking, applying or skipping a catalog update, read [`references/catalog-policies.md`](references/catalog-policies.md).

Never apply a catalog update on your own initiative. Show the user what changed (`dtwo-check-policy-updates`, then the diff), and remember that a pipeline step pinned to a published version keeps running the old Rego until the update is published and the gateway redeployed.

### Marker Registry Tools

`dtwo-list-markers`, `dtwo-get-marker`, `dtwo-create-marker`, `dtwo-update-marker` and `dtwo-delete-marker` manage the markers that policies write and read. They are always available and need no feature flag. Before creating, changing or deleting a marker, read [`references/markers.md`](references/markers.md).

### Policy Group Tools

`dtwo-list-policy-groups`, `dtwo-get-policy-group`, `dtwo-create-policy-group`, `dtwo-update-policy-group` and `dtwo-delete-policy-group` manage named sets of policies that work together. Before creating, changing or deleting a policy group, read [`references/policy-groups.md`](references/policy-groups.md).

### Intent Registry Tools (conditional — feature-gated)

The `dtwo-*-intent*` tools manage intents, intent transitions and intent/marker compatibility. They exist only when the Dtwo MCP server runs with `enable_intent_tools: true`. If none are in your tool list, do not mention intent capture, the intent registry, transitions or compatibility, and do not call them. When they are present, read [`references/intent-capture.md`](references/intent-capture.md) before calling any of them.

### Pipeline & Gateway Tools

`dtwo-list-gateways`, `dtwo-get-gateway`, `dtwo-get-gateway-config`, `dtwo-set-gateway-pipelines`, `dtwo-get-gateway-pipelines`, `dtwo-deploy-gateway`, `dtwo-get-gateway-deployments` and `dtwo-get-deployment` read gateways and their configuration, set and read the ingress and egress pipelines, deploy, and check deployments. Before attaching or detaching a policy, or deploying a gateway, read [`references/pipelines-and-deploys.md`](references/pipelines-and-deploys.md).

### Deleting a Policy

`dtwo-delete-policy` performs a **permanent** delete by UID. This is different from `dtwo-revert-policy`, which only restores a prior version into the draft — it does **not** delete.

The delete **fails if the policy is still attached to any gateway**, so detach it everywhere first:

1. **Detach first** — remove the policy from all pipelines with `dtwo-set-gateway-pipelines` (pass `[]` to clear the relevant direction, or re-send the direction's steps without this policy), then redeploy each affected gateway. A detached policy remains in the policy list but has no runtime effect.
2. **Delete** — call `dtwo-delete-policy` with the `uid`. If the policy is still attached, the call fails with an error naming the gateways still referencing it. Use those names (or `dtwo-get-gateway-pipelines`) to find the remaining attachments, detach them, redeploy, and retry.

A policy in a policy group is still deleted. Before confirming, tell the user which groups it is in (`groups` on `dtwo-get-policy`), since the rest of a group may stop working as intended without it.

Deletion is irreversible and confirmation-worthy — confirm with the user before calling `dtwo-delete-policy`. If they only want to stop the policy's runtime effect (not remove the record), detaching and redeploying is sufficient; leave the policy in place.

## Identifying the Target Gateway

Users typically refer to gateways by name. Use `dtwo-list-gateways` with the `name` filter to resolve a name to a UID. If the user hasn't specified a gateway and more than one exists, list the gateways and ask which one to use.

## Tool Discovery

Tool names come from `dtwo-get-gateway-config` and claim names from `dtwo-list-claims`; never guess them. Before writing or changing Rego that matches a tool name, an argument or an identity claim, read Tool Discovery in [`references/policy-authoring.md`](references/policy-authoring.md).

## Policy Description Format

Every policy `description` is structured markdown: a required one-sentence Intent, and optional Description and Implementation sections. Before writing or editing a policy's `description`, read Policy Description Format in [`references/policy-authoring.md`](references/policy-authoring.md).

## Policy Workflow

### Checking the Catalog First

Before writing any new policy, read [`references/catalog-policies.md`](references/catalog-policies.md) and follow Checking the Catalog First: search the catalog, then let the user choose between importing a match and writing a new policy.

### Creating, modifying and rolling back

Before creating, modifying or rolling back a policy, read [`references/policy-authoring.md`](references/policy-authoring.md). It holds the step lists Creating a New Policy, Modifying an Existing Policy and Rolling Back a Policy.

### Policy Groups

When an outcome needs more than one policy, put them in one policy group. Groups are advisory: they never block an attach, detach or delete. Before creating policies that work together, or before attaching, detaching or deleting a policy that is in a group, read [`references/policy-groups.md`](references/policy-groups.md).

## Pipeline Attachment

Before calling `dtwo-set-gateway-pipelines` to attach, detach, reorder or re-pin a policy, read Pipeline Attachment in [`references/pipelines-and-deploys.md`](references/pipelines-and-deploys.md). It covers `evalNamespace`, `policyVersion` (omitted = draft, `0` = latest published, `N` = that version), step order, and the policy-group warnings.

## Deploying

`dtwo-deploy-gateway` is the only operation that affects a running gateway — all other changes (policy edits, pipeline attachment, publishing, reverting) modify draft or published state that is not live until a deploy happens. Always confirm with the user before deploying.

After attaching or modifying policies, you **must** deploy the gateway for changes to take effect on the running instance.

Before calling `dtwo-deploy-gateway`, read Deploying in [`references/pipelines-and-deploys.md`](references/pipelines-and-deploys.md): the self-lock risk, which deploys restart the gateway, polling, and client errors during a restart.

## Verification

After a deploy completes and before you test the policy, read Verification in [`references/pipelines-and-deploys.md`](references/pipelines-and-deploys.md).

## End-to-End Example

Before taking a request from prompt to a pinned, deployed policy for the first time in a session, read [`references/end-to-end-example.md`](references/end-to-end-example.md). It walks one Slack DM content filter through all fourteen steps, from resolving the gateway to re-pinning the published version.

## Managing Markers

A marker is a session-state flag a writer policy stamps and a reader policy gates on. Before registering a marker, ask the user how long the restriction lasts and whether the person can disable it early, and register one marker per restricted tool or action. Before creating, changing or deleting a marker, writing a policy that writes or reads one, requesting a marker clear, or verifying a marker pipeline, read [`references/markers.md`](references/markers.md).

## Intent Capture (conditional — feature-gated)

Intent capture works only when the intent tools are present (see Intent Registry Tools above); if they are absent, do not mention it. When they are present, read [`references/intent-capture.md`](references/intent-capture.md) before presenting intent capture, writing a policy that gates on the current intent, or changing intents, transitions or intent/marker compatibility.

## The registry as policy data — `data.dtwo.intent_registry`

Every gateway's policy bundle carries the registered markers and intents as OPA data at `data.dtwo.intent_registry`, whether or not intent capture is enabled. Before writing a policy that reads it, read [`references/markers.md`](references/markers.md).

## Limitations

- This skill cannot author or modify Rego policies — see the companion `dtwo-policy-rego` instructions
- This skill cannot edit gateway YAML or add/remove MCP server entries — see the companion `dtwo-gateway-config` instructions
- This skill cannot delete a policy that is still attached to a gateway — detach via `dtwo-set-gateway-pipelines` and redeploy first, then delete with `dtwo-delete-policy` (see Deleting a Policy)
- This skill cannot evaluate policies outside a deployed gateway — verification requires live tool calls against the running gateway
- This skill cannot retrieve runtime evaluation logs or OPA decision history from the MCP surface
