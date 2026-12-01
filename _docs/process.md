# Process

- Work on one GitHub issue at a time, on its own branch (`issue-<number>-<short-slug>`) from latest `origin/main`, with its own PR (`Closes #<issue-number>`).
- Read acceptance criteria before starting and before closing; never change them silently or implement directly on `main` or reuse a branch for another issue.
- Commit regularly
- Follow `.github/skills/focus80-issue-branch-flow/SKILL.md` for branch, commit, and acceptance-criteria conventions, and `.github/skills/focus80-testing-and-db/SKILL.md` for test and database constraints.

## GitHub auto-merge prerequisites

- Repository auto-merge must be enabled, and the `main` ruleset must require a PR and the `test` CI status check with zero approving reviews.
- The orchestrator needs GitHub CLI access to open PRs and request auto-merge (`gh pr merge <pr-number> --auto --squash` on each PR; enabling auto-merge in settings alone does not queue PRs).
- Never bypass a failed or pending check with `--admin` or a direct merge. Stop and report any missing settings, permissions, or ruleset blockers.

## Roles

- **Orchestrator** (main session): audits backlog eligibility/dependencies, launches PM/Engineer/QA subagents (without grooming, coding, or testing directly), opens PRs after QA PASS, and requests auto-merge.
- **PM** (`_docs/team/pm.md`): grooms eligible issues and manages dependencies/decisions before implementation.
- **Engineer** (`_docs/team/software-engineer.md`): implements one groomed issue on its task branch, writes/runs tests, commits atomically, and pushes (without closing the issue or opening the PR).
- **QA** (`_docs/team/qa-engineer.md`): verifies the latest pushed commit against every acceptance criterion without modifying code, outputting `PASS` or `FAIL`.

## Orchestrator

The main session is the orchestrator. It launches the PM, the engineer
and QA as subagents. It does not groom, implement or test itself.
### Backlog eligibility and dependency-aware sequencing

- Audit the open backlog at the start of a run and after each merged PR for missing prerequisites, conflicting contracts, and unresolved owner decisions.
- An issue is eligible only when groomed, its required upstream work is merged, and no unresolved product decision blocks its acceptance criteria.
- Keep numeric order among eligible issues without letting an earlier blocked issue halt the run: link verified prerequisites via GitHub `blocked-by` relationships, comment on directly affected/dependent issues with the specific blocker and unblocking condition, and pick the lowest-numbered independent eligible issue.
- Never guess or silently alter acceptance criteria on blocked issues; the PM may clarify scope, open linked follow-up/decision issues, and record explicit dependencies. Revisit previously blocked issues once unblocked.
- Stop the run only when stopped by the user, blocked by a repository/PR/CI issue, or when no independent eligible issues remain (reporting all remaining blockers).

### Lifecycle

1. Audit the backlog and pick the lowest-numbered eligible open issue.
2. PM grooms the issue (do not skip this step).
3. Engineer branches from latest `origin/main`, implements the issue, runs tests, commits atomically, and pushes, following `AGENTS.md` and `focus80-testing-and-db` (`focus80-dev` / `gmsyrbxpgjvayuwdbcqt`, no local Supabase/Docker/WSL2 on constrained machines, direct `psql`/SQL Editor/capable machine/CI for pgTAP SQL rather than `supabase test db --remote` on constrained workstations).
4. QA tests the latest pushed commit against all acceptance criteria (verifying remote DB criteria via pgTAP alternatives rather than migration inspection or unit tests alone).
5. On `FAIL`, return to step 3 on the same branch using QA's comment; on `PASS`, the orchestrator opens a PR to `main` with `Closes #<issue-number>`.
6. Confirm the PR head matches the commit tested by QA, then request auto-merge with `gh pr merge <pr-number> --auto --squash`.
7. Wait for CI and merge (`gh pr checks <pr-number> --watch`, confirm state `MERGED` so GitHub closes the issue via `Closes #<issue-number>`). Do not start another task until the PR is confirmed merged, and never close the issue manually.
8. Repeat from step 1 in the same run until no eligible open issues remain or the user stops.

### PR recovery

- Before changing anything after QA PASS due to CI failure, merge conflict, or code fixes, disable pending auto-merge with `gh pr merge <pr-number> --disable-auto`.
- Have the engineer fix on the same task branch, run tests, and push; QA must re-verify the new pushed commit against every acceptance criterion before auto-merge is requested again.
- If CI fails again, auto-merge cannot be disabled, the PR is not merged, or permissions/ruleset errors occur, stop and report the blocker without bypassing checks.

### Rules

- Do not skip step 2
- Use one issue per task branch and one PR per issue
- Do not implement directly on `main` or reuse a branch for another issue
- The engineer does not close the issue or open the PR
- QA does not fix the code, only outputs PASS or FAIL
- The orchestrator opens the PR only after QA outputs PASS
- Do not start another task until the PR is confirmed merged
- Do not close the issue manually; the PR's `Closes #<issue-number>` reference closes it on merge
