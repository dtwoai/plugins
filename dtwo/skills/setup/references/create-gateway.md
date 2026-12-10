<!-- © 2026 Dtwo, Inc. -->

# Setup: Phases 1 to 3, verify the connection and create the gateway

### Phase 1 — Verify the connection

Call `dtwo-list-gateways`.

- **First-call OAuth.** The very first `dtwo-*` call in a session triggers a browser OAuth flow. Tell the user plainly: "A browser window will open so you can sign in to Dtwo — complete that and I'll continue."
- **A failed first call is not a disconnected server.** The first call of a session is the one most likely to come back with an error, and none of the usual ones mean the plugin is unavailable: sign-in may not be finished yet, or the client may still be holding a session the server has since dropped (`Bad Request: No valid session ID provided`, or a bare 400 or 401). Say you're retrying and call the same tool again. A second attempt normally succeeds, because the client opens a fresh session on its own. Go to **Graceful degradation** only when no `dtwo-*` tool is in your tool list at all — check the fully-qualified `mcp__dtwo__…` form too, since that is how some clients name them. A tool that exists and returns an error is a connected server reporting a problem, not a missing one.
- **Never tell the user to switch AI clients.** This skill does the same work in every host it runs in, and nothing that fails here is fixed by moving to Claude Code, Claude Desktop, or anything else. When something really is unavailable, the fallback is the Hub's guided setup (see **Graceful degradation**), never a different client.
- **No gateways yet** → this is a genuine first-time setup. Continue to Phase 2.
- **Gateways already exist** → ask whether they want to (a) set up a brand-new gateway anyway, or (b) switch to managing an existing one. If (b), hand off to the companion skills (`dtwo-gateway-config` for config, `dtwo-gateway-policy` for policies) and stop here. If they aren't sure, briefly list the existing gateways by name and let them choose.

### Phase 2 — Choose a deployment type and name

Show this table in your message, unmodified, before asking anything — this is the guaranteed way the user actually sees the descriptions, regardless of whether your host renders per-option descriptions on a multiple-choice widget:

| Deployment type | Description |
|---|---|
| Dtwo hosted | Dtwo runs the gateway for you in the cloud. Zero local infrastructure. |
| Local | Runs on your machine via Docker, serving plain HTTP on port 80. This is not meant for production. |
| Self-hosted | You self-host on your own infrastructure over HTTPS. Most control, most setup. |

Map the user's choice to `deploymentType`: Dtwo hosted → `hostedAws`, Local → `localHttp`, Self-hosted → `standard`. You'll pass this value to `dtwo-create-gateway` in Phase 3.

Say that the deployment type can't be changed after the gateway is created, since this is the one choice in the whole setup that a later session can't revise: switching means creating a new gateway. Everything else here (auth, MCP servers, policies, the URL on a self-hosted gateway) can be changed later.

Self-hosted is the one type where Dtwo can't work out the gateway's address for itself, so a self-hosted gateway needs the public HTTPS URL clients will call. If that's what the user picks, mention it now rather than surprising them with the question later. They can give it in Phase 3 if they know it, or leave it blank and come back once DNS, a load balancer, or a certificate is in place: Dtwo-managed sign-in and the connection step are the only parts that wait on it.

Then ask which they want:

- If your host supports `AskUserQuestion`, still populate each option's `description` field verbatim from the table (some hosts do render it, and it costs nothing to include), but never rely on it alone — the table above is what actually guarantees the user sees the description. Match this shape exactly; labels and descriptions come verbatim from the table above:

  ```json
  {
    "questions": [{
      "question": "Which deployment type do you want?",
      "header": "Deployment",
      "multiSelect": false,
      "options": [
        { "label": "Dtwo hosted", "description": "Dtwo runs the gateway for you in the cloud. Zero local infrastructure." },
        { "label": "Local", "description": "Runs on your machine via Docker, serving plain HTTP on port 80. This is not meant for production use." },
        { "label": "Self-hosted", "description": "You self-host on your own infrastructure over HTTPS. Most control, most setup." }
      ]
    }]
  }
  ```

- If `AskUserQuestion` isn't available at all, just ask in plain language which one they want — the table above already carries the descriptions, so there's no need to repeat them in the question itself.

Then ask for a **gateway name** (short and memorable). Optionally ask for tags.

### Phase 3 — Create the gateway

Call `dtwo-create-gateway` with `{ name, tags?, deploymentType }`. Capture the returned `uid` — you'll carry it through every later phase.

- For **hostedAws**, creation also queues AWS provisioning; note that so the user knows something is happening in the background.
- **Hosted-already-exists guardrail.** If `deploymentType: hostedAws` fails because a hosted gateway already exists, the error names the existing one. Tell the user plainly and offer three options: (a) reuse the existing hosted gateway (switch to managing it via the companion skills, or continue this flow against its `uid`), (b) create a `localHttp` or `standard` gateway instead, or (c) confirm they really do want an additional hosted gateway, in which case re-run `dtwo-create-gateway` with `allowAdditionalHosted: true`. Re-run with their choice.

- **Hosted not enabled for this organization.** Creation can also fail with a message about an `orgName` being required for a hosted gateway in AWS. That means the organization isn't set up for Dtwo-hosted gateways yet, not that anything is wrong with the request. Say so plainly, tell the user to contact Dtwo to have it enabled, and offer a `localHttp` or `standard` gateway meanwhile.

**Set the gateway URL (`standard` only).** A `standard` gateway is created with no URL and no authentication, because its address is something only the user knows. Ask for the public URL MCP clients will call, then set it with `dtwo-update-gateway` `{ uid, url }`.

Leaving it blank is a normal way through this setup, not a mistake to argue the user out of. Someone still standing up DNS, a load balancer, or a TLS certificate may not have the address for hours or days, and everything else (MCP servers, policies, the rest of the config) can be built out meanwhile. If they don't have it yet, say what's waiting on it and move on: the URL is the token audience the Dtwo-managed identity provider binds to, so that option can't be configured without it, and Phase 11 has no endpoint to hand a client. Their own identity provider can still be configured now, since they supply the audience themselves. Tell them they can pick this setup back up any time, or set the address themselves in the Hub: **Gateways** in the left sidebar, then their gateway, then the **Gateway URL** field in the **Authentication** panel at the top of the **Configuration** tab. Either way, authentication is the step to return to once it's set.

When they do have the URL, say what shape it takes, with an example: `https://gateway.example.com/mcp`. What the platform accepts:

- **HTTPS**, absolute, including the scheme. Plain `http` is only allowed for loopback addresses.
- **No query string, fragment, or embedded credentials.** The URL is compared exactly when a token is validated, so anything that varies per request can't be part of it.
- It has to be the address clients actually reach, not an internal or container-local one. Everything downstream (the audience, the OAuth callback, the instructions in Phase 11) is derived from it.

Three errors are worth recognizing so you can explain them rather than just relaying them:

- **URL rejected as invalid** → the message names the reason (missing scheme, a query string, and so on). Ask for a corrected URL and call again.
- **URL already registered with the identity provider** → another gateway is using it. Ask for a different one.
- **Changing a URL that authentication is already bound to** → this isn't an error, but tell the user before doing it. The URL is the token audience, so changing it on a gateway already on the Dtwo-managed IdP re-registers its identity-provider API, and tokens minted for the old URL stop working: everyone reconnects. Setting a URL for the first time has no such cost.
- **`url` rejected as an unknown input** → the connected Dtwo environment predates self-hosted URL support on the MCP surface. Don't try to work around it. Tell the user their gateway needs its **Gateway URL** field filled in from the Hub: **Gateways** in the left sidebar, then their gateway, then the field of that name in the **Authentication** panel at the top of the **Configuration** tab. Continue from Phase 4 once they confirm it's saved.

**Callback URL.** Sign-in returns to `<gateway-url-without-/mcp>/oauth/callback` by default, so `https://gateway.example.com/mcp` gives `https://gateway.example.com/oauth/callback`. Self-hosted deployments often don't land there: a proxy, an ingress, or a separate auth host in front of the gateway can all put the redirect somewhere else, so expect this to differ more often than not. Ask the user where their OAuth redirect terminates, offer the default as the answer when it's right, and pass `callbackUrl` when it isn't.

**Show progress — checkpoint 1 of 6, do this now.** Redraw the six-step list with only **Create your gateway** checked off. Five more checkpoints still need their own redraw later: Configure auth (Phase 4), Add MCP servers (Phase 5), Add policies (Phase 10), Connect AI client (Phase 11), Test policies (Phase 12) — don't stop doing this after this first one.
