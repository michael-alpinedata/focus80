# AI integration

## Gateway boundary and contract

`supabase/functions/ai-gateway/` is the only provider boundary. The deployable
`index.ts` is a small Deno wrapper; validation, provider handling, throttling,
caching, and response shaping live in `logic.ts`, which uses standard Web APIs
and is tested by Node's `node --test` harness. `supabase/config.toml` enables
JWT verification for this function. The handler also validates the bearer
token with Supabase Auth before it considers a provider request.

The V1 allowlist contains exactly one operation: `project_intake`. The request
is:

```json
{
  "operation": "project_intake",
  "input": {
    "message": "A free-form description or next answer",
    "history": [
      { "role": "assistant", "content": "One focused question" },
      { "role": "user", "content": "The user's answer" }
    ]
  }
}
```

`history` is optional and limited to eight prior user/assistant messages,
1,200 characters per message, and 5,000 characters total. The current message
is limited to 4,000 characters. Extra fields and unsupported operations are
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

Future consuming issues add their own allowlisted operation and explicit
request/response contract; they must not silently broaden this operation's
input or response.

## Provider and safeguards

The selected provider is Groq and the selected model is
`openai/gpt-oss-20b`. The provider is called through its Chat Completions
endpoint without an SDK. Each operation has an explicit
`max_completion_tokens` value; intake currently uses 650. Other operations
must choose their own value. Owner-requested examples in the 400–800 range
are examples only, not a universal default.

Prompts include only the current intake message and the limited conversation
history needed to continue that intake. Keep operational prompts targeted at
1,000–2,500 input tokens. The model's official 131,072-token context window is
not a target: the owner-reported Free TPM quota makes the practical request
budget much smaller.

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
