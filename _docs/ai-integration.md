# AI integration

## Gateway boundary and contract

`supabase/functions/ai-gateway/` is the only provider boundary. The deployable
`index.ts` is a small Deno wrapper; validation, provider handling, throttling,
caching, and response shaping live in `logic.ts`, which uses standard Web APIs
and is tested by Node's `node --test` harness. `supabase/config.toml` enables
JWT verification for this function. The handler also validates the bearer
token with Supabase Auth before it considers a provider request.

The server maps exactly seventeen routes to server-fixed internal operation identities:
`POST /functions/v1/ai-gateway/project-intake` (`project_intake`),
`POST /functions/v1/ai-gateway/roadmap-proposal` (`roadmap_proposal`),
`POST /functions/v1/ai-gateway/next-action` (`next_action`),
`POST /functions/v1/ai-gateway/replace-action` (`replace_action`),
`POST /functions/v1/ai-gateway/decompose-action` (`decompose_action`),
`POST /functions/v1/ai-gateway/review-idea` (`review_idea`),
`POST /functions/v1/ai-gateway/reexamine-idea` (`reexamine_idea`),
`POST /functions/v1/ai-gateway/timer-review` (`timer_review`),
`POST /functions/v1/ai-gateway/session-unblock` (`session_unblock`),
`POST /functions/v1/ai-gateway/project-recommendation` (`project_recommendation`),
`POST /functions/v1/ai-gateway/energy-adaptation` (`energy_adaptation`),
`POST /functions/v1/ai-gateway/deadline-proposal` (`deadline_proposal`),
`POST /functions/v1/ai-gateway/rest-reschedule` (`rest_reschedule`),
`POST /functions/v1/ai-gateway/roadmap-revision` (`roadmap_revision`),
`POST /functions/v1/ai-gateway/project-reprise` (`project_reprise`),
`POST /functions/v1/ai-gateway/project-closure-review` (`project_closure_review`), and
`POST /functions/v1/ai-gateway/periodic-insights` (`periodic_insights`).
Every other path or suffix is rejected before authentication. Operation identity is
derived from the route and is never accepted from the client.

The `project_intake` request contract remains:

```json
{
  "input": {
    "message": "A free-form description or next answer",
    "history": [
      { "role": "assistant", "content": "One focused question" },
      { "role": "user", "content": "The user's answer" }
    ]
  }
}
```

Additional fields—including operation, prompt, model, provider, or budget
controls—are rejected. The response retains the server-derived operation
identity:

```json
{
  "operation": "project_intake",
  "result": {}
}
```

`history` is optional and limited to eight prior user/assistant messages,
1,200 characters per message, and 5,000 characters total. The current message
is limited to 4,000 characters. Extra fields and unsupported intake input are
rejected. No user ID, project database row, unrelated project data, or secret
is included in the provider request body. The API key is used only in the
provider Authorization header.

The response contains only `operation` and `result`. `result` has an
`assistant_message` and either a null `proposal` (intake continues) or a
proposal containing `title`, `description`, `type`, `importance`,
`importance_justification`, and `deadline`. Unknown fields remain null;
importance is one of `Secondaire`, `Important`, `Prioritaire`, or null, and
the optional deadline is independent. A life-domain ID is not generated; the
user selects their own domain. The function never creates or activates a
project. The client cannot select prompts, model, token budget, or provider
policy.

The `roadmap_proposal` request body is:

```json
{
  "input": {
    "project_id": "00000000-0000-4000-8000-000000000001",
    "message": "Propose a gradual initial roadmap for this project.",
    "history": [
      { "role": "assistant", "content": "What would be a useful milestone?" },
      { "role": "user", "content": "Publish a first small version." }
    ]
  }
}
```

`input.project_id` must be a UUID and `input.message` must contain 1–4,000
characters. `history` is optional and follows the same limits as intake:
eight user/assistant messages maximum, 1,200 characters per message and 5,000
characters total. Only `project_id`, `message`, and optional `history` are
accepted in `input`; extra fields at any level are rejected before provider
use. The route fixes the internal operation as `roadmap_proposal`. The project
ID is used for request isolation/cache identity and is not sent to Groq.

The response contains the server-derived operation identity and a result with
`assistant_message` and either a null `proposal` or an object containing only
`steps`. Each step contains exactly `name`, `description`, and
`milestone_date`: name is nonempty, description is a string (possibly empty),
and milestone date is a valid `YYYY-MM-DD` date or null. Proposal fields never
include weight, status, position, or database identifiers. The gateway does
not persist steps; the client presents the proposal for review and writes only
after explicit user approval. The client cannot select a prompt, model,
completion budget, or provider policy.

The `next_action` request contract is:

```json
{
  "input": {
    "project_id": "00000000-0000-4000-8000-000000000001",
    "step_id": "00000000-0000-4000-8000-000000000002",
    "message": "Une précision facultative",
    "history": [
      { "role": "assistant", "content": "Une réponse précédente" },
      { "role": "user", "content": "Une précision précédente" }
    ]
  }
}
```

`project_id` and `step_id` are required UUIDs. `message` is optional and may
contain 0–4,000 characters; `history` is optional and follows the shared
limits of eight user/assistant messages, 1,200 characters per message, and
5,000 characters total. Extra fields at any level are rejected before a
provider request. The gateway reads the active project and its sole current
`En cours` step through the caller's authenticated Supabase session and RLS.
A missing, foreign, mismatched, non-current, or ambiguous step is rejected. An
existing `Active` action causes a conflict response without provider use.

Only the bounded project title/description and current step name/description
are included in the provider prompt; database IDs and unrelated rows are not
sent. The response is `{ "operation": "next_action", "result":
{ "assistant_message": "...", "proposal": null } }` or contains a proposal
with only `title`, `description`, `completion_criteria`, and optional
positive integer `estimated_duration_minutes`. The proposal has no database
identifiers, weight, status, or position and is not persisted by the gateway.
The client creates one `project_actions` row only after explicit confirmation,
relying on the existing table defaults for weight (`1`), status (`Active`),
and `completed_at` (`null`). It checks for an existing active row and relies
on the table's unique active-per-project index for concurrent confirmations.
The client cannot select the operation, prompt, model, completion budget, or
provider policy.

The `replace_action` request body contains only the project and current step
identifiers:

```json
{
  "input": {
    "project_id": "00000000-0000-4000-8000-000000000001",
    "step_id": "00000000-0000-4000-8000-000000000002"
  }
}
```

Both values must be UUIDs. No message, refusal reason, action row, user ID,
prompt, model, provider, or budget is accepted from the client. The gateway
authenticates the caller, then uses the caller's session bearer token and RLS
to verify that the project is active, the step is its sole current `En cours`
step, and no `Active` action exists. It reads at most the four most recently
refused actions in that project, selecting only title, description,
completion criteria, and optional rejection reason. Each field is bounded
before constructing the prompt. An empty refusal history, foreign or
mismatched project/step, unavailable current step, or existing `Active` action
prevents provider use.

The provider receives only the bounded project title/description, current
step name/description, and bounded refusal content. Database identifiers,
user identifiers, action rows, and refusals from other projects are not
included. The response is `{ "operation": "replace_action", "result":
{ "assistant_message": "...", "proposal": null } }` or contains one
non-persisted proposal with only `title`, `description`,
`completion_criteria`, and optional positive integer
`estimated_duration_minutes`. It uses the existing 650-token completion
ceiling and shared request/token throttles. The client must persist the
displayed proposal as `Refusée` through its session-scoped Supabase client
before invoking this route; a replacement response remains unpersisted and
can become `Active` only through the explicit confirmation flow.

The `decompose_action` request contract is:

```json
{
  "input": {
    "project_id": "00000000-0000-4000-8000-000000000001",
    "step_id": "00000000-0000-4000-8000-000000000002",
    "action": {
      "title": "Rédiger le plan initial",
      "description": "Un brouillon simple",
      "completion_criteria": "Un plan court permet de commencer.",
      "estimated_duration_minutes": 20
    },
    "message": "Une précision facultative"
  }
}
```

`project_id` and `step_id` are required UUIDs. `action` is required and contains
only `title` (non-empty, ≤ 300 characters), `description` (string, ≤ 1,200
characters), `completion_criteria` (non-empty, ≤ 1,200 characters), and
optional positive integer `estimated_duration_minutes`. `message` is optional
(0–4,000 characters). Extra fields at any level (`operation`, `prompt`, `model`,
`provider`, `budget`, `weight`, `status`, `position`, `id`, `user_id`, etc.) are
rejected (`400 invalid_request`) before context lookup or provider use. The
gateway authenticates the caller and uses the caller's session bearer token and
RLS to verify that the project is `Actif`, `step_id` is its sole current
`En cours` step (`404 invalid_context` otherwise), and no `Active` action
exists (`409 active_action_exists` without provider use).

Only the bounded project title/description, current step name/description,
bounded `action` fields, and optional `message` are included in the provider
prompt; database IDs, user IDs, and unrelated rows are never sent. The response
is `{ "operation": "decompose_action", "result": { "assistant_message": "...",
"proposal": null } }` or `{ "proposal": { "actions": [...] } }` with 2 to 4
unpersisted actions containing only `title`, `description`,
`completion_criteria`, and optional positive integer
`estimated_duration_minutes`. Any provider output outside this schema (0, 1, > 4
actions or extra/invalid fields) is rejected with `502 provider_error`. The
operation uses `max_completion_tokens = 800`, per-user caching, and the shared
isolate throttles. The gateway never persists proposed actions; the client
persists at most one explicitly confirmed action on the same `project_id` and
`step_id`.

### Derived V1 AI operations (Issues #19, #22, #25, #27, #32–#38, #40)

All derived routes inherit strict payload validation (unknown/extra fields,
`operation`, `prompt`, `model`, `provider`, or `budget` rejected with `400
invalid_request` before context lookup or provider calls), JWT + RLS session
scoping, bounded context extraction without forwarding database UUIDs or other
users' rows to Groq, zero automatic persistence in the gateway, explicit
per-operation `max_completion_tokens` ceilings (`650` or `800`), per-user cache
keys, and shared isolate rate safeguards:

- `POST /functions/v1/ai-gateway/review-idea` (`review_idea`, #19) and
  `POST /functions/v1/ai-gateway/reexamine-idea` (`reexamine_idea`, #40):
  - Input: `{ "input": { "project_id": UUID, "idea_id": UUID, "message"?: string (<= 4000) } }`
  - RLS checks: active project owned by caller; idea belongs to `project_id` with
    status `'En attente'` (`review_idea`) or `'Mise de côté'` (`reexamine_idea`);
    non-completed steps loaded cleanly. Server resolves any returned
    `target_step_name` back to `target_step_id` without exposing UUIDs to Groq.
  - Result: `{ "assistant_message": string, "recommendation": { "decision": "existing_step" | "new_step" | "sideline", "reason": string, "target_step_id"?: UUID | null, "target_step_name"?: string | null, "new_step"?: { "name": string, "description": string } | null } }`. (`max_completion_tokens = 650`)

- `POST /functions/v1/ai-gateway/timer-review` (`timer_review`, #36):
  - Input: `{ "input": { "project_id": UUID, "action_id": UUID, "substeps": Array<{ "title": string (<= 200), "completed": boolean }> (<= 30), "note"?: string (<= 1200) } }`
  - RLS checks: active project and matching `Active` action owned by caller.
  - Result: `{ "assistant_message": string, "recommendation": "Terminer à 80 %" | "Continuer" | "Reporter" }`. Never auto-completes or postpones. (`max_completion_tokens = 650`)

- `POST /functions/v1/ai-gateway/session-unblock` (`session_unblock`, #37):
  - Input: `{ "input": { "project_id": UUID, "step_id": UUID, "message": string (1..4000), "history"?: IntakeMessage[], "substeps"?: Array<{ "title": string (<= 200), "completed": boolean }> (<= 30) } }`
  - RLS checks: active project, sole `En cours` step, and `Active` action owned by caller.
  - Result: `{ "assistant_message": string, "quick_choices"?: string[], "proposed_substeps"?: string[], "proposed_action_adaptation"?: ActionProposal | null }`. (`max_completion_tokens = 650`)

- `POST /functions/v1/ai-gateway/project-recommendation` (`project_recommendation`, #22):
  - Input: `{ "input": { "local_date"?: "YYYY-MM-DD" } }`
  - RLS checks: caller's `Actif` projects only (returns `recommendation: null`
    without provider call if none), `importance` (`Secondaire` | `Important` |
    `Prioritaire` or neutral), optional `deadline`, `last_activity_at` (#83),
    project progress, today's `energy_check_ins` only (never another day's check-in),
    and `project_recommendation_feedback` (#84: 24h punctual cooldown, 3+ in 14d
    pattern, never permanent exclusion). Groq receives anonymized candidate indices
    and available factors only; server resolves `project_id`, `project_title`, and
    `domain_name`.
  - Result: `{ "assistant_message": string, "recommendation": { "project_id": UUID, "project_title": string, "domain_name": string | null, "justification": string, "used_factors": string[] } | null }`. (`max_completion_tokens = 650`)

- `POST /functions/v1/ai-gateway/energy-adaptation` (`energy_adaptation`, #38):
  - Input: `{ "input": { "local_date"?: "YYYY-MM-DD" } }`
  - RLS checks: today's `energy_check_ins` for caller + `Actif` projects. If no
    check-in exists for today, returns `adaptation: null` without calling Groq.
  - Result: `{ "assistant_message": string, "adaptation": { "level": "normal" | "action très légère" | "repos complet", "workload_summary": string, "action_nature": "simple/mécanique" | "exigeante" | "repos", "recommended_duration_minutes": number | null, "justification": string } | null }`. (`max_completion_tokens = 650`)

- `POST /functions/v1/ai-gateway/deadline-proposal` (`deadline_proposal`, #32):
  - Input: `{ "input": { "project_id": UUID, "message"?: string (<= 4000) } }`
  - RLS checks: active project and non-completed steps owned by caller.
  - Result: `{ "assistant_message": string, "proposal": { "deadline": "YYYY-MM-DD" | null, "step_milestones": Array<{ "step_name": string, "milestone_date": "YYYY-MM-DD" | null }> } | null }`. (`max_completion_tokens = 800`)

- `POST /functions/v1/ai-gateway/rest-reschedule` (`rest_reschedule`, #33):
  - Input: `{ "input": { "rest_date": "YYYY-MM-DD" } }`
  - RLS checks: caller's `Actif` projects with at least one `deadline` or
    non-completed dated `milestone_date` (undated projects and `Terminée` steps
    are excluded). Returns empty `changes: []` without provider call if none apply.
  - Result: `{ "assistant_message": string, "changes": RestRescheduleItem[] }`. (`max_completion_tokens = 800`)

- `POST /functions/v1/ai-gateway/roadmap-revision` (`roadmap_revision`, #34):
  - Input: `{ "input": { "project_id": UUID, "message": string (1..4000), "history"?: IntakeMessage[] } }`
  - RLS checks: active project and steps owned by caller; protects `Terminée`
    steps and steps linked to persisted actions from removal.
  - Result: `{ "assistant_message": string, "proposal": { "steps": Array<{ "action": "keep" | "update" | "add", "target_step_name"?: string | null, "name": string, "description": string, "milestone_date": "YYYY-MM-DD" | null }> } | null }`. (`max_completion_tokens = 800`)

- `POST /functions/v1/ai-gateway/project-reprise` (`project_reprise`, #35):
  - Input: `{ "input": { "project_id": UUID, "message"?: string (<= 4000), "history"?: IntakeMessage[] } }`
  - RLS checks: active project, steps, and optional active action owned by caller.
  - Result: `{ "assistant_message": string, "question": string | null, "quick_choices": string[], "suggested_action": ActionProposal | null }`. (`max_completion_tokens = 650`)

- `POST /functions/v1/ai-gateway/project-closure-review` (`project_closure_review`, #27):
  - Input: `{ "input": { "project_id": UUID, "message"?: string (<= 4000) } }`
  - RLS checks: active project and steps owned by caller.
  - Result: `{ "assistant_message": string, "ready_to_close": boolean, "suggested_adjustment_step": { "name": string, "description": string } | null }`. (`max_completion_tokens = 650`)

- `POST /functions/v1/ai-gateway/periodic-insights` (`periodic_insights`, #25):
  - Input: `{ "input": {} }`
  - RLS checks: bounded aggregate counts for caller's projects, completed actions,
    and check-ins. Returns welcoming empty state without provider call if empty.
  - Result: `{ "assistant_message": string, "trends": string[], "facilitators": string[], "blockers": string[], "gentle_suggestions": string[] }`. (`max_completion_tokens = 650`)

## Provider and safeguards

The selected provider is Groq and the selected model is
`openai/gpt-oss-20b`. The provider is called through its Chat Completions
endpoint without an SDK. Each operation has an explicit
`max_completion_tokens` value: intake, next-action, and replacement proposals
use 650, and roadmap and decompose-action proposals use 800. These are
operation-specific limits, not a universal default.

Prompts include only the current operation's user message and limited
conversation history; `next_action` additionally receives only the bounded
project title/description and current step name/description, `replace_action`
receives those same fields and a bounded subset of the project's refused-action
content, and `decompose_action` receives those same bounded project/step fields
plus the bounded action to decompose and optional user message. Roadmap proposals receive no project
database row or project ID at the provider boundary. Keep operational prompts
targeted at 1,000–2,500 input tokens. The model's official
131,072-token context window is not a target: the owner-reported Free TPM
quota makes the practical request budget much smaller.

The `GROQ_API_KEY` is read only from the server-side Supabase Function secret.
It is not an Expo dependency or public environment variable. The key, provider
payloads, and exception details are never logged or returned. Missing
configuration, authentication, provider, timeout, malformed-provider-output,
and unexpected failures produce generic client errors. There is no
alternate-provider fallback.

Requests are serialized per function isolate. The isolate keeps a bounded,
10-minute in-memory success cache keyed by `(user id, operation, SHA-256 of
the validated input)`, so identical inputs are not shared across users.
The cache is limited to 100 entries and is not shared across isolates.

Best-effort per-isolate controls allow at most 12 provider attempts per rolling
minute and estimate a 5,500 combined input/output-token budget per rolling
minute (including the operation's completion-token ceiling). A cached result
does not consume another provider request. These are local safeguards, not
account-wide quotas; separate isolates are not coordinated. There are no
automatic model or agent loops.

On provider HTTP 429, the gateway reads `retry-after` and the relevant
`x-ratelimit-*` request/token limit, remaining, and reset headers. It retries
only within a 1-second total wait budget and three attempts; otherwise it
returns a clear retry-later response with safe timing metadata. A longer
provider retry delay is reported to the caller rather than waited out.
Provider timeouts/unavailability fail safely.

## Quotas and data handling

Groq's current public model page lists `openai/gpt-oss-20b` with a
131,072-token context window:
[Groq model page](https://console.groq.com/docs/model/openai/gpt-oss-20b).
The public [Groq rate-limit table](https://console.groq.com/docs/rate-limits)
shows 30 RPM, 1,000 RPD, 8,000 combined TPM, and 200,000 combined TPD for this
model in its high-level **base Developer-plan** table. That public table is
not confirmation of Free-plan quotas.

The owner reports these same figures as the account's Free quotas: 30 RPM,
1,000 RPD, 8,000 combined TPM, and 200,000 combined TPD. These values are
owner-reported, not publicly verified Free-plan limits. Check actual limits
in the Groq account's [Limits settings](https://console.groq.com/settings/limits);
they are account-specific. Do not upgrade the plan or incur paid usage.

There is no guarantee of a Groq account-wide quota. Serialization, bounded
429 retries, and caching are best-effort per-isolate measures only and do not
coordinate requests across isolates or instances.

The owner reports that Zero Data Retention (ZDR) is enabled globally and for
Inference APIs. Inference data is not retained by default; Groq may retain
reliability/abuse logs for up to 30 days. Processing and storage are in the
United States. These are owner-provided account settings and policy notes;
verify them in the provider account and current provider documentation.

## Deployment

The function is configured for Supabase JWT verification and can be deployed
with the Supabase CLI:

```sh
npx supabase functions deploy ai-gateway --project-ref <development-project-ref>
```

Set the backend-only Function secret named `GROQ_API_KEY` in the intended
Supabase project before invoking the function. This repository intentionally
contains no secret value. No deployment or remote secret operation is part of
this implementation.
