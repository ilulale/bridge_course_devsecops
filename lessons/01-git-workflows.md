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

### Shared repository hygiene

- All pull requests, code reviews, and branch protection rules live in the shared group repository.
- A test branch push from each laptop confirms that SSH keys or Git credentials work.
- Work pushed to an individual fork hides changes from teammates and bypasses shared review and CI gates.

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

### Keeping commits small and traceable

- Separate endpoint code, test updates, and configuration edits into focused branches.
- Write concise imperative commit messages that explain what the commit changes.
- Check `git status` and `git diff` before staging so temporary files and unintended edits stay out of the commit.

## Opening a pull request

- Open the pull request against `main` from the pushed branch.
- State the change in the title.
- State what changed and how it was tested in the description.
- Request one reviewer from the group.
- Keep the pull request open until review and checks finish.

### Pull request checklist

- Verify the base branch is `main` and the head branch is the topic branch.
- Include the exact command or test output that was run locally.
- Do not self-merge or close early while review comments or automated checks are pending.

## Reviewing a pull request

- Read the diff, not only the description.
- Confirm the change does one thing and does it completely.
- Ask for a test or a manual check when behavior changes.
- Approve only when the branch is mergeable and the description is accurate.

### Review checks

- Check that every modified file matches the stated goal and leaves unrelated files untouched.
- Confirm there are no half-finished edits, leftover debug statements, or unrequested edits to configuration.
- Request concrete test steps or local check results whenever code or configuration changes behavior.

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

### Conflict resolution steps

- Pull the latest `main` before merging so the branch incorporates recent accepted changes.
- Remove all conflict markers and verify the resulting code compiles and preserves both intended behaviors.
- Re-run the tests after the merge. A clean text merge can still introduce logic or test regressions.

## Protecting main

- Open repository Settings, then Branches, then Add branch protection rule.
- Set the branch name pattern to `main`.
- Enable Require a pull request before merging.
- Require one approval.
- Enable Dismiss stale pull request approvals when new commits are pushed.
- Enable Do not allow bypassing the above settings.
- Save the rule.

GitHub rulesets provide the same controls under Settings, Rules, Rulesets. Pick one mechanism and apply it to `main`.

### Protection settings

| Setting | Role on `main` | What it prevents |
|---|---|---|
| Require a pull request before merging | Routes changes through review and checks | Merging unreviewed branch changes directly |
| Require one approval | Requires a second group member to sign off | Unreviewed self-merges |
| Dismiss stale pull request approvals when new commits are pushed | Invalidates old approvals after new commits arrive | Merging updated code that was not re-reviewed |
| Do not allow bypassing the above settings | Enforces rules for every member | Skipping review or protection checks on `main` |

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

### Verification cases

| Test case | Action taken | Expected result |
|---|---|---|
| Blocked direct push | Commit on `main` and run `git push origin main` | Rejected by the remote with `GH006: Protected branch update failed` |
| Unapproved pull request | Open a pull request to `main` with zero approvals | Merge stays blocked until a reviewer approves |
| Approved pull request | Add one approval from a group member | Merge is allowed once required checks and approvals are met |
| Local cleanup | Run `git reset --hard origin/main` after the test | Local `main` matches `origin/main` with no stray commit |
