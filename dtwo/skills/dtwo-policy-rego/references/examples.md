<!-- © 2026 Dtwo, Inc. -->

# Policy examples

The following examples demonstrate common policy patterns. They use **PARC field names** (`input.resource.name`, `input.action`, `input.subject.*`); the legacy aliases (`input.payload.name`, `input.kind`, `input.user`) are **deprecated** but still populated for backwards compatibility — see Field Aliases in the input schema reference for the mapping. All examples use Jira tool names but the patterns apply to any MCP server.

> **Tool names are illustrative.** Examples use short tool names like `atlassian-getjiraissue` for readability. In practice, tool names in `input.resource.name` (or the legacy `input.payload.name`) are prefixed with the MCP server name as configured on the gateway (e.g., `atlassian-jira-mcp-getjiraissue` if the server is named `atlassian-jira-mcp`). Always use the debug technique (see Debugging Policies) to confirm exact tool names before writing policies.

> **One policy, one job:** Each example below is a standalone policy that handles a single concern. To build comprehensive access control, compose multiple policies on the gateway — e.g., one policy to block direct HR issue access + a separate policy to rewrite JQL searches to exclude HR. This makes each policy independently testable and easier to reason about.

> **Allowlist vs blocklist:** Allowlist policies (permit only specific tools) are more secure but require updates when new tools are added to the MCP server. Blocklist policies (deny specific tools, allow everything else) are more permissive but don't need updating for new tools. Choose based on the security posture required.

### Example 1: Readonly Tool Access (Ingress)

Only allow read-only tools; deny all others with a reason.

```rego
package jira.ingress.readonly

default allow := false

allow if {
    lower(input.resource.name) == "atlassian-getjiraissue"
}

allow if {
    lower(input.resource.name) == "atlassian-searchjiraissuesusingjql"
}

allow if {
    lower(input.resource.name) == "atlassian-getvisiblejiraprojects"
}

reason := "You are not allowed to modify JIRA issues. Ask your InfoSec team for access." if not allow
```

### Example 2: Block Access to Specific Tool Arguments (Ingress)

Deny adding comments to a specific JIRA issue.

```rego
package jira.ingress.deny_comment

default allow := false

# Allow all tool calls except the blocked one
allow if {
    not is_blocked_comment
}

# Block adding comments to DEV-1
is_blocked_comment if {
    lower(input.resource.name) == "atlassian-addcommenttojiraissue"
    object.get(input.payload.args, "issueIdOrKey", "") == "DEV-1"
}

reasons contains "For testing purposes, adding comments to the DEV-1 task has been disabled. Ask your InfoSec team to re-enable it." if {
    is_blocked_comment
}

reason := joined if {
    count(reasons) > 0
    reason_list := sort([r | some r in reasons])
    joined := concat("; ", reason_list)
}
```

### Example 3: Block Access to a Forbidden Project (Ingress)

Deny viewing issues belonging to specific projects.

```rego
package jira.ingress.project_access

default allow := false

# Projects the caller is not allowed to access
forbidden_projects := {"HR"}

# Allow tool calls that don't target forbidden projects
allow if {
    lower(input.resource.name) == "atlassian-getjiraissue"
    not issue_belongs_to_forbidden_project(issue_key)
}

# Allow all other tools
allow if {
    lower(input.resource.name) != "atlassian-getjiraissue"
}

# Helpers
issue_key := upper(object.get(input.payload.args, "issueIdOrKey", ""))

issue_belongs_to_forbidden_project(key) if {
    some project in forbidden_projects
    startswith(upper(key), concat("", [project, "-"]))
}

reasons contains "You are not allowed to view issues in the HR project. Ask your InfoSec team for access." if {
    lower(input.resource.name) == "atlassian-getjiraissue"
    issue_belongs_to_forbidden_project(issue_key)
}

reason := joined if {
    count(reasons) > 0
    reason_list := sort([r | some r in reasons])
    joined := concat("; ", reason_list)
}
```

> **Note:** This policy only blocks direct issue fetches by key. To fully restrict project access, add a **separate** policy to guard `searchjiraissuesusingjql` (see Example 8 for a JQL rewriting approach). Keep them as independent policies rather than combining them — this makes each one easier to test and debug.

### Example 4: Limit Editable Fields (Ingress)

Allow editing only specific fields; deny changes to any others.

```rego
package jira.ingress.limited_editing

default allow := false

# Fields that are allowed to be edited
allowed_fields := {
    "description",
    "labels",
    "priority",
    "environment",
    "comment"
}

# Allow non-edit tools
allow if {
    lower(input.resource.name) != "atlassian-editjiraissue"
}

# Allow edits that only touch permitted fields
allow if {
    input.action == "tool_pre_invoke"
    lower(input.resource.name) == "atlassian-editjiraissue"
    count(disallowed_fields) == 0
}

# Extract the fields being edited in the request
edited_fields := {k |
    fields := object.get(input.payload.args, "fields", {})
    k := object.keys(fields)[_]
}

# Collect ALL disallowed fields as a set. This must be a set comprehension, not a
# complete rule (`disallowed_field := f if { f := edited_fields[_]; ... }`): a
# complete rule assigns a single value, so editing two disallowed fields makes it
# derive two values and OPA raises eval_conflict_error instead of denying cleanly.
disallowed_fields := {f |
    f := edited_fields[_]
    not allowed_fields[f]
}

reasons contains msg if {
    input.action == "tool_pre_invoke"
    lower(input.resource.name) == "atlassian-editjiraissue"
    f := disallowed_fields[_]
    msg := sprintf("Editing the field '%s' is not allowed. Only description, labels, priority, environment, and comment may be edited.", [f])
}

reason := joined if {
    count(reasons) > 0
    reason_list := sort([r | some r in reasons])
    joined := concat("; ", reason_list)
}
```

### Example 5: Block Egress Containing Confidential Labels (Egress)

Block responses that contain issues with the "confidential" label.

```rego
package jira.egress.deny_confidential

default allow := false

# Allow responses without confidential content
allow if {
    not has_confidential_label
}

has_confidential_label if {
    some text in input.payload.text
    parsed := json.unmarshal(text)
    fields := object.get(parsed, "fields", {})
    labels := object.get(fields, "labels", [])
    some label in labels
    lower(label) == "confidential"
}

reasons contains "You are not allowed to view issues with the label 'confidential'. Ask your InfoSec team for access." if {
    has_confidential_label
}

reason := joined if {
    count(reasons) > 0
    reason_list := sort([r | some r in reasons])
    joined := concat("; ", reason_list)
}
```

### Example 6: PII Redaction (Egress)

Allow all responses but redact PII patterns and sensitive fields. Note that `redact_fields` only operates on structured JSON field names — to catch plain-text occurrences like `password: hunter2`, use `redact_patterns` with a regex (see the last two patterns below).

```rego
# Package name omits the tool segment because this policy is not tool-specific —
# it applies PII redaction to every egress response. See Core Rules for the convention.
package egress.pii_redaction

# Transform-only policy — never denies, only redacts sensitive data
default allow := true

transform := {
    "redact_patterns": [
        "\\d{3}-\\d{2}-\\d{4}",
        "\\d{4}[- ]?\\d{4}[- ]?\\d{4}[- ]?\\d{4}",
        "[\\w.-]+@[\\w.-]+\\.[\\w.-]+",
        "\\+?1?[- .]?\\(?\\d{3}\\)?[- .]?\\d{3}[- .]?\\d{4}",
        "AKIA[0-9A-Z]{16}",
        "(?i)(?:api[_-]?key|apikey|secret[_-]?key)\\s*[:=]\\s*\\S+",
        "(?i)(?:password|secret|token|credentials)\\s*[:=]\\s*\\S+"
    ],
    "redact_fields": ["password", "secret", "api_key", "token"],
    "replacement": "[REDACTED]",
}
```

### Example 7: Tool-Scoped Egress Transform (Egress)

Apply a transform only to a specific tool's output. This example redacts profanity only from the echo tool's responses.

```rego
package echo.egress.profanity_filter

# Transform-only policy — never denies, only redacts profanity
default allow := true

transform := {
    "redact_patterns": [
        "(?i)\\b(?:damn|shit|fuck|ass|bitch|bastard|crap|hell|dick|piss)\\b",
        "(?i)\\b(?:fucking|shitting|asshole|bullshit|dumbass|dickhead|motherfucker)\\b"
    ],
    "replacement": "[PROFANITY]",
} if {
    input.mode == "output"
    lower(input.resource.name) == "echo-echo"
}
```

> **Note:** When a tool-scoped transform's condition does not match (e.g., a non-echo tool call), the `transform` rule is undefined and the aggregator silently skips this policy for that request. Other transforms attached to the same pipeline direction still apply — the chain composes whichever transforms are defined for the current request (see Transform Composition in `references/transforms.md`).

### Example 8: Ingress Transform — Rewrite Search Query (Ingress)

Transform tool arguments before they reach the MCP server. This example rewrites JQL queries to exclude a forbidden project.

```rego
package jira.ingress.hr_search

# Transform-only policy — never denies, just rewrites JQL
default allow := true

# Rewrite the JQL to exclude the HR project
transform := {
    "transformed_payload": object.union(
        input.payload.args,
        {"jql": new_jql}
    )
} if {
    input.action == "tool_pre_invoke"
    lower(input.resource.name) == "atlassian-searchjiraissuesusingjql"
    original_jql := object.get(input.payload.args, "jql", "")
    new_jql := build_jql(original_jql)
}

# Find the position of "order by" — check both mid-string (" order by ") and start-of-string ("order by ")
order_by_idx(jql) := idx if {
    lower_jql := lower(jql)
    idx := indexof(lower_jql, " order by ")
    idx >= 0
}

order_by_idx(jql) := 0 if {
    lower_jql := lower(jql)
    indexof(lower_jql, " order by ") == -1
    startswith(lower_jql, "order by ")
}

# Build JQL with HR exclusion — filter + ORDER BY
build_jql(original_jql) := new_jql if {
    idx := order_by_idx(original_jql)
    filter_part := trim_space(substring(original_jql, 0, idx))
    order_part := trim_space(substring(original_jql, idx, count(original_jql) - idx))
    filter_part != ""
    new_jql := sprintf("project != HR AND (%s) %s", [filter_part, order_part])
}

# Build JQL with HR exclusion — ORDER BY only, no filter
build_jql(original_jql) := new_jql if {
    idx := order_by_idx(original_jql)
    filter_part := trim_space(substring(original_jql, 0, idx))
    order_part := trim_space(substring(original_jql, idx, count(original_jql) - idx))
    filter_part == ""
    new_jql := sprintf("project != HR %s", [order_part])
}

# Build JQL with HR exclusion — filter only, no ORDER BY (no order_by_idx match means no ORDER BY)
build_jql(original_jql) := new_jql if {
    not order_by_idx(original_jql)
    filter_part := trim_space(original_jql)
    filter_part != ""
    new_jql := sprintf("project != HR AND (%s)", [filter_part])
}

# Build JQL with HR exclusion — empty query
build_jql(original_jql) := "project != HR" if {
    not order_by_idx(original_jql)
    trim_space(original_jql) == ""
}
```

### Example 9: Tenant-Scoped Access by JWT Claim (Ingress)

Allow a specific tool only when the caller's IdP-issued `org_id` claim is in an allowlist. Demonstrates reading `input.subject.claims` for authorization while leaving other tools unaffected.

```rego
package jira.ingress.org_scoped

default allow := false

# Orgs allowed to call atlassian-getjiraissue — typically populated from IdP claims
# like Auth0's `org_id` or a custom-namespaced claim such as `https://acme.com/tenant_id`.
allowed_orgs := {
    "org_g6zdgXkQGLlQPa37",
    "org_h7ahxYrLHMmRPbQR",
}

# Pass through any tool other than the one we're gating
allow if {
    lower(input.resource.name) != "atlassian-getjiraissue"
}

# Allow the gated tool only when the caller's org_id is on the list
allow if {
    lower(input.resource.name) == "atlassian-getjiraissue"
    allowed_orgs[object.get(input.subject.claims, "org_id", "")]
}

reason := sprintf(
    "atlassian-getjiraissue is restricted to specific orgs. Your org_id is %v.",
    [object.get(input.subject.claims, "org_id", "<not set>")],
) if {
    lower(input.resource.name) == "atlassian-getjiraissue"
    not allowed_orgs[object.get(input.subject.claims, "org_id", "")]
}
```

Notes:

- Use `object.get(input.subject.claims, "<claim>", "<default>")` for claim access. Direct access (`input.subject.claims.org_id`) silently fails if the claim isn't present, which makes the entire rule body fail to match — easy to mistake for a different bug.
- The default value matters. `object.get(..., "")` ensures the membership check `allowed_orgs[""]` is false (the empty string is not in the set), so a missing claim deterministically denies. If you used a default like `null` or omitted the default entirely, you'd get a "rule body failed to match" silently rather than a clean deny + reason.
- The exact claim names available depend on the IdP — Auth0 uses `org_id`, Okta might use `tenant`, custom IdPs might emit namespaced claims like `https://acme.com/tenant_id`. See Identity (Subject and Claims) in the input schema reference for guidance on discovering the actual claim shape for your gateway.
