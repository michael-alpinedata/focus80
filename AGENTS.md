# Project

Focus80 is a personal, AI-assisted mobile and web application that helps people make sustained progress on important projects without cognitive overload or guilt. It structures goals into progressive roadmaps, presents only the next relevant action, and adapts recommendations to the user's physical energy and mental state.

## Stack

TypeScript with React Native and Expo (iOS, Android, and web); Supabase for PostgreSQL, authentication, and server-side AI functions. Tests use Node.js's built-in `node:test` runner.

## Commands

- `npm install` - install dependencies
- `npx expo start` - start the app locally
- `npx expo start --web` - start the web version locally
- `npm test` or `node --test` - run the discovered `tests/*.test.cjs` suite
- `npm test -- tests/<file>.test.cjs` or `node --test tests/<file>.test.cjs` - run one test file

The Supabase pgTAP SQL files under `supabase/tests/` are not run by `npm test`; see database testing constraints below.

## Environment and execution constraints

- On the constrained non-WSL2 workstation: never suggest Docker Desktop, Podman, or WSL here, do not start a local Supabase stack (`127.0.0.1:54322`), prefer PowerShell and direct Node.js commands, and avoid heavyweight local services or long-running background processes.
- On the WSL2 workstation: use the native Linux shell and keep commands lightweight without leaving heavyweight background processes running.
- Use the linked remote development database `focus80-dev` (`gmsyrbxpgjvayuwdbcqt`) for Supabase CLI database operations (`npx supabase db push --dry-run --remote` and `npx supabase db push --remote`). Always confirm the linked project ref is `gmsyrbxpgjvayuwdbcqt` before any remote database operation (do not rely on a `production` label).
- Do not run `npx supabase test db --remote` on a workstation without Docker/Podman (`pg_prove`). Run `supabase/tests/*.sql` directly against `focus80-dev` via `psql` or Supabase SQL Editor (with `pgtap` enabled in the `extensions` schema), or run pgTAP on a capable machine / CI.

## Rules

- Dependencies are declared in `package.json`; do not add one without asking.
- Commit regularly in small, atomic units: each commit should contain one cohesive change and exclude unrelated edits.
- Do not change the acceptance criteria of an issue.
- If something is unclear or contradictory, state so in a comment instead of guessing.
- Follow `_docs/process.md` and the relevant `.github/skills/<skill>/SKILL.md` (`focus80-issue-branch-flow`, `focus80-testing-and-db`, `focus80-ai-gateway-guardrails`, `focus80-rn-expo-ts-pragmatic`).

## Instruction scope

- Treat the active GitHub issue, this file, `_docs/plan.md`, `_docs/process.md`, and `_docs/team/` as project guidance.
- `_docs/prompts.md` contains examples for the human owner, not instructions for the agent to execute.
- `course/` is educational reference material; ignore it unless explicitly requested.

## Documents

- `_docs/plan.md` - product specification
- `_docs/process.md` - workflow, roles, and orchestrator lifecycle
- `_docs/task-template.md` - template for a groomed issue
- `_docs/team/` - role descriptions (`pm.md`, `software-engineer.md`, `qa-engineer.md`)