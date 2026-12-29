<!-- © 2026 Dtwo, Inc. -->

# Dtwo Gateway Input Schema

Every OPA policy receives an `input` document with this structure. The top-level fields are the same for all hook types — only `payload` and `mode` differ.

Policy input is shaped around the four **PARC** dimensions:

- **P**rincipal — *who* is making the request: `input.subject` (with `subject.sub` and `subject.claims`), plus the legacy `input.user` string.
- **A**ction — *what* they're trying to do: `input.action` (an alias of `input.kind`, e.g. `tool_pre_invoke`).
- **R**esource — *what* they're acting on: `input.resource` (with `resource.type` ∈ `"tool"` / `"prompt"` / `"resource"`, plus `resource.name` and `resource.uri`).
- **C**ontext — *ambient request metadata*: `input.context` carries `payload`, `headers`, `request_ip`, `mode`, `correlation_id`, `tool_metadata`, and `gateway_metadata` alongside any policy-specific context. PARC keys take precedence on collision.

Identity claims (the user's JWT-asserted attributes) live under the Principal dimension as `input.subject.claims` — see Identity (Subject and Claims) below.

Older fields (`input.user`, `input.kind`, `input.payload.name`) are **deprecated** but remain populated for backwards compatibility. They may be removed in a future release — see Field Aliases below for the mapping. Use the PARC fields for new policies and migrate existing ones when convenient.

### Top-Level Structure

```jsonc
{
  "input": {
    "kind":             "<string>",   // Hook type identifier (see Hook Types below)
    "action":           "<string>",   // PARC-style alias for kind (same value, e.g. "tool_pre_invoke")
    "mode":             "<string>",   // "input" (pre-hooks) | "output" (post-hooks)
    "user":             "<string>",   // Authenticated user identifier (legacy — typically equals subject.sub)
    "subject": {                      // Authenticated principal, derived from the user's IdP JWT
      "sub":            "<string>",   //   JWT `sub` claim — stable user identifier
      "claims":         {}            //   Selected JWT claims (see Identity (Subject and Claims) below)
    },
    "resource": {                     // What is being acted on
      "type":           "<string>",   //   e.g., "tool"
      "name":           "<string>",   //   e.g., the tool name (matches input.payload.name for tool hooks)
      "uri":            "<string>" | null
    },
    "payload":          {},           // Hook-specific data (see Payload by Hook Type)
    "tool_metadata":    {} | null,    // Tool definition (name, url, auth_type, gateway_id, input_schema, ...)
    "context":          {},           // Mirror of top-level fields (correlation_id, payload, tool_metadata, ...); additionally carries context.session.policies[<writer_uid>][<key>] (context-only, no top-level equivalent) for reading markers / session state — see Session State & Markers
    "correlation_id":   "<string>",   // Request trace ID
    "request_ip":       "<string>",   // Client IP address or "unknown"
    "headers":          {},           // Filtered HTTP headers (dict<string, string>)
    "gateway_metadata": {} | null     // Optional gateway metadata (gateway_id, region)
  }
}
```

> **Note on current field population:** The gateway reliably populates `kind`, `action`, `mode`, `user`, `subject` (when an IdP is configured), `resource`, `correlation_id`, `payload`, `tool_metadata`, and `context`. `request_ip` is typically `"unknown"`, `headers` is typically `{}`. `gateway_metadata` is populated when the upstream MCP server has a gateway registration record (carrying its `id`, `name`, `slug`, `url`, `transport`, `capabilities`, etc.) and `null` otherwise — which path you get depends on how the upstream server was registered, so verify with the dump-input technique before relying on `gateway_metadata` fields in production.

### Field Aliases

Several PARC fields exist alongside **deprecated legacy fields** that carry the same value. Both are populated today, but the legacy forms may be removed in a future release. Use the PARC form for new policies; the legacy column is documented here so you can read and migrate older policies.

| PARC field | Legacy/alias | Notes |
|---|---|---|
| `input.action` | `input.kind` | Identical value (e.g., `tool_pre_invoke`). `kind` predates PARC; `action` is the PARC name. Use either. |
| `input.resource.name` | `input.payload.name` (tool hooks only) | Both are populated on `tool_pre_invoke` and `tool_post_invoke` and carry the same value. `payload.name` is tool-hook-specific — other hook types use `payload.prompt_id` (`prompt_*_fetch`) or `payload.uri` (`resource_*_fetch`). `resource.name` is the unified PARC form across all hook types. |
| `input.resource.type` | (none) | New with PARC. Set to `"tool"` for tool hooks, `"prompt"` for prompt hooks, and `"resource"` for resource hooks. |
| `input.subject.sub` | `input.user` | `input.user` typically equals `subject.sub` (e.g., `google-apps|paul@dtwo.ai`). Prefer `subject.sub` when working with claims; keep `input.user` for legacy policies that already use it. |
| `input.subject.claims` | (none) | New with PARC. No legacy equivalent — claims were not exposed to policies before. |

**Egress note:** Tool name discovery on egress was previously only available via `input.tool_metadata.name`. With PARC, `input.resource.name` is also populated on egress and matches `tool_metadata.name`. Either works.

### Identity (Subject and Claims)

When the gateway has an IdP configured, identity is exposed in two forms:

- **`input.user`** — a single string (typically the JWT `sub`), kept for backwards compatibility with older policies.
- **`input.subject`** — a richer object derived from the user's **IdP-issued JWT**, intended for fine-grained authorization.

```jsonc
{
  "subject": {
    "sub": "google-apps|paul@dtwo.ai",
    "claims": {
      "iss":      "https://<tenant>.us.auth0.com/",
      "sub":      "google-apps|paul@dtwo.ai",
      "scope":    "openid profile email",
      "org_id":   "org_g6zdgXkQGLlQPa37",
      "org_name": "asgind"
      // ...plus any other IdP-enriched claims (groups, roles, tenant_id, etc.)
    }
  }
}
```

Key facts:

- **Identity is the Principal dimension of PARC** — `input.subject` is the structured form; `input.user` is a legacy string kept for backwards compatibility.
- **Claims come from the JWT the user was issued by the IdP**, not from a separate gateway store. Whatever the IdP put in the access token (subject to filtering — see below) is what the policy sees. `subject.claims` is source-agnostic — it is currently populated from JWT but is designed to extend to other identity sources (e.g., SAML) without schema changes.
- **`subject.sub` is the only normalized top-level identity field.** Everything else lives under `subject.claims`. For tokens issued by ContextForge itself, `subject.sub` is the user's email; for external IdP tokens, it is whatever the IdP put in the `sub` claim (typically an IdP-prefixed string like `google-apps|paul@dtwo.ai`).

#### Filtered claims

Three categories of JWT claim are **stripped** before populating `subject.claims`. Use these as a guide to what *won't* show up, regardless of what the JWT itself contained:

1. **Bearer credentials** — `access_token`, `refresh_token`, `id_token`, `password`, `secret`, `token`, `client_secret`, `code_verifier`. Stripped to prevent credential leakage into decision logs.
2. **Validation-layer claims** — `aud`, `exp`, `iat`, `nbf`, `jti` (validator-enforced), plus `authorization`, `azp`, `nonce`, `auth_time`, `at_hash`, `c_hash`, `s_hash` (OIDC artifacts inspected but not enforced). Stripped so Rego doesn't become a parallel JWT validator that silently disagrees with the real one. **Exception**: `iss` is intentionally retained — it's also a validation-layer claim, but the gateway uses it as a per-issuer scope key for claim-schema discovery.
3. **ContextForge-internal claims** — `is_admin`, `teams`, and the nested `user` dict. These are minted by ContextForge's own JWT issuer for **its own internal RBAC**, *not* upstream IdP assertions.

> **Critical: do not use `is_admin`, `teams`, or `user` for authorization in policies.** They are stripped from `subject.claims` and will silently never match. A policy that does `input.subject.claims.is_admin == true` is always false, regardless of who is calling. For role-based authorization, use IdP-supplied claims like `groups`, `roles`, or namespaced custom claims (e.g., `https://acme.com/roles`) — those pass through.

Anything else the IdP put in the JWT — `iss`, `sub`, `scope`/`scp`, `email`, `org_id`, `groups`, `roles`, custom-namespaced claims — passes through to `subject.claims`. The exact set varies by IdP, by the scopes the client requested, and by the gateway's `jwt_audience` configuration. **Do not assume a claim is present** — use `object.get(input.subject.claims, "<claim>", "<default>")` and confirm the actual shape before relying on a specific claim in production. To enumerate the claim *names* the tenant has observed, call `dtwo-list-claims` (no arguments by default; pass `gatewayUid` only to scope to one gateway — see `dtwo-gateway-policy` Tool Discovery → Finding Identity Claims). For actual claim *values* on a specific caller, use the dump-input technique (see Debugging Policies).

If `input.subject` is empty or `input.subject.claims == {}`, the gateway's `jwt_audience` likely does not match the JWS `aud` claim, or the gateway has not yet observed any traffic from this caller's audience. Cross-check by calling `dtwo-list-claims` scoped to that gateway (`gatewayUid`): if it returns an empty `claims` array the gateway has never discovered claims for any caller (a systemic misconfig affecting everyone); if it returns claims but the caller's `input.subject.claims` is still empty, the audience mismatch is specific to that caller's token. The policy should fail closed in either case rather than silently allow.

#### Notes on common claims

A few claims that frequently show up and have policy-relevant quirks:

- **`scope`** — a single space-separated string (e.g., `"openid profile email"`), **not** an array. Use `contains(input.subject.claims.scope, "write:tickets")` for membership, not `==`. Represents what the token is permitted to do (client-asserted at consent time), not who the user is — don't use it as a role substitute.
- **`iss`** — the JWT issuer URL. Retained despite being a validation-layer claim because the gateway uses it as a scope key for claim-schema discovery. Useful in policies for distinguishing tokens from different IdPs (e.g., a CF-issued internal token vs an external Auth0 token).
- **`email`** — when present, is the user's email address. Optional in OIDC: only emitted when the client requests the `email` scope *and* the IdP is configured to issue it. Always use `object.get(input.subject.claims, "email", "")`; fall back to `subject.sub` only when you've confirmed the IdP issues email-shaped subs. Trust it for *identity* decisions only when the IdP also asserts `email_verified` — see **Asserted vs. verified claims** below.
- **`permissions`** *(Auth0-specific)* — an array of permission strings (e.g., `["read:tickets", "write:tickets"]`) emitted when Auth0 RBAC is enabled and "Add Permissions in the Access Token" is configured on the API. The closest built-in surface to roles/permissions on Auth0 tenants. For other IdPs, the equivalent typically lives under a custom-namespaced claim like `https://acme.com/roles`. **Auth0 does not include role names in the JWT by default** — without explicit configuration (RBAC + permissions, or a Post-Login Action), no role information reaches the policy regardless of what's assigned in the Auth0 dashboard.
- **`preferred_username` / `upn` / `unique_name`** *(Microsoft Entra / Azure AD)* — where the human-readable identifier lives on Entra tokens, and a common trap for policies written against Auth0. On Entra tokens (v1 and v2 alike), `sub` is a **pairwise pseudonym** — an opaque string keyed to the **Application (client) ID** the token was minted for (the `aud`), so two different app registrations receive different `sub` values for the same user. Because a Dtwo gateway authenticates with a *single* Entra app registration, `sub` is in practice a **stable per-user key across all the MCP tools/servers behind that gateway** — the "not portable" caveat only bites when correlating against a *different* client_id's token (e.g., another app, or the raw upstream IdP). The email-shaped human identifier lives in `upn` and `unique_name` on **v1** tokens; **v2** tokens instead surface `preferred_username`. A policy that keys on `sub` alone therefore behaves differently on Entra than on Auth0/Keycloak. When an identity check must work across IdPs, resolve in the order `email` → `preferred_username` → `upn` → `unique_name`, treating `sub` as a last-resort opaque key. Caveat: `preferred_username` / `upn` / `unique_name` are *mutable* and not guaranteed stable over a user's lifetime — for a durable per-user key on Entra, prefer **`oid` (+ `tid`)**, which stays the same for a given user across app registrations; `sub` scoped by `iss` is durable only *within* one client registration. Note that Microsoft's own guidance is stricter than the general `email_verified` advice below: it recommends **never** using `email` / `preferred_username` / `upn` for authorization (all are mutable and reusable) — use `oid` + `tid` for the identity key and `groups` / `roles` for authorization.

> **Asserted vs. verified claims — trust the right one for identity.** Not every identity claim carries equal trust. `email` is only meaningful when the IdP *also* asserts `email_verified`: a hostile or misconfigured IdP can mint an arbitrary `email` claim for an address it doesn't control, so an unguarded `email` comparison is spoofable. `preferred_username` / `upn`, by contrast, are provider-*asserted* profile claims and are **not** gated by `email_verified`. All of these pass through to `input.subject.claims` verbatim, so the choice of which to trust is yours to make in the policy:
>
> - Comparing on `email`? Guard it — require `object.get(input.subject.claims, "email_verified", false) == true` in the same rule body. Treat only an explicit `true` as verified (a missing or falsy `email_verified` means *not* verified).
> - Otherwise key on a provider-asserted claim the IdP vouches for directly — `sub` (scoped by `iss`), `upn`, or `oid` (+ `tid`) on Entra.
>
> Never compare `email` for an authorization decision without the `email_verified` guard.

Example — gate by an IdP-enriched claim:

```rego
package jira.ingress.org_scoped

default allow := false

allow if {
    object.get(input.subject.claims, "org_id", "") == "org_g6zdgXkQGLlQPa37"
}

reason := "This tool is restricted to the asgind org." if not allow
```

Example — fail closed when claims are not populated:

```rego
package jira.ingress.require_claims

default allow := false

allow if {
    count(object.keys(input.subject.claims)) > 0
    object.get(input.subject.claims, "scope", "") != ""
    # ...further checks
}

reason := "Identity claims are not available for this caller. Verify the gateway's jwt_audience matches the token's aud." if not allow
```

### Hook Types (`kind` values)

| Kind | Direction | Mode | Description |
|------|-----------|------|-------------|
| `tool_pre_invoke` | Ingress | `"input"` | Before a tool is called |
| `tool_post_invoke` | Egress | `"output"` | After a tool returns a result |
| `prompt_pre_fetch` | Ingress | `"input"` | Before a prompt is fetched |
| `prompt_post_fetch` | Egress | `"output"` | After a prompt is rendered |
| `resource_pre_fetch` | Ingress | `"input"` | Before a resource is fetched |
| `resource_post_fetch` | Egress | `"output"` | After a resource is fetched |

### Quick Reference: Key Fields by Direction

| Direction | Tool name | Tool arguments | Tool output | Identity |
|-----------|-----------|----------------|-------------|----------|
| Ingress | `input.resource.name` (PARC) or `input.payload.name` (legacy) | `input.payload.args` | N/A | `input.subject.sub`, `input.subject.claims`, `input.user` (legacy) |
| Egress | `input.resource.name` (PARC) or `input.tool_metadata.name` (legacy) | N/A | `input.payload.text` | `input.subject.sub`, `input.subject.claims`, `input.user` (legacy) |

`input.request_ip`, `input.headers`, and `input.correlation_id` are available in both directions.

> **Note on identity:** Identity is injected by the gateway when an IdP is configured — it is not part of the MCP specification. Prefer `input.subject` (rich JWT-derived claims; see Identity (Subject and Claims) above) over the legacy `input.user` string. `input.user` may equal `"anonymous"` when no IdP is configured. Do not rely on either for access control unless the gateway is known to have authentication enabled.

### Payload by Hook Type

#### tool_pre_invoke (Ingress)

```jsonc
{
  "name": "tool-name",           // Name of the tool being invoked
  "args": {                      // Tool invocation arguments (arbitrary key-value pairs)
    "query": "SELECT * FROM ...",
    "database": "prod"
  },
  "headers": null                // HttpHeaderPayload (also extracted to top-level headers)
}
```

#### tool_post_invoke (Egress)

```jsonc
{
  "name": "tool-name",                          // Name of the tool that was invoked (matches the ingress payload.name)
  "text": ["result line 1", "result line 2"]    // Tool output content blocks
}
```

> **Note:** Per the MCP specification, tool output can include one or more content blocks. Each entry may be plain text, JSON, or another format — the structure is tool-specific. If there is no documentation for the tool's output format, test it using MCP Inspector or similar tooling to determine the shape before writing egress policies. JSON entries must be parsed with `json.unmarshal` before field-level inspection.

#### prompt_pre_fetch (Ingress)

```jsonc
{
  "prompt_id": "greeting",       // Prompt identifier
  "args": { "user": "alice" }   // Prompt template arguments
}
```

#### prompt_post_fetch (Egress)

```jsonc
{
  "text": ["Hello Alice, welcome back!"]   // Rendered prompt content
}
```

#### resource_pre_fetch (Ingress)

```jsonc
{
  "uri": "https://example.com/data/report.csv",   // Resource URI
  "metadata": {}                                    // Optional metadata
}
```

#### resource_post_fetch (Egress)

```jsonc
{
  "text": ["file content here"]   // Resource content
}
```
