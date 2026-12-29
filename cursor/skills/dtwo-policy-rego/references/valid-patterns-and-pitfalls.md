<!-- © 2026 Dtwo, Inc. -->

# Valid Rego patterns and common pitfalls

## Valid Rego Patterns (Not Bugs)

The following patterns are valid Rego and should **not** be flagged as issues when reviewing policies.

### `default allow := true` with `allow := false if { ... }`

This is valid. The `default` only applies when no rule body matches. When the condition in `allow := false if { ... }` matches, `allow` is `false`. When it doesn't match, the default `true` takes effect. There is no complete rule conflict — this is a standard pattern for policies that allow by default and deny specific conditions.

```rego
default allow := true

# This is NOT a conflict — the default only fires when the condition below doesn't match
allow := false if {
    input.resource.name == "some-tool"
    some_blocking_condition
}
```

### Silent failure on missing keys in deny conditions

When a rule accesses a key that doesn't exist (e.g., `input.payload.args.transition.id`), the rule body silently fails and doesn't match. In a deny-specific-condition policy with `default allow := true`, this is **correct behavior** — if the key doesn't exist, the request isn't the one being blocked, so it should be allowed. Only flag this as a bug if the policy uses `default allow := false` and the missing key would prevent an `allow` rule from firing when it should.

### Hardcoded IDs and values

Policies often contain hardcoded values like transition IDs, project keys, or tool names. These are **implementation details, not bugs** — they reflect the specific environment the policy targets. At most, suggest adding a comment documenting what the value represents, but do not flag them as issues.

## Common Pitfalls

- **Identifying the tool in egress policies:** For `tool_post_invoke`, the tool name is available in three places — `input.tool_metadata.name`, `input.resource.name` (with PARC), and `input.payload.name`. All three carry the same value. Prefer `input.tool_metadata.name` or `input.resource.name` for direction-agnostic policies; treat `input.payload.name` as ingress-canonical and verify with the dump-input technique before relying on it for non-tool egress hooks (`prompt_post_fetch`, `resource_post_fetch`).
- **Assuming fields are always present:** External APIs don't always return the same fields. For example, Jira may expose `emailAddress` for some users but not others depending on privacy settings. Always use `object.get(obj, key, default)` and consider fallback checks (e.g., matching on `displayName` when `emailAddress` is missing).
- **Forgetting the `default allow` declaration:** Without a default, `allow` is `undefined` when no rule matches, which OPA treats differently than `false`. Always include `default allow := false` (for deny policies) or `default allow := true` (for transform-only policies).
- **Direct key access on optional fields:** `input.payload.args.someField` will cause the rule to silently fail if `someField` doesn't exist. Use `object.get(input.payload.args, "someField", "")` instead.
- **Guessing tool names:** Tool names in `input.resource.name` (legacy alias `input.payload.name`) are prefixed with the MCP server name as configured on the gateway (e.g., `atlassian-jira-mcp-getjiraissue`, not just `atlassian-getjiraissue`). Examples in this skill use shortened names for readability, but real policies must match the exact name the gateway sends. Use the debug policy technique to confirm.
- **Case-sensitive tool name comparisons:** By default, compare tool names case-insensitively using `lower(input.resource.name) == "..."` (works for both ingress and egress). Tool names are strings configured on the gateway, and a case mismatch will silently cause the policy to not match — which is a hard bug to debug. Use case-sensitive comparisons only when the user has an explicit reason to do so.
- **Direct access on `subject.claims`:** `input.subject.claims.org_id` silently fails if the claim isn't present, making the entire rule body fail to match — easy to mistake for a different bug. Always use `object.get(input.subject.claims, "<claim>", "<default>")`. Choose the default carefully so a missing claim produces a clean deny (e.g., `""` for string compares, `[]` for `some x in ...`).
- **Assuming standard JWT claims are in `subject.claims`:** `aud`, `exp`, `iat`, `nbf`, `jti`, `azp`, `nonce`, and other validation-layer/OIDC claims are stripped before they reach the policy — Rego is not meant to be a parallel JWT validator. `iss` is the documented exception. See Identity (Subject and Claims) in the input schema reference for the full strip set.
- **Using `is_admin`, `teams`, or `user` from `subject.claims` for authorization:** These claims are stripped because they are ContextForge-internal RBAC plumbing minted by CF's own JWT issuer, not upstream IdP assertions. A policy that does `input.subject.claims.is_admin == true` is *always* false. For role-based authorization, use IdP-supplied claims like `groups`, `roles`, or namespaced custom claims.
- **Treating `input.subject.sub` as an email address:** For tokens issued by ContextForge itself, `sub` is the user's email. For external IdP tokens, `sub` is whatever the IdP put in the `sub` claim — typically an IdP-prefixed identifier like `google-apps|paul@dtwo.ai`, not a clean email. On **Microsoft Entra** tokens (v1 and v2) `sub` is worse still: a **pairwise pseudonym** that is opaque *and* differs across app registrations, so it is useless for correlating identity outside the single app the token was minted for — read `upn` / `unique_name` (v1) or `preferred_username` (v2) for the human identifier, or `oid` + `tid` for a cross-app durable key. If you need a stable user identifier, compare against the full `sub` value; if you need an email, prefer `input.subject.claims.email` (when the IdP emits it) and fall back to `sub` only when you've confirmed the IdP issues email-shaped subs.
- **Comparing `email` without checking `email_verified`:** `email` is provider-*claimed*, not provider-*verified*, unless the IdP also sends `email_verified: true`. A policy that authorizes on `input.subject.claims.email` alone can be spoofed by a token carrying an unverified `email`. Pair every identity comparison on `email` with `object.get(input.subject.claims, "email_verified", false) == true`, or key on a provider-asserted claim (`sub`, `upn`) instead. See **Asserted vs. verified claims** under Notes on common claims in the input schema reference.
- **Self-locking with an always-deny ingress policy:** Attaching a `default allow := false` policy (or one that denies broadly during debugging, like a dump-input policy) to a gateway will block *every* tool call on that gateway — including any Dtwo MCP management tools your client routes through it. **This only applies when the Dtwo MCP server itself is configured behind that gateway** (a common but not universal setup); if your Dtwo MCP server runs outside the gateway, calls to it bypass the gateway's policies and self-locking does not happen. When in doubt, check the gateway config: if `mcp_servers` includes a Dtwo entry that your client connects through, you are at risk.

  **Mitigation: management-tool passthrough.** Add a single `allow if` rule that exempts `dtwo-*` tools from the deny:

  ```rego
  # Management bypass — keep Dtwo MCP management tools usable while this policy is attached
  allow if {
      startswith(lower(input.resource.name), "dtwo-")
  }
  ```

  Place this near the top of your policy, before the deny conditions. If your gateway also fronts a different management surface, add similar passthroughs for that prefix. Recovery if you skip the bypass and lock yourself out: detach the policy in the Dtwo Hub (**Gateways** in the left sidebar, open the gateway, then its **Policies** tab), or via an MCP client that goes through a different gateway.
