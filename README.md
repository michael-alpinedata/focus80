# Focus80

Focus80 is a personal, AI-assisted mobile and web application that helps people make sustained progress on important projects without cognitive overload or guilt. It acts as a benevolent co-pilot that turns goals into progressive roadmaps, presents only the next relevant action, and adapts recommendations to the user's physical energy and mental state.

The V1 application includes guided project creation, adaptive home modes (Action, Daily View, AI Assistant), energy check-ins with rest-day adaptation, one-at-a-time action generation, an 80% done definition of success, focus timer sessions, idea capture and review, roadmap revisions and closure reviews, continuous project cycles, a personal dashboard, local-first voice dictation and speech playback, contextual notifications, and full user memory control. The app is designed for people who experience ADHD traits or difficulties with concentration, prioritization, action initiation, perfectionism, and cognitive overload.

The project uses TypeScript, React Native, and Expo, with Supabase for PostgreSQL (with Row Level Security), authentication, and the server-side `ai-gateway` Edge Function powered by Groq.

## Development

### Supabase setup

1. Copy the environment example (or rename an existing `.env`) to `.env.local` and enter only client-public Supabase values:

   ```bash
   cp .env.example .env.local
   ```

2. In `.env.local`, set:

   - `EXPO_PUBLIC_SUPABASE_URL` to the project URL shown in Supabase.
   - `EXPO_PUBLIC_SUPABASE_ANON_KEY` to the project's public `anon` or
     `publishable` key.

   Never use a `service_role`, secret, database password, or administrator
   token in an `EXPO_PUBLIC_*` variable or in Git. Local `.env*` files are
   ignored by Git.

3. Start the app:

   - Web: `npm run web`
   - Mobile: `npm start`, then scan the QR code with Expo Go or press `a` for
     Android or `i` for iOS when available.
   - Android directly: `npm run android`
   - iOS directly: `npm run ios`

   Note: native voice dictation uses `expo-speech-recognition` (configured in `app.json`) and requires an Expo development build on iOS/Android; web and text workflows work directly without a native build.

Expo will fail at startup when either public variable is absent or empty and will identify only the variable names; it does not print or log key values.

### Deploying backend & database (`focus80-dev`)

Confirm your linked Supabase project ref (`gmsyrbxpgjvayuwdbcqt` for `focus80-dev` in `supabase/.temp/project-ref`), then:

1. Push PostgreSQL migrations and RLS policies:

   ```bash
   npx supabase db push --remote
   ```

2. Configure the server-only Groq API key for Edge Functions:

   ```bash
   npx supabase secrets set GROQ_API_KEY="your_groq_api_key"
   ```

3. Deploy the `ai-gateway` Edge Function (17 routes documented in `_docs/ai-integration.md`):

   ```bash
   npx supabase functions deploy ai-gateway
   ```

### Deploying Web via Docker & Google Cloud Run (Dev & Prod)

The root `Dockerfile` exports a single immutable Nginx image serving the Expo Web bundle without baking Supabase environment values into the JS bundle. At container startup, `docker/docker-entrypoint.sh` generates `/env-config.js` from `EXPO_PUBLIC_SUPABASE_URL` and `EXPO_PUBLIC_SUPABASE_ANON_KEY` (read by `lib/supabase.ts` at runtime), so the **exact same image digest** can run against `focus80-dev` in dev and `focus80` in prod.

`.github/workflows/docker-cd.yml` automates:
1. Building & smoke-testing the container on `ubuntu-latest` and pushing `ghcr.io/<owner>/focus80-web:sha-<commit>` on `main`.
2. Copying the exact SHA image to Google Artifact Registry (`${GCP_REGION}-docker.pkg.dev/${GCP_PROJECT_ID}/focus80/focus80-web`) and deploying to Cloud Run `focus80-dev` (automatic on `main` when GCP vars are configured) or promoting the same tested SHA tag to `focus80-prod` via `workflow_dispatch`.

Required GitHub repository variables/secrets for Cloud Run deployment:
- **Variables**: `GCP_PROJECT_ID`, `GCP_REGION` (e.g. `europe-west1`), `GCP_WIF_PROVIDER`, `GCP_SERVICE_ACCOUNT`, `DEV_SUPABASE_URL`, `PROD_SUPABASE_URL`
- **Secrets**: `DEV_SUPABASE_ANON_KEY`, `PROD_SUPABASE_ANON_KEY`

### Commands

- `npm install` installs dependencies.
- `npm test` runs the Node test suite (`tests/*.test.cjs`).
- `npx supabase test db` runs the PostgreSQL pgTAP RLS & function test suite (`supabase/tests/*.sql`) in CI / environments with Docker.
