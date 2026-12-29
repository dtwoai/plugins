<!-- © 2026 Dtwo, Inc. -->

# Setup: Phases 11 and 12, connect the AI client and test the policies

### Phase 11 — Connect

Call `dtwo-get-gateway-connection-info` `{ uid }` and render ready-to-paste connection instructions from the returned `mcpUrl`, `authMode`, `clientId`, and `callbackPort`. This works on every deployment type, self-hosted included: a `standard` gateway reports the same connection details as any other once it has a URL.

**What comes back is your working material, not a report to read out.** Name a URL, client id, audience, or issuer only where the user has to put it somewhere themselves, and never to say that one isn't needed: "no client id required" only puzzles someone who never knew a client id existed. A user who asked you to connect the gateway for them wants to hear that it's connected.

Read `authMode` before writing the instructions, because it decides what you can promise:

- **`dtwo`**: the Dtwo-managed IdP. Sign-in needs nothing from the user beyond completing the browser flow. Use `clientId` where the client below asks for one.
- **`custom`**: the user's own IdP. `mcpUrl`, `audience`, `issuer`, and `jwksUri` come back; `clientId` does not, and its absence is correct rather than a failure. Say that sign-in goes through their own IdP. If they're connecting the client themselves, name the returned issuer too, so they can see which one the gateway will accept, and where a client below wants a client id, tell them to use the one they registered with their IdP.
- **`none`**: authentication is off, so `mcpUrl` is all there is. Say plainly that anyone who can reach the URL can use the gateway, in case that isn't what they intended, and offer to go back to Phase 4 and configure it, which on a `standard` gateway means setting the URL first. It's a live gateway at this point, so treat this as the thing to fix rather than a footnote on the connection instructions.
- **`unknown`**: the saved config couldn't be read, usually a YAML problem. Don't guess at connection instructions. Send the user back to the config (hand off to **dtwo-gateway-config**) and come back to this phase after it validates.

Use a kebab-case token for `<name>` (derive it from the gateway name; the Dtwo Hub falls back to `dtwo-gateway` when a gateway has no usable name). Pass `<clientId>` wherever a client below takes one and the tool returned it: clients that carry a Client ID Metadata Document (Claude's own surfaces, Claude Code, Codex, and Antigravity) identify themselves and connect from `mcpUrl` alone, while other clients such as Grok Build (formerly Cursor) need it spelled out. Never pass the returned `clientId` to a CIMD client: Codex's `--oauth-client-id` and Antigravity's `oauth` block are only for a `custom` gateway, with the client id the user registered with their own IdP. `callbackPort` comes back only for a `custom` gateway: it is the loopback port to register as a redirect URI with their IdP, for a client that signs in with that IdP's client id and lets you choose its callback port. It must not override Grok Build desktop’s fixed `http://localhost:8787/callback` redirect or Antigravity's fixed `https://antigravity.google/oauth-callback`.

Dtwo keeps a guide for each AI client at `https://docs.dtwo.ai/docs/connect-ai-clients`, including clients this phase leaves out. When the user connects a client themselves, give them that link and tell them to open their client's guide and follow the tab for how the gateway signs people in: **Dtwo authentication** for `dtwo`, and **Microsoft Entra ID** or **Okta** for a `custom` gateway on one of those. Leave the link out when the client is Antigravity, which has no guide there, when `mcpUrl` starts with `http://`, when `authMode` is `none`, or when a `custom` gateway uses another identity provider: the guides cover only those three sign-in types over HTTPS. In all of these cases, use the instructions below instead. For a Microsoft 365 Copilot user on a `dtwo` gateway, skip the link too and tell them Copilot signs in only through Entra ID or Okta, so it can't connect to this gateway as configured.

The instructions below are the quick path for the client you're running in.

Choose instructions for the current AI client, then use its available shell or file-editing tools:

**Running in Claude Code with shell access.** Offer to register the gateway as an MCP server directly by running `claude mcp add` for the user. Confirm first, and confirm the server `<name>` (the kebab-case token described above). If they'd rather run it themselves, hand them the command filled in and let them: this one edits their client config, so it's theirs to run if they want it that way. Either way the command is:

```bash
claude mcp add --transport http \
  '<name>' '<mcpUrl>'
```

After it succeeds, tell the user the server is registered, that the OAuth flow completes in the browser on first use, and that they may need a new or reloaded session before the server shows up. Name the server, and leave the connection parameters out: the command already carried the URL, no client id was needed, and listing either turns a finished job back into homework. Mention that other client options (the `.mcp.json` form, or Grok Build) are available if they want to connect a different client, and show those only if they ask.

**Running in Codex with shell access.** The same, with `codex mcp add`. Confirm first, and confirm the server `<name>`:

```bash
codex mcp add '<name>' --url '<mcpUrl>'
```

For a `custom` gateway, append `--oauth-client-id '<client id from their IdP>'`. Sign-in starts in the browser; if it doesn't, run `codex mcp login '<name>'`. Then tell the user the server is registered and name it, leaving the connection parameters out.

**Running in Antigravity with shell access.** The same, with `agy mcp add`, for a gateway whose `authMode` is `dtwo` or `none`. Confirm first, and confirm the server `<name>`:

```bash
agy mcp add '<name>' '<mcpUrl>'
```

If `agy` isn't on the path, or the gateway is `custom`, use the Antigravity configuration entry below instead. Then tell the user the server is registered and name it, leaving the connection parameters out. Unless `authMode` is `none`, have them sign in as Phase 12 describes.

**Other hosts (including Grok Build), or no shell access.** Use the current host’s connection option below. If you can edit its configuration, offer to merge the entry after confirmation; otherwise present its copyable instructions. Show other client options only on request.

Claude Desktop (Cowork), through the connector settings UI — walk them through the click path since there's no config file to hand them. **Skip this option for a `localHttp` gateway:** the connector is added through Anthropic's own UI, which takes an HTTPS URL it can route to, and a local gateway serves plain HTTP on the user's own machine. Offer Claude Code or Grok Build there instead.

1. In Claude Desktop, open **Settings** and go to **Connectors**. Select **Add custom connector** (the exact wording varies slightly by version, so look for "Add connector" or similar under Connectors settings if that path doesn't match).
2. Name the connector `<name>` (the kebab-case token described above).
3. Set the server URL to `<mcpUrl>`.
4. Select **Connect**, and complete the OAuth sign-in in the browser when prompted.
5. Start a new chat and switch `<name>` on in the connectors menu. Don't leave this step out: a connector that's added but left off is never called, and it's the step people miss most often.
6. Ask Claude what tools it has. The gateway's tools should be in the list.

Claude Code, a CLI add plus an `.mcp.json` snippet (for a `custom` gateway, append `--client-id '<client id from their IdP>' --callback-port '<callbackPort>'` to the command):

```bash
claude mcp add --transport http \
  '<name>' '<mcpUrl>'
```

```json
{
  "mcpServers": {
    "<name>": {
      "type": "http",
      "url": "<mcpUrl>"
    }
  }
}
```

Codex, a CLI add (append `--oauth-client-id '<client id from their IdP>'` only for a `custom` gateway), then `codex mcp login '<name>'` if sign-in doesn't start:

```bash
codex mcp add '<name>' --url '<mcpUrl>'
```

Grok Build, an HTTP MCP server entry in `~/.cursor/mcp.json` (or a project-local `.cursor/mcp.json`) that carries the static client id under `auth.CLIENT_ID`:

```json
{
  "mcpServers": {
    "<name>": {
      "url": "<mcpUrl>",
      "auth": {
        "CLIENT_ID": "<clientId>"
      }
    }
  }
}
```

Antigravity, an entry in `~/.gemini/config/mcp_config.json`, which the App, the CLI and the IDE share (or `.agents/mcp_config.json` in a project, for the CLI and the IDE). Keep every other server in the file:

```json
{
  "mcpServers": {
    "<name>": {
      "serverUrl": "<mcpUrl>"
    }
  }
}
```

For a `custom` gateway only, add `"oauth": { "clientId": "<client id from their IdP>" }` to that entry, and have the user allow `https://antigravity.google/oauth-callback` as a redirect URI on that client in their IdP. If their IdP also requires a client secret, put the entry in `~/.gemini/config/mcp_config.json`, never in a project's `.agents/mcp_config.json`, which can end up committed. The user adds the secret there themselves as `clientSecret` in the same block; never ask for it in the chat. Sign-in works in the App, the CLI, and the IDE from version 2.6.0. Antigravity's Remote Agents can't sign in to a `dtwo` gateway.

**If `authMode` is `none`, omit Grok Build's `auth` object entirely.** If authentication is enabled but `clientId` is absent, a CIMD connection (Claude, Claude Code, Codex, Antigravity) can still proceed. Grok Build needs a registered public client ID: for Dtwo-managed authentication, ask the Dtwo administrator to configure the tenant's gateway client application; for a custom IdP, ask for its registered client ID. Stop Grok Build's connection step until it is available. Never substitute the management plugin's client ID or attempt DCR.

**If the call errors because the gateway has no URL**, don't present partial instructions. Two causes, with different fixes:

- **A `standard` gateway with no URL yet.** Ask whether they have the address now. If they do, set it with `dtwo-update-gateway` `{ uid, url }`, configure authentication (Phase 4), and come back here. If they don't, say what's left to do and leave the connection step for a later session — nothing changes here on its own.
- **A `hostedAws` gateway still provisioning.** Dtwo assigns the URL when provisioning finishes, so this one is a genuine wait. Check `dtwo-get-gateway`, and re-run `dtwo-get-gateway-connection-info` once it completes.

Wait for the user to actually confirm the connection is registered before doing the following — don't assume it's done just because you presented the instructions, especially on the Claude Desktop / manual-config paths where you have no way to verify it yourself:

**Record the step.** Once they've confirmed, call `dtwo-record-setup-progress` `{ steps: ["connectClient"] }`. Nothing on the platform can see a client being registered, so the Dtwo Hub would otherwise still ask them to confirm it by hand. Don't mention the call; if it fails, carry on with setup and don't raise it (see **Graceful degradation**).

**Show progress — checkpoint 5 of 6, do this now.** Redraw the list with every step checked off except **Test policies**. One checkpoint left, at Phase 12.

Then move on to Phase 12 — setup isn't finished until the user has authenticated to the gateway and seen a policy do its job.

### Phase 12 — Authenticate and test the policies

**Authenticate to the gateway MCP.** If `authMode` is `none`, there is no sign-in: skip to the policy test once a tool call through the gateway works. Otherwise, in Claude Code, offer both routes:

- The direct route: just ask the agent to use the new server (e.g. "authenticate to `<name>`" or "list the tools on `<name>`") — the first call triggers the OAuth flow in the browser.
- The manual route: run `/mcp`, select the newly added gateway server in the list, and choose **Authenticate**. If the server doesn't show up in the list, run `/reload-plugins` and check `/mcp` again.

In Grok Build, enable the gateway server in Customize and complete its browser sign-in; verify a tool call before continuing. In the Antigravity CLI, run `/mcp`, select the server and choose **Authenticate**; in the App, choose **Authenticate** next to the server under **MCP Servers**. If the browser shows a code, the user pastes it into Antigravity, never into the chat. Verify a tool call before continuing. In other clients without those commands (e.g. Claude Desktop), the first use of the connector triggers the auth flow in the browser instead.

**If that first sign-in fails, clear the server's authentication and try once more.** In Claude Code that's `/mcp`, select the server, and choose **Clear authentication** (wording varies a little by version); other clients have an equivalent under the connector's own settings, sometimes as disconnecting and reconnecting it. Then authenticate again.

Try this before digging into the config, because it's quick and it's a common cause: clients cache OAuth state per server, including what they discovered from the gateway URL, and a stale entry can outlive the gateway it came from. It matters most for a user who has used Dtwo before and is setting up again, where the cached state can belong to an older gateway at a different URL. It's worth one attempt even on a first-ever setup, since a server added, removed, and re-added under the same name can leave the same residue.

If a clear-and-retry doesn't fix it, stop guessing and check the two things that actually decide sign-in: that `dtwo-get-gateway-connection-info` reports the `authMode` you expect and an `mcpUrl` matching what the client is pointed at, and that the gateway's latest deploy carried the authentication config (an auth change saved but never deployed is the other common cause). On a custom IdP, add the callback-registration check from Phase 4.

**Test the attached policies.** Pick one of the policies attached in Phase 7 and trigger the behavior it governs *through* the gateway, using one of the MCP servers added in Phase 5. Show the user the gateway's actual response verbatim — not just your summary of it — so they see the enforcement with their own eyes, then add your own one-line confirmation on top:

- For a **redaction/transform policy**, make a call whose result would contain the redacted data. Quote the relevant part of the response back exactly as the gateway returned it (including markers like `[REDACTED]`), then confirm in your own words that the sensitive data came back transformed. Example: with an email-redaction policy attached, use one of the added MCP servers in a way that would return email addresses (say, searching a docs or repository server for maintainer contact info), show the returned text with the redaction marker in place, and confirm the addresses were removed.
- For a **blocking/deny policy**, attempt the call the policy blocks and show the gateway's deny message verbatim, then confirm that's the policy doing its job.

Don't paraphrase or describe the redaction/deny output in place of showing it — the point of this phase is for the user to see the gateway actually intercept the call, not just take your word for it.

If the user skipped policies in Phase 6, skip the test, and remind them the gateway is currently a pass-through — nothing is enforced until a policy is attached. Don't stop there without a closing moment — still finish with a short setup-complete close, just without a policy test to point to.

**Record the closing steps.** Call `dtwo-record-setup-progress` once with every step that actually happened, so the Dtwo Hub reflects the setup you just ran instead of asking the user to confirm it again:

- `testPolicies`, only if the policy test above ran and the gateway's own response showed the policy firing. Leave it out if policies were skipped in Phase 6 or the test didn't happen; a skipped test is a genuinely unfinished step, and the Hub should keep offering it.
- `plugin`, only if you're running as the installed Dtwo plugin (including Claude Code, Grok Build and Antigravity). Leave it out if you got here another way, such as the Dtwo MCP server connected on its own in a chat surface.

So a full run through the installed plugin sends `{ steps: ["testPolicies", "plugin"] }`. Same as Phase 11: don't narrate the call, and if it fails, finish setup normally without raising it.

**Show progress — checkpoint 6 of 6, final one.** If the policy test ran, redraw the list with all six steps checked off. If the test was skipped, redraw it with **Test policies** left unchecked (or marked "skipped") and the other five checked. Either way, say something short marking setup as complete, because a skipped test doesn't mean setup isn't done. Then give the close below.

Close by pointing them to the Getting Started guide, `https://docs.dtwo.ai/docs/getting-started`, for what comes after a first gateway: signing in to Dtwo and the gateway through their own identity provider, connecting more MCP servers, and rolling the gateway out to their organization. Then tell them they can keep managing config and policies from here with the companion skills (`dtwo-gateway-config`, `dtwo-gateway-policy`, `dtwo-policy-rego`).
