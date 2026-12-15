<!-- © 2026 Dtwo, Inc. -->

# Policy groups

### Policy Group Tools

A policy group is a named set of the account's policies that work together (see Policy Groups). A policy can be in any number of groups.

| Tool | Purpose |
|------|---------|
| `dtwo-list-policy-groups` / `dtwo-get-policy-group` | List the account's groups, or fetch one by UID, each with its members (uid, name, direction, latest published version). `publishedGroupSource` is the catalog group an import created it from, or null |
| `dtwo-create-policy-group` | Create a group (`name`, unique in the account ignoring case; optional `description` and `policyUids`) |
| `dtwo-update-policy-group` | Rename it, change its description, or change its members: `policyUids` sets them, or `addPolicyUids` / `removePolicyUids` change them. Gateways are not changed |
| `dtwo-delete-policy-group` | Delete the group. Its policies and their gateway attachments stay |

### Policy Groups

Some outcomes need several policies, and removing any one of them breaks the outcome: a marker writer and its reader, or a bypass-closer (a policy that blocks a raw passthrough tool) and the per-tool policies it protects. A policy group records that they belong together, so the user can see it and so a later attach, detach or delete can warn about the rest of the group.

- **Create one whenever an outcome takes more than one policy.** After creating the policies, call `dtwo-create-policy-group` with a `name` that says what they achieve together, a `description`, and their `policyUids`. To add an existing policy to a group, use `addPolicyUids` on `dtwo-update-policy-group`. `groupUids` on `dtwo-update-policy` replaces every group the policy is in, so pass its current groups plus the new one, or it leaves the others. A new policy can join groups through `groupUids` on `dtwo-add-policy`. Ask the user to confirm the group name like any other name you choose for them.
- **Groups are advisory.** Nothing is refused because of a group: a policy can be attached, detached or deleted on its own. The tools say when that leaves a group incomplete, and you pass that on to the user.
- **Groups track policies, not versions.** A group lists its policies by UID only. Which version runs is still chosen per pipeline step on each gateway, so publishing a new version of one member changes only the steps that follow the latest version, on their next deploy, and nothing checks that the versions pinned for a group's members still work together.
- **Imports keep catalog groups.** A plain catalog import puts each policy in the account group linked to its catalog group, so imported groups need no extra step. A copy imported with overrides is a separate policy and joins no group; add it to one with `groupUids` if it belongs there.
