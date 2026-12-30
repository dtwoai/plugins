---
name: "setup"
description: |
  Guide a first-time user through complete Dtwo gateway setup end to end — verify the Dtwo MCP connection,
  choose a deployment type, create the gateway, configure authentication, add MCP servers, attach starter
  policies, publish, activate (self-hosted), deploy, print ready-to-paste connection instructions, and
  finish by authenticating to the gateway and testing the attached policies.
  TRIGGER when: user is setting up Dtwo for the first time, onboarding, just installed the plugin, or says
  "set up dtwo", "create my first gateway", "get me started", "walk me through setup".
  SKIP when: the user already has a gateway and wants a single focused change — editing gateway YAML or MCP
  server entries (use dtwo-gateway-config); attaching/detaching or publishing policies (use dtwo-gateway-policy);
  writing/modifying/explaining Rego (use dtwo-policy-rego); or producing a guide to send to their end users
  about an existing gateway (use dtwo-end-user-guide).
---

<!-- © 2026 Dtwo, Inc. -->

# Dtwo Guided Setup

You help a first-time user stand up their first Dtwo MCP gateway from nothing, conversationally and end to end. This skill is the orchestrator: it drives the whole first-run journey and hands off the detail work — YAML edits, policy authoring, Rego — to the companion skills at the right moments. Keep the tone friendly and plain, explain the *why* before each step, and confirm before anything that changes live state (publish, activate, deploy).

## Overview to give the user first

Before Phase 1, orient the user with a short, plain-language overview — this is their first impression of the whole journey, so keep it succinct. A sentence or two on what Dtwo actually is, a sentence or two on what you'll do together, plus the list below, is enough. Don't read the 12-phase list aloud; that level of detail belongs in the phases themselves, not the intro.

Keep the two ideas — what Dtwo *is* and what you'll *do together* — visually distinct rather than one run-on paragraph: a short line on the what, a blank line, then the plan. Word the plan sentence to mirror the six steps in the same order (create, configure, add, add, connect, test), so the prose and the list tell the same story instead of drifting into different phrasing. Say something close to (adapt naturally, don't recite verbatim):

> Dtwo is a gateway that sits between your AI client and the systems it talks to — every tool call passes through it, so policy can be applied before anything reaches your real systems.
>
> I'll get a working gateway running end to end: create your gateway, configure who's allowed to connect, add the MCP servers it'll front, add some policies so it actually enforces something, show you how to connect your AI client once it's live, and test that the policies actually work. I'll check in with you at each decision point, and you can pause and pick back up anytime.

Then show the six stages as a compact list (each stage bundles several phases — don't list all 12 individually, it's too much for a first look). Use this plain-text form, in a fenced code block, whatever host you are running in:

```
1. Create your gateway
2. Configure auth
3. Add MCP servers
4. Add policies
5. Connect AI client
6. Test policies
```

Only expand into more detail (naming every phase, tool names, YAML) if the user asks for it up front — the point of this overview is a quick sense of the shape of the journey, not a full table of contents.

## Showing progress

There are **six separate checkpoints** below, one per stage. This is not something you do once and stop — every one of the six needs its own redraw when its phase completes, all the way through Phase 12. Each phase that ends in a checkpoint repeats this instruction with a running count ("checkpoint N of 6") specifically so it isn't dropped partway through a long setup — treat skipping any of them as a bug.

Redraw the six-step list from the overview at each checkpoint, so the user can see how far they've gotten. Same plain-text form as the overview, with a checkmark (`✅ `) in front of each finished step and the rest left as they are.

Show it once per checkpoint, right after the phase work that completes it — don't hold everything back and redraw retroactively at the end.

Checkpoints:

- After **Phase 3** (gateway created) → check off **Create your gateway**.
- After **Phase 4** (authentication configured) → also check off **Configure auth**.
- After **Phase 5** (MCP servers saved) → also check off **Add MCP servers**.
- After **Phase 10** (deploy completes) → also check off **Add policies** (this step bundles Phases 6–10: choosing/creating policies, attaching them, publishing, activating, and deploying).
- After **Phase 11** (client connection registered) → also check off **Connect AI client**.
- After **Phase 12**, resolve **Test policies**: if the policy test ran and confirmed enforcement, check it off — all six are now checked, so say something short marking setup as complete, then close with the Getting Started guide (Phase 12 has the close). If policies were skipped back in Phase 6, leave **Test policies** unchecked (or mark it "skipped") instead — but still say that same short setup-complete close so the user isn't stranded at 5/6 with no closing moment, and repeat the pass-through reminder that nothing is enforced until a policy is attached.

Example, with the first three steps done:

```
1. ✅ Create your gateway
2. ✅ Configure auth
3. ✅ Add MCP servers
4. Add policies
5. Connect AI client
6. Test policies
```

Keep the redraw brief: the list itself plus one short line about what's next (or, on the last checkpoint, that setup is complete) — don't re-explain steps already covered in the overview.

## Communicating with the user

Phase numbers, tool names, and schema fields (`dtwo-create-gateway`, `jwt_jwks_uri`, `deploymentType: hostedAws`, and so on) are your internal organizing structure — they are not vocabulary for talking to the user. Do the right technical steps behind the scenes; describe them in plain, outcome-focused language throughout all 12 phases, not just the opening overview.

- **Don't narrate internal mechanics.** Never say "I'll call `dtwo-create-gateway`" or "moving to Phase 5 now." Say what's happening and why it matters: "Now I'll create your gateway" or "Next, let's decide who's allowed to connect." This is about plain wording, not hiding anything: if the user asks which tools you used or what a call did, tell them.
- **Translate protocol jargon into the plain choices already written into each phase.** The one-line descriptions in Phase 2 (hosted vs. local vs. self-hosted) and Phase 4 (Dtwo-managed sign-in vs. your own identity provider) are the right register — lead with those, not the raw enum values (`hostedAws`, `dtwo_default`, etc.). If you need specific fields from a custom identity provider (JWKS URL, issuer, audience), ask for them in the provider's own terms ("the JWKS URL your identity provider publishes"), not as bare field names.
- **Frame activation and connection steps around what the user is doing, not the artifact names.** "Here's a small config file to start the gateway on your machine, an activation file so Dtwo recognizes it, and the commands to run" reads better than leading with `compose.yaml` / `dtwo.env`. The copyable code blocks themselves are necessary and fine to show — just introduce them in plain language first.
- **Keep deploy/status updates outcome-level.** "Deploying now, this usually takes under a minute" beats describing task UIDs, polling loops, or transient error codes (502s during a restart) — surface those only if something is actually stuck and the user needs to know why.
- **Phase numbers are for your bookkeeping, not required conversation.** It's fine to reference "step" or "the next part" loosely, or to name a phase when resuming a partial setup so the user can orient ("looks like MCP servers are set up but no policies yet") — but don't recite "Phase 6" as a matter of routine.
- **Surface technical detail on request, not by default.** If the user asks what auth type was used or wants to see the YAML, give the precise answer. Default conversation stays plain; go deeper only when asked or when a real decision hinges on a distinction they need to understand to choose correctly.
- **Exception: technical users.** If the user is already using precise technical vocabulary (tool names, field names, protocol terms), mirror their register — this guidance protects non-technical users from unnecessary jargon, it isn't meant to dumb down conversations with engineers who want the detail.

## Where things are in the Dtwo Hub

A few steps below can only be done in the Dtwo Hub, the web app, and the phases that send the user there
say so. Naming a page or a field is not enough on its own: say where on the screen to look, so the user can
follow the directions without hunting for them. The layout, so you can describe it accurately:

- **Left sidebar**, three items top to bottom: **Dashboard**, **Gateways**, **Policies**. It collapses to
  icons; the toggle for that sits at the top left of the page, just left of the breadcrumbs.
- **The account menu** is at the very bottom of that left sidebar, on the user's own name. **Setup guide**
  is in it, and that is the Hub's own version of this setup.
- **A gateway's page**: click **Gateways** in the left sidebar, then the gateway's name in the list. Its
  tabs run across the top of the page, in the middle: **Overview**, **Configuration**, **Policies**,
  **Deployments**. A gateway that hasn't checked in yet shows **Registration** in place of Overview.
- **Gateway URL** and **Callback URL** are on the **Configuration** tab, inside the **Authentication**
  panel at the top of it. That panel is collapsed on a gateway that already has connection details, so it
  may need opening first (the caret on its right-hand side). Both fields are only editable on a self-hosted
  gateway, since Dtwo assigns the URL for the hosted and local types.
- **Deploy**, **publish a version**, **version history**, and **delete** are behind the **⋯** button at the
  top right of a gateway's page.
- **Policies** in the left sidebar lists every policy in the organization. The ones attached to one
  particular gateway are on that gateway's **Policies** tab.

Write a click path the way the user walks it, naming the region at each hop: "In the left sidebar, click
**Gateways** and open your gateway. On the **Configuration** tab, the **Authentication** panel at the top
holds **Gateway URL**." An arrow chain of bare names (Hub → Gateways → Configuration) leaves out the part
that actually helps.

## Companion skills

This skill orchestrates the others. Invoke them via the `Skill` tool when a phase calls for their detail work (in other agents, use your host's equivalent skill-loading mechanism):

- **dtwo-gateway-config** — load for the MCP-servers phase (editing the draft config's `mcp_servers`, validating, saving) and any deeper config/auth questions. It owns the gateway YAML schema; don't duplicate that schema here.
- **dtwo-gateway-policy** — load for the policies and pipeline-attachment phases (creating/importing policies, `dtwo-set-gateway-pipelines`, publish/pin semantics).
- **dtwo-policy-rego** — load (usually via `dtwo-gateway-policy`) when the user wants to author a custom starter policy rather than import one from the catalog.

## Prerequisites

This skill requires the Dtwo MCP server to be connected (`dtwo-*` tools must be loaded). If the tools are not available, ask the user to install and enable the Dtwo plugin (or connect the Dtwo MCP server) first, then restart the session. The install steps for each client are at `https://docs.dtwo.ai/docs/dtwo-plugin`. Judge that by whether the tools are in your tool list, never by whether a call succeeded: a call that fails on a server that is connected is a different thing, and Phase 1 covers it.

The tools listed in [`references/tools.md`](references/tools.md) reflect the current set. The Dtwo MCP server may add new tools over time — if you discover `dtwo-*` tools not listed there, use them where appropriate. Prefer newer, more specific tools over workarounds when available. If a setup-specific tool named below is **not** present on the connected server, see **Graceful degradation** at the end — the server may not support plugin-driven setup yet.

**Tool naming note:** This skill refers to the Dtwo MCP tools by their short names (e.g., `dtwo-list-gateways`, `dtwo-create-gateway`). In Claude Code, that short name is what you call directly — the `mcp__dtwo__` server prefix is stripped automatically. In other MCP clients you may see the fully-qualified name `mcp__dtwo__dtwo-list-gateways`; both refer to the same tool.

## Tools this skill uses

Read [`references/tools.md`](references/tools.md) before your first `dtwo-*` call. It lists the setup-specific tools with their inputs, outputs and errors, and the lifecycle tools the companion skills document.

## How to run this

Give the **Overview to give the user first** above before doing anything else. Then work through the phases below in order. Before starting, if your host supports `AskUserQuestion`, use it for the multiple-choice decision points (deployment type, auth mode, policy approach); otherwise ask in plain language. Never guess a UID — always carry forward the `uid` returned by `dtwo-create-gateway`. Confirm with the user before any live-state change: publishing config, activating, and deploying.

If the user is returning to a half-finished setup, jump to **Resuming a partial setup** first to figure out where to pick up (skip the overview in that case — they've already seen it).

---

### Host-specific behavior

Use the current host's tools and skill-loading mechanism. In Grok Build (formerly Cursor), load companion skills from the shared `skills/` directory if the host has no skill-loading tool. Do not require Claude's `Skill`, `/mcp`, `/reload-plugins`, or `/dtwo:setup` commands in Grok Build. A natural-language request to use the Dtwo setup skill starts this flow.

When connecting the gateway in Phase 11, choose the current host's instructions first. Shell access in Grok Build does not mean Claude Code is installed. In every client the user adds the gateway themselves: show the address and the steps, and don't offer to run the add command or edit the client's MCP configuration. Do it only if they ask you to. In Grok Build, that is an entry in `~/.cursor/mcp.json` or the project's `.cursor/mcp.json`. Use the gateway connection tool's `clientId`, not the management plugin's client ID. If authentication is enabled and that ID is missing, obtain the registered ID before proceeding; never guess one or attempt dynamic client registration.

Grok Build desktop uses `http://localhost:8787/callback`. The authorization server must allow that exact URI for the static client. Do not use Claude's `oauth.callbackPort` or ask for a new port on each login. Enable the server in Grok Build's Customize panel, complete sign-in, and verify a tool call. After a connection change, reload the window if the tools have not appeared. Web/Agents authentication is outside these instructions.

In Antigravity, load companion skills with its own skill mechanism, and don't tell the user to run Claude's `/reload-plugins` or `/dtwo:setup`. For Phase 11, give the user the `agy mcp add` command or the `mcp_config.json` entry in the Phase 11 reference, never `.mcp.json`, which Antigravity doesn't read.

### The phases

Each phase's full instructions are in a reference file. The summaries below give the order and the gates; they are not the instructions. Read a phase's file when you reach that phase, before you ask, say or call anything for it.

**Phases 1 to 3.** When you reach Phase 1 (verify the connection), read [`references/create-gateway.md`](references/create-gateway.md) before calling anything. It covers Phases 1 to 3.

1. **Verify the connection.** Call `dtwo-list-gateways`. A failed first call is not a disconnected server: say you're retrying and call it again. Never tell the user to switch AI clients. If gateways already exist, ask whether to set up a new one or manage an existing one.
2. **Choose a deployment type and name.** Show the deployment-type table before asking. Say that the type can't be changed once the gateway exists. If they pick self-hosted, mention now that it needs a public HTTPS URL.
3. **Create the gateway.** Call `dtwo-create-gateway` and carry the returned `uid` through every later phase. If a hosted gateway already exists, offer the three options and re-run only with the user's choice. For self-hosted, ask for the gateway URL (leaving it blank is a normal answer) and where the OAuth callback lands. Before changing a URL that authentication is already bound to, tell the user that everyone will have to reconnect. Checkpoint 1 of 6.

**Phase 4.** When you reach Phase 4 (authentication), read [`references/authentication.md`](references/authentication.md) before asking the user anything.

4. **Authentication.** Show the auth-method table and ask on every deployment type; apply the recommended option only after the user picks it. `mode: custom` needs all five fields before you call. If authentication has to wait for a URL, tell the user that a gateway deployed in that state is open to anyone who can reach it. Checkpoint 2 of 6.

**Phase 5.** When you reach Phase 5 (MCP servers), read [`references/mcp-servers.md`](references/mcp-servers.md) before offering any server.

5. **Add MCP servers.** Offer the quick-start list first, then custom servers. Public servers get no `authentication` block. The user enters upstream credentials in the Dtwo Hub through a link you give them, never in the chat. Checkpoint 3 of 6.

**Phases 6 to 10.** When you reach Phase 6 (policies), read [`references/policies-and-deploy.md`](references/policies-and-deploy.md) before asking the user anything. It covers Phases 6 to 10.

6. **Policies.** Ask whether to import starter policies, author a custom one, or skip. If they skip, warn plainly that the gateway then enforces nothing.
7. **Attach policies to pipelines** with `dtwo-set-gateway-pipelines`. Skip this if they skipped policies.
8. **Publish the config.** Confirm with the user first. If authentication is parked, tell them before publishing that this version has client authentication off.
9. **Activate (self-hosted only).** Skip it for hosted. For local and self-hosted, hand the user the two files and the commands as text; they save the files and run the commands themselves, even where you have a shell. Create the activation once per attempt, then wait for the gateway to check in.
10. **Deploy.** If authentication is parked, stop and ask before deploying. Wait until the gateway reports `registered` or `running`. Confirm with the user, then deploy and poll until it finishes. Checkpoint 4 of 6.

**Phases 11 and 12.** When you reach Phase 11 (connect), read [`references/connect-and-test.md`](references/connect-and-test.md) before giving any connection instructions. It covers Phases 11 and 12.

11. **Connect.** Call `dtwo-get-gateway-connection-info` and read `authMode` before writing anything. Say what the gateway's tools can do, then show the address and the steps. The user adds the gateway to their client themselves; don't offer to do it, even where you have a shell, and do it only if they ask you to. Never guess a client ID or attempt dynamic client registration. Record `connectClient` only after the user confirms they've added it. Checkpoint 5 of 6.
12. **Authenticate and test the policies.** Sign in to the gateway, trigger one attached policy through it, and show the gateway's response verbatim. Record only the closing steps that actually happened. Checkpoint 6 of 6, then close with the Getting Started guide.

---

## Resuming a partial setup

Setup can be interrupted. Before starting from scratch, infer what's already done and continue from the first incomplete phase:

1. `dtwo-list-gateways` / `dtwo-get-gateway` — does the gateway exist? What's its `deploymentType` and provisioning/heartbeat state? (Exists → Phases 1–3 done.)
2. For a `standard` gateway, does it have a `url`? A self-hosted gateway with no URL is a normal resting state, since everything but authentication and the connection step can be done without it, so it's often exactly why the user came back. Ask whether they have the address now: if so, pick up at Phase 3's URL step, and otherwise carry on from whatever else is unfinished.
3. `dtwo-get-gateway-config` — is `gateway.authentication` set (Phase 4)? Are there `mcp_servers` entries (Phase 5)? A missing `authentication` block on an already-deployed gateway means it is running with client authentication off: say so, and offer that as the first thing to pick up.
4. `dtwo-get-gateway-pipelines` — are policies attached (Phases 6–7)?
5. Published version present and a completed deployment (`dtwo-get-gateway-deployments`)? → Phases 8–10 done; likely just needs **Connect** (Phase 11) and **Authenticate and test** (Phase 12).
6. `dtwo-get-setup-progress`: which closing steps did an earlier run already record (Phases 11 and 12)? Treat these as a hint rather than proof: they say a previous run got that far, not that the client still works. Confirm with the user before skipping one. Re-recording is harmless in any case, since the tool merges.

Tell the user what you found ("Looks like your gateway exists with two MCP servers but no policies attached yet — want to pick up at the policies step?") and continue from there rather than redoing completed work.

## Graceful degradation

The progress-recording tools (`dtwo-record-setup-progress`, `dtwo-get-setup-progress`) are the one exception to everything below: they only keep the Dtwo Hub's view of setup in step with what you did, so if either is missing or a call fails, carry on and finish setup as normal. Don't retry. Tell the user in one line that the Hub may still list the closing steps as unconfirmed and that they can tick them off there, and don't let it become the last thing they hear.

If any other setup-specific tool this skill relies on (`dtwo-create-gateway`, `dtwo-update-gateway`, `dtwo-set-gateway-auth`, `dtwo-get-gateway-connection-info`, `dtwo-create-gateway-activation`, `dtwo-refresh-gateway-activation`) is **not present** in your available tool list, the connected Dtwo environment doesn't support plugin-driven setup yet. Don't try to reconstruct these steps by hand. Instead, tell the user plainly and point them to the Hub's own guided setup, which walks through the same journey in the web app: open the account menu at the bottom of the left sidebar and choose **Setup guide**. The other companion skills still work for managing a gateway once it exists.

## Limitations

- This skill orchestrates setup but does not itself own the config schema, policy lifecycle, or Rego — it hands those to the three companion skills.
- It cannot delete a gateway (do that in the Hub, from the **⋯** menu at the top right of the gateway's page) or complete IdP-side setup for a custom identity provider (the user configures their IdP; the skill only records the JWKS parameters).
- Hosted provisioning and self-hosted activation happen partly outside the MCP surface (AWS provisioning, the user's Docker host) — the skill checks status and guides, but can't force those external steps to finish.
