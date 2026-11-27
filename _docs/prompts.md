# Prompts

One-off prompts for each step of the workflow, in order.
Replace `<...>` before use. Each block is meant to be pasted as is.

## 1. Brainstorm the idea (chat assistant, not the coding agent)

```text
I want to build <idea>.

Help me set the scope for this project precisely. I want to brainstorm with you
and understand how the tool should work. Give me options.

Ask me one question at a time and keep your output short.
```

## 2. Export the specification (same chat)

```text
Save everything to a markdown file that I can download.
```

Save the result as `_docs/plan.md`, then commit.

## 3. Choose the stack (coding agent)

```text
Read _docs/plan.md. Propose multiple options for the tech stack and
explain each option.

Don't write code yet.
```

```text
According to the technical stack we have chosen, fill every `ADJUST (stack)` marker in `AGENTS.md` and `_docs/team/qa-engineer.md`.
(To list them: `grep -rn "ADJUST" .`)
```


## 4. Create the backlog (coding agent)

```text
Create a backlog with tasks in _docs/tasks.md.

Each task should be small enough to finish in one session, and
independent enough that I could hand it to someone who has not read
the others.

Use this template for each task:

## <number>. <title>
Goal: <one line>
Description: <two or three sentences on what the task involves>

The first task should be setting up an empty project with a passing test.

Don't write code yet.
```

Review: merge tasks that are too small, split tasks that do not fit in one session,
remove what is out of scope for the MVP.

## 5. Move the backlog to GitHub issues (needs `gh` authenticated)

```text
Create a public GitHub repo for this project.
Move each task from _docs/tasks.md into a GitHub issue.
```

From here, GitHub issues are the only backlog. `_docs/tasks.md` can be deleted.

## 6. Implement the first task (fresh session)

```text
Implement task 1 (GitHub issue #1). Follow `_docs/process.md` and
`_docs/team/software-engineer.md`.
```

## 7. Groom one issue (fresh session)

```text
Groom issue #<n>
```

## 8. Groom all issues (fresh session)

```text
/goal groom all issues
```

Stop condition: all issues are groomed.

## 9. Implement one issue (fresh session)

```text
Implement issue #<n>, following `_docs/process.md` and
`_docs/team/software-engineer.md`.
```

## 10. Test one issue (fresh session)

```text
Test issue #<n> against its acceptance criteria, following
`_docs/team/qa-engineer.md`.
```

On FAIL: start a new engineer session and give it the QA comment as input.
On PASS: the orchestrator opens a PR that closes the issue when merged.

## 11. Run the full orchestrated loop (fresh session)

```text
/goal work through the backlog
```

Stop after the QA-passed task's PR has been opened; wait for it to be merged
before starting the next issue. Heavier in time and tokens than a plain
engineer loop. Use it when the complexity is justified.

## 12. Update the documents after corrections

```text
Based on the corrections I made, find the relevant documents and update them.
Commit the current work before changing the documents.
```

## Stop conditions: what is checkable

- Checkable: "all issues are groomed", "all tests pass", "no file is over 200 lines"
- Not checkable: "make the code better"
