<!-- © 2026 Dtwo, Inc. -->

# End-to-end example: a Slack DM content filter

## End-to-End Example

This section walks through one complete request — from natural-language prompt to a pinned, deployed policy — using a Slack DM content filter as the example. It stitches the abstract sections (Tool Discovery, Policy Workflow, Pipeline Attachment, Deploying, Verification) into one correct assembly.

**User request:** "Create a policy that blocks DMs to John in Slack when the message contains sensitive information."

This example gates on tool name + payload content rather than identity, so the workflow's claims-fetch step is skipped (per Tool Discovery → Finding Identity Claims). For an identity-aware request like "block DMs to John from non-admin users", you'd insert a `dtwo-list-claims` call before step 1.

### 1. Resolve the gateway
Call `dtwo-list-gateways`. If the user hasn't named one and multiple exist, ask. Record the UID.

### 2. Inspect current pipeline state
Call `dtwo-get-gateway-pipelines` for that UID. This tells you whether new steps append cleanly, or risk colliding with existing transforms / deny policies.

### 3. Discover the tool name and arguments
Call `dtwo-get-gateway-config`. Read `mcp_servers[].name` — the server name prefixes policy tool names. For Slack, the send tool is typically `slack-mcp-slack-send-message` with args `{channel_id, message, thread_ts, ...}`. Do not guess; confirm from the config.

### 4. Look up resource IDs the policy depends on
For "DMs to John", you need John's Slack user ID (DMs use user IDs as `channel_id`). Use `slack-search-users` or equivalent. Capture the ID, and note the assumption that DM = user ID.

### 5. Hand off Rego authoring to `dtwo-policy-rego`
Before the handoff, search the catalog (Policy Workflow → Checking the Catalog First): `dtwo-list-catalog-policies` with `apps` set to the Slack value from `dtwo-get-catalog-policy-filters`, then again by direction alone. Suppose it returns a general "block sensitive content in Slack messages" policy. Tell the user it exists and that it covers every recipient, not only John, and ask whether to import it or write the narrower rule. Here the user wants the narrower rule, so authoring goes ahead.

Invoke `Skill("dtwo-policy-rego")` (or your host's equivalent) with the exact tool name, channel ID, and the sensitive-content patterns agreed with the user. It returns a fenced Rego block.

### 6. Validate before creating
Call `dtwo-validate-policy-rego` with the Rego and its `packageName`. If validation fails, loop back to step 5 — do *not* create a broken policy.

### 7. Create the policy
Call `dtwo-add-policy` with `name`, `description`, `policy`, `packageName`, `direction`. Capture the returned `uid`. The draft is stored but not live.

Use the Policy Description Format template for `description`. For this example (Intent is required; Implementation is omitted because the Rego is self-explanatory):

```markdown
## Intent
Prevent secrets and PII from leaking to John via Slack DMs.

## Description
Requested by the security team after an oncall near-miss. Revisit
if a tenant-wide egress DLP policy ships — this may be redundant then.
```

### 8. Attach as a draft
Call `dtwo-set-gateway-pipelines` with the new step, **omitting `policyVersion`** so the draft is used. Preserve existing steps — do not overwrite them.

```json
{
  "ingressSteps": [
    { "policyUid": "<existing>", "evalNamespace": "...", "policyVersion": 1 },
    { "policyUid": "<new>",      "evalNamespace": "slack.ingress.no_sensitive_to_john" }
  ]
}
```

### 9. Confirm with the user, then deploy
Deployment is the first live-state change. State it plainly and wait for confirmation before calling `dtwo-deploy-gateway`. Capture the task UID. This example is a policy-only deploy, so no gateway restart and no MCP client disconnect is expected — see the *Deploying* section for the policy vs configuration distinction.

### 10. Poll until complete
Loop on `dtwo-get-deployment` until `status: "completed"`. For this policy-only deploy, polling should be uneventful — no 502s, no reconnect. If you ever do see a `502 Bad Gateway` or `"MCP server is not connected"` during a poll, the deploy probably also pulled in a pending gateway-config change; handle as described in *Deploying*.

### 11. Verify the attachment landed
Call `dtwo-get-gateway-pipelines` again. Confirm the new step is at the expected index with the intended `policyVersion` (undefined for draft).

### 12. Test both sides
These are real calls to the system behind the gateway, so prefer a tool that only reads. If the guarded tool could write, send or delete, say what each call would do and ask the user before making it. The allow case really does it, and so does a deny case the policy fails to block.

Invoke the guarded tool two ways:
- **Deny case** — sensitive content. Expect an OPA denial error. Proves enforcement works.
- **Allow case** — benign content. Expect success. Proves the policy is not over-blocking.

If the deny case fails silently (the request goes through), check that the deploy completed and that the step is on the version you edited: a step pinned to `1` ignores draft edits. After that, use a debug policy to confirm the tool name and argument keys the rule matches on, per the debugging guidance in the companion `dtwo-policy-rego` instructions.

### 13. Ask before publishing
Once both tests pass, **ask the user whether to publish**. They may want to tweak the Rego, add more test cases, or stabilize the draft in a later session before cutting a version — publishing is not reversible without a new version. If confirmed, call `dtwo-publish-policy` with a clear publish message (what the policy does + what was verified).

### 14. Re-pin the pipeline to v1 and redeploy (with confirmation)
After publishing, call `dtwo-set-gateway-pipelines` again with `policyVersion: 1` on the new step. Confirm the redeploy with the user before calling `dtwo-deploy-gateway`; poll as in step 10.

**Do not skip step 14.** Leaving the attachment on the draft does not take effect immediately, but the current draft state will be bundled into the *next* deploy of that gateway, whoever triggers it and whatever the reason. A later `dtwo-update-policy` edit — even an experimental one — will then go live on a deploy that was meant for an unrelated change. Pinning to a published version freezes runtime behavior against future draft edits.
