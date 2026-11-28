# Project

Focus80 is a personal, AI-assisted mobile and web application that helps people make sustained progress on important projects without cognitive overload or guilt. It structures goals into progressive roadmaps, presents only the next relevant action, and adapts recommendations to the user's physical energy and mental state.

## Stack

TypeScript with React Native and Expo (iOS, Android, and web); Supabase for PostgreSQL, authentication, and server-side AI functions. Use npm, Jest with jest-expo and React Native Testing Library, ESLint, and Prettier.

## Commands

- `npm install` - install dependencies
- `npx expo start` - start the app locally
- `npx expo start --web` - start the web version locally
- `npm test` - run the whole test suite
- `npm test -- <path>` - run one test file
- `npm run lint` - lint the code with ESLint
- `npm run format` - format the code with Prettier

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