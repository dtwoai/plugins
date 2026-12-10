<!-- © 2026 Dtwo, Inc. -->

# Markers: registering, writing, reading, clearing and verifying

### Marker Registry Tools

Markers are session-state flags that one policy writes and other policies read to gate on (see Managing Markers). These tools are **always registered** on the Dtwo MCP server — they do not depend on any feature flag.

| Tool | Purpose |
|------|---------|
| `dtwo-list-markers` | List markers in the registry (optional filters: `name` for exact FQID, `tag`). Returns the marker *vocabulary*, not which markers are currently active on a session |
| `dtwo-get-marker` | Fetch a single marker by UID |
| `dtwo-create-marker` | Create a customer-tier marker (requires `namespace`, `markerId`, `description`, `minimumTtlSeconds`; optional `tags`, `clearable` — default `true`; `false` means the user cannot lift the marker through the clear flow and it leaves the session only when its TTL expires — and `displayName`, the name the person sees on the disable-safeguards page and in the Hub, with the key beneath it). Full key is `marker:<namespace>:<markerId>`. The tool requires only non-empty `namespace`/`markerId`; character-shape rules are validated server-side, not at the tool boundary. `internal` and `dtwo` namespaces are reserved for platform markers |
| `dtwo-update-marker` | Update mutable fields on a customer-tier marker (`description`, `displayName`, `tags`, `minimumTtlSeconds`, `clearable`). Changes reach a gateway on its next deploy |
| `dtwo-delete-marker` | Delete a customer-tier marker. Platform-managed entries cannot be deleted |

What you register here is also visible to policy Rego as OPA data at `data.dtwo.intent_registry` — see The registry as policy data.

## Managing Markers

Markers are session-state flags that policies write and later policies read to gate on. They give the gateway a shared, tenant- and user-scoped, TTL-bounded "notepad" that survives across tool calls and across upstream MCP servers — a marker written during a Slack call is visible during a later Jira call for the same user (until it expires or is cleared). Use them to compose small single-purpose policies that signal to each other without shared code: a **writer** policy stamps a marker when it observes something (PII in a response, a production resource touched), and a **reader** policy on a different tool/pipeline/server gates on it.

**Before you register anything, ask.** Stop and put two questions to the user, in plain words, and wait for the answers: *how long should the restriction last after the trigger?* (the TTL) and *should the person be able to disable it themselves, or only wait it out?* (`clearable`). Then count the restrictions: one marker for each tool or action the person is kept from, never one marker for the set. An agent that registers a marker with a TTL it picked, or one marker gating two tools, has not followed this skill — Registering a marker below has the full rules.

**Two vocabularies.** With you, in the Hub, in the registry tools and in Rego, this is a *marker*. To the person in the session, a marker together with the policy that writes it and the policy that enforces it is a *safeguard*, and lifting it early is *disabling* it. Everything that person reads — the marker's `displayName` and `description`, every deny reason an enforcement policy returns — uses the safeguard words and never says "marker".

Marker tools are always available (they do not require `enable_intent_tools`). The full lifecycle — register, author writer + reader, attach, deploy — runs through this skill plus `dtwo-policy-rego` for the Rego. The Rego authoring patterns (emitting `session_writes["marker:<ns>:<id>"]`, walking `input.context.session.policies` to read, and the `writableKeySchema` gotchas) live in the companion `dtwo-policy-rego` instructions — load that skill for the writer/reader bodies.

**Marker vs. general session key.** A registered marker is the right tool when the signal is meant to be **shared across policies** (a different policy reads it) or wants to be a registered, discoverable, governed session-wide indicator. For state that is **targeted to a single policy or one coordinated ingress/egress set**, an unregistered *general session key* (a bare `session_writes` key, no `marker:` prefix, no registry entry) is the lighter choice. Neither is access-isolated, and the bare keyspace isn't namespaced — see the decision table in `dtwo-policy-rego` → Session State & Markers → "Marker vs. general session key" before choosing.

**Start simple — the minimal marker is a boolean flag.** A writer stamps `marker:<ns>:<flag>` when it observes a condition; a reader denies (or transforms) whenever that key is present. Presence *is* the signal — no value semantics needed. That flag pattern (the PII example used throughout this section) is the recommended starting point; reach for value-carrying markers only when a flag won't do. Counters and other read-modify-write markers are possible but more involved — a self-incrementing writer has to read its own prior value and re-emit on every call, which keeps refreshing (pinning) the TTL — so they aren't a good first marker.

**Know these limits before you design:** no runtime inspection (verify behaviorally), tenant+user scope (state survives reconnects and new sessions until it lifts), and no agent-side clearing — a marker lifts either when its TTL expires or when a **person** approves a clear in a browser, which an agent can request but cannot complete. Full detail — and why each bites — is under **Clearing a marker** and **Marker constraints today** below.

### Registering a marker

Register the marker in the vocabulary before any policy references it. The registry entry is also what the person sees when they are blocked or asked to disable a safeguard, so settle four things with the user before the call:

**1. Ask how long the restriction should last.** This is the marker's TTL: `minimumTtlSeconds` on the registry entry and `ttlSeconds` on the writer's `writableKeySchema` — set both to the same number. Ask in plain terms ("after PII shows up, how long should Slack posts stay blocked?"). If the user has no view, propose a value (an hour is a common starting point) and say what it means: the clock restarts every time the trigger fires, and the time remaining is what the person sees in deny reasons and on the disable page. Don't pick a TTL silently.

**2. Ask whether the person can disable it.** This is `clearable` (see Clearing a marker). The default is yes; say no only for a marker whose whole point is that nobody lifts it early — a legal hold, a confirmed-breach lockdown, a regulatory cooling-off period. Decide it now: reader policies word their deny reasons against it, so changing it later means revisiting them.

**3. One marker per restriction.** A restriction is one tool or action the person is kept from, and each one gets its own marker, written by the trigger policy and read by its own enforcement policy. When one trigger should restrict several things, count the restrictions first: "after a PII pull, block Slack posts and email" is two, so register "No Slack after PII" and "No email after PII" — the detector writes both keys, the Slack gate reads one and the email gate the other. The disable page then offers each separately, so the person can lift the email restriction while Slack stays blocked, and each can carry its own TTL and `clearable`. Two ways to get this wrong, both of which weld the restrictions together so they can only be disabled as a set: reusing one marker across several enforcement policies, and folding several tools into a single enforcement policy on a single marker. The test is the disable page: if the person could reasonably want one of the tools back while the other stays blocked, they are separate restrictions and need separate markers, even when the trigger, TTL and wording are identical. Only tools that are genuinely one capability (several read tools on the same data, say) share a marker.

**4. Name it for the restriction, in the person's words.** The key, the `displayName` and the `description` all say what is restricted and why — not the trigger alone, and not the mechanism:

- `markerId` — short and restriction-first: `no_slack_after_pii`, `no_email_after_phi_pull`. It is what Rego and `writableKeySchema` reference, and it appears beneath the display name wherever the person sees the safeguard.
- `displayName` — the headline: "No Slack after PII", "No email after PHI pull".
- `description` — one or two sentences giving the restriction and the trigger: "Posting to Slack is not allowed after PII was seen in a tool response in this session." Write it so an enforcement policy can use it verbatim as the first sentence of its deny reason (see `dtwo-policy-rego` → Reading the registry); then the deny reason and the disable page say the same thing.
- All three are end-user text: say "safeguard", never "marker", and keep tool and claim names out of them.

```
dtwo-create-marker(
  namespace = "acme",
  markerId  = "no_slack_after_pii",
  displayName = "No Slack after PII",
  description = "Posting to Slack is not allowed after PII was seen in a tool response in this session.",
  minimumTtlSeconds = 3600,   # the user's answer to question 1
  clearable = true            # the user's answer to question 2 (the default)
)
```

- The full key is `marker:acme:no_slack_after_pii`. Customer markers live under any namespace except the reserved `internal` and `dtwo`.
- `displayName` is shown on the disable-safeguards page and in the Hub's Markers list, with the key beneath it as the identifier. It must be unique across your organization, ignoring case, so a duplicate is refused. Leave it empty and those surfaces show the key; on `dtwo-update-marker`, pass `""` to show the key again.
- `clearable` decides whether the marker has a fast exit. `true` (the default, and what every marker registered before the flag existed has): the person can lift it early by approving a clear. `false`: the marker leaves the session **only when its TTL expires** — the clear flow never offers it (the confirm page lists only what can be cleared, and a commit that names it is refused). Weigh it against the TTL: a non-clearable marker with a day-long TTL is a day-long block with no appeal.
- **Decide `clearable` when you register the marker.** Reader policies are worded against it (their deny reasons either offer disabling or say the safeguard cannot be disabled early), so changing it later means revisiting them. If it must change, `dtwo-update-marker` or the Hub's Markers page ("Can be cleared by the user") does it; the change reaches a gateway on its next deploy, and where clearing is armed, a deploy to a gateway whose image cannot honour the flag is refused with a message naming the markers until the image is upgraded.
- **Keep the key simple.** The tool requires only non-empty `namespace`/`markerId`; the character-shape rules are validated server-side (when a writer policy is saved and at deploy), not at this tool boundary. In practice, use lowercase alphanumerics with underscores or hyphens and avoid dots, slashes, and spaces, so the key is accepted everywhere it's referenced (registry entry, `writableKeySchema` name, and `session_writes` key must all match exactly — see Authoring the writer policy).
- `minimumTtlSeconds` is the **intended floor** for a writer policy's `ttlSeconds`. Adjust later with `dtwo-update-marker`. (Whether the floor is enforced, and the keep-in-sync caveat, are stated once under Authoring the writer policy → `ttlSeconds` — the canonical note.)

### Authoring the writer policy — `writableKeySchema`

A policy that emits a marker must declare the key in its `writableKeySchema` (on `dtwo-add-policy` / `dtwo-update-policy`), or the gateway drops the write. Each entry is:

- `name` — the session-state key, matching the registered marker **exactly** (e.g. `marker:acme:no_slack_after_pii`). Keys are exact-match and never normalized, so this `name`, the `session_writes` key, and the registered marker FQID must be byte-identical (including case) or the write silently drops. The tool accepts any non-empty string; marker-key *shape* (allowed characters, reserved prefixes) is validated server-side on save/deploy, and registry *existence* is enforced at deploy time — the deploy fails on an unregistered key (see the Deploy-time validator note below).
- `jsonSchema` — a **stringified JSON object** (a JSON Schema) for the value the policy writes. Rejected at the tool boundary if it doesn't parse as a JSON object (arrays and primitives fail). Use it strictly (`additionalProperties: false`, `required` lists) so drift is caught. Add `"x-d2-is-marker": true` for marker keys.
- `ttlSeconds` — per-key TTL. For a marker key this **should** be ≥ the marker's registered `minimumTtlSeconds`, but keep them in sync manually: the floor is **not yet enforced** (no save-time or deploy-time check today), so a lower value currently saves, deploys, and simply expires early. The reader's deny reason derives its time remaining from the registry value, so a mismatch also shows the person the wrong number. **Every write resets the TTL**: a re-emission is an upsert that restarts the clock from that write, which is the intended behaviour (the restriction outlasts the *latest* trigger). It also means a writer that emits on every tool call never lets its marker expire — emit on the triggering condition, not unconditionally.
- `onDrop` — behavior when a write fails the schema: `"drop"` (default) silently drops the write (best-effort markers); `"deny_request"` hard-denies the tool call (use for security-critical writes so bugs surface loudly instead of silently letting the call through).

```
dtwo-add-policy(
  name = "acme-pii-detector",
  direction = "egress",
  packageName = "acme.egress.pii_detector",
  policy = <writer Rego — see dtwo-policy-rego>,
  writableKeySchema = [{
    name: "marker:acme:no_slack_after_pii",
    jsonSchema: "{\"type\":\"object\",\"required\":[\"marked_at\",\"source_action\"],\"properties\":{\"marked_at\":{\"type\":\"integer\",\"minimum\":0},\"source_action\":{\"type\":\"string\",\"minLength\":1}},\"x-d2-is-marker\":true,\"additionalProperties\":false}",
    ttlSeconds: 3600,
    onDrop: "deny_request"
  }]
)
```

A trigger that restricts several things lists one entry per marker — same `jsonSchema`, usually the same `ttlSeconds`, one per key (`marker:acme:no_slack_after_pii`, `marker:acme:no_email_after_pii`). Keep `marked_at` in the value and in the schema: the reader turns it into the time remaining it shows the person.

### Attaching, deploying, and reading

1. Author the reader policy (walks `input.context.session.policies` for the marker key — see `dtwo-policy-rego`). The reader needs no `writableKeySchema`; it only reads.
2. Put the writer and the reader in one policy group (`dtwo-create-policy-group` with both UIDs), since neither does anything useful alone (see Policy Groups).
3. Attach both with `dtwo-set-gateway-pipelines` — the writer on the direction that observes the signal (often egress), the reader on the direction that gates (often ingress). Preserve existing steps.
4. Deploy with `dtwo-deploy-gateway`. This is a **policy-only deploy** — hot-reloaded, no gateway restart, no MCP client disconnect (see Deploying).

**Deploy-time validator.** The deploy hard-rejects if any attached policy declares a `writableKeySchema` marker key that isn't in the registry, reporting which key is unregistered. This is separate from the key's structural validation (allowed characters, reserved prefixes), which the backend applies when the policy is saved — the registry-existence check runs at deploy time. Register the marker *before* attaching a policy that writes it.

### Clearing a marker

A marker has two exits: its TTL expires, or a **person approves a clear**. The second one is the fast path, and it is the one your deny reasons should offer first — a marker set at the start of an hour-long TTL can otherwise block someone for the rest of that hour over a condition they have already dealt with.

**An agent can request a clear; it cannot complete one.** Requesting returns a link to open in a browser and nothing an agent can act on. The person opens it, signs in interactively at the identity provider (a fresh login, even if they are already signed in), picks what to clear from a list the gateway builds, and confirms. Everything after the request happens in a browser, authenticated as a human.

**Why the person is in the loop.** A marker is worth exactly as much as the agent's inability to remove it. If the agent a marker constrains could also lift it, the marker would constrain nothing — it would be a speed bump with a documented way around, and every policy built on markers would inherit that. So the human step is not a convenience tax on the flow; it **is** the control. What the ceremony produces is evidence: a named person, freshly authenticated at that moment, explicitly authorized *this* clear of *these* specific values. That is also why the flow declines to be convenient — no arguments, so the agent cannot choose the target; one interactive login per clear, so an approval cannot be batched, reused, or replayed; and the same identity as the caller, so it cannot be handed to whoever happens to be at the keyboard.

**What that means for how you use it.** Never offer a clear as a way around a policy decision. If a block is correct, the answer is to stop and explain it — not to reach for the clear. A clear is appropriate when the state has outlived its purpose: the condition that raised the marker has been dealt with, and **the person**, never the agent, judges that it has. An agent that reflexively requests a clear on every denial is doing the exact thing the human gate exists to prevent, and once clearing is armed, every request is recorded whether or not anyone approves it (the unarmed refusal returns before anything is minted, so it emits no event).

What the shape means when you design a marker or word a deny reason:

- **People see safeguards, not markers.** To the person in the session, a marker is a *safeguard*, and clearing one is *disabling* it. Use those words with them, in deny reasons and when you explain a block; keep "marker" for the registry, the Hub and Rego.
- **The clear is not a management tool.** It arrives as an argument-less tool on the platform tool surface the gateway injects — `disable_safeguards`, alongside `clear_intent` and `set_intent` (on the wire, `dtwo-platform-intent-disable-safeguards` — the federated name is hyphenated throughout). Gateways running an older image publish it as `clear_markers` (`dtwo-platform-intent-clear-markers`); it behaves the same. There is no `dtwo-*` call that lifts a marker, and nothing to declare per policy.
- **No arguments, deliberately.** The agent cannot name a key, so it cannot choose the target. The confirm page enumerates what is actually live and unexpired in the caller's scope, and the person selects from that list.
- **The approver must be the same identity as the caller.** The browser login is matched against the identity the agent is calling with, so a person clears their own session state — not another user's. One login authorizes exactly one clear.
- **A marker can opt out of clearing.** A registry entry with `clearable: false` is never offered: the confirm page lists only the markers the person can clear, and a commit that names a non-clearable one is refused. When nothing in the session can be cleared — no markers, or only non-clearable ones — the request itself answers so, in the tool result, without minting a link: nobody is sent through a fresh sign-in to an empty page. The answer names no markers; which ones are held is only ever shown after the sign-in. When you know a marker is non-clearable (check `dtwo-get-marker` / `dtwo-list-markers`), say so when the person asks about it; the reader's deny reason then gives the time remaining and says the safeguard cannot be disabled early (see `dtwo-policy-rego` → Reading a marker).
- **Markers and intent clear separately.** `disable_safeguards` offers each live clearable marker in scope once, as a safeguard showing its display name, registry description and time remaining. Disabling it clears the marker under every policy that wrote it, so name markers well (`displayName`, `description`): that is all the person sees when deciding. `clear_intent` only ever offers the platform-captured intent. An approved marker clear can never drop the intent, and the reverse holds too.
- **It is armed per gateway.** Clearing requires the `gateway.session_control` block in the gateway config, and that block should say so explicitly — `clearing: {enabled: true}` (see `dtwo-gateway-config`). Left implicit it arms only while intent capture is on and parks inert otherwise — a shape that leaves marker policies enforcing with no targeted way out of a marker. Unavailable looks two different ways: where clearing is not armed the platform clear tool may be **absent from your tool list entirely**, so there is nothing to call and no refusal to read; where it is present but unarmed, the request returns a readable "not configured on this gateway" refusal that points at the TTL. Handle both rather than assuming the flow is available. It fails closed throughout: nothing is ever half-cleared.
- **Confirm before requesting.** The request is a state change with a person on the other end of it — ask first, as you would before any state-changing call, and never fire one speculatively to "reset" a session.
- **The request, the authorization and the commit are each recorded** in the gateway's event stream, so a clear is answerable after the fact: who approved it, when, and which instances went.

**Wording deny reasons for this.** A reader policy's `reason` is what the blocked person actually sees. It says three things, in this order: what triggered the restriction, the time remaining before it lifts, and — only when the marker is clearable and clearing is armed on the gateway — that they can ask to have the safeguard disabled; otherwise, that it cannot be disabled early. Example: "Posting to Slack is blocked because PII was seen in this session. Time remaining: 42 minutes. You can ask to have this safeguard disabled." The Rego that derives the time remaining and checks clearability is in `dtwo-policy-rego` → Session State & Markers → Reading a marker.

### Verifying a marker pipeline

Markers can't be verified the way a single policy can — there is no tool to read active markers (see Marker constraints today), so verification is **behavioral and order-dependent**: a marker does nothing until its writer fires, and its effect is only visible through the reader's decision. The tenant+user scope (below) is what makes the negative case tricky, so mind it:

1. **Confirm the deploy and attachment** as for any policy — poll `dtwo-get-deployment` to `completed`, then `dtwo-get-gateway-pipelines` to confirm both the writer and the reader landed at the expected step indexes with the version pins you intended.
2. **Trigger the writer first.** Make the tool call that satisfies the writer's condition (e.g. a response containing PII). This is what stamps the marker — nothing is active until the writer fires.
3. **Then exercise the reader** (as the same user). Confirm the reader's guarded tool now denies (or transforms) as intended. The marker stays active until its TTL expires.
4. **Confirm the negative case with a clean marker.** Use a **short TTL and wait for it to expire**, test as a **different user** who hasn't triggered the writer, or — on a gateway with clearing armed — **request a clear and approve it** (see Clearing a marker). Then the reader's tool should succeed, proving it blocks only when the marker is active. Reopening the session as the *same* user does **not** clear the marker (tenant+user scope), so that is not a valid negative test.

**Tip — validate with a short TTL.** A production-length TTL (say an hour) makes iterating painful: a marker stamped in one test stays set for that user until it expires and masks the next attempt. During validation, set the writer's `writableKeySchema.ttlSeconds` short (e.g. 30–60s) so it clears on its own between iterations. (Since the floor isn't enforced, a short `ttlSeconds` deploys regardless; set the marker's `minimumTtlSeconds` to match via `dtwo-update-marker` so the registry still reflects intent — and so the reader's deny reason, which derives its time remaining from the registry value, shows the right number.) Once validated, raise the writer's `ttlSeconds` to the production length with `dtwo-update-policy` (and `minimumTtlSeconds` to match), then republish/redeploy. (A short TTL is about **iterating quickly**, not about the only way out of a marker — approving a clear resets one on demand, but it takes a browser round trip each time, so the short TTL is still the better loop for repeated tests.)

Watch for these:

- **Order and identity matter.** Calling the reader before the writer has fired, or as a different user, shows the marker absent and the reader allowing — correct behavior, not a bug. Sequence writer-then-reader (reconnecting as the same user won't reset it).
- **A stale marker can mask a result.** If an earlier call already stamped the marker and its TTL hasn't expired, the reader keeps denying for that user. Negative-test with a short TTL you can wait out (see the tip) or as a different user.
- **`onDrop: "deny_request"` surfaces schema problems as a denied *writer* call.** If the tool that should stamp the marker is itself denied, the written value likely failed its `writableKeySchema` (e.g. a float timestamp against a `type: integer` field — see the `time.now_ns()` gotcha in `dtwo-policy-rego`). Fix the value shape, not the reader.
- **To see the marker directly while debugging,** attach a temporary reader-side debug policy that dumps `input.context.session.policies` in a deny reason — the marker analog of the dump-input technique in `dtwo-policy-rego` (Debugging Policies). Detach it when done.

### Cleanup order (reverse of setup)

Skipping a step makes the next deploy fail (a policy still claims to write a marker that no longer exists in the registry). Tear down in reverse:

1. Update/remove the **writer policy** so it no longer references the marker in `writableKeySchema`; redeploy so the write contract leaves the bundle.
2. Delete any **intent/marker compatibility** rows that reference the marker (only relevant when intent tools are enabled — `dtwo-delete-intent-compatibility`); redeploy.
3. `dtwo-delete-marker` — nothing references it now. The delete is refused, naming each blocking row, while a draft policy's `writableKeySchema`, a published version a pipeline step still selects, or a compatibility row references the marker; so if it refuses, you skipped a step above.

### Marker constraints today

- **No "list active markers" tool.** `dtwo-list-markers` returns the registry *vocabulary* (the markers that are defined), not which markers are currently set on a given session. A policy can read active markers at evaluation time via `input.context.session.policies` (that's how reader policies work), but there is no MCP tool to query a session's live marker state on demand.
- **No agent-side clear — by design, not by omission.** There is no management tool that unsets a marker, and no `dtwo-*` call that lifts one, because state an agent can remove does not constrain that agent. A marker lifts on TTL expiry, or through the human-approved clear flow described under **Clearing a marker** — which the agent can only *start*. Reopening the session as the same user does **not** clear it (state is scoped to tenant + user, not per connection).
- **Multiple writers land in separate per-writer slots.** If two policies declare and emit the same marker key, each write lands under its own writer UID; readers get "any-writer" semantics by walking `session.policies.*`. Prefer one canonical writer per marker. Any-writer is the right default for a marker that *blocks* something — but a marker that *grants* a capability must instead pin its writer's UID, or any policy able to write that key can mint the grant (see `dtwo-policy-rego` → Markers that grant).

## The registry as policy data — `data.dtwo.intent_registry`

> **Not gated.** Despite the name, this document ships to every gateway and always carries `markers[]`, so this section applies whether or not intent capture is enabled.

The vocabulary you register is not only a management surface: it is shipped into **every** gateway's policy bundle as OPA base data at `data.dtwo.intent_registry`, in the same atomic deploy as the Rego that reads it. A policy can therefore consult the registry at decision time instead of hard-coding the vocabulary. The document is always present and always fully populated — an empty tenant yields empty arrays, never a missing object — so a policy only handles empty lists, never an undefined registry.

```json
{
  "intents": [
    { "id": "acme:deploy", "description": "…",
      "aliases": ["ship"],
      "transitions_from": ["acme:review"] }
  ],
  "markers": [
    { "id": "marker:acme:no_slack_after_pii", "description": "…",
      "minimum_ttl_seconds": 3600,
      "clearable": true,
      "display_name": "No Slack after PII" }
  ],
  "compatibility": [
    { "intent": "acme:deploy", "excluded_marker": "marker:acme:no_slack_after_pii" }
  ]
}
```

- Entries are keyed by **FQID** (`id`) — the same `name` the registry tools return. No UIDs appear in the data document.
- `markers[]` is there regardless of whether intent capture is enabled, so a marker-only gateway can still read it (e.g. to surface a marker's registered `description` or `minimum_ttl_seconds` in a message). Each entry carries `clearable` (`false`: never offered for clearing; see Clearing a marker) and, when set, `display_name`.
- `transitions_to` / `transitions_from` are **omitted when the move is unrestricted** and `[]` when it is locked — treat a missing field as "no restriction", not as an error. `aliases` is simply omitted when the entry has none.
- It is the tenant's whole vocabulary, not a slice for this gateway: an entry appearing here does not mean a policy on this gateway writes or reads it.
- Registry edits reach a gateway on its **next policy deploy**, not immediately — the data file rides the same bundle as the policies.

The Rego for reading it belongs to `dtwo-policy-rego`; the platform's own intent enforcement reads this same document.
