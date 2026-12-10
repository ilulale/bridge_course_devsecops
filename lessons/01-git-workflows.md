---
title: "Branching, pull requests, and a protected main"
order: 1
---

# Branching, pull requests, and a protected main

## One repository per group

- Form groups of three or four.
- Fork the [starter repository](https://github.com/ilulale/bridge_course_devsecops), or clone it and push to one shared group repository.
- Add every member as a collaborator with write access.
- Clone the shared repository on each machine.

```bash
git clone git@github.com:<group>/<repo>.git
cd <repo>
```

- Confirm access with a branch push from every member before the first change.
- Keep one shared repository per group. A personal fork is not the group repository.

## A branch per change

- Never commit directly to `main`.
- Name the branch for the change, such as `feature/add-health-check` or `fix/readme-typo`.
- Keep commits small and single-purpose.

```bash
git switch -c feature/add-health-check
# edit files
git add src/server.js
git commit -m "Add health endpoint"
git push -u origin feature/add-health-check
```

- `git switch` creates and changes branches. It replaces the branch form of `git checkout`.
- The `-u` flag records the upstream, so later pushes need only `git push`.

## Opening a pull request

- Open the pull request against `main` from the pushed branch.
- State the change in the title.
- State what changed and how it was tested in the description.
- Request one reviewer from the group.
- Keep the pull request open until review and checks finish.

## Reviewing a pull request

- Read the diff, not only the description.
- Confirm the change does one thing and does it completely.
- Ask for a test or a manual check when behavior changes.
- Approve only when the branch is mergeable and the description is accurate.

## Resolving a merge conflict

A conflict appears when two branches change the same lines.

```bash
git switch main
git pull
git switch feature/add-health-check
git merge main
```

- `git status` lists the conflicted files.
- Open each file and keep the intended combination of both changes.
- Remove the `<<<<<<<`, `=======`, and `>>>>>>>` markers.
- Stage the resolved files and finish the merge.

```bash
git add <resolved-file>
git commit
git push
```

- Run the tests after the merge commit.
- Ask the author of the other change when the correct result is unclear.

## Protecting main

- Open repository Settings, then Branches, then Add branch protection rule.
- Set the branch name pattern to `main`.
- Enable Require a pull request before merging.
- Require one approval.
- Enable Dismiss stale pull request approvals when new commits are pushed.
- Enable Do not allow bypassing the above settings.
- Save the rule.

GitHub rulesets provide the same controls under Settings, Rules, Rulesets. Pick one mechanism and apply it to `main`.

## Verifying the rule

- Push a commit directly to `main`. The push must be rejected.
- Open a pull request with one approval. The merge must be allowed.
- Open a pull request without approval. The merge button must stay blocked.

```bash
git switch main
git commit --allow-empty -m "Direct commit should fail"
git push origin main
```

The expected result is a rejection from the remote:

```text
remote: error: GH006: Protected branch update failed
```

- Delete the local commit with `git reset --hard origin/main` after the test.
