<!-- © 2026 Dtwo, Inc. -->

# Setup: Phase 4, authentication

### Phase 4 — Authentication

Authentication controls who may connect to the gateway.

**If a `standard` gateway has no URL yet**, only the Dtwo-managed option waits on it: that one binds to the gateway's own URL as the token audience, so there's no audience to bind to until the URL is set. Their own identity provider doesn't wait, because they supply the audience themselves: if the user already has a JWKS URL, issuer, audience, and algorithm, configure `mode: custom` now and the URL becomes a Phase 11 question instead of a Phase 4 one.

If neither is possible yet, tell the user authentication is parked, leave it un-configured, carry on with Phase 5, and come back here once they have the address. Be straight with them about what parked means, because nothing downstream will stop them: a config with no `gateway.authentication` block validates cleanly and deploys with client authentication off, so a gateway deployed in that state is open to anyone who can reach its URL. Phases 8 and 10 repeat this warning at the two points where it starts to matter.

**A `localHttp` or `hostedAws` gateway is already authenticated when it reaches this phase.** Dtwo assigns those URLs, so both types are created with the Dtwo-managed IdP already bound to that audience. Still ask the question, since the user should know which IdP their gateway is on and get the chance to change it, but describe it as confirming what's already set rather than as configuring auth from scratch. Choosing Dtwo-managed re-applies the same defaults, which is a no-op, and it's fine to say so. Choosing their own IdP moves the gateway off a working default onto one they have to maintain, so say that too and let them decide.

Both options below are available on **every** deployment type, self-hosted included, so ask the same question regardless of what the user picked in Phase 2. Don't apply the recommended default without asking. Show this table in your message before asking, for the same reason as Phase 2: it's the guaranteed way the user sees the descriptions, regardless of whether your host renders per-option descriptions on a multiple-choice widget:

| Auth method | Description |
|---|---|
| Dtwo-managed sign-in (recommended) | The Dtwo-managed Auth0 IdP validates incoming tokens with no IdP setup on your side. |
| Your own identity provider | Collect your JWKS URL, issuer, audience, and algorithm, and the gateway validates against your IdP instead. |

Then ask which one — still populate `AskUserQuestion` option descriptions from this table if your host supports it, but the table above is what actually guarantees the description is shown, not the widget field. Once they answer, call `dtwo-set-gateway-auth`: `mode: dtwo_default` for the recommended sign-in, or `mode: custom` for their own identity provider, collecting `jwt_algorithm`, `jwt_jwks_uri`, `jwt_issuer`, `jwt_audience`, and `sso_issuer` into `customFields`. All five are required when `mode: custom`, so gather them before calling rather than sending a partial block.

**On `mode: dtwo_default`.** This is the recommended default on every deployment type, `standard` included: the block binds to the gateway's own URL as the token audience, so a self-hosted gateway on the Dtwo-managed IdP needs no IdP setup either. If the call errors saying the gateway has no URL to bind to, the URL isn't set yet: either set it with `dtwo-update-gateway` and call this again, or leave authentication for later if the user still doesn't have the address.

**On `mode: custom`.** For anything beyond the five fields collected above, defer to the **dtwo-gateway-config** skill's authentication section (the `jwks_info` block) rather than duplicating schema docs here. Load that skill if the user needs the full picture. Two things to tell the user, because they're work on their side that the gateway can't do for them:

- **Register the gateway's OAuth callback with their IdP.** Sign-in returns to the gateway's callback URL (whatever `callbackUrl` was set to in Phase 3, or `<gateway-url-without-/mcp>/oauth/callback` if it was left at the default), and their IdP will refuse the flow until that exact URL is in its allowed redirect list. This is the most common reason a custom-IdP gateway comes up and then fails to authenticate.
- **`jwt_audience` should be the gateway's own URL**, unless they have a reason for it to differ. A mismatch here means tokens their IdP issues are rejected by the gateway. Check it against the `url` on `dtwo-get-gateway`, not against `dtwo-get-gateway-connection-info`: under `authMode: custom` that tool reads the audience back out of the saved config, so it echoes whatever was just written and can never disagree with it.
- **`sso_issuer` is normally the same value as `jwt_issuer`.** It's the issuer advertised to clients for OAuth discovery, while `jwt_issuer` is the one the gateway validates tokens against, so a different value means clients are sent to one authorization server while the gateway only accepts tokens from another. Offer the issuer they already gave as the answer, and ask before writing anything else.

You don't need to do anything for client discovery: supplying `sso_issuer` turns on RFC 9728 resource metadata automatically, which is what lets spec-compliant MCP clients find the IdP from the gateway URL alone.

**Show progress — checkpoint 2 of 6, do this now.** Redraw the list with **Create your gateway** and **Configure auth** both checked off. If authentication is parked waiting on a URL, leave **Configure auth** unchecked and say what it's waiting for. Still to come: Add MCP servers (Phase 5), Add policies (Phase 10), Connect AI client (Phase 11), Test policies (Phase 12).
