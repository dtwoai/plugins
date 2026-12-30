# Dtwo plugin

Dtwo is the security control plane for agents. This plugin connects your AI client to your Dtwo account, so you can set up MCP gateways, control what agents can do through them with policies, and see what each policy decided, all from the conversation. It works in Antigravity, ChatGPT, Claude Code, Claude Cowork, Codex, Grok Bot and Grok Build (formerly Cursor).

You need a Dtwo account. The plugin acts only inside the Dtwo organization you sign in to, and its skills ask before deploying to a running gateway or deleting a policy.

## Things to ask

- Set up my first Dtwo gateway.
- Add the GitHub MCP server to my gateway.
- Block Slack messages that contain customer email addresses.
- Show the policy decisions from my gateway in the last hour.
- Write a guide my team can follow to connect to our gateway.

## First step: the setup skill

New to Dtwo? Ask for the Dtwo setup skill, or run `/dtwo:setup` in Claude Code. It walks you through standing up your first gateway end to end — creating it, choosing where it runs, configuring authentication, adding the MCP servers you want behind it, attaching starter policies, deploying, and printing ready-to-paste instructions for connecting Claude Code, Codex, Grok Build or Antigravity. It's conversational and confirms before anything goes live.

Already have a gateway and just want to make a change? Skip setup and ask directly — the skills below load on demand for focused edits.

## What's included

### MCP server

| Name   | Transport | Default URL                        |
| ------ | --------- | ---------------------------------- |
| `dtwo` | HTTP      | `https://mcp.us1.prod.dtwo.ai/mcp` |

This is Dtwo's management server, and the only server the plugin adds. Its tools include ones that create and configure gateways, publish, deploy and roll back their configuration, write, attach and delete policies, list and manage Vault entries (you enter secret values in the Dtwo Hub, never in the chat), and search gateway events. They act only inside the Dtwo organization you sign in to.

### Skills

| Skill                 | Use when                                                                               |
| --------------------- | -------------------------------------------------------------------------------------- |
| `setup`               | Guided first-time onboarding — `/dtwo:setup` in Claude Code; orchestrates the whole create → configure → deploy → connect journey. |
| `dtwo-gateway-config` | Editing gateway YAML, adding/removing MCP servers, publishing or rolling back configs. |
| `dtwo-gateway-policy` | Creating, attaching, publishing, deploying, or verifying policies and pipelines; managing markers (and the intent registry when those tools are enabled). |
| `dtwo-policy-rego`    | Authoring, modifying, explaining, or debugging Rego policy code for the Dtwo Gateway, including marker writer/reader policies.  |
| `dtwo-end-user-guide`  | Producing a short PDF to forward to your end users — what an existing gateway connects to, and how they set up their own AI client. |

The skills load each other on demand — most real tasks pull in two or three together. Each skill keeps its core steps in `SKILL.md` and reads the files in its `references/` folder when a step needs them.

## Your gateway and its tools

A gateway you create with this plugin is a separate MCP server, not part of the plugin. The setup skill shows you its address and the steps to add it to your AI client. You add it yourself: the plugin doesn't add it or edit your client's configuration unless you ask it to. The steps for most clients are also at https://docs.dtwo.ai/docs/connect-ai-clients.

Once you add it, your AI client can use the tools of the MCP servers you put behind the gateway. What those tools can do depends on the servers you chose:

- **Read data**, such as searching code and issues in GitHub or messages in Slack.
- **Change data**, such as opening an issue, sending a message, or updating or deleting a record, when the server offers tools for it.

They work with the access of the account or credential you set up for each server. Every call goes through your gateway, which runs your policies on the request before it reaches the server and on the response before it reaches your AI client, so a policy can block a call or redact what comes back. A gateway with no policies attached passes every call through.

To see the exact tools, ask your AI client to list them after you add the gateway. To take the access away, remove the gateway from your client.

## What the plugin runs and fetches

- It connects to the Dtwo management server above, with your Dtwo sign-in.
- When you add an MCP server to a gateway, it reads Dtwo's setup guides from `docs.dtwo.ai`.
- During setup, it marks the steps you finish as done in the Dtwo Hub, and tells you when it does.
- When you set up or change a policy, it may test it with real calls through your gateway, such as a search in GitHub. Depending on the tool, those calls can change data. The skills prefer tools that only read, and ask you before a test that could write, send or delete.
- When you ask for an end-user guide, it downloads the Dtwo logo from `www.dtwo.ai`, and product logos from `docs.dtwo.ai` if you want them. It then writes the guide to a file and uses the Chrome or Chromium already on your computer to turn it into a PDF.
- For a gateway you host yourself, it gives you the files and commands. You save the files and run the commands.

The plugin has no hooks or background processes, and it doesn't install software.

## Install

### Antigravity

Antigravity loads the same skills through `.antigravity-plugin/plugin.json`, with its own `mcp_config.json` connection. Install it from the CLI:

```bash
agy plugin install https://github.com/dtwoai/plugins/tree/main/dtwo
```

Then sign in. In the CLI, open `/plugin`, expand `dtwo` under **Installed** and choose **Sign in**. In the App, open **Plugins → Installed** and choose **Authenticate** next to `dtwo` under **MCP Servers**. Your browser opens to sign in to Dtwo. Antigravity identifies itself with its own client ID metadata document, so no client ID or secret is configured.

Sign-in works in the Antigravity App, the CLI and the IDE (2.6.0 or later). Remote Agents can't sign in to Dtwo.

To check the plugin before installing it, run `agy plugin validate dtwo` from a clone of this repository.

### ChatGPT

1. In ChatGPT, open **Plugins**, search for **Dtwo** and open it.
2. Click the **+** button to install the plugin.
3. Sign in with your Dtwo account when the browser opens. If you aren't asked during install, you'll be asked the first time you use the plugin.
4. Start a new chat so the skills are available.

### Claude Code

```
/plugin marketplace add dtwoai/plugins
/plugin install dtwo@dtwo
```

That's it. Restart your Claude Code session — the skills are auto-discovered and the `dtwo` MCP server is registered. On the first Dtwo tool call, your browser opens to complete the Auth0 OAuth flow.

### Claude Cowork

Install the plugin through Claude Desktop's plugin settings. The management MCP supports CIMD. If your organization uses a manually configured connector, its name must be `dtwo` so it matches the plugin's MCP server. Use `https://mcp.us1.prod.dtwo.ai/mcp` as the production endpoint.

### Codex

1. In a Codex CLI session, run `/plugins`, find **Dtwo** and install it.
2. Start a new session so the skills are available.
3. Ask Codex to connect to Dtwo, and complete the browser sign-in.

### Grok Build

Grok Build installs its own copy of this plugin from the repository's `cursor/` folder: the same skills, with a separate `mcp.json` connection. It uses a public static OAuth client ID; no client secret is included. These instructions cover the desktop app only.

In Grok Build, open **Customize** in the left sidebar and select **Plugins**. For a marketplace installation, choose **Browse Marketplace**, find Dtwo if it is available in your marketplace, select **Install**, and choose your user or project scope. If `dtwo` already appears under **Installed**, it is already installed.

For testing unpublished changes, use Grok Build's documented local installation below. A marketplace installation named `dtwo` takes precedence over this local copy, so uninstall that marketplace installation before testing the local adapter. On macOS or Linux, run these commands from a directory that does not already contain `dtwo-plugins`:

```bash
git clone https://github.com/dtwoai/plugins.git dtwo-plugins
mkdir -p ~/.cursor/plugins/local && test ! -e ~/.cursor/plugins/local/dtwo && cp -R dtwo-plugins/cursor ~/.cursor/plugins/local/dtwo
```

The copy command refuses to replace an existing installation. For an update, pull the repository, back up any local configuration changes, and replace the installed `dtwo` folder with the updated `cursor` folder. On Windows, clone or download the repository and copy its `cursor` folder into `%USERPROFILE%/.cursor/plugins/local/dtwo`.

1. Your team must allow local plugin imports. On managed accounts, an administrator controls **Allow Local Plugin Imports** in the Grok Build dashboard.
2. Run **Developer: Reload Window** from Grok Build's command palette.
3. Open **Customize → Plugins**, select your user scope, and check that `dtwo` appears under **Installed**. Local plugins load at user scope.
4. Select **MCPs** on the same Customize page. Find and enable the `dtwo` server, then complete browser sign-in.
5. Select **Skills** and check that the Dtwo skills are available.
6. In Agent chat, ask: **Use the Dtwo setup skill to help me set up my gateway.** Claude slash commands are not required.

Copy the directory rather than symlinking to a repository outside Grok Build's local plugins folder. A marketplace installation with the same name takes precedence over a local copy.

The bundled connection targets Dtwo's production management MCP. For another environment, update both the URL and `auth.CLIENT_ID` in the installed `mcp.json` using values from your Dtwo administrator. Do not use that management client ID for a gateway: use the gateway's connection instructions and its own client ID instead.

The static client's allowed redirect URI must include `http://localhost:8787/callback`. Grok Build chooses this fixed desktop callback; `oauth.callbackPort` does not apply. Do not add a client secret or rely on dynamic client registration. If sign-in fails, check the client ID and callback registration, then disconnect and reconnect the server.

See [Grok Build's plugin installation documentation](https://cursor.com/docs/plugins) and [static OAuth configuration](https://cursor.com/docs/mcp).

### Grok Bot

1. In a new chat, send: `Install the dtwo plugin from: https://github.com/dtwoai/plugins`
2. When Grok Bot asks whether to add the dtwo connector, say yes.
3. Open **Connected apps**, select the **dtwo** connector, click **Connect**, and sign in with your Dtwo account.

## Troubleshooting

- **Grok Build OAuth does not open a browser** — confirm the server is enabled and port `8787` is available, then reconnect in Customize.
- **Skills not appearing** — restart your Claude Code session after install. Skills are scanned on session start.

## Privacy and support

- Privacy policy: https://www.dtwo.ai/privacy
- Terms of service: https://www.dtwo.ai/terms
- Support: support@dtwo.ai or https://docs.dtwo.ai/support
