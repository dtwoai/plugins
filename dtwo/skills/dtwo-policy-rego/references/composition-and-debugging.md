<!-- © 2026 Dtwo, Inc. -->

# Policy composition and debugging

## Policy Composition

Multiple policies are composed on the gateway through an **aggregator policy** that references each step policy by its package path. Understanding this aggregation is critical — package path mismatches are a common source of blanket denies.

### How It Works

Each step policy (e.g., `ingress_step_0.rego`) declares its own package and evaluates `allow`, `reasons`, and `transform` independently. An aggregator policy (e.g., `ingress_policy.rego`) combines them:

```rego
package dtwo.ingress

default allow := false

# Both step policies must allow for the request to proceed
allow if {
    data.jira.ingress.readonly.allow
    data.jira.ingress.hr_search.allow
}

# Collect transforms from each step policy
transform := data.jira.ingress.readonly.transform
transform := data.jira.ingress.hr_search.transform

# Collect reasons from each step policy
reasons contains reason if {
    some reason in data.jira.ingress.readonly.reasons
}

reasons contains reason if {
    some reason in data.jira.ingress.hr_search.reasons
}
```

### Key Rules

- The `data.<package-path>.allow` reference must **exactly match** the step policy's `package` declaration. If the step policy declares `package jira.ingress.readonly` but the aggregator references `data.jira.readonly.allow`, the value is `undefined` and the aggregator's `default allow := false` takes effect — denying everything.
- When the aggregator ANDs multiple step policies (`allow if { policy_a.allow; policy_b.allow }`), **all** must evaluate to `true`. If any step policy's package path is wrong, its `allow` is `undefined`, and the AND fails.
- Transform-only step policies should use `default allow := true` so they don't block requests when their transform doesn't apply.

## Debugging Policies

When a policy isn't behaving as expected, use these techniques to inspect what the gateway is actually sending to OPA.

### Finding the Correct Tool Name

Tool names appear in `input.resource.name` (PARC; the legacy alias `input.payload.name` carries the same value) and are constructed as `<server-name>-<tool-name>`, where `<server-name>` is the name given to the MCP server when it was configured on the gateway. For example, if an Atlassian MCP server is named `atlassian-jira-mcp` on the gateway, its `getjiraissue` tool appears as `atlassian-jira-mcp-getjiraissue`. A Slack server named `slack-mcp` would have tools like `slack-mcp-slack-send-message`.

The client may display a different name (e.g., `mcp__dtwo__atlassian-jira-mcp-getjiraissue` in Claude Code) — the gateway prefix is stripped, but the server name prefix is preserved.

> Note: this is the gateway-to-OPA name (what `input.resource.name` contains inside a Rego policy), **not** the MCP client invocation name you call as a tool. The latter is covered in the companion `dtwo-gateway-config` and `dtwo-gateway-policy` instructions.

**Do not guess tool names.** The server name is configured by the gateway admin and is not standardized. Use a debug policy to discover the exact name the gateway passes, or follow the tool-discovery guidance in the companion `dtwo-gateway-policy` instructions to discover tool names and argument schemas via the Dtwo MCP server when available.

### Debug Policy: Dump Tool Name and Arguments

Temporarily add rules that force a deny and include the full input in the reason. This lets you see the exact tool name and argument keys/values:

```rego
# --- TEMPORARY DEBUG RULES — remove after debugging ---
allow := false if {
    true
}

reasons contains sprintf("Debug - name: %s, args: %v", [input.resource.name, input.payload.args]) if {
    true
}
# --- END DEBUG RULES ---
```

This blocks all tool calls and returns the tool name and arguments in the denial message. (`input.resource.name` is the PARC field; the legacy alias `input.payload.name` holds the same value if you see it in older policies. Arguments stay at `input.payload.args`.)

To inspect **identity** (the `subject` block and the JWT-derived claims), add:

```rego
reasons contains sprintf("Debug - user: %s, subject.sub: %s, claims: %v", [
    object.get(input, "user", "<not set>"),
    object.get(object.get(input, "subject", {}), "sub", "<not set>"),
    object.get(object.get(input, "subject", {}), "claims", "<not set>"),
]) if { true }
```

Use this to confirm what specific claim *values* are present in `input.subject.claims` for the current caller. To enumerate just the *names* the tenant has observed (across all callers, without attaching a policy), prefer `dtwo-list-claims` from the Dtwo MCP server — tenant-wide by default, optionally scoped with `gatewayUid`.

> **Self-lock warning.** An always-deny dump policy blocks **every** call on that gateway — including the `dtwo-*` management tools if your client routes through it — so you can lock yourself out. Attach it to a gateway you are *not* managing through, or be ready to detach it in the Dtwo Hub (**Gateways** in the left sidebar, open the gateway, then its **Policies** tab). Full mechanism and the management-bypass pattern: see Common Pitfalls → "Self-locking with an always-deny ingress policy".

To scope the debug to a specific tool pattern (e.g., only Atlassian tools):

```rego
# --- TEMPORARY DEBUG RULES — remove after debugging ---
allow := false if {
    startswith(lower(input.resource.name), "atlassian-")
}

reasons contains sprintf("Debug - name: %s, args: %v", [input.resource.name, input.payload.args]) if {
    startswith(lower(input.resource.name), "atlassian-")
}
# --- END DEBUG RULES ---
```

For **egress** policies the tool output is in `input.payload.text`; the tool name is still `input.resource.name` (PARC populates it on egress too — the legacy `input.tool_metadata.name` holds the same value):

```rego
# --- TEMPORARY EGRESS DEBUG RULES — remove after debugging ---
allow := false if {
    true
}

reasons contains sprintf("Debug - tool: %s, text: %v", [input.resource.name, input.payload.text]) if {
    true
}
# --- END EGRESS DEBUG RULES ---
```

### Diagnosing Blanket Denies

If all tool calls are being denied (including tools on unrelated MCP servers), the most common causes are:

1. **Syntax errors in any `.rego` file:** A Rego compilation error in one file can cause the entire policy bundle to fail to load, causing the gateway to fall back to a default deny. Check for incomplete rules (e.g., `reasons contains sprintf()` with no arguments or body).

2. **Package path mismatch:** If the ingress/egress aggregator policy references a package path that doesn't match the step policy's `package` declaration, the aggregator can't find the step policy's `allow` value. With `default allow := false` in the aggregator, this results in a blanket deny. Verify the `package` declaration in each step policy matches the `data.<path>.allow` reference in the aggregator.

3. **Empty `.rego` files:** OPA fails with `rego_parse_error: empty module` if a `.rego` file has no content.

4. **OPA stuck on a failed compilation after deployment:** During deployment, the gateway writes policy files by first deleting all existing files (`rm -f *`) and then writing new ones sequentially. OPA's file watcher may pick up intermediate states during this process — empty files, stale files before deletion, or partially written files — and fail to compile. Even after all files are correctly in place, OPA may remain stuck on the failed compilation and never successfully reload. **Fix:** Restart OPA after deployment (e.g., `pm2 restart opa`) to force a clean load of the current files.

5. **Transient log errors during deployment are expected:** Errors like `rego_parse_error: empty module` or `multiple default rules` in OPA logs during a deployment are typically transient — they reflect OPA's file watcher reacting to intermediate file states, not actual policy problems. Compare the error timestamps against the deployment time. If the errors only appear during the deployment window and the files on disk are correct afterward, an OPA restart resolves the issue.

### Debugging Checklist

1. **Verify tool names:** Use the debug policy above to confirm `input.resource.name`
2. **Verify argument keys:** Check the exact keys in `input.payload.args` (e.g., `issueIdOrKey` vs `issueKey`)
3. **Check compilation:** Ensure every `.rego` file has valid syntax and a `package` declaration
4. **Check package paths:** Ensure step policy packages match the aggregator's `data.*` references
5. **Test incrementally:** Start with a permissive policy (`default allow := true`) and add deny rules one at a time
