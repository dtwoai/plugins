<!-- © 2026 Dtwo, Inc. -->

# Setup: Phases 6 to 10, policies, publish, activate and deploy

### Phase 6 — Policies

Policies are what make the gateway *enforce* something rather than just proxy. Ask which approach they want:

- **Import recommended starter policies** — call `dtwo-list-catalog-policies` with `{ tags: ["onboarding"] }`. That tag is what marks a catalog policy as a starter, and it's the same set the Dtwo Hub's guided setup offers, so there's no need to go discover it with `dtwo-get-catalog-policy-filters` first (use that tool if the user wants to browse the catalog by app, industry, or bundle instead). Show the user a short list, then `dtwo-import-catalog-policy` the ones they pick, passing the `policySource` each one came back with. This is the fastest safe start.
- **Author a custom policy** — hand off to **dtwo-gateway-policy** (which pulls in **dtwo-policy-rego** for the Rego) and create it with `dtwo-add-policy`. That skill searches the whole catalog for a ready-made match first, so the user may still end up importing one.
- **Skip for now** — allowed, but warn plainly: with no policies attached, the gateway enforces nothing and every tool call passes through. They can add policies later with the companion skills.

Capture the `uid` of every imported or created policy for the next phase.

### Phase 7 — Attach policies to pipelines

Attach the imported/created policy UIDs to the gateway's ingress/egress pipelines with `dtwo-set-gateway-pipelines`, following **dtwo-gateway-policy** semantics (draft vs. published, version pinning, step ordering). If a policy must be published before it can be pinned, follow that skill's publish-then-pin flow. Skip this phase if the user skipped policies in Phase 6.

### Phase 8 — Publish the config

Confirm with the user, then call `dtwo-publish-gateway-config` to publish the draft as a version. This freezes the config the deploy will use; it is not yet live on a running gateway.

**If authentication was parked in Phase 4, say so before publishing.** Validation won't flag it (with no `gateway.authentication` block there's nothing to check), so this warning has to come from you. Tell the user plainly: this version has client authentication off, and once it's deployed anyone who can reach the gateway's URL can use it. Publishing on its own is harmless, since nothing is live yet, so it's fine to go ahead; the decision that matters is Phase 10.

### Phase 9 — Activate (self-hosted only)

**Skip this phase entirely for `hostedAws`** — there is nothing to activate; provisioning was queued at creation. Instead, check `dtwo-get-gateway` (and `dtwo-get-gateway-deployments` if useful) to confirm provisioning has progressed before deploying in Phase 10.

For **localHttp / standard**, call `dtwo-create-gateway-activation` `{ uid }` to mint an activation and get `{ activationId, activationCode, activationExpiresAt, composeText, composeFileName, activationCommand, minted }`.

Activation is two files in one folder on the host, plus two commands run from that folder:

1. **`compose.yaml`**: `composeText`, saved under the name `composeFileName` gives.
2. **`dtwo.env`**: the activation pair, exactly two lines.

   ```
   ACTIVATION_ID=<activationId>
   ACTIVATION_CODE=<activationCode>
   ```

3. Then, from that folder, pull the image and start the stack:

   ```bash
   docker compose --env-file dtwo.env pull
   docker compose --env-file dtwo.env up -d
   ```

Build those commands yourself as written above rather than echoing the `activationCommand` field. That field still returns an older form that writes the pair into a `.env` file, which works but doesn't match the Dtwo Hub or its docs, and a leading-dot filename is easy to lose (browsers rename it on download, and `ls` hides it). The file name `dtwo.env` is what the Hub uses, and the `--env-file` flag is what makes a visible name work.

The credentials are **single-use and valid for 24 hours** from when they were minted. `activationExpiresAt` carries the exact expiry if the user asks.

**The user decides who runs this, not your environment.** Where you can run shell commands (Claude Code with Bash), offer to do it and say what that involves: creating a folder with two files in it and starting a container. Ask before touching anything. Two ways it can go:

- **They accept.** Ask which folder to use, write both files there, then run the two commands from that folder. No need to print the activation pair when you're the one writing the file. Stream the result back and confirm the container came up.
- **They'd rather do it themselves**, or you have no shell (claude.ai, Claude Desktop without one). Hand over everything they need as copyable blocks with a line of explanation each: `composeText` (titled `composeFileName`), the two `dtwo.env` lines with the **real `activationId` and `activationCode` filled in**, and the two commands. Say that both files go in the same folder and the commands run from there. Then wait for them to confirm they've run it before continuing.

Print the real values in that second case. The pair is a credential, so don't scatter it around unasked, but a user who has said they'll run the commands themselves needs the actual id and code, and a placeholder or an offer to write the file for them instead is just an obstacle. Someone who came to a skill for guidance may well not want it creating files on their machine, and that's a reasonable thing to want.

**Expired or missing credentials are handled for you.** The activation code is never stored, so `dtwo-create-gateway-activation` mints a fresh pair on every call and reports `minted: true`. There is nothing to do about expiry up front, and no reason to check it before starting.

If a first attempt needs another go, which tool to call depends on whether the host is up:

- **The host has never come up** (the normal case here, including a first attempt whose code expired before the user ran it): call `dtwo-create-gateway-activation` again, then hand over or write the new pair the same way as the first attempt, and run the same two commands. The `pull` matters, since the image may still not be on the host.
- **The host is already up** and reported an invalid or expired code at run time: call `dtwo-refresh-gateway-activation` `{ uid }`, hand over or write the new pair into `dtwo.env` as before, and re-register with one command instead:

  ```bash
  docker compose --env-file dtwo.env up -d --force-recreate
  ```

  `--force-recreate` is what makes Compose rebuild the container so it picks up the new pair, and leaving `pull` out keeps the host on the image it is already running.

**Create the activation once per attempt.** Do not call `dtwo-create-gateway-activation` again after the container has started with the pair you were given: another call mints a new one and invalidates the one the host just used. Calling it again is only right when the attempt didn't finish, as in the first case above. Create once, activate, then move on to Phase 10.

**Then wait for the gateway to check in.** Starting the container isn't the same as the platform knowing about it. Check `dtwo-get-gateway` `{ uid }`: while `status` is `provisioning` or `provisioned` the gateway hasn't checked in yet and has nothing for a deploy to land on. Once it reaches `registered` or `running`, Phase 10 can go ahead. If it sits in `provisioned` for more than a minute or two, the container is up but can't reach Dtwo, so check the container logs rather than deploying into it.

### Phase 10 — Deploy

**If authentication was parked in Phase 4, stop and ask before deploying.** Deploying now puts a gateway on the network with client authentication off: anyone who can reach its URL can call every MCP server behind it, and no policy you attached changes that. Say that in as many words, then offer the safer resting point: leave the config published and undeployed, finish authentication when the URL is ready, and deploy after that. Everything built so far is saved either way. If they'd still rather deploy now, say what they're deciding, deploy, and remember it: Phase 11 reports `authMode: none` and needs to repeat the warning, and this is the first thing to fix when they come back.

**Check the gateway has checked in before deploying.** A deploy needs a gateway the platform can reach: while `dtwo-get-gateway` reports `status: provisioning` or `provisioned`, it hasn't checked in and the deploy has nowhere to land. Wait for `registered` or `running`: for hosted that's provisioning finishing, and for local and self-hosted it's the container coming up in Phase 9.

Confirm with the user, then call `dtwo-deploy-gateway` `{ uid }`. Capture the returned task UID and poll `dtwo-get-deployment` until `status: "completed"` (or a failure).

- Follow the polling and transient-error guidance in **dtwo-gateway-config** / **dtwo-gateway-policy** (a config deploy briefly restarts the gateway; a `502` during the restart window is expected and recovers, while `"MCP server is not connected"` means the user must reconnect).
- **On failure**, surface the task error message plainly and offer concrete fixes (e.g. a config validation problem → back to Phase 5; provisioning not finished for hosted → wait and re-check `dtwo-get-gateway`; activation not completed for self-hosted → back to Phase 9; another deploy of the same gateway still running → wait for it and queue this one again).

**Show progress — checkpoint 4 of 6, do this now.** Redraw the list with **Create your gateway**, **Configure auth**, **Add MCP servers**, and **Add policies** checked off. Still to come: Connect AI client (Phase 11), Test policies (Phase 12).
