<!-- © 2026 Dtwo, Inc. -->

# MCP server entries: fields, authentication types, example and setup guides

### MCP Servers Section

Each server requires `name` and `url`. Optional fields: `description`, `transport_type`, `refresh_interval_seconds`, `visibility`, `owner_email`, and `authentication`.

- `transport_type` — accepted values are `streamablehttp`, `sse`, and `http`. **When generating new configs, always use `streamablehttp`** (one word). The parser also accepts `streamable_http` and normalizes it to `streamablehttp` when writing the file back out, so you may see either form in existing configs.
- `refresh_interval_seconds` — supported but should not normally be set; rely on the gateway default unless the user has a specific reason to override.

Supported authentication types:

| Type | Required Fields |
|------|----------------|
| `bearer` | `token` |
| `basic` | `username`, `password` |
| `authheaders` | `headers` (array of `{key, value}`) |
| `query_param` | `param_key`, `param_value` |
| `oauth` | `grant_type`, `scopes`, plus either `issuer` (for DCR) or `client_id` + `client_secret` + `token_url`. Optional: `authorization_url`, `redirect_uri`, `pkce_enabled`, `extra_authorize_params`, `scope_param_name`, `scope_separator`, `token_response_path`, `token_lifetime_seconds`, `oauth_quirks` |
| `cert` | `ca_cert` (PEM) |

**Secret-typed fields** (any field with `secret: true` in the schema: `token`, `password`, `client_secret`, `authheaders.headers[].value`, `query_param.param_value`) must never carry inferred or literal credentials. Put a Vault reference there instead, as described in Secrets and the Vault (`references/vault-secrets.md`).

### MCP Server Example

```yaml
mcp_servers:
  - name: slack-mcp
    url: https://mcp.slack.com/mcp
    transport_type: streamablehttp
    authentication:
      type: oauth
      grant_type: authorization_code
      client_id: "your-client-id"     # not a secret; use the app's real client ID
      client_secret: <<SLACK_CLIENT_SECRET>>   # Vault reference; the user enters the value in the Hub
      authorization_url: https://slack.com/oauth/v2/authorize
      token_url: https://slack.com/api/oauth.v2.access
      redirect_uri: https://localhost/oauth/callback
      scopes:
        - search:read
        - channels:history
        - chat:write
```

### Setup guides for specific servers

The Dtwo docs have a setup guide for many MCP servers. Each one covers the vendor-side setup (an OAuth app or API key, and the gateway's callback URL registered with the vendor) and gives a ready-made `mcp_servers` entry. When the user asks to add a server, look for its guide before writing the entry:

1. Fetch `https://docs.dtwo.ai/llms.txt`. It lists every guide as a Markdown link with a one-line description, for example `[Configure the HubSpot MCP Server](https://docs.dtwo.ai/docs/mcp-server-hubspot.md)`. Match the server or vendor the user named against the titles and descriptions; a product can sit under its vendor's guide, as Jira does under Atlassian. If more than one guide could fit, ask which. Use only links the list contains, and never build a guide URL from a server's name.
2. If there's a guide, fetch its `.md` link. Take `url`, `transport_type`, the authentication type, `scopes`, and the OAuth endpoints from the YAML entry in it. If it offers more than one route (OAuth or a token, a hosted server or a self-hosted one), ask which the user wants.
3. Give the user the guide's web page, which is the same link without `.md`, for the vendor-side steps. The rest of the guide (pasting the entry into the Hub, deploying) is what you do here with the tools, so point them at the vendor section only.
4. Where the guide says to register the gateway's OAuth callback URL, give the user the real value so they don't have to look it up: `callbackUrl` from `dtwo-get-gateway`, or `<gateway-url-without-/mcp>/oauth/callback` when that's empty. Use the same value for `redirect_uri`. A self-hosted gateway with no URL yet has no callback to register, so that step waits until its URL is set.

The guides are written for someone pasting YAML into the Hub, so their placeholders are not config values, and the rules in this skill win where they differ:

- A client secret, API key, or token (`"<CLIENT_SECRET>"`, `"<ACCESS_TOKEN>"` and the like) becomes a Vault reference that is the whole field value, such as `client_secret: <<HUBSPOT_CLIENT_SECRET>>`. The user enters the value through the Hub link (see Secrets and the Vault in `references/vault-secrets.md`), never in the chat.
- A client ID isn't secret, so ask the user for it once they've created the app. Never save a draft with any of the guide's `<…>` placeholders left in it: they deploy as literal text.
- Validate before saving, as always. If the validator rejects a field the guide uses, the validator is right; fix the entry and tell the user what changed.

**No guide for the server.** Say so, give the user the guide for any MCP server, `https://docs.dtwo.ai/docs/mcp-server-custom`, which covers the vendor-side checks and how to tell which authentication type applies, and carry on with the URL, transport, and authentication they give you.

**You can't fetch web pages.** Don't guess a guide's address. Give the user the guide index, `https://docs.dtwo.ai/docs/mcp-servers`, so they can open the one for their server, and carry on with the details they give you.
