# Process

- Tasks are GitHub issues, one at a time
- Each issue is implemented on its own branch and gets its own pull request
- Read the acceptance criteria before starting and before closing
- Commit regularly

## Roles

- PM - grooms a task before anyone implements it, follows `_docs/team/pm.md`
- Engineer - implements one groomed task, follows `_docs/team/software-engineer.md`
- QA - checks the result against the acceptance criteria, follows `_docs/team/qa-engineer.md`
- Orchestrator - coordinates the lifecycle and opens the PR after QA passes

## Orchestrator

The main session is the orchestrator. It launches the PM, the engineer
and QA as subagents. It does not groom, implement or test itself.

### Lifecycle

1. Pick the next open issue from the backlog
2. PM grooms it
3. Engineer creates a task branch from the latest `origin/main`, implements the issue, runs tests, commits, and pushes the branch
4. QA verifies the implementation on that task branch
5. On FAIL, return to step 3 with the QA comment as input; the engineer continues on the same branch
6. On PASS, the orchestrator opens a PR from the task branch to `main` with `Closes #<issue-number>` in its description
7. Wait for the PR to be merged; GitHub then closes the issue automatically
8. Repeat from step 1

### Rules

- Do not skip step 2
- Use exactly one issue per task branch and one PR per issue
- Do not implement directly on `main` or reuse a branch for another issue
- The engineer does not close the issue or open the PR
- QA does not fix the code, only outputs PASS or FAIL
- The orchestrator opens the PR only after QA outputs PASS
- Do not start another task until the PR is merged
- Do not close the issue manually; the PR's `Closes #<issue-number>` reference closes it on merge
