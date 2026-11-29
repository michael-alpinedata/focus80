# Process

- Tasks are GitHub issues, one at a time
- Each issue is implemented on its own branch and gets its own pull request
- Read the acceptance criteria before starting and before closing
- Commit regularly

## GitHub auto-merge prerequisites

- Repository auto-merge must be enabled, and the active ruleset for `main` must require a pull request and the CI status check. The current ruleset requires the `test` check and zero approving reviews.
- The orchestrator must have GitHub CLI access to create PRs and request auto-merge.
- Auto-merge must be requested on each PR; enabling it in repository settings alone does not queue PRs.
- Never bypass a failed or pending check with `--admin` or a direct merge. If the required settings or permissions are missing, stop and report the blocker.

## Roles

- PM - grooms a task before anyone implements it, follows `_docs/team/pm.md`
- Engineer - implements one groomed task, follows `_docs/team/software-engineer.md`
- QA - checks the result against the acceptance criteria, follows `_docs/team/qa-engineer.md`
- Orchestrator - coordinates the lifecycle, opens the PR after QA passes, and requests auto-merge

## Orchestrator

The main session is the orchestrator. It launches the PM, the engineer
and QA as subagents. It does not groom, implement or test itself.

### Backlog eligibility and dependency-aware sequencing

- At the start of a run and after each issue is merged, ask the PM to audit the open backlog for missing prerequisites, conflicting contracts, and unresolved owner decisions.
- An issue is eligible only when it is groomed, its required upstream work is merged, and no unresolved product decision blocks its acceptance criteria.
- Preserve numeric order among eligible issues, but do not let an earlier blocked issue halt the whole workflow. Record verified prerequisites with GitHub's blocked-by relationships; comment on blocked issues with the specific blocker and condition for unblocking. Do this only for directly affected issues and their actual dependents, then select the lowest-numbered independent eligible issue.
- A blocked issue must not be implemented by guessing or by silently changing acceptance criteria. The PM may clarify scope, create linked follow-up/decision issues, and add explicit dependencies as allowed by `_docs/team/pm.md`.
- Revisit skipped issues after their decisions or prerequisites are resolved. Never start a dependent issue before its prerequisites are merged.
- Stop the overall run only when the user stops it, a repository/PR/CI blocker prevents safe progress, or no independent eligible issues remain. Report all outstanding blockers in that case.

### Lifecycle

1. Audit the backlog, then pick the lowest-numbered eligible open issue
2. PM grooms it
3. Engineer creates a task branch from the latest `origin/main`, implements the issue, runs tests, commits, and pushes the branch. Follow the workstation constraints in `AGENTS.md`: use the linked remote development database for Supabase CLI database operations, never start local Supabase/Docker/WSL, and run pgTAP SQL files directly with `psql` or the Supabase SQL Editor (or use another computer/CI) rather than `supabase test db --remote` on this workstation.
4. QA verifies the implementation on the latest pushed commit on that task branch. Database acceptance criteria must be checked against the remote development database using the same pgTAP execution alternatives; do not mark database checks as passed based only on migration inspection or unit tests.
5. On FAIL, return to step 3 with the QA comment as input; the engineer continues on the same branch
6. On PASS, the orchestrator opens a PR from the task branch to `main` with `Closes #<issue-number>` in its description
7. Confirm the PR head is still the commit QA tested, then request auto-merge with `gh pr merge <pr-number> --auto --squash`
8. Wait for CI and GitHub auto-merge. Check PR checks as needed with `gh pr checks <pr-number> --watch`, then confirm the PR state is `MERGED`. GitHub closes the issue through the PR reference.
9. Only after confirming the PR is merged, repeat from step 1 in the same orchestrator run; previously blocked issues may be revisited when eligible

Continue until there are no eligible open issues or the user stops the run. Do not stop merely because an issue is blocked if another independent issue is eligible. Do not stop merely because a PR was opened. If the current PR is blocked by CI, mergeability, permissions, or ruleset requirements, follow PR recovery and stop if it remains blocked; never bypass it.

### PR recovery

- If CI fails, merge conflicts occur, or any code must change after QA passes, first cancel any pending auto-merge with `gh pr merge <pr-number> --disable-auto`.
- Have the engineer fix the issue on the same task branch, run the tests, and push the update. QA must then re-check the latest pushed commit against every acceptance criterion.
- Request auto-merge again only after QA reports PASS for that exact commit.
- If CI fails again, auto-merge cannot be disabled, the PR is not merged, or GitHub reports a permissions/ruleset problem, stop and report the blocker. Never bypass it.

### Rules

- Do not skip step 2
- Use exactly one issue per task branch and one PR per issue
- Do not implement directly on `main` or reuse a branch for another issue
- The engineer does not close the issue or open the PR
- QA does not fix the code, only outputs PASS or FAIL
- The orchestrator opens the PR only after QA outputs PASS
- Do not start another task until the PR is confirmed merged
- Do not close the issue manually; the PR's `Closes #<issue-number>` reference closes it on merge
