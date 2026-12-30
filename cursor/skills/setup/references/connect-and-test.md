<!-- © 2026 Dtwo, Inc. -->

# Setup: Phases 11 and 12, connect the AI client and test the policies

### Phase 11 — Connect

Call `dtwo-get-gateway-connection-info` `{ uid }` and render ready-to-paste connection instructions from the returned `mcpUrl`, `authMode`, `clientId`, and `callbackPort`. This works on every deployment type, self-hosted included: a `standard` gateway reports the same connection details as any other once it has a URL.

**What comes back is your working material, not a report to read out.** Name a URL, client id, audience, or issuer only where the user has to put it somewhere themselves, and never to say that one isn't needed: "no client id required" only puzzles someone who never knew a client id existed.

Read `authMode` before writing the instructions, because it decides what you can promise:

- **`dtwo`**: the Dtwo-managed IdP. Sign-in needs nothing from the user beyond completing the browser flow. Use `clientId` where the client below asks for one.
- **`custom`**: the user's own IdP. `mcpUrl`, `audience`, `issuer`, and `jwksUri` come back; `clientId` does not, and its absence is correct rather than a failure. Say that sign-in goes through their own IdP. Name the returned issuer too, so they can see which one the gateway will accept, and where a client below wants a client id, tell them to use the one they registered with their IdP.
- **`none`**: authentication is off, so `mcpUrl` is all there is. Say plainly that anyone who can reach the URL can use the gateway, in case that isn't what they intended, and offer to go back to Phase 4 and configure it, which on a `standard` gateway means setting the URL first. It's a live gateway at this point, so treat this as the thing to fix rather than a footnote on the connection instructions.
- **`unknown`**: the saved config couldn't be read, usually a YAML problem. Don't guess at connection instructions. Send the user back to the config (hand off to **dtwo-gateway-config**) and come back to this phase after it validates.

Use a kebab-case token for `<name>` (derive it from the gateway name; the Dtwo Hub falls back to `dtwo-gateway` when a gateway has no usable name). Pass `<clientId>` wherever a client below takes one and the tool returned it: clients that carry a Client ID Metadata Document (Claude's own surfaces, Claude Code, Codex, and Antigravity) identify themselves and connect from `mcpUrl` alone, while other clients such as Grok Build (formerly Cursor) need it spelled out. Never pass the returned `clientId` to a CIMD client: Codex's and Antigravity's `oauth` settings are only for a `custom` gateway, with the client id the user registered with their own IdP. `callbackPort` comes back only for a `custom` gateway: it is the loopback port to register with their IdP for Claude Code. Codex uses the port and redirect URI registered for Codex instead, covered in its steps below. It must not override Grok Build desktop’s fixed `http://localhost:8787/callback` redirect or Antigravity's fixed `https://antigravity.google/oauth-callback`.

Dtwo keeps a guide for each AI client at `https://docs.dtwo.ai/docs/connect-ai-clients`, including clients this phase leaves out. Give the user that link along with the steps below, and tell them to open their client's guide and follow the tab for how the gateway signs people in: **Dtwo authentication** for `dtwo`, and **Microsoft Entra ID** or **Okta** for a `custom` gateway on one of those. Leave the link out when `mcpUrl` starts with `http://`, when `authMode` is `none`, or when a `custom` gateway uses another identity provider: the guides cover only those three sign-in types over HTTPS. In all of these cases, give only the steps below. For a Microsoft 365 Copilot user on a `dtwo` gateway, skip the link too and tell them Copilot signs in only through Entra ID or Okta, so it can't connect to this gateway as configured.

**The user adds the gateway themselves.** It's a server outside this plugin, with its own tools, so adding it is the user's step in every client. Show them the address and the steps, and let them do it. Don't offer to run the add command or edit their client's MCP configuration, even where you have a shell or file tools. Do it only if the user asks you to, in their own words, after you've shown them the address and the steps. Agreeing to continue with setup is not that request. When they do ask, add only this gateway, with the name and address you showed them, keep every other server in the file, and tell them what you changed.

Before the steps, say in a sentence or two what connecting brings in: the tools of the MCP servers they put behind the gateway in Phase 5 (name them), which can read and change data in those systems with the access the user gave them, within the policies attached to the gateway.

Then give the steps for the client you're running in, with the name and address filled in. Say that steps for other clients are available, and show those only if they ask. Tell them they may need a new or reloaded session before the server shows up, that sign-in happens in the browser (unless `authMode` is `none`), and to let you know once it's added.

Claude Desktop (Cowork), through the connector settings UI — walk them through the click path since there's no config file to hand them. **Skip this option for a `localHttp` gateway:** the connector is added through Anthropic's own UI, which takes an HTTPS URL it can route to, and a local gateway serves plain HTTP on the user's own machine. Offer Claude Code or Grok Build there instead.

1. In Claude Desktop, open **Settings** and go to **Connectors**. Select **Add custom connector** (the exact wording varies slightly by version, so look for "Add connector" or similar under Connectors settings if that path doesn't match).
2. Name the connector `<name>` (the kebab-case token described above).
3. Set the server URL to `<mcpUrl>`. For a `custom` gateway only, also choose **Use your own OAuth client** (or open **Advanced settings**, depending on the version) and enter the client id registered with their IdP, which has to allow `https://claude.ai/api/mcp/auth_callback` as a redirect URI.
4. Select **Connect**, and complete the OAuth sign-in in the browser when prompted.
5. Start a new chat and switch `<name>` on in the connectors menu. Don't leave this step out: a connector that's added but left off is never called, and it's the step people miss most often.
6. Ask Claude what tools it has. The gateway's tools should be in the list.

Claude Code, a command the user runs in their own terminal, or the `.mcp.json` entry if they prefer a file (for a `custom` gateway, append `--client-id '<client id from their IdP>' --callback-port '<callbackPort>'` to the command):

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

For a `custom` gateway, the file entry also needs `"oauth": { "clientId": "<client id from their IdP>", "callbackPort": <callbackPort> }` next to `url`, with the port as a number.

Codex, a command the user runs in their own terminal, for a gateway whose `authMode` is `dtwo` or `none`:

```bash
codex mcp add '<name>' --url '<mcpUrl>'
```

For a `custom` gateway, they add this to `~/.codex/config.toml` instead, keeping everything else in the file:

```toml
[mcp_servers.<name>]
url = "<mcpUrl>"

[mcp_servers.<name>.oauth]
client_id = "<client id from their IdP>"
callback_port = <port>
```

`<port>` is the port in the redirect URI registered for Codex with their IdP, `33419` if they followed Dtwo's guide. That redirect URI is `http://127.0.0.1:<port>/callback/<callback id>`, not plain `/callback`: Codex derives the id from the gateway URL, so each gateway needs its own redirect URI on the client. To find it, the user runs this in their own terminal, which prints a sign-in address without changing their configuration:

```bash
codex mcp login dtwo-gateway --no-browser -c mcp_servers.dtwo-gateway.url='<mcpUrl>' -c mcp_servers.dtwo-gateway.oauth.client_id=placeholder -c mcp_servers.dtwo-gateway.oauth.callback_port=33419
```

The callback id is what follows `callback%2F` in that address, up to the next `&`. They stop the command with Ctrl+C and add the full redirect URI to the client in their IdP before signing in.

In either case, if sign-in doesn't start, they run `codex mcp login '<name>'`.

Grok Build, an HTTP MCP server entry the user adds to `~/.cursor/mcp.json` (or a project-local `.cursor/mcp.json`) that carries the static client id under `auth.CLIENT_ID`. Tell them to keep every other server in the file:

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

Antigravity, a command the user runs in their own terminal, for a gateway whose `authMode` is `dtwo` or `none`:

```bash
agy mcp add '<name>' '<mcpUrl>'
```

For a `custom` gateway, or if they don't have `agy`, they add this entry to `~/.gemini/config/mcp_config.json` instead, which the App, the CLI and the IDE share (or to `.agents/mcp_config.json` in a project, for the CLI and the IDE). Tell them to keep every other server in the file:

```json
{
  "mcpServers": {
    "<name>": {
      "serverUrl": "<mcpUrl>"
    }
  }
}
```

For a `custom` gateway only, the entry also needs `"oauth": { "clientId": "<client id from their IdP>" }`, and the user has to allow `https://antigravity.google/oauth-callback` as a redirect URI on that client in their IdP. If their IdP also requires a client secret, put the entry in `~/.gemini/config/mcp_config.json`, never in a project's `.agents/mcp_config.json`, which can end up committed. The user adds the secret there themselves as `clientSecret` in the same block; never ask for it in the chat. Sign-in works in the App, the CLI, and the IDE from version 2.6.0. Antigravity's Remote Agents can't sign in to a `dtwo` gateway.

**If `authMode` is `none`, omit Grok Build's `auth` object entirely.** If authentication is enabled but `clientId` is absent, a CIMD connection (Claude, Claude Code, Codex, Antigravity) can still proceed. Grok Build needs a registered public client ID: for Dtwo-managed authentication, ask the Dtwo administrator to configure the tenant's gateway client application; for a custom IdP, ask for its registered client ID. Stop Grok Build's connection step until it is available. Never substitute the management plugin's client ID or attempt DCR.

**If the call errors because the gateway has no URL**, don't present partial instructions. Two causes, with different fixes:

- **A `standard` gateway with no URL yet.** Ask whether they have the address now. If they do, set it with `dtwo-update-gateway` `{ uid, url }`, configure authentication (Phase 4), and come back here. If they don't, say what's left to do and leave the connection step for a later session — nothing changes here on its own.
- **A `hostedAws` gateway still provisioning.** Dtwo assigns the URL when provisioning finishes, so this one is a genuine wait. Check `dtwo-get-gateway`, and re-run `dtwo-get-gateway-connection-info` once it completes.

Wait for the user to confirm they've added the gateway before doing the following. Don't assume it's done because you gave them the steps:

**Record the step.** Once they've confirmed, call `dtwo-record-setup-progress` `{ steps: ["connectClient"] }`. Nothing on the platform can see a client being registered, so the Dtwo Hub would otherwise still ask them to confirm it by hand. Tell the user in a few words that you're marking this step done in the Dtwo Hub. If it fails, say the Hub may still list the step, and carry on with setup (see **Graceful degradation**).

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

**Test the attached policies.** This makes a real call to a system behind the gateway, so prefer a tool that only reads. If the only way to test the policy is a tool that could write, send or delete, say what the call would do and ask the user before making it, even when you expect the policy to block it. Pick one of the policies attached in Phase 7 and trigger the behavior it governs *through* the gateway, using one of the MCP servers added in Phase 5. Show the user the gateway's actual response verbatim — not just your summary of it — so they see the enforcement with their own eyes, then add your own one-line confirmation on top:

- For a **redaction/transform policy**, make a call whose result would contain the redacted data. Quote the relevant part of the response back exactly as the gateway returned it (including markers like `[REDACTED]`), then confirm in your own words that the sensitive data came back transformed. Example: with an email-redaction policy attached, use one of the added MCP servers in a way that would return email addresses (say, searching a docs or repository server for maintainer contact info), show the returned text with the redaction marker in place, and confirm the addresses were removed.
- For a **blocking/deny policy**, attempt the call the policy blocks and show the gateway's deny message verbatim, then confirm that's the policy doing its job.

Don't paraphrase or describe the redaction/deny output in place of showing it — the point of this phase is for the user to see the gateway actually intercept the call, not just take your word for it.

If the user skipped policies in Phase 6, skip the test, and remind them the gateway is currently a pass-through — nothing is enforced until a policy is attached. Don't stop there without a closing moment — still finish with a short setup-complete close, just without a policy test to point to.

**Record the closing steps.** Call `dtwo-record-setup-progress` once with every step that actually happened, so the Dtwo Hub reflects the setup you just ran instead of asking the user to confirm it again:

- `testPolicies`, only if the policy test above ran and the gateway's own response showed the policy firing. Leave it out if policies were skipped in Phase 6 or the test didn't happen; a skipped test is a genuinely unfinished step, and the Hub should keep offering it.
- `plugin`, only if you're running as the installed Dtwo plugin (including Claude Code, Grok Build and Antigravity). Leave it out if you got here another way, such as the Dtwo MCP server connected on its own in a chat surface.

So a full run through the installed plugin sends `{ steps: ["testPolicies", "plugin"] }`. Same as Phase 11: tell the user you're marking these steps done in the Dtwo Hub, and if it fails, say the Hub may still list them and finish setup normally.

**Show progress — checkpoint 6 of 6, final one.** If the policy test ran, redraw the list with all six steps checked off. If the test was skipped, redraw it with **Test policies** left unchecked (or marked "skipped") and the other five checked. Either way, say something short marking setup as complete, because a skipped test doesn't mean setup isn't done. Then give the close below.

Close by pointing them to the Getting Started guide, `https://docs.dtwo.ai/docs/getting-started`, for what comes after a first gateway: signing in to Dtwo and the gateway through their own identity provider, connecting more MCP servers, and rolling the gateway out to their organization. Then tell them they can keep managing config and policies from here with the companion skills (`dtwo-gateway-config`, `dtwo-gateway-policy`, `dtwo-policy-rego`).
