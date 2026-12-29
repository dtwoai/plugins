<!-- © 2026 Dtwo, Inc. -->

# Session state and markers

Beyond allow/deny/transform, a policy can **write to session state** and other policies can **read it** — giving the gateway a shared, tenant- and user-scoped, TTL-bounded "notepad" that survives across tool calls and across upstream MCP servers. The main use is **markers**: session-state flags one policy stamps and another gates on. A marker written during a Slack egress call is visible during a later Jira ingress call for the same user, because markers are scoped by tenant and user (not by server) and persist until their TTL expires.

This lets you compose small single-purpose policies that signal to each other without shared code, instead of one giant policy that observes everything:

- **Writer policy** — inspects the current call (arguments, response text, identity, whatever) and stamps a marker when a condition is met.
- **Reader policy** — checks whether a marker is set and allows/denies/transforms accordingly. The writer and reader can attach to different tools, different directions, and different upstream servers.

To the person in the session, the marker together with its writer and reader is one **safeguard**: use that word in anything they read (deny reasons, the marker's display name and description) and keep "marker" for Rego, the registry and the admin. One marker is read by one reader policy, and one reader gates one tool or action — a trigger that should restrict several things writes one marker per restricted tool (see One trigger, several restrictions below), so each can be disabled on its own.

Start with the simplest shape — a **boolean flag** whose *presence* is the whole signal (the PII example below). Value-carrying markers (counters, structured payloads) are more advanced and rarely needed; a self-incrementing counter, for instance, has to read its own prior value and re-emit every call, which keeps refreshing the TTL.

Registering the marker vocabulary, attaching the `writableKeySchema`, and deploying are lifecycle operations owned by the companion `dtwo-gateway-policy` instructions (Managing Markers). This section covers only the **Rego**. Two numbers in that lifecycle are the user's to give, not yours to pick: the TTL (`minimumTtlSeconds` on the marker, `ttlSeconds` on the writer's schema) and whether the marker is `clearable`. If nobody has asked the user yet, ask before you write the schema.

### Marker vs. general session key

`session_writes` can write two flavors of key. Both are the same underlying `session_state_kv` mechanism — same `(tenant, subject, writer_id, key)` scoping, same TTL-from-schema, same read path — so the choice is about **design intent and governance**, not capability:

| | **Marker** (`marker:<namespace>:<id>`) | **General session key** (bare name, e.g. `pipeline_stage`) |
|---|---|---|
| Intended for | A **shared, named signal across policies** and a general session-wide indicator — one policy stamps it, *other* policies (different tools/directions/servers) gate on it. | State **targeted to a specific use, isolated to one policy or a coordinated ingress/egress set** — private working state, not a broadcast signal. |
| Registry | **Required** — register with `dtwo-create-marker`; the deploy validator rejects an unregistered marker key. | **None** — bare keys need no registry entry. |
| Governance | Discoverable via `dtwo-list-markers`, carries tags + a `minimumTtlSeconds` floor, and (when the intent tools are enabled) can participate in intent/marker compatibility rules. | No registry, tags, TTL floor, or compatibility hooks — lighter-weight, ungoverned. |
| Declare in `writableKeySchema` | `name: "marker:<ns>:<id>"`, add `"x-d2-is-marker": true` to the `jsonSchema`. | `name: "<bare-key>"`, omit the `marker:` prefix and `x-d2-is-marker`. |

**Rule of thumb:** if another, separate policy is meant to read the signal — or you want it registered, discoverable, and governed — use a **marker**. If the state only coordinates within your own policy or your own ingress/egress pair and doesn't belong in a shared vocabulary, a **general session key** is the lighter choice.

**Two honesty caveats:**

- **Neither is access-isolated.** "Isolated to a policy" is a *design convention*, not an enforcement boundary — any policy in the session can read any key (marker or bare) via `session.policies[writer_uid][key]` if it knows the key. Don't treat a bare key as private/secret storage.
- **The bare keyspace isn't namespaced.** Two unrelated policies that pick the same bare key name will collide (each writes under its own `writer_id`, but a walk-all-writers read sees both). Markers avoid this by construction via `marker:<namespace>:<id>`. Pick distinctive bare-key names, or use a marker when you need a collision-safe, shared name.

### Writing a marker (`session_writes`)

A writer emits `session_writes["marker:<namespace>:<id>"] := <value>` when its trigger fires. The canonical shape:

- **The value is stored verbatim — there is no envelope.** The object you assign *is* what's persisted for that key. The `writableKeySchema` entry's `jsonSchema` validates that object **at its top level** — it describes the value object directly, not a nested `value`/`data`/`payload` wrapper. So your object's keys must be exactly the properties the schema declares (typically a couple of flat fields like `marked_at` + `source_action`).
- **The key must be declared** in the policy's `writableKeySchema`, or the gateway drops the write.
- **TTL comes from the schema, never the value.** The entry's `ttlSeconds` is applied by the gateway as the key's expiry when the write lands; it is metadata attached to the key at runtime, not a field of the value, and there is no way to set expiry from within the Rego.

```rego
package acme.egress.pii_detector

import future.keywords.if
import future.keywords.in

default allow := true  # writer only observes and stamps; it does not deny

_email_pattern := `[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}`

_pii_email_found if {
    some text in input.payload.text
    is_string(text)
    regex.match(_email_pattern, text)
}

# Stamp the marker when PII is observed in the response. `marked_at` is what
# the reader turns into the time remaining it shows the person.
session_writes["marker:acme:no_slack_after_pii"] := marker_value if {
    _pii_email_found
    marker_value := {
        "marked_at": time.now_ns(),
        "source_action": input.resource.name,
    }
}
```

A writer is usually a `default allow := true` policy — it observes and stamps, it does not block. (A single policy *can* both deny and write, but prefer separate concerns.)

**One trigger, several restrictions.** When the same event should restrict more than one thing, the writer emits one key per restriction — the same value, one `session_writes` rule each — and declares every key in its `writableKeySchema` (a write to an undeclared key is dropped; the two-entry JSON under Markers that grant → One read, two markers shows the shape). Each key has its own reader policy, so the person can get one restriction disabled while the others stand. Do not collapse this into one reader that gates a set of tools on one key: that reads as tidier Rego, but it means the person can only get all of those tools back at once. One restricted tool, one marker, one reader:

```rego
_value := {"marked_at": time.now_ns(), "source_action": input.resource.name}

session_writes["marker:acme:no_slack_after_pii"] := _value if { _pii_email_found }
session_writes["marker:acme:no_email_after_pii"] := _value if { _pii_email_found }
```

**The write only happens when the trigger matches.** The `if { ... }` body gates the write like any other rule, so it uses the same request-matching as the rest of this skill: compare tool names case-insensitively (`lower(input.resource.name) == "<server>-<tool>"`, with the server-name prefix), read args via `object.get(input.payload.args, ...)`, and inspect response content via `input.payload.text` on egress. A writer whose trigger never matches (wrong case, missing server prefix, wrong direction) stamps nothing — and there's no error, just an absent marker. Confirm the exact tool name and payload shape with the dump-input technique (see Debugging Policies) before relying on the trigger.

**Silent-drop trap.** Because the schema is strict (`additionalProperties: false`), slipping any undeclared field into the value fails validation — most commonly a `ttl`/`ttlSeconds`, which belongs on the schema (per the rule above), not the value. With the default `onDrop: "drop"` that failure is **silent**: the marker never lands and readers never see it. If a marker mysteriously isn't being read, check the written value against the schema first.

```rego
# WRONG — `ttl_seconds` is not a declared schema field, so the entire write silently drops
session_writes["marker:acme:jira_access"] := {
    "marked_at": time.now_ns(),
    "source_action": input.resource.name,
    "ttl_seconds": 3600,   # ← remove; TTL belongs on the writableKeySchema, not the value
}

# RIGHT — value carries only the declared fields; TTL is configured on writableKeySchema
session_writes["marker:acme:jira_access"] := {
    "marked_at": time.now_ns(),
    "source_action": input.resource.name,
}
```

### Reading a marker

Active session state is exposed to a policy at `input.context.session.policies`, shaped as `policies[<writer_uid>][<key>] = <value>` — an outer object keyed by the UID of the policy that wrote each key, and under each writer the keys it wrote (a marker key `marker:<ns>:<id>` maps to the object the writer emitted). A marker is stored under the **writer policy's UID**, so the read walks all writer slots and treats the key as truthy if any writer set it.

A reader does two jobs: the gate (deny while the marker is present) and the deny reason the person reads. The reason says what triggered the restriction, how long it has left, and whether they can ask to have it disabled. The writer's `marked_at` supplies the clock; the registry (`data.dtwo.intent_registry`, see Reading the registry) supplies the TTL and the `clearable` flag; `data.dtwo.lib.intent_match.clearing_armed` says whether disabling exists on this gateway at all:

```rego
package acme.ingress.pii_gate

import future.keywords.if
import future.keywords.in

default allow := true

_key := "marker:acme:no_slack_after_pii"

_active if {
    some writer_uid
    input.context.session.policies[writer_uid][_key]
}

# Registry lookups. Each has a default, so an unregistered key or an older
# bundle never leaves `reason` undefined (the call would deny with no message).
default _ttl_seconds := 3600  # keep equal to the registered minimumTtlSeconds

_ttl_seconds := m.minimum_ttl_seconds if {
    some m in data.dtwo.intent_registry.markers
    m.id == _key
}

# Offer disabling only when the marker is clearable AND clearing is armed on this gateway.
default _can_disable := false

_can_disable if {
    some m in data.dtwo.intent_registry.markers
    m.id == _key
    m.clearable
    data.dtwo.lib.intent_match.clearing_armed
}

# Newest write across writers: every write restarts the TTL, so it is the clock's
# anchor. Tolerate values other writers may have left under the key.
_marked_at := max([t |
    some writer_uid
    v := input.context.session.policies[writer_uid][_key]
    is_object(v)
    t := object.get(v, "marked_at", 0)
    is_number(t)
    t > 0
])

_minutes_left := ceil(max([_ttl_seconds - ((time.now_ns() - _marked_at) / 1000000000), 0]) / 60)

default _remaining := "It lifts when this safeguard expires."

_remaining := sprintf("Time remaining: %v minutes.", [_minutes_left]) if { _minutes_left }

default _exit := "This safeguard cannot be disabled early."

_exit := "You can ask to have this safeguard disabled." if { _can_disable }

allow := false if {
    lower(input.resource.name) == "slack-mcp-slack-send-message"
    _active
}

reason := sprintf("Posting to Slack is blocked because PII was seen in this session. %s %s", [_remaining, _exit]) if {
    lower(input.resource.name) == "slack-mcp-slack-send-message"
    _active
}
```

- The walk-all-writers pattern (`some writer_uid; input.context.session.policies[writer_uid][key]`) is "present under *any* writer is truthy." To trust only a specific writer, filter on `writer_uid == "<known-uid>"`.
- **This pattern is for reading *marker* keys only.** Do **not** use it — or any direct `input.context.session.policies` read — to read the platform **intent** (see Reading the session intent in a tenant policy, in the intent-capture reference that SKILL.md links). "Present under any writer" is exactly wrong for intent: a tenant policy could stamp an intent-shaped value under its own writer slot and a walk-all-writers read would honour it, spoofing the session intent. Read intent only through the platform helper, which is pinned to the trusted intent-capture slot.
- **Deny reasons are user-visible — say three things, in this order.** *What triggered it*, *the time remaining*, *the exit*: "Posting to Slack is blocked because PII was seen in this session. Time remaining: 42 minutes. You can ask to have this safeguard disabled." The person knows a marker as a **safeguard**, so the reason says "safeguard", never "marker", and names no tool, claim or key.
- **What triggered it** is the restriction and its cause in the person's words. The registered `description` is written to be exactly this sentence, so you can take it from the registry instead of typing it (see Reading the registry); then the deny reason and the disable page say the same thing.
- **Time remaining is derived, not read.** A policy sees only the marker's value — not when it was written or when it expires. So the writer stamps `marked_at` (`time.now_ns()`, kept an integer) and the reader subtracts it from now and from the registered `minimum_ttl_seconds` — which is why the writer's `ttlSeconds` must equal that registry value. Take the newest `marked_at` across writers: every write restarts the TTL. When the value carries no `marked_at` (a writer you don't own, a hand-written value), fall back to "it lifts when this safeguard expires" rather than guessing, and never hard-code the TTL in the reader: it drifts from the registry.
- **Offer disabling only where it exists.** Say "you can ask to have this safeguard disabled" only when the registry entry is `clearable` **and** `data.dtwo.lib.intent_match.clearing_armed` is true — clearing is armed per gateway, and where it is not, the disable tool is missing from the agent's tool list or answers with a "not configured on this gateway" refusal, so the sentence would promise something the person cannot get. Otherwise say the safeguard cannot be disabled early; the time remaining is then the whole answer. The helper is defined in every current bundle; on an older bundle it is undefined, which the `default` handles (conservatively: no offer). Word it as something the person asks for — their agent starts it with the platform `disable_safeguards` tool, and someone reading the reason in a log or the Hub has nothing to click. Never offer disabling as a way around the decision: the person approves it in a browser precisely so an agent cannot shrug off a block (see `dtwo-gateway-policy` → Clearing a marker).
- **Avoid "start a new session"** — marker state is scoped to tenant + user and survives reconnecting, so a new session for the same user won't clear it.
- **Never build a reason out of the session intent.** A reason may say *that* the current intent failed a gate; it must not carry the intent itself — do not interpolate `current_intent(input)` or its `description` into `reason` or into a transform. Name the rule that fired instead. Full rule under Intent-capture policies → Reading the session intent.

### Reading the registry (`data.dtwo.intent_registry`)

The marker (and, where enabled, intent) vocabulary is shipped into every gateway's policy bundle as OPA base data at `data.dtwo.intent_registry`, in the same atomic deploy as the Rego — so a policy can consult the registry at decision time instead of hard-coding what it knows about a key. The document is always defined and always fully shaped (empty arrays for an empty tenant), so a read needs no "registry missing" branch; a *specific* entry can of course be absent.

The reader under **Reading a marker** already consults the registry for `minimum_ttl_seconds` and `clearable`. The same lookup can supply the first sentence of the reason, so the deny reason and the disable page say the same thing — the registered `description` is written for exactly that (see `dtwo-gateway-policy` → Registering a marker):

```rego
# Registered description as the first sentence. The `default` is load-bearing:
# without it an unregistered key leaves the whole `reason` undefined.
default _what := "Posting to Slack is blocked because PII was seen in this session."

_what := m.description if {
    some m in data.dtwo.intent_registry.markers
    m.id == _key
}

reason := sprintf("%s %s %s", [_what, _remaining, _exit]) if {
    lower(input.resource.name) == "slack-mcp-slack-send-message"
    _active
}
```

- Entries are keyed by **FQID** (`id`) — `marker:<ns>:<id>` for markers, `<ns>:<name>` for intents. No UIDs appear in the data document.
- `markers[]` carries `id`, `description`, `minimum_ttl_seconds` (what the reader's time remaining is computed against), `clearable` (`false`: the human-approved clear never offers it; see Reading a marker) and, when set, `display_name`; `intents[]` carries `id`, `description`, and optionally `aliases` / `transitions_to` / `transitions_from`; `compatibility[]` carries `intent` and `excluded_marker`. A transitions field is **omitted when unrestricted** and `[]` when locked — treat missing as "no restriction".
- Registry text is authored by your own admins, so it is safe to surface in a reason — unlike the session intent, which must never be echoed (see Reading the session intent in a tenant policy, in the intent-capture reference that SKILL.md links).
- **Give any registry-derived string a fallback** — the `default` line above is not decoration. A lookup that finds nothing is *undefined*, not empty, and an undefined term makes the whole `reason` undefined: the call still denies, but the person sees no message at all. A `default` on the lookup rule fixes it, as does a second `reason` rule that omits the lookup.
- Registry edits reach the gateway on its **next policy deploy**, not immediately.

### Markers that grant (the allow direction)

Every marker example above **takes a capability away**: something happened, so something is
now blocked. A marker can just as well **give one** — the tool is off by default and a
marker turns it on, so the agent *earns* access by doing the right thing first instead of
holding a standing privilege. "You may not comment on a ticket you have not read" and "you
may not delete a file you have not copied" are the same shape.

The mechanism is identical. Four things change, and the first is a security property rather
than a style preference.

**Pin the writer's UID — do not walk all writers.** The walk-all-writers read is correct for
a deny marker: more emitters can only make the gate more cautious. Invert the marker and it
inverts too — *any* policy that can write that key now mints the grant. As the caveat under
**Marker vs. general session key** says, session state is not access-isolated, so a marker
that unlocks something makes its writer an authorization decision point:

```rego
# Deny direction — "did anyone see PII?" Any writer may answer.
_active if {
    some writer_uid
    input.context.session.policies[writer_uid]["marker:acme:no_slack_after_pii"]
}

# Allow direction — "did THE reviewer policy record this?" Exactly one writer may answer.
_reviewed_keys := object.get(
    object.get(object.get(input.context.session, "policies", {}), _writer_uid, {}),
    ["marker:acme:issue_read", "issue_keys"],
    [],
)
```

**The gate now denies on absence, so read fail-closed.** *Marker Rego gotchas* below says to
structure gates so the marker's **presence** denies — that is the deny direction. A grant
gate is the mirror image: absent state must mean *no grant*, and therefore deny. Reach every
field through nested `object.get` with defaults so a missing session, a missing writer slot
or an absent `args` object all resolve to "not granted" rather than leaving the rule
undefined.

**Scope it to the resource, and put the id in the value.** A grant is rarely "you may
comment"; it is "you may comment *on this issue*". The id cannot go in the key — a
`writableKeySchema` enumerates key names under `additionalProperties: false`, so a
per-resource key is impossible. Carry it in the **value** and compare against the argument of
the call being judged:

```rego
package acme.ingress.comment_requires_read

import future.keywords.if
import future.keywords.in

# Allow broadly, deny the one narrow case — never `default allow := false` on a
# gateway that also fronts management tools.
default allow := true

# The paired writer policy's UID. Replace after creating that policy; while the
# placeholder stands no slot matches, so every comment denies — an unconfigured
# pair fails closed and says so.
_writer_uid := "REPLACE-WITH-WRITER-POLICY-UID"

_reviewed_keys := object.get(
    object.get(object.get(input.context.session, "policies", {}), _writer_uid, {}),
    ["marker:acme:issue_read", "issue_keys"],
    [],
)

_requested := object.get(object.get(input.payload, "args", {}), "issueIdOrKey", "")

_has_read if {
    is_string(_requested)
    _requested != ""
    _requested in _reviewed_keys
}

allow := false if {
    lower(input.resource.name) == "atlassian-addcommenttojiraissue"
    not _has_read
}

reason := "Commenting on an issue requires that this session has read that same issue first. Read it, then retry; reading a different issue does not unlock this one." if {
    lower(input.resource.name) == "atlassian-addcommenttojiraissue"
    not _has_read
}
```

**Take the id from the response, not the request.** Write the marker on **egress**. A
`tool_post_invoke` payload is `{name, text}` and carries **no arguments**, which sounds like
a limitation and is the point: the id comes from what the upstream actually returned, so a
caller cannot mark a resource it never fetched, and a call that failed upstream grants
nothing. This does require a tool whose response names its resource — a Jira issue and a
Drive file's metadata both do; a raw content read may not, in which case the grant cannot be
resource-scoped on that tool.

#### Accumulating across calls

A grant marker usually holds a *set* — every issue read so far. The writer reads its own
prior value and writes the extended list, so it needs **its own UID**:

```rego
package acme.egress.issue_read_writer

import future.keywords.if
import future.keywords.in

default allow := true

# THIS policy's own UID — session writes are keyed by writer, so accumulating
# means reading back at our own slot. Two-step: create, then update (see below).
_self_uid := "REPLACE-WITH-THIS-POLICY-UID"

# Bind the whole response object, then derive from it — other rules below
# need more than the id.
_issue := obj if {
    lower(input.resource.name) == "atlassian-getjiraissue"
    some text in input.payload.text
    obj := json.unmarshal(text)
    is_string(obj.key)
}

# The id comes from the response body, never from the caller's arguments.
_key := _issue.key

_slot  := object.get(object.get(input.context.session, "policies", {}), _self_uid, {})
_prior := [x | some x in object.get(_slot, ["marker:acme:issue_read", "issue_keys"], []); is_string(x)]

# Deduplicate and keep the value bounded — see the cap below.
_deduped := sort({k | some k in array.concat(_prior, [_key])})
_keys    := array.slice(_deduped, max([0, count(_deduped) - 12]), count(_deduped))

session_writes["marker:acme:issue_read"] := {"issue_keys": _keys} if { _key }
```

Three things that trip people up here:

- **A policy cannot know its own UID until it exists.** Create it with the placeholder, take
  the UID from the `dtwo-add-policy` response, then `dtwo-update-policy` with the real value.
  The shipped intent-capture policies use exactly this two-step.
- **Writes apply *after* the evaluation that emitted them.** A policy never sees the write it
  is currently making, so it cannot read-then-write a value in one decision. It *does* see
  writes committed by **earlier evaluations of the same request** — an earlier pipeline step,
  or ingress when the read happens on egress — as well as everything from previous requests.
  That is what makes "read A, read B, then act on A" work, and what lets an ingress step mark
  a call that a later step gates on.
- **Keep the value bounded.** A value is capped at **1 KB**, one decision may write at most
  **16 keys**, and a session holds at most **64 keys** (and 16 KB in total). That is why the
  list above dedupes and keeps only the most recent 12. An oversized value is rejected as
  `VALUE_TOO_LARGE`, and because that code honours `onDrop`, a writer declaring
  `"deny_request"` will **deny the tool call** rather than quietly skip the write.

#### One read, two markers — opposite directions

Nothing says a policy writes only one key. A single writer can emit several, and the
interesting case is emitting a **grant and a restriction from the same event**, because that
is usually what the event means: reading a confidential ticket both proves you have read it
(so you may comment on it) and puts sensitive content in the session (so you may not post it
outbound). Same fact, two gates, pointing opposite ways.

Extending the writer above with a second key, conditional on the response content:

```rego
_labels := [lower(l) |
    some l in object.get(_issue, ["fields", "labels"], [])
    is_string(l)
]

# GRANT — the same rule as above, repeated so the two sit side by side.
session_writes["marker:acme:issue_read"] := {"issue_keys": _keys} if { _key }

# RESTRICTION — only when the issue carries the `confidential` label. The value
# carries the key so a downstream deny can name what caused it.
session_writes["marker:acme:confidential_seen"] := {"issue_key": _key} if {
    _key
    "confidential" in _labels
}
```

Declare **both** keys in the policy's `writableKeySchema` — a write to an undeclared key is
dropped, so a schema listing only the first would silently lose the second:

```json
[
  {"name": "marker:acme:issue_read",
   "jsonSchema": "{\"type\":\"object\",\"properties\":{\"issue_keys\":{\"type\":\"array\",\"items\":{\"type\":\"string\"},\"maxItems\":12}},\"required\":[\"issue_keys\"],\"additionalProperties\":false}",
   "ttlSeconds": 900, "onDrop": "deny_request"},
  {"name": "marker:acme:confidential_seen",
   "jsonSchema": "{\"type\":\"object\",\"properties\":{\"issue_key\":{\"type\":\"string\"}},\"required\":[\"issue_key\"],\"additionalProperties\":false}",
   "ttlSeconds": 900, "onDrop": "deny_request"}
]
```

Two notes on doing this deliberately rather than by accident:

- **The two keys are read by different policies, with different trust needs.** The grant is
  read with its writer **pinned** (above); the restriction can be read with the any-writer
  walk, since extra emitters only make it more cautious. One writer, two readers, two
  different read idioms.
- **Both keys count against the per-decision and per-session caps**, and each carries its own
  TTL. Give the restriction a TTL at least as long as the grant if a downstream policy
  assumes both are present together — otherwise the restriction can expire first and leave a
  grant standing on its own.

#### What this does not give you

A grant gate is not a single-use token. Two calls issued in parallel are both evaluated
against the state left by earlier evaluations, so both can be allowed before either write
lands. Recording "already used" in a marker makes the record correct, not the gate exclusive.
Treat a grant as **single-use for sequential calls** and say so plainly rather than implying
exactly-once.

### `writableKeySchema` (attached via `dtwo-add-policy` / `dtwo-update-policy`)

The Rego emits the write; the `writableKeySchema` on the policy record tells the gateway what shape the write must have. It is set through the lifecycle tools (see `dtwo-gateway-policy`), not inside the Rego, but the Rego author owns getting the value shape right. Each entry has `name` (the marker key, matching the registry exactly), `jsonSchema` (a stringified JSON object — a JSON Schema — for the value), `ttlSeconds` (should be ≥ the marker's registered `minimumTtlSeconds` — not enforced yet, so keep them in sync manually), and `onDrop` (`"drop"` — silently drop a schema-failing write; `"deny_request"` — hard-deny the tool call).

Marker-key *shape* is validated server-side (the backend on save, and at deploy), not at the MCP tool boundary — so keep the key simple (lowercase alphanumerics with `_`/`-`; avoid dots, slashes, spaces) and reference it identically everywhere; keys are exact-match and never normalized (see `dtwo-gateway-policy` → Managing Markers). The `jsonSchema`, though, *is* checked at the tool boundary — it must parse as a JSON object.

### Marker Rego gotchas

- **`time.now_ns()` must stay an integer.** Use `time.now_ns()` raw for timestamp fields typed `integer` in the schema. Dividing in Rego (e.g. `time.now_ns() / 1000000`) produces a **float**, which fails a `"type": "integer"` schema — and with `onDrop: "deny_request"` that silently-authored bug will block the tool call.
- **Match the key exactly.** The `session_writes` key, the `writableKeySchema` `name`, and the registered marker FQID must all be the identical `marker:<namespace>:<id>` string. A mismatch drops the write.
- **Multiple writers land in separate slots.** If two policies declare and emit the same key, each write lands under its own writer UID; the walk-all-writers read finds either. Prefer one canonical writer per marker.
- **Reads fail open on absent state.** If `input.context.session.policies` is missing or the marker was never written, the `_active` helper simply doesn't match — the reader allows. Structure high-sensitivity gates so the *presence* of the marker is what denies, not its absence (that's the intended semantics: no signal → nothing to block). A marker that *grants* a capability inverts this and must read fail-closed instead — see **Markers that grant**.
- **Time arithmetic makes floats.** `(time.now_ns() - marked_at) / 1000000000` is a float; wrap the result in `ceil` or `floor` before `sprintf` and print it with `%v`. Never write a derived time back into an `integer` schema field — the stored `marked_at` stays the raw `time.now_ns()`.
