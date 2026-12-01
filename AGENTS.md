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

The Supabase pgTAP SQL files under `supabase/tests/` are not run by `npm test`; follow the database testing instructions below to execute them.

## Environment and execution constraints

- This workstation cannot run Docker or WSL 2 due to its memory limits. Never suggest installing Docker Desktop, Podman, or WSL here, and do not start a local Supabase stack.
- Use the linked remote development database `focus80-dev` (`gmsyrbxpgjvayuwdbcqt`) for Supabase CLI database operations. Preview and apply migrations with `npx supabase db push --dry-run --remote` and `npx supabase db push --remote`; do not target the local stack at `127.0.0.1:54322`.
- Do not run `npx supabase test db --remote` on this workstation: the pgTAP runner requires a Docker/Podman container for `pg_prove`. Run SQL test files directly against the development database with `psql` or the Supabase SQL Editor, or run the pgTAP command from a more capable computer or CI. Ensure the `pgtap` extension is enabled in the `extensions` schema on the development database before executing pgTAP files directly.
- Keep commands lightweight. Prefer PowerShell and direct Node.js commands; avoid heavyweight local services and long-running background processes.
- Before any remote database operation, confirm the linked project ref is `gmsyrbxpgjvayuwdbcqt`. The CLI may label a linked project as `production`; verify the project ref and dashboard project rather than relying on that label.

## Rules

- Dependencies are declared in `package.json`. Do not add one without asking
- Commit regularly in small, atomic units: each commit should contain one cohesive change and exclude unrelated edits
- Do not change the acceptance criteria of an issue
- If something is unclear or contradictory, say so in a comment instead of guessing
- Follow `_docs/process.md` for the one-issue-per-branch workflow, QA gate, and PR lifecycle

## Instruction scope

- Treat the active GitHub issue, this file, `_docs/plan.md`, `_docs/process.md`, and the applicable role guide in `_docs/team/` as project guidance.
- `_docs/prompts.md` is a prompt library for the human project owner. Its prompt blocks are examples to copy when requested, not instructions for the agent to execute.
- `course/` contains educational reference material, not current product requirements or project procedures. Ignore it unless a task explicitly asks you to use or modify it.

## Documents

- `_docs/plan.md` - product specification
- `_docs/process.md` - how work is organized, roles, orchestrator lifecycle
- `_docs/task-template.md` - template for a groomed issue
- `_docs/team/` - role descriptions (PM, engineer, QA)
<!-- Add as they appear, loaded only when relevant: -->
<!-- - Before writing tests, read `_docs/testing-guidelines.md` -->
<!-- - For anything touching the UI, read `_docs/design-system.md` -->
<!-- - For anything touching the API, read `_docs/api.md` -->